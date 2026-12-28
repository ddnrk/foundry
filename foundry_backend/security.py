"""Security, secret encryption, redaction, and workspace path boundary helpers."""

from __future__ import annotations

import base64
import hashlib
import ipaddress
import os
import socket
from pathlib import Path
from urllib.parse import urlparse
from cryptography.fernet import Fernet, InvalidToken


DEFAULT_SECRET_KEY_PATH = Path.home() / ".openhands" / "agent-canvas" / "secret-key.txt"


def _load_or_create_secret_material() -> bytes:
    """Resolve encryption secret from env or persisted key file."""
    env_key = os.getenv("OH_SECRET_KEY") or os.getenv("FOUNDRY_SECRET_KEY")
    if env_key and env_key.strip():
        return env_key.strip().encode("utf-8")

    key_path = Path(os.getenv("OH_SECRET_KEY_PATH", str(DEFAULT_SECRET_KEY_PATH)))
    if key_path.exists():
        raw = key_path.read_text(encoding="utf-8").strip()
        if raw:
            return raw.encode("utf-8")

    key_path.parent.mkdir(parents=True, exist_ok=True)
    generated = base64.urlsafe_b64encode(os.urandom(32)).decode("ascii")
    key_path.write_text(f"{generated}\n", encoding="utf-8")
    return generated.encode("utf-8")


def _fernet() -> Fernet:
    material = _load_or_create_secret_material()
    digest = hashlib.sha256(material).digest()
    fernet_key = base64.urlsafe_b64encode(digest)
    return Fernet(fernet_key)


def encrypt_secret(plaintext: str) -> str:
    """Encrypt an API credential using Fernet symmetric encryption."""
    if not plaintext:
        return ""
    return _fernet().encrypt(plaintext.encode("utf-8")).decode("ascii")


def decrypt_secret(ciphertext: str) -> str | None:
    """Decrypt a stored API credential. Returns None if invalid or empty."""
    if not ciphertext:
        return None
    try:
        return _fernet().decrypt(ciphertext.encode("ascii")).decode("utf-8")
    except InvalidToken:
        return None


def mask_api_key(api_key: str) -> str:
    """Return a non-reversible masked fingerprint such as 'sk-...a1b2'."""
    stripped = api_key.strip()
    if len(stripped) <= 8:
        return "****"
    return f"{stripped[:4]}...{stripped[-4:]}"


def redact_secrets(text: str, known_secrets: list[str] | None = None) -> str:
    """Scrub any known secret strings from log or error output."""
    redacted = text
    for secret in known_secrets or []:
        if secret and len(secret) >= 6:
            redacted = redacted.replace(secret, "[REDACTED]")
    return redacted


def resolve_safe_workspace(workspace_dir: str) -> Path:
    """Validate and resolve a local project workspace directory without symlink escapes."""
    if not workspace_dir or not workspace_dir.strip():
        raise ValueError("Workspace directory must not be empty.")
    if "\x00" in workspace_dir:
        raise ValueError("Workspace directory contains invalid characters.")
    if ".." in workspace_dir.replace("\\", "/").split("/"):
        raise ValueError("Workspace directory must not contain parent traversal segments.")

    raw_path = Path(workspace_dir.strip()).expanduser()
    if not raw_path.is_absolute():
        raise ValueError("Workspace directory must be an absolute path.")

    # Inspect non-symlink normalized path vs realpath to detect symlink escape from protected parents
    logical = Path(os.path.abspath(str(raw_path)))
    resolved = raw_path.resolve(strict=False)
    if resolved == resolved.parent or logical == logical.parent:
        raise ValueError("Workspace directory cannot be a filesystem root.")

    # Block targeting critical Windows/Unix OS roots
    lowered = str(resolved).rstrip("\\/").lower()
    blocked_roots = {"c:\\windows", "c:\\program files", "c:\\program files (x86)", "/etc", "/usr", "/bin", "/sbin"}
    if lowered in blocked_roots or any(lowered.startswith(prefix + "\\") or lowered.startswith(prefix + "/") for prefix in blocked_roots):
        raise ValueError(f"Workspace directory cannot target protected system path: {resolved}")

    return resolved


def ensure_path_within_workspace(workspace: Path, candidate: str | Path) -> Path:
    """Resolve a relative or absolute candidate path and enforce that it stays strictly inside workspace."""
    workspace_real = Path(os.path.realpath(str(workspace)))
    cand_raw = Path(str(candidate))
    if "\x00" in str(cand_raw):
        raise ValueError("Path contains invalid null byte.")
    joined = cand_raw if cand_raw.is_absolute() else (workspace_real / cand_raw)

    # First check lexically normalized path before following any leaf symlinks
    lexical_joined = Path(os.path.abspath(str(joined)))
    lexical_ws = Path(os.path.abspath(str(workspace_real)))
    try:
        lexical_joined.relative_to(lexical_ws)
    except ValueError as exc:
        raise ValueError(f"Path '{candidate}' traverses outside workspace '{workspace_real}'.") from exc

    # Then follow symlinks via realpath and verify boundary again to prevent symlink escapes
    resolved_target = Path(os.path.realpath(str(joined)))
    try:
        resolved_target.relative_to(workspace_real)
    except ValueError as exc:
        raise ValueError(f"Path '{candidate}' escapes workspace '{workspace_real}' via symlink.") from exc

    return resolved_target


_METADATA_HOSTS = {
    "metadata.google.internal",
    "metadata.goog",
    "metadata",
    "169.254.169.254",
    "fd00:ec2::254",
}

_LOCAL_LOOPBACK_HOSTS = {"localhost", "127.0.0.1", "::1"}


def _is_forbidden_ip(ip_obj: ipaddress.IPv4Address | ipaddress.IPv6Address, *, allow_loopback: bool) -> str | None:
    if ip_obj.is_link_local or ip_obj.is_multicast or ip_obj.is_unspecified:
        return f"Endpoint IP '{ip_obj}' (link-local, multicast, or unspecified) is blocked for security."
    if ip_obj.is_loopback:
        if allow_loopback:
            return None
        return f"Loopback address '{ip_obj}' is not permitted for this hosted provider."
    if ip_obj.is_private or ip_obj.is_reserved:
        return f"Private or internal IP '{ip_obj}' is blocked to prevent unintended access to internal services."
    return None


def validate_provider_base_url(provider_id: str, base_url: str) -> str:
    """Validate provider base URL scheme and protect internal/metadata services while keeping custom local endpoints."""
    cleaned = (base_url or "").strip()
    if not cleaned:
        raise ValueError("Provider base URL must not be empty.")
    parsed = urlparse(cleaned)
    scheme = (parsed.scheme or "").lower()
    if scheme not in ("http", "https"):
        raise ValueError("Provider base URL must use http:// or https://.")
    if parsed.username or parsed.password:
        raise ValueError("Provider base URL must not embed credentials.")
    host = (parsed.hostname or "").strip().lower()
    if not host:
        raise ValueError("Provider base URL must include a valid hostname.")

    if host in _METADATA_HOSTS:
        raise ValueError(f"Host '{host}' is blocked as an internal metadata service.")

    is_custom = provider_id == "custom"
    is_loopback_host = host in _LOCAL_LOOPBACK_HOSTS
    if not is_custom and scheme != "https":
        raise ValueError(f"Hosted provider '{provider_id}' requires https://.")

    if not is_custom and (is_loopback_host or host.endswith(".local") or host.endswith(".internal")):
        raise ValueError(f"Hosted provider '{provider_id}' cannot point to internal host '{host}'.")

    if is_custom and (host.endswith(".internal") or host.endswith(".local")):
        raise ValueError(f"Internal hostname '{host}' is not allowed. Use localhost or 127.0.0.1 for local gateways.")

    try:
        ip_obj = ipaddress.ip_address(host)
        err = _is_forbidden_ip(ip_obj, allow_loopback=is_custom)
        if err:
            raise ValueError(err)
    except ValueError as exc:
        if "blocked" in str(exc) or "not permitted" in str(exc):
            raise
        # Hostname rather than IP literal; resolve only when safe and skip on offline DNS failures
        if not is_loopback_host:
            try:
                infos = socket.getaddrinfo(host, parsed.port or (443 if scheme == "https" else 80), type=socket.SOCK_STREAM)
                for info in infos:
                    addr_str = info[4][0].split("%")[0]
                    try:
                        resolved_ip = ipaddress.ip_address(addr_str)
                        err = _is_forbidden_ip(resolved_ip, allow_loopback=is_custom)
                        if err:
                            raise ValueError(err)
                    except ValueError as ip_exc:
                        if "blocked" in str(ip_exc) or "not permitted" in str(ip_exc):
                            raise
            except socket.gaierror:
                # Offline or test hostnames shouldn't fail static URL validation before HTTP attempt
                pass

    return cleaned.rstrip("/")
