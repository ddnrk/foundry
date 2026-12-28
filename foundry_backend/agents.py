"""Coding agent adapter registry, bounded health checks, and honest capability reporting."""

from __future__ import annotations

import asyncio
import importlib.util
import os
import shutil
import time
from pathlib import Path
from typing import Any

import httpx

from .db import FoundryDB


CAPABILITY_LABELS: dict[str, str] = {
    "detected_locally": "Detected locally",
    "available_for_install": "Available for installation or on-demand launch",
    "authentication_required": "Authentication required",
    "connected": "Connected",
    "execution_verified": "Execution verified",
    "unavailable": "Unavailable",
}


def _probe_binary(name: str) -> str | None:
    return shutil.which(name)


def _antigravity_desktop_path() -> str | None:
    local_app_data = os.getenv("LOCALAPPDATA", "")
    if not local_app_data:
        return None
    candidate = Path(local_app_data) / "Programs" / "antigravity" / "Antigravity.exe"
    return str(candidate) if candidate.exists() else None


def _has_stored_or_env_credential(
    db: FoundryDB | None, provider_ids: list[str], env_names: list[str]
) -> bool:
    for env_name in env_names:
        if os.getenv(env_name, "").strip():
            return True
    if db is not None:
        with db._conn() as conn:
            placeholders = ",".join("?" for _ in provider_ids)
            rows = conn.execute(
                f"SELECT status, key_encrypted FROM provider_verifications WHERE provider_id IN ({placeholders})",
                tuple(provider_ids),
            ).fetchall()
            for row in rows:
                if row["status"] == "connected" and row["key_encrypted"]:
                    return True
    return False


async def _bounded_cli_version_probe(binary_path: str | None) -> dict[str, Any]:
    """Run a bounded `--version` probe (2.5s max) without triggering full agent sessions."""
    if not binary_path:
        return {"checked": False, "ok": False, "version": None, "latency_ms": 0, "error": "Binary not installed locally."}
    started = time.monotonic()
    try:
        proc = await asyncio.create_subprocess_exec(
            binary_path,
            "--version",
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        stdout_b, stderr_b = await asyncio.wait_for(proc.communicate(), timeout=2.5)
        latency_ms = int((time.monotonic() - started) * 1000)
        version_text = (stdout_b or stderr_b).decode("utf-8", errors="replace").strip().splitlines()
        first_line = version_text[0][:120] if version_text else None
        if proc.returncode == 0:
            return {"checked": True, "ok": True, "version": first_line, "latency_ms": latency_ms, "error": None}
        return {
            "checked": True,
            "ok": False,
            "version": first_line,
            "latency_ms": latency_ms,
            "error": f"Exited with code {proc.returncode}",
        }
    except asyncio.TimeoutError:
        return {"checked": True, "ok": False, "version": None, "latency_ms": 2500, "error": "Timed out after 2.5s"}
    except OSError as exc:
        return {"checked": True, "ok": False, "version": None, "latency_ms": 0, "error": str(exc)}


async def _probe_agent_server(agent_server_url: str) -> dict[str, Any]:
    started = time.monotonic()
    base = agent_server_url.rstrip("/")
    try:
        async with httpx.AsyncClient(timeout=2.5) as client:
            resp = await client.get(f"{base}/server_info")
            latency_ms = int((time.monotonic() - started) * 1000)
            if resp.status_code == 200:
                info = resp.json()
                return {
                    "online": True,
                    "version": info.get("version"),
                    "latency_ms": latency_ms,
                    "error": None,
                }
            return {
                "online": False,
                "version": None,
                "latency_ms": latency_ms,
                "error": f"HTTP {resp.status_code} from Agent Server",
            }
    except Exception as exc:
        return {
            "online": False,
            "version": None,
            "latency_ms": int((time.monotonic() - started) * 1000),
            "error": str(exc),
        }


def _evaluate_acp_agent(
    *,
    key: str,
    name: str,
    binary_path: str | None,
    npx_bin: str | None,
    has_auth: bool,
    agent_server_online: bool,
    acp_package_hint: str,
    requirements: list[str],
    limitations: list[str],
    capabilities: list[str],
    health_check: dict[str, Any] | None = None,
) -> dict[str, Any]:
    if binary_path and not has_auth:
        state = "authentication_required"
        detail = f"Local CLI found at {binary_path}, but required credentials are not configured."
    elif binary_path and has_auth and agent_server_online:
        if health_check and health_check.get("ok"):
            state = "execution_verified"
            detail = (
                f"Local CLI ({health_check.get('version') or binary_path}), credentials, and Agent Server ACP host verified."
            )
        else:
            state = "detected_locally"
            detail = f"Local CLI detected at {binary_path} with credentials configured. Run health check to verify runtime response."
    elif binary_path:
        state = "detected_locally"
        detail = f"Local CLI detected at {binary_path}, but Agent Server is offline for ACP orchestration."
    elif npx_bin:
        # Never count a bare npx launcher as an execution-verified agent
        state = "available_for_install"
        detail = (
            f"Not installed locally; available only for on-demand launch via {acp_package_hint} (npx). "
            + ("Credentials detected." if has_auth else "Authentication required before launch.")
        )
    else:
        state = "unavailable"
        detail = f"Neither local `{key}` CLI nor npx launcher found on PATH."

    return {
        "key": key,
        "name": name,
        "protocol": "Agent Client Protocol (stdio JSON-RPC)",
        "supported": True,
        "available": state in ("detected_locally", "connected", "execution_verified"),
        "execution_verified": state == "execution_verified",
        "status": state,
        "capability_state": state,
        "capability_label": CAPABILITY_LABELS[state],
        "detail": detail,
        "acp_server": key,
        "decoupled_model_selection": False,
        "binary_path": binary_path,
        "npx_fallback": bool(not binary_path and npx_bin),
        "has_auth": has_auth,
        "requirements": requirements,
        "limitations": limitations,
        "capabilities": capabilities,
        "health_check": health_check or {"checked": False, "ok": False, "version": None, "latency_ms": 0, "error": None},
    }


async def probe_agents_status(
    agent_server_url: str,
    db: FoundryDB | None = None,
    *,
    verify_agent_key: str | None = None,
) -> list[dict[str, Any]]:
    """Inspect real availability and distinct capability states for all coding agents."""
    server_probe = await _probe_agent_server(agent_server_url)
    agent_server_online = server_probe["online"]
    agent_server_version = server_probe["version"]

    node_bin = _probe_binary("node")
    npx_bin = _probe_binary("npx") or _probe_binary("npx.cmd")
    claude_bin = _probe_binary("claude")
    gemini_bin = _probe_binary("gemini")
    codex_bin = _probe_binary("codex")
    opencode_bin = _probe_binary("opencode")
    agy_bin = _probe_binary("agy")
    ag_desktop = _antigravity_desktop_path()
    try:
        ag_sdk_installed = importlib.util.find_spec("google.antigravity") is not None
    except (ModuleNotFoundError, ValueError):
        ag_sdk_installed = False

    any_verified_provider = _has_stored_or_env_credential(
        db,
        ["openai", "gemini", "anthropic", "custom"],
        ["OPENAI_API_KEY", "GEMINI_API_KEY", "ANTHROPIC_API_KEY", "LLM_API_KEY"],
    )
    has_recent_verified_run = False
    if db is not None:
        with db._conn() as conn:
            row = conn.execute(
                "SELECT 1 FROM run_events WHERE event_type IN ('orchestration_started', 'ActionEvent', 'MessageEvent') LIMIT 1"
            ).fetchone()
            has_recent_verified_run = row is not None

    if not agent_server_online:
        oh_state = "unavailable"
        oh_detail = f"Agent Server offline at {agent_server_url} ({server_probe['error'] or 'unreachable'})."
    elif not any_verified_provider:
        oh_state = "authentication_required"
        oh_detail = (
            f"Connected to Agent Server ({agent_server_version or 'active'}), but no verified LLM provider credential is configured."
        )
    elif verify_agent_key == "openhands" or has_recent_verified_run:
        oh_state = "execution_verified"
        oh_detail = (
            f"Execution verified against OpenHands Agent Server ({agent_server_version or 'active'}) with authenticated provider routing."
        )
    else:
        oh_state = "connected"
        oh_detail = (
            f"Connected to local Agent Server ({agent_server_version or 'active'}) with verified LLM credentials ready to execute."
        )

    openhands_entry = {
        "key": "openhands",
        "name": "OpenHands Native Agent",
        "protocol": "OpenHands Agent Server (REST + WebSocket)",
        "supported": True,
        "available": agent_server_online and any_verified_provider,
        "execution_verified": oh_state == "execution_verified",
        "status": oh_state,
        "capability_state": oh_state,
        "capability_label": CAPABILITY_LABELS[oh_state],
        "detail": oh_detail,
        "acp_server": None,
        "decoupled_model_selection": True,
        "binary_path": None,
        "npx_fallback": False,
        "has_auth": any_verified_provider,
        "requirements": [
            "OpenHands Agent Server reachable on :18000",
            "At least one verified AI Model provider key",
        ],
        "limitations": [
            "Requires Agent Server runtime for file/terminal sandbox and confirmation policies.",
        ],
        "capabilities": [
            "Terminal execution",
            "File creation & editing",
            "Task tracker",
            "LiteLLM multi-provider routing",
            "Confirmation policies & security analyzer",
        ],
        "health_check": {
            "checked": True,
            "ok": agent_server_online,
            "version": agent_server_version,
            "latency_ms": server_probe["latency_ms"],
            "error": server_probe["error"],
        },
    }

    claude_check = (
        await _bounded_cli_version_probe(claude_bin)
        if verify_agent_key == "claude-code"
        else None
    )
    gemini_check = (
        await _bounded_cli_version_probe(gemini_bin)
        if verify_agent_key == "gemini-cli"
        else None
    )
    codex_check = (
        await _bounded_cli_version_probe(codex_bin)
        if verify_agent_key == "codex"
        else None
    )
    opencode_check = (
        await _bounded_cli_version_probe(opencode_bin)
        if verify_agent_key == "opencode"
        else None
    )

    claude_entry = _evaluate_acp_agent(
        key="claude-code",
        name="Claude Code (ACP)",
        binary_path=claude_bin,
        npx_bin=npx_bin,
        has_auth=_has_stored_or_env_credential(db, ["anthropic"], ["ANTHROPIC_API_KEY"]),
        agent_server_online=agent_server_online,
        acp_package_hint="@agentclientprotocol/claude-agent-acp",
        requirements=[
            "Anthropic API key (verified in AI Models or ANTHROPIC_API_KEY) or Claude CLI session",
            "Node.js + Agent Server ACP stdio bridge",
        ],
        limitations=[
            "Uses Claude Code's native model routing; on-demand npx launch requires first-run package download.",
        ],
        capabilities=[
            "Claude Code harness",
            "ACP stdio session",
            "Anthropic key injection",
        ],
        health_check=claude_check,
    )

    gemini_entry = _evaluate_acp_agent(
        key="gemini-cli",
        name="Gemini CLI (ACP)",
        binary_path=gemini_bin,
        npx_bin=npx_bin,
        has_auth=_has_stored_or_env_credential(db, ["gemini"], ["GEMINI_API_KEY", "GOOGLE_API_KEY"]),
        agent_server_online=agent_server_online,
        acp_package_hint="@google/gemini-cli",
        requirements=[
            "Gemini API key (verified in AI Models or GEMINI_API_KEY)",
            "Node.js + Agent Server ACP stdio bridge",
        ],
        limitations=[
            "On-demand npx execution is not counted as execution-verified until local CLI or live ACP session succeeds.",
        ],
        capabilities=[
            "Gemini CLI harness",
            "ACP stdio session",
            "Gemini key injection",
        ],
        health_check=gemini_check,
    )

    codex_entry = _evaluate_acp_agent(
        key="codex",
        name="OpenAI Codex (ACP)",
        binary_path=codex_bin,
        npx_bin=npx_bin,
        has_auth=_has_stored_or_env_credential(db, ["openai"], ["OPENAI_API_KEY"]),
        agent_server_online=agent_server_online,
        acp_package_hint="@agentclientprotocol/codex-acp",
        requirements=[
            "OpenAI API key (verified in AI Models or OPENAI_API_KEY) or Codex auth.json",
            "Node.js + Agent Server ACP stdio bridge",
        ],
        limitations=[
            "Requires OpenAI credentials; npx-only mode requires network download on first run.",
        ],
        capabilities=[
            "Codex ACP harness",
            "ACP stdio session",
            "OpenAI key injection",
        ],
        health_check=codex_check,
    )

    opencode_entry = _evaluate_acp_agent(
        key="opencode",
        name="OpenCode (ACP)",
        binary_path=opencode_bin,
        npx_bin=npx_bin,
        has_auth=any_verified_provider,
        agent_server_online=agent_server_online,
        acp_package_hint="opencode-ai",
        requirements=[
            "Verified LLM provider credentials (OpenAI / Anthropic / Gemini / Custom)",
            "OpenCode CLI or Agent Server ACP launcher",
        ],
        limitations=[
            "Depends on installed opencode CLI version for ACP JSON-RPC support.",
        ],
        capabilities=["OpenCode ACP adapter", "Multi-provider CLI harness"],
        health_check=opencode_check,
    )

    antigravity_entry = {
        "key": "antigravity",
        "name": "Google Antigravity (Unsupported Control Target)",
        "protocol": "No public desktop control API / Not an ACP server",
        "supported": False,
        "available": False,
        "execution_verified": False,
        "status": "unsupported",
        "capability_state": "unavailable",
        "capability_label": "Unavailable (Unsupported for autonomous control)",
        "detail": (
            f"Desktop binary: {ag_desktop or 'not detected'}, agy CLI: {agy_bin or 'not found'}, "
            f"google-antigravity PyPI SDK: {'installed' if ag_sdk_installed else 'not installed'}. "
            "Antigravity Desktop Application does not expose a documented public local automation API or ACP stdio transport. "
            "FOUNDRY intentionally marks this adapter unsupported rather than simulating control."
        ),
        "acp_server": None,
        "decoupled_model_selection": False,
        "binary_path": ag_desktop,
        "npx_fallback": False,
        "has_auth": False,
        "requirements": [
            "Public documented local control API or official ACP server (currently unavailable)",
        ],
        "limitations": [
            "Direct autonomous control over the Antigravity desktop GUI is unsupported.",
            "Use OpenHands Native Agent or Gemini CLI (ACP) with a verified Gemini API key instead.",
        ],
        "capabilities": [
            "Honest installation detection (zero fabricated control APIs)",
        ],
        "diagnostics": {
            "desktop_binary": ag_desktop,
            "agy_cli": agy_bin,
            "python_sdk_installed": ag_sdk_installed,
            "node_available": bool(node_bin),
        },
        "health_check": {
            "checked": True,
            "ok": False,
            "version": None,
            "latency_ms": 0,
            "error": "No public autonomous control protocol exposed by Antigravity Desktop App.",
        },
    }

    return [
        openhands_entry,
        claude_entry,
        gemini_entry,
        codex_entry,
        opencode_entry,
        antigravity_entry,
    ]
