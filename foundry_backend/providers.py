"""Official LLM provider catalog, live verification, and structured spec generation."""

from __future__ import annotations

import json
import re
import time
from dataclasses import dataclass
from typing import Any

import httpx

from .db import FoundryDB
from .security import (
    decrypt_secret,
    encrypt_secret,
    mask_api_key,
    redact_secrets,
    validate_provider_base_url,
)


@dataclass(frozen=True)
class ProviderSpec:
    id: str
    display_name: str
    default_base_url: str
    litellm_prefix: str
    models: list[dict[str, Any]]
    auth_hint: str


PROVIDER_CATALOG: dict[str, ProviderSpec] = {
    "openai": ProviderSpec(
        id="openai",
        display_name="OpenAI",
        default_base_url="https://api.openai.com/v1",
        litellm_prefix="openai",
        auth_hint="Requires an OpenAI API key (sk-...). Verified live against /v1/models.",
        models=[
            {
                "id": "gpt-5.2",
                "label": "GPT-5.2",
                "reasoning": True,
                "coding": True,
                "context_window": 256000,
                "summary": "Flagship OpenAI reasoning and software engineering model.",
            },
            {
                "id": "gpt-5",
                "label": "GPT-5",
                "reasoning": True,
                "coding": True,
                "context_window": 256000,
                "summary": "High-capability general reasoning and coding model.",
            },
            {
                "id": "o3",
                "label": "o3",
                "reasoning": True,
                "coding": True,
                "context_window": 200000,
                "summary": "Deep multi-step architectural and debugging reasoning model.",
            },
            {
                "id": "gpt-4.1",
                "label": "GPT-4.1",
                "reasoning": False,
                "coding": True,
                "context_window": 1000000,
                "summary": "Fast long-context code editing and instruction following model.",
            },
        ],
    ),
    "gemini": ProviderSpec(
        id="gemini",
        display_name="Google Gemini",
        default_base_url="https://generativelanguage.googleapis.com/v1beta",
        litellm_prefix="gemini",
        auth_hint="Requires a Google AI Studio / Gemini API key (AIza...). Verified live against Gemini models endpoint.",
        models=[
            {
                "id": "gemini-2.5-pro",
                "label": "Gemini 2.5 Pro",
                "reasoning": True,
                "coding": True,
                "context_window": 1000000,
                "summary": "Long-context flagship Gemini reasoning and full-stack architecture model.",
            },
            {
                "id": "gemini-2.5-flash",
                "label": "Gemini 2.5 Flash",
                "reasoning": True,
                "coding": True,
                "context_window": 1000000,
                "summary": "Low-latency reasoning and iterative coding model.",
            },
            {
                "id": "gemini-2.0-flash",
                "label": "Gemini 2.0 Flash",
                "reasoning": False,
                "coding": True,
                "context_window": 1000000,
                "summary": "Fast tool-use and specification drafting model.",
            },
        ],
    ),
    "anthropic": ProviderSpec(
        id="anthropic",
        display_name="Anthropic Claude",
        default_base_url="https://api.anthropic.com/v1",
        litellm_prefix="anthropic",
        auth_hint="Requires an Anthropic API key (sk-ant-...). Verified live against /v1/models.",
        models=[
            {
                "id": "claude-sonnet-4-5",
                "label": "Claude Sonnet 4.5",
                "reasoning": True,
                "coding": True,
                "context_window": 200000,
                "summary": "Balanced high-precision coding, refactoring, and tool orchestration model.",
            },
            {
                "id": "claude-opus-4-1",
                "label": "Claude Opus 4.1",
                "reasoning": True,
                "coding": True,
                "context_window": 200000,
                "summary": "Deep architectural reasoning and complex debugging model.",
            },
            {
                "id": "claude-3-7-sonnet-latest",
                "label": "Claude 3.7 Sonnet",
                "reasoning": True,
                "coding": True,
                "context_window": 200000,
                "summary": "Extended-thinking coding model.",
            },
        ],
    ),
    "custom": ProviderSpec(
        id="custom",
        display_name="Custom OpenAI-Compatible",
        default_base_url="http://127.0.0.1:11434/v1",
        litellm_prefix="openai",
        auth_hint="Connect any OpenAI-compatible gateway (OpenRouter, Azure OpenAI, vLLM, Ollama).",
        models=[],
    ),
}


def get_provider_catalog(db: FoundryDB) -> list[dict[str, Any]]:
    """Return provider catalog enriched with verification status (never returning raw keys)."""
    with db._conn() as conn:
        rows = conn.execute("SELECT * FROM provider_verifications").fetchall()
    stored = {row["provider_id"]: dict(row) for row in rows}

    result: list[dict[str, Any]] = []
    for pid, spec in PROVIDER_CATALOG.items():
        rec = stored.get(pid)
        verified_models = []
        if rec and rec.get("verified_models_json"):
            try:
                verified_models = json.loads(rec["verified_models_json"])
            except json.JSONDecodeError:
                verified_models = []
        result.append(
            {
                "id": spec.id,
                "display_name": spec.display_name,
                "default_base_url": spec.default_base_url,
                "litellm_prefix": spec.litellm_prefix,
                "auth_hint": spec.auth_hint,
                "curated_models": spec.models,
                "verified_models": verified_models,
                "status": rec["status"] if rec else "unconfigured",
                "key_configured": bool(rec and rec.get("key_encrypted")),
                "key_fingerprint": rec["key_fingerprint"] if rec else None,
                "base_url": (rec["base_url"] if rec and rec.get("base_url") else spec.default_base_url),
                "last_error": rec["last_error"] if rec else None,
                "verified_at": rec["verified_at"] if rec else None,
            }
        )
    return result


def get_decrypted_provider_secret(
    db: FoundryDB, provider_id: str
) -> tuple[str | None, str | None]:
    """Return (api_key, base_url) for internal server-side calls only."""
    with db._conn() as conn:
        row = conn.execute(
            "SELECT key_encrypted, base_url FROM provider_verifications WHERE provider_id = ?",
            (provider_id,),
        ).fetchone()
    if not row:
        return None, None
    return decrypt_secret(row["key_encrypted"]), row["base_url"]


def _format_provider_http_error(resp: httpx.Response, provider_label: str) -> str:
    code = resp.status_code
    snippet = resp.text[:200].strip().replace("\n", " ")
    if code in (401, 403):
        return f"Authentication failed (HTTP {code}) for {provider_label}: check that the API key is valid and has model access."
    if code == 404:
        return f"Endpoint or model not found (HTTP 404) on {provider_label}. Check base URL and model ID."
    if code == 429:
        retry_after = resp.headers.get("retry-after")
        wait_hint = f" Retry after {retry_after}s." if retry_after else ""
        return f"Rate limit exceeded (HTTP 429) on {provider_label}.{wait_hint}"
    if code >= 500:
        return f"{provider_label} upstream error (HTTP {code}): {snippet or 'service unavailable'}"
    return f"{provider_label} returned HTTP {code}: {snippet}"


async def _probe_openai_compatible(
    api_key: str, base_url: str
) -> tuple[bool, list[str], str | None]:
    url = f"{base_url.rstrip('/')}/models"
    headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}
    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.get(url, headers=headers)
    if resp.status_code != 200:
        return False, [], _format_provider_http_error(resp, "OpenAI-compatible endpoint")
    data = resp.json()
    items = data.get("data", []) if isinstance(data, dict) else []
    models = sorted(
        {str(item["id"]) for item in items if isinstance(item, dict) and item.get("id")}
    )
    return True, models, None


async def _probe_gemini(
    api_key: str, base_url: str
) -> tuple[bool, list[str], str | None]:
    url = f"{base_url.rstrip('/')}/models"
    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.get(url, params={"key": api_key})
    if resp.status_code != 200:
        return False, [], _format_provider_http_error(resp, "Google Gemini")
    data = resp.json()
    items = data.get("models", []) if isinstance(data, dict) else []
    models = sorted(
        {
            str(item["name"]).removeprefix("models/")
            for item in items
            if isinstance(item, dict) and item.get("name")
        }
    )
    return True, models, None


async def _probe_anthropic(
    api_key: str, base_url: str
) -> tuple[bool, list[str], str | None]:
    url = f"{base_url.rstrip('/')}/models"
    headers = {
        "x-api-key": api_key,
        "anthropic-version": "2023-06-01",
    }
    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.get(url, headers=headers)
    if resp.status_code != 200:
        return False, [], _format_provider_http_error(resp, "Anthropic")
    data = resp.json()
    items = data.get("data", []) if isinstance(data, dict) else []
    models = sorted(
        {str(item["id"]) for item in items if isinstance(item, dict) and item.get("id")}
    )
    return True, models, None


def validate_model_availability(
    db: FoundryDB, provider_id: str, model_id: str
) -> dict[str, Any]:
    """Check whether a selected model is verified, curated, or unavailable for its provider."""
    spec = PROVIDER_CATALOG.get(provider_id)
    if not spec:
        return {
            "provider_id": provider_id,
            "provider_status": "unsupported",
            "model_id": model_id,
            "availability": "unavailable",
            "verified": False,
            "curated": False,
            "available": False,
            "reason": f"Unsupported provider '{provider_id}'.",
        }

    clean_model = (model_id or "").strip()
    if "/" in clean_model and clean_model.split("/", 1)[0] in (provider_id, spec.litellm_prefix):
        clean_model = clean_model.split("/", 1)[1]

    with db._conn() as conn:
        row = conn.execute(
            "SELECT status, verified_models_json, last_error, verified_at FROM provider_verifications WHERE provider_id = ?",
            (provider_id,),
        ).fetchone()
    rec = dict(row) if row else None
    provider_status = rec["status"] if rec else "unconfigured"
    verified_models: list[str] = []
    if rec and rec.get("verified_models_json"):
        try:
            verified_models = json.loads(rec["verified_models_json"])
        except json.JSONDecodeError:
            verified_models = []
    curated_ids = [m["id"] for m in spec.models]
    is_curated = clean_model in curated_ids
    is_verified_model = clean_model in verified_models

    if provider_status != "connected":
        return {
            "provider_id": provider_id,
            "provider_status": provider_status,
            "model_id": clean_model,
            "availability": "unverified",
            "verified": False,
            "curated": is_curated,
            "available": False,
            "reason": (
                f"{spec.display_name} credentials are {provider_status}. Verify this provider in AI Models before running AI generation or autonomous launches."
            ),
        }

    if not clean_model:
        return {
            "provider_id": provider_id,
            "provider_status": provider_status,
            "model_id": clean_model,
            "availability": "unavailable",
            "verified": False,
            "curated": False,
            "available": False,
            "reason": "Select a model ID for this provider.",
        }

    if is_verified_model:
        return {
            "provider_id": provider_id,
            "provider_status": provider_status,
            "model_id": clean_model,
            "availability": "verified",
            "verified": True,
            "curated": is_curated,
            "available": True,
            "reason": None,
        }

    if verified_models:
        return {
            "provider_id": provider_id,
            "provider_status": provider_status,
            "model_id": clean_model,
            "availability": "unavailable",
            "verified": False,
            "curated": is_curated,
            "available": False,
            "reason": f"Model '{clean_model}' was not returned by {spec.display_name}'s live /models endpoint.",
        }

    if is_curated:
        return {
            "provider_id": provider_id,
            "provider_status": provider_status,
            "model_id": clean_model,
            "availability": "curated",
            "verified": False,
            "curated": True,
            "available": True,
            "reason": None,
        }

    return {
        "provider_id": provider_id,
        "provider_status": provider_status,
        "model_id": clean_model,
        "availability": "curated" if provider_id == "custom" else "unavailable",
        "verified": False,
        "curated": False,
        "available": provider_id == "custom",
        "reason": None if provider_id == "custom" else f"Model '{clean_model}' is unavailable for {spec.display_name}.",
    }


async def verify_and_store_provider(
    db: FoundryDB,
    *,
    provider_id: str,
    api_key: str | None,
    base_url: str | None = None,
    save: bool = True,
) -> dict[str, Any]:
    """Verify a provider credential via its official API and optionally persist it encrypted."""
    if provider_id not in PROVIDER_CATALOG:
        raise ValueError(f"Unsupported provider: {provider_id}")
    spec = PROVIDER_CATALOG[provider_id]

    resolved_key = (api_key or "").strip()
    stored_key, stored_base_url = get_decrypted_provider_secret(db, provider_id)
    if not resolved_key:
        if not stored_key:
            raise ValueError("An API key is required to verify this provider.")
        resolved_key = stored_key

    raw_base_url = (
        (base_url or "").strip()
        or (stored_base_url or "").strip()
        or spec.default_base_url
    )
    effective_base_url = validate_provider_base_url(provider_id, raw_base_url)

    ok = False
    models: list[str] = []
    error_msg: str | None = None
    started = time.monotonic()

    try:
        if provider_id in ("openai", "custom"):
            ok, models, error_msg = await _probe_openai_compatible(
                resolved_key, effective_base_url
            )
        elif provider_id == "gemini":
            ok, models, error_msg = await _probe_gemini(resolved_key, effective_base_url)
        elif provider_id == "anthropic":
            ok, models, error_msg = await _probe_anthropic(
                resolved_key, effective_base_url
            )
    except httpx.TimeoutException:
        error_msg = "Connection timed out after 15s while contacting provider API."
    except httpx.HTTPError as exc:
        error_msg = redact_secrets(f"Network error: {exc}", [resolved_key])

    latency_ms = int((time.monotonic() - started) * 1000)
    if error_msg:
        error_msg = redact_secrets(error_msg, [resolved_key])

    now = int(time.time())
    status = "connected" if ok else "error"
    fingerprint = mask_api_key(resolved_key)

    if save:
        encrypted = encrypt_secret(resolved_key)
        with db._conn() as conn:
            conn.execute(
                """
                INSERT INTO provider_verifications
                (provider_id, display_name, base_url, key_fingerprint, key_encrypted, verified_models_json, status, last_error, verified_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(provider_id) DO UPDATE SET
                    display_name=excluded.display_name,
                    base_url=excluded.base_url,
                    key_fingerprint=excluded.key_fingerprint,
                    key_encrypted=excluded.key_encrypted,
                    verified_models_json=excluded.verified_models_json,
                    status=excluded.status,
                    last_error=excluded.last_error,
                    verified_at=excluded.verified_at,
                    updated_at=excluded.updated_at
                """,
                (
                    provider_id,
                    spec.display_name,
                    effective_base_url,
                    fingerprint,
                    encrypted,
                    json.dumps(models[:120]),
                    status,
                    error_msg,
                    now if ok else None,
                    now,
                ),
            )
        db.log_activity(
            event_type="provider_verified" if ok else "provider_verification_failed",
            title=f"{spec.display_name} connection {'verified' if ok else 'failed'}",
            detail=f"{len(models)} models discovered in {latency_ms}ms"
            if ok
            else (error_msg or "Verification failed"),
            status="success" if ok else "error",
            source="providers",
        )

    return {
        "provider_id": provider_id,
        "display_name": spec.display_name,
        "connected": ok,
        "status": status,
        "latency_ms": latency_ms,
        "model_count": len(models),
        "models": models[:120],
        "key_fingerprint": fingerprint,
        "base_url": effective_base_url,
        "error": error_msg,
        "verified_at": now if ok else None,
    }


def delete_provider_verification(db: FoundryDB, provider_id: str) -> None:
    with db._conn() as conn:
        conn.execute(
            "DELETE FROM provider_verifications WHERE provider_id = ?",
            (provider_id,),
        )
    db.log_activity(
        event_type="provider_removed",
        title=f"Removed stored credentials for {provider_id}",
        status="info",
        source="providers",
    )


def _extract_json_block(raw_text: str) -> dict[str, Any]:
    cleaned = raw_text.strip()
    fence_match = re.search(r"```(?:json)?\s*([\s\S]*?)```", cleaned)
    if fence_match:
        cleaned = fence_match.group(1).strip()
    return json.loads(cleaned)


async def generate_structured_spec(
    db: FoundryDB,
    *,
    provider_id: str,
    model_id: str,
    project_name: str,
    idea_prompt: str,
    category: str,
    tech_stack: list[str],
    ui_theme: str,
    functionality: str,
) -> dict[str, Any]:
    """Generate a structured, editable implementation specification via a real verified provider."""
    availability = validate_model_availability(db, provider_id, model_id)
    if not availability["available"]:
        raise RuntimeError(
            availability["reason"]
            or f"Provider '{provider_id}' / model '{model_id}' is not ready for AI generation."
        )

    api_key, base_url = get_decrypted_provider_secret(db, provider_id)
    if not api_key:
        raise RuntimeError(
            f"Provider '{provider_id}' does not have a verified API key configured in AI Models."
        )

    spec = PROVIDER_CATALOG.get(provider_id)
    raw_base = (base_url or (spec.default_base_url if spec else "")).rstrip("/")
    effective_base = validate_provider_base_url(provider_id, raw_base)
    clean_model = availability["model_id"]

    system_prompt = (
        "You are FOUNDRY Principal Architect. Convert the user's software idea into a concise, "
        "implementation-ready JSON specification. Respond with ONLY valid JSON matching these keys: "
        '{"overview": string, "architecture": string, "requirements": string[], '
        '"tasks": [{"title": string, "description": string, "stage": string}], '
        '"build_command": string, "test_command": string, "risk_notes": string[]}. '
        "Keep tasks concrete (5-8 tasks), ordered from setup to verification."
    )
    user_prompt = (
        f"Project Name: {project_name}\n"
        f"Category: {category}\n"
        f"Preferred Tech Stack: {', '.join(tech_stack) or 'Auto-select best fit'}\n"
        f"UI Theme / Direction: {ui_theme}\n"
        f"Idea Description:\n{idea_prompt}\n\n"
        f"Required Functionality:\n{functionality or 'Core MVP features inferred from idea.'}\n"
    )

    content = ""
    try:
        async with httpx.AsyncClient(timeout=45.0) as client:
            if provider_id in ("openai", "custom"):
                resp = await client.post(
                    f"{effective_base}/chat/completions",
                    headers={"Authorization": f"Bearer {api_key}"},
                    json={
                        "model": clean_model,
                        "messages": [
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": user_prompt},
                        ],
                        "temperature": 0.2,
                    },
                )
                if resp.status_code != 200:
                    raise RuntimeError(redact_secrets(_format_provider_http_error(resp, "OpenAI-compatible endpoint"), [api_key]))
                payload = resp.json()
                content = payload["choices"][0]["message"]["content"]
            elif provider_id == "gemini":
                resp = await client.post(
                    f"{effective_base}/models/{clean_model}:generateContent",
                    params={"key": api_key},
                    json={
                        "systemInstruction": {"parts": [{"text": system_prompt}]},
                        "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
                        "generationConfig": {"temperature": 0.2, "responseMimeType": "application/json"},
                    },
                )
                if resp.status_code != 200:
                    raise RuntimeError(redact_secrets(_format_provider_http_error(resp, "Google Gemini"), [api_key]))
                payload = resp.json()
                content = payload["candidates"][0]["content"]["parts"][0]["text"]
            elif provider_id == "anthropic":
                resp = await client.post(
                    f"{effective_base}/messages",
                    headers={
                        "x-api-key": api_key,
                        "anthropic-version": "2023-06-01",
                    },
                    json={
                        "model": clean_model,
                        "max_tokens": 2048,
                        "system": system_prompt,
                        "messages": [{"role": "user", "content": user_prompt}],
                    },
                )
                if resp.status_code != 200:
                    raise RuntimeError(redact_secrets(_format_provider_http_error(resp, "Anthropic"), [api_key]))
                payload = resp.json()
                content = "".join(
                    block.get("text", "")
                    for block in payload.get("content", [])
                    if block.get("type") == "text"
                )
            else:
                raise RuntimeError(f"Unsupported provider '{provider_id}' for spec generation.")
    except httpx.TimeoutException as exc:
        raise RuntimeError(
            redact_secrets("Provider request timed out while generating specification.", [api_key])
        ) from exc
    except httpx.HTTPError as exc:
        raise RuntimeError(redact_secrets(f"Provider request failed: {exc}", [api_key])) from exc

    parsed = _extract_json_block(content)
    return {
        "source": "ai",
        "provider_id": provider_id,
        "model_id": clean_model,
        "spec": {
            "overview": str(parsed.get("overview", "")),
            "architecture": str(parsed.get("architecture", "")),
            "requirements": [str(x) for x in parsed.get("requirements", [])],
            "tasks": [
                {
                    "title": str(t.get("title", "Implementation Task")),
                    "description": str(t.get("description", "")),
                    "stage": str(t.get("stage", "Task Execution")),
                }
                for t in parsed.get("tasks", [])
                if isinstance(t, dict)
            ],
            "build_command": str(parsed.get("build_command", "")),
            "test_command": str(parsed.get("test_command", "")),
            "risk_notes": [str(x) for x in parsed.get("risk_notes", [])],
        },
    }
