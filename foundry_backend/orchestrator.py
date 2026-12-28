"""Autonomous orchestration bridge between FOUNDRY and OpenHands Agent Server."""

from __future__ import annotations

import asyncio
import hashlib
import json
import os
import re
import shlex
import subprocess
import time
import uuid
from pathlib import Path
from typing import Any

import httpx

from .db import FoundryDB
from .providers import (
    PROVIDER_CATALOG,
    get_decrypted_provider_secret,
    validate_model_availability,
)
from .security import (
    ensure_path_within_workspace,
    redact_secrets,
    resolve_safe_workspace,
)


DEFAULT_AGENT_SERVER_URL = "http://127.0.0.1:18000"
DEFAULT_API_KEY_PATH = Path.home() / ".openhands" / "agent-canvas" / "api-key.txt"

ACTIVE_EXECUTION_STATUSES = ("queued", "running", "waiting_for_approval", "paused")

HIGH_IMPACT_COMMAND_PATTERNS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"\brm\s+-[a-zA-Z]*[rf][a-zA-Z]*\s+(/|~|\.\.|C:|\\)", re.I), "Destructive recursive delete"),
    (re.compile(r"\b(del|erase|rmdir|rd)\b.*(/s|/q)|Remove-Item\b.*-Recurse.*-Force", re.I), "Destructive bulk directory removal"),
    (re.compile(r"\b(format|diskpart|mkfs|dd\s+if=)\b", re.I), "Disk formatting or raw device write"),
    (re.compile(r"\bgit\s+push\b.*(--force|-f\b)", re.I), "Force push rewriting remote git history"),
    (re.compile(r"\bgit\s+(reset\s+--hard|clean\s+-[a-zA-Z]*f)", re.I), "Destructive git working tree reset"),
    (re.compile(r"\b(npm\s+publish|yarn\s+publish|pnpm\s+publish|twine\s+upload|docker\s+push|cargo\s+publish)\b", re.I), "External package or artifact publish"),
    (re.compile(r"\b(terraform\s+(apply|destroy)|kubectl\s+(apply|delete)|vercel\s+--prod|netlify\s+deploy)\b", re.I), "External infrastructure deploy/mutation"),
    (re.compile(r"(secret-key\.txt|api-key\.txt|\.env\b|id_rsa|foundry\.db)", re.I), "Credential or protected state file access"),
    (re.compile(r"\b(curl|wget|Invoke-WebRequest|iwr)\b.*\|\s*(sh|bash|pwsh|powershell|iex)\b", re.I), "Piped remote script execution"),
]

SMOKE_COMMAND_PATTERNS: list[re.Pattern[str]] = [
    re.compile(r"^python(\.exe)?\s+-c\s+[\"']print\(", re.I),
    re.compile(r"^node(\.exe)?\s+-e\s+[\"']console\.log\(", re.I),
    re.compile(r"^(echo|printf)\s+", re.I),
]


def get_agent_server_url() -> str:
    return os.getenv("OH_AGENT_SERVER_URL", DEFAULT_AGENT_SERVER_URL).rstrip("/")


def get_agent_server_headers() -> dict[str, str]:
    api_key = os.getenv("LOCAL_BACKEND_API_KEY", "").strip()
    if not api_key:
        key_path = Path(os.getenv("OH_SESSION_API_KEY_PATH", str(DEFAULT_API_KEY_PATH)))
        if key_path.exists():
            api_key = key_path.read_text(encoding="utf-8").strip()
    return {"X-Session-API-Key": api_key} if api_key else {}


def _confirmation_policy_payload(profile: dict[str, Any] | None) -> dict[str, Any]:
    """Translate permission profile to Agent Server policy without ever bypassing high-impact safety."""
    if not profile:
        return {"kind": "ConfirmRisky", "threshold": "HIGH", "confirm_unknown": True}
    mode = profile.get("confirmation_mode", "ConfirmRisky")
    if mode == "AlwaysConfirm":
        return {"kind": "AlwaysConfirm"}
    # Immutable safety floor: NeverConfirm cannot disable high-impact confirmations.
    return {
        "kind": "ConfirmRisky",
        "threshold": "HIGH" if mode == "NeverConfirm" else profile.get("risk_threshold", "HIGH"),
        "confirm_unknown": True,
    }


def _security_analyzer_payload(profile: dict[str, Any] | None) -> dict[str, Any]:
    analyzer = (profile or {}).get("security_analyzer", "llm")
    if analyzer == "none":
        # Safety floor keeps analyzer active unless explicitly paired with AlwaysConfirm
        if (profile or {}).get("confirmation_mode") == "AlwaysConfirm":
            return {"kind": "None"}
        return {"kind": "LLMSecurityAnalyzer"}
    return {"kind": "LLMSecurityAnalyzer"}


def is_smoke_command(command: str) -> bool:
    stripped = (command or "").strip()
    return any(pattern.search(stripped) for pattern in SMOKE_COMMAND_PATTERNS)


def is_high_impact_command(command: str) -> str | None:
    stripped = (command or "").strip()
    for pattern, reason in HIGH_IMPACT_COMMAND_PATTERNS:
        if pattern.search(stripped):
            return reason
    return None


def classify_command_category(command: str) -> str:
    lowered = (command or "").strip().lower()
    if any(tok in lowered for tok in ("deploy", "publish", "terraform apply", "kubectl apply", "vercel")):
        return "deploy_publish"
    if lowered.startswith("git ") or " git " in lowered:
        return "git_operations"
    if any(tok in lowered for tok in ("npm install", "npm i ", "pnpm add", "pnpm install", "pip install", "uv add", "cargo add")):
        return "dependency_install"
    if any(tok in lowered for tok in ("curl ", "wget ", "invoke-webrequest", "iwr ")):
        return "network_access"
    if any(tok in lowered for tok in ("uvicorn", "vite", "dev server", "start", "serve")):
        return "local_server"
    return "terminal_exec"


def validate_command_workspace_paths(workspace: Path, command: str) -> None:
    """Reject explicit traversal or outside-workspace file arguments in backend check commands."""
    try:
        tokens = shlex.split(command, posix=False)
    except ValueError:
        tokens = command.split()
    previous = ""
    for token in tokens:
        cleaned = token.strip("\"'")
        if previous.lower() in ("cmd", "cmd.exe") and cleaned.lower() in ("/c", "/k", "/s", "/d", "/q"):
            continue
        previous = cleaned
        if not cleaned:
            continue
        if cleaned.startswith("-"):
            if "=" not in cleaned:
                continue
            cleaned = cleaned.split("=", 1)[1].strip("\"'")
        if ".." in cleaned.replace("\\", "/").split("/"):
            raise PermissionError(f"Path traversal token '{cleaned}' is blocked outside workspace '{workspace}'.")
        looks_like_abs = bool(re.match(r"^[a-zA-Z]:[\\/]", cleaned)) or cleaned.startswith("\\\\") or cleaned.startswith("//") or (
            cleaned.startswith("/") and not cleaned.startswith("//")
        )
        if looks_like_abs:
            try:
                ensure_path_within_workspace(workspace, cleaned)
            except ValueError as exc:
                raise PermissionError(str(exc)) from exc


def evaluate_command_permission(
    profile: dict[str, Any] | None,
    workspace: Path,
    command: str,
    *,
    confirm_high_impact: bool = False,
) -> dict[str, Any]:
    """Enforce workspace boundary, 9-category rule matrix, and mandatory high-impact safety floor."""
    validate_command_workspace_paths(workspace, command)
    high_impact_reason = is_high_impact_command(command)
    if high_impact_reason and not confirm_high_impact:
        raise PermissionError(
            f"High-impact guardrail blocked command ({high_impact_reason}). Explicit approval is required under all permission profiles."
        )

    category = classify_command_category(command)
    rules: dict[str, str] = {}
    if profile:
        raw_rules = profile.get("rules")
        if isinstance(raw_rules, dict):
            rules = raw_rules
        elif profile.get("rules_json"):
            try:
                rules = json.loads(profile["rules_json"] or "{}")
            except json.JSONDecodeError:
                rules = {}

    rule = rules.get(category, "allow")
    mode = (profile or {}).get("confirmation_mode", "ConfirmRisky")
    if rule == "deny":
        raise PermissionError(f"Permission profile denies category '{category}'.")
    if (mode == "AlwaysConfirm" or rule == "ask" or (rule == "ask_risky" and high_impact_reason)) and not confirm_high_impact:
        raise PermissionError(
            f"Permission profile '{(profile or {}).get('name', 'Supervised Standard')}' requires confirmation for category '{category}' ({rule})."
        )

    return {
        "category": category,
        "rule": rule,
        "high_impact_reason": high_impact_reason,
        "safety_floor_active": True,
    }


def _litellm_model_name(provider_id: str, model_id: str) -> str:
    if not model_id:
        return "openai/gpt-5.2"
    if "/" in model_id:
        return model_id
    spec = PROVIDER_CATALOG.get(provider_id)
    prefix = spec.litellm_prefix if spec else provider_id
    return f"{prefix}/{model_id}"


def map_agent_execution_status(raw_status: str | None) -> str | None:
    """Normalize Agent Server conversation execution status into FOUNDRY lifecycle state."""
    if not raw_status:
        return None
    normalized = str(raw_status).strip().upper()
    mapping = {
        "QUEUED": "queued",
        "PENDING": "queued",
        "STARTING": "queued",
        "RUNNING": "running",
        "WAITING_FOR_CONFIRMATION": "waiting_for_approval",
        "IDLE": "awaiting_review",
        "FINISHED": "completed",
        "COMPLETED": "completed",
        "ERROR": "failed",
        "FAILED": "failed",
        "PAUSED": "paused",
        "STOPPED": "cancelled",
        "CANCELLED": "cancelled",
        "CANCELED": "cancelled",
    }
    return mapping.get(normalized)


async def sync_provider_to_agent_server(
    db: FoundryDB, provider_id: str, display_name: str
) -> dict[str, Any]:
    """Push encrypted provider key into Agent Server's ProviderConnectionStore without exposing it."""
    api_key, base_url = get_decrypted_provider_secret(db, provider_id)
    if not api_key:
        return {"synced": False, "reason": "no_stored_key"}

    url = get_agent_server_url()
    headers = get_agent_server_headers()
    conn_name = f"foundry-{provider_id}"
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            existing_resp = await client.get(
                f"{url}/api/llm/provider-connections", headers=headers
            )
            if existing_resp.status_code != 200:
                return {
                    "synced": False,
                    "reason": f"agent-server returned {existing_resp.status_code}",
                }
            existing = existing_resp.json()
            match = next(
                (item for item in existing if item.get("display_name") == conn_name),
                None,
            )
            payload = {
                "display_name": conn_name,
                "provider": provider_id,
                "api_key": api_key,
                "base_url": base_url,
            }
            if match:
                upd = await client.patch(
                    f"{url}/api/llm/provider-connections/{match['id']}",
                    headers=headers,
                    json=payload,
                )
                return {
                    "synced": upd.status_code in (200, 201),
                    "connection_id": match["id"],
                }
            crt = await client.post(
                f"{url}/api/llm/provider-connections",
                headers=headers,
                json=payload,
            )
            if crt.status_code in (200, 201):
                return {"synced": True, "connection_id": crt.json().get("id")}
            return {"synced": False, "reason": f"create returned {crt.status_code}"}
    except Exception as exc:
        return {"synced": False, "reason": redact_secrets(str(exc), [api_key])}


async def start_project_orchestration(
    db: FoundryDB, project_id: str, custom_instruction: str | None = None
) -> dict[str, Any]:
    """Start autonomous execution on OpenHands Agent Server for a FOUNDRY project."""
    with db._conn() as conn:
        proj_row = conn.execute(
            "SELECT * FROM projects WHERE id = ?", (project_id,)
        ).fetchone()
        if not proj_row:
            raise KeyError("Project not found")
        project = dict(proj_row)

        prof_row = conn.execute(
            "SELECT * FROM permission_profiles WHERE id = ?",
            (project["permission_profile_id"],),
        ).fetchone()
        permission_profile = dict(prof_row) if prof_row else None

        tasks = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM project_tasks WHERE project_id = ? ORDER BY order_index ASC",
                (project_id,),
            ).fetchall()
        ]

    # Guard against duplicate concurrent launches
    if project.get("status") in ACTIVE_EXECUTION_STATUSES and not project.get("coordinator_conversation_id"):
        raise RuntimeError("A launch is already pending. Wait for it to finish before starting another run.")
    if (
        project.get("status") in ACTIVE_EXECUTION_STATUSES
        and project.get("coordinator_conversation_id")
    ):
        snap = await fetch_conversation_snapshot(project["coordinator_conversation_id"])
        if not snap.get("reachable"):
            raise RuntimeError("Cannot verify the existing execution state. Restore the Agent Server connection before starting another run.")
        live_mapped = map_agent_execution_status(snap.get("execution_status"))
        if snap.get("reachable") and live_mapped in ("queued", "running", "waiting_for_approval", "paused"):
            raise RuntimeError(
                f"Execution is already {live_mapped} (conversation {project['coordinator_conversation_id']}). Pause or stop it before launching another run."
            )

    workspace = resolve_safe_workspace(project["workspace_dir"])
    workspace.mkdir(parents=True, exist_ok=True)

    provider_id = project["reasoning_provider"]
    model_id = project["reasoning_model"]
    agent_key = project["agent_key"]
    if agent_key == "antigravity":
        raise RuntimeError(
            "Google Antigravity Desktop App does not provide a supported autonomous control API. Select OpenHands Native Agent or an ACP adapter."
        )
    if agent_key not in {"openhands", "claude-code", "gemini-cli", "codex", "opencode"}:
        raise RuntimeError(f"Unsupported coding agent '{agent_key}'.")

    api_key, base_url = get_decrypted_provider_secret(db, provider_id)
    if agent_key == "openhands":
        availability = validate_model_availability(db, provider_id, model_id)
        if not api_key or availability["provider_status"] != "connected":
            raise RuntimeError(
                availability.get("reason")
                or f"No verified API key stored for provider '{provider_id}'. Verify it in AI Models before launching."
            )
        if not availability["available"]:
            raise RuntimeError(
                availability.get("reason")
                or f"Model '{model_id}' is unavailable for provider '{provider_id}'."
            )

    spec_obj = {}
    try:
        spec_obj = json.loads(project.get("spec_json") or "{}")
    except json.JSONDecodeError:
        spec_obj = {}

    task_lines = "\n".join(
        f"{i + 1}. [{t['stage']}] {t['title']} — {t['description']}"
        for i, t in enumerate(tasks)
    ) or "1. Analyze requirements, scaffold architecture, implement features, build, test, and verify."

    orchestration_prompt = custom_instruction or (
        f"You are executing FOUNDRY Project '{project['name']}' ({project['category']}).\n"
        f"Workspace: {workspace}\n"
        f"Preferred Stack: {', '.join(json.loads(project['tech_stack_json'] or '[]'))}\n"
        f"UI Theme Direction: {project['ui_theme']}\n\n"
        f"## Project Specification\n"
        f"Overview: {spec_obj.get('overview', project['description'] or project['idea_prompt'])}\n"
        f"Architecture: {spec_obj.get('architecture', 'Modular clean architecture')}\n"
        f"Requirements:\n"
        + "\n".join(f"- {r}" for r in spec_obj.get("requirements", []))
        + f"\n\n## Ordered Task Plan\n{task_lines}\n\n"
        f"## Execution Protocol\n"
        f"1. Follow every stage sequentially inside {workspace}.\n"
        f"2. Install dependencies, create/edit files, and run builds ({project['build_command'] or 'auto-detect'}) and tests ({project['test_command'] or 'auto-detect'}).\n"
        f"3. Diagnose and fix any build or test failures yourself until checks pass.\n"
        f"4. Use your task tracker tool to keep task progress up to date and provide a concise final delivery summary when complete."
    )

    headers = get_agent_server_headers()
    base = get_agent_server_url()

    if agent_key == "openhands":
        agent_payload: dict[str, Any] = {
            "kind": "Agent",
            "llm": {
                "usage_id": f"foundry-{provider_id}",
                "model": _litellm_model_name(provider_id, model_id),
                "api_key": api_key,
                **({"base_url": base_url} if base_url else {}),
            },
        }
    else:
        agent_payload = {
            "kind": "ACPAgent",
            "acp_server": agent_key,
            **({"acp_model": model_id} if model_id else {}),
        }

    policy_payload = _confirmation_policy_payload(permission_profile)
    analyzer_payload = _security_analyzer_payload(permission_profile)
    conversation_req: dict[str, Any] = {
        "agent": agent_payload,
        "workspace": {"kind": "LocalWorkspace", "working_dir": str(workspace)},
        "confirmation_policy": policy_payload,
        "security_analyzer": analyzer_payload,
        "initial_message": {
            "role": "user",
            "content": [{"type": "text", "text": orchestration_prompt}],
        },
        "tags": {
            "foundry_project_id": project_id,
            "foundry_agent": agent_key,
            "foundry_permission_profile": project["permission_profile_id"],
        },
    }

    now = int(time.time())
    with db._conn() as conn:
        conn.execute(
            "UPDATE projects SET status = 'queued', current_stage = 'Dispatching Agent Server', updated_at = ? WHERE id = ?",
            (now, project_id),
        )

    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.post(
                f"{base}/api/conversations",
                headers=headers,
                json=conversation_req,
            )
    except httpx.HTTPError as exc:
        with db._conn() as conn:
            conn.execute(
                "UPDATE projects SET status = 'failed', updated_at = ? WHERE id = ?",
                (int(time.time()), project_id),
            )
        err_detail = redact_secrets(f"Could not reach Agent Server at {base}: {exc}", [api_key or ""])
        db.log_run_event(
            project_id=project_id,
            event_type="orchestration_failed",
            title="Agent Server unreachable during launch",
            detail=err_detail,
            status="error",
        )
        raise RuntimeError(err_detail) from exc

    if resp.status_code not in (200, 201):
        with db._conn() as conn:
            conn.execute(
                "UPDATE projects SET status = 'failed', updated_at = ? WHERE id = ?",
                (int(time.time()), project_id),
            )
        err = redact_secrets(resp.text[:500], [api_key or ""])
        db.log_run_event(
            project_id=project_id,
            event_type="orchestration_failed",
            title="Agent Server rejected orchestration launch",
            detail=f"HTTP {resp.status_code}: {err}",
            status="error",
        )
        raise RuntimeError(f"Agent Server failed to start conversation ({resp.status_code}): {err}")

    conv = resp.json()
    conv_id = conv.get("id")
    mapped_status = map_agent_execution_status(conv.get("execution_status")) or "running"
    now = int(time.time())
    with db._conn() as conn:
        conn.execute(
            """
            UPDATE projects
            SET coordinator_conversation_id = ?, status = ?, current_stage = 'Task Execution', updated_at = ?
            WHERE id = ?
            """,
            (conv_id, mapped_status, now, project_id),
        )
        if tasks:
            conn.execute(
                "UPDATE project_tasks SET status = 'in_progress', conversation_id = ?, updated_at = ? WHERE id = ?",
                (conv_id, now, tasks[0]["id"]),
            )
    db.log_run_event(
        project_id=project_id,
        conversation_id=conv_id,
        event_type="orchestration_started",
        title="Autonomous execution dispatched to Agent Server",
        detail=f"Agent={agent_key}, Model={model_id or 'default'}, Policy={policy_payload.get('kind')}",
        payload={"conversation_id": conv_id, "confirmation_policy": policy_payload},
        status=mapped_status,
    )
    db.log_activity(
        event_type="orchestration_started",
        title=f"Started autonomous execution for {project['name']}",
        detail=f"Agent={agent_key}, Model={model_id}, Conversation={conv_id}",
        status=mapped_status,
        project_id=project_id,
        source="orchestrator",
    )
    return {"conversation_id": conv_id, "status": mapped_status, "conversation": conv}


async def control_conversation(
    db: FoundryDB, project_id: str, action: str
) -> dict[str, Any]:
    """Pause, resume, or stop the project's active Agent Server conversation."""
    with db._conn() as conn:
        row = conn.execute(
            "SELECT * FROM projects WHERE id = ?", (project_id,)
        ).fetchone()
        if not row:
            raise KeyError("Project not found")
        project = dict(row)

    conv_id = project.get("coordinator_conversation_id")
    if not conv_id:
        raise RuntimeError("Project has no active execution conversation.")

    base = get_agent_server_url()
    headers = get_agent_server_headers()
    endpoint_map = {
        "pause": f"{base}/api/conversations/{conv_id}/pause",
        "resume": f"{base}/api/conversations/{conv_id}/run",
        "stop": f"{base}/api/conversations/{conv_id}/stop",
    }
    target = endpoint_map.get(action)
    if not target:
        raise ValueError(f"Unsupported control action: {action}")

    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.post(target, headers=headers)
        if resp.status_code == 404 and action == "stop":
            resp = await client.post(
                f"{base}/api/conversations/{conv_id}/pause", headers=headers
            )

    if resp.status_code not in (200, 202, 204):
        raise RuntimeError(f"Agent Server {action} failed ({resp.status_code}): {resp.text[:300]}")

    new_status = {"pause": "paused", "resume": "running", "stop": "cancelled"}[action]
    now = int(time.time())
    with db._conn() as conn:
        conn.execute(
            "UPDATE projects SET status = ?, updated_at = ? WHERE id = ?",
            (new_status, now, project_id),
        )
    db.log_run_event(
        project_id=project_id,
        conversation_id=conv_id,
        event_type=f"orchestration_{action}",
        title=f"Execution {new_status}",
        detail=f"User triggered {action} on conversation {conv_id}",
        status=new_status,
    )
    db.log_activity(
        event_type=f"orchestration_{action}",
        title=f"Execution {new_status} for {project['name']}",
        detail=f"Conversation {conv_id}",
        status=new_status,
        project_id=project_id,
        source="orchestrator",
    )
    return {"status": new_status, "conversation_id": conv_id}


async def fetch_conversation_snapshot(
    conv_id: str, db: FoundryDB | None = None, project_id: str | None = None
) -> dict[str, Any]:
    """Read live conversation state and recent events from Agent Server, persisting important milestones."""
    base = get_agent_server_url()
    headers = get_agent_server_headers()
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            conv_resp = await client.get(f"{base}/api/conversations/{conv_id}", headers=headers)
            if conv_resp.status_code != 200:
                return {"reachable": False, "error": f"HTTP {conv_resp.status_code}", "events": []}
            conv = conv_resp.json()
            events_resp = await client.get(
                f"{base}/api/conversations/{conv_id}/events/search",
                headers=headers,
                params={"limit": 80},
            )
            events: list[dict[str, Any]] = []
            if events_resp.status_code == 200:
                payload = events_resp.json()
                events = payload.get("items", []) if isinstance(payload, dict) else payload
    except httpx.HTTPError as exc:
        return {"reachable": False, "error": str(exc), "events": []}

    raw_exec_status = conv.get("execution_status")
    mapped = map_agent_execution_status(raw_exec_status)

    if db is not None and project_id:
        for ev in events:
            if not isinstance(ev, dict):
                continue
            kind = str(ev.get("kind") or ev.get("event_type") or "Event")
            if kind in ("ActionEvent", "ObservationEvent", "MessageEvent", "ConversationErrorEvent", "PauseEvent", "UserRejectObservation"):
                seq = ev.get("seq")
                title = f"{kind} ({ev.get('source', 'agent')})"
                detail = ""
                if isinstance(ev.get("thought"), list) and ev["thought"]:
                    detail = str(ev["thought"][0].get("text", ""))[:300]
                elif ev.get("action") and isinstance(ev["action"], dict):
                    detail = json.dumps(ev["action"])[:300]
                elif ev.get("error"):
                    detail = str(ev["error"])[:300]
                db.log_run_event(
                    project_id=project_id,
                    conversation_id=conv_id,
                    seq=int(seq) if isinstance(seq, int) else None,
                    event_type=kind,
                    source=str(ev.get("source") or "agent-server"),
                    title=title,
                    detail=detail,
                    payload=ev,
                    status="warning" if kind == "ConversationErrorEvent" else "info",
                )
        if mapped:
            with db._conn() as conn:
                conn.execute(
                    "UPDATE projects SET status = ?, updated_at = ? WHERE id = ? AND status != ? AND status != 'cancelled'",
                    (mapped, int(time.time()), project_id, mapped),
                )

    return {
        "reachable": True,
        "execution_status": raw_exec_status,
        "foundry_status": mapped,
        "conversation": conv,
        "events": events,
    }


def _compute_action_hash(
    *,
    conversation_id: str,
    operation_key: str,
    action_payload: dict[str, Any] | None,
    workspace_dir: str,
) -> str:
    canonical = json.dumps(
        {
            "conversation_id": conversation_id,
            "operation_key": operation_key,
            "action": action_payload or {},
            "workspace_dir": workspace_dir,
        },
        sort_keys=True,
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


async def respond_to_confirmation(
    db: FoundryDB,
    *,
    conversation_id: str,
    accept: bool,
    reason: str = "",
    project_id: str | None = None,
    expected_workspace_dir: str | None = None,
    expected_action_hash: str | None = None,
) -> dict[str, Any]:
    """Approve or reject a pending confirmation request with strict scoping and anti-replay checks."""
    snap = await fetch_conversation_snapshot(conversation_id)
    last_action: dict[str, Any] | None = None
    if snap.get("reachable"):
        for ev in reversed(snap.get("events", [])):
            if isinstance(ev, dict) and ev.get("kind") == "ActionEvent":
                last_action = ev
                break

    inferred_project_id = project_id
    inferred_workspace = expected_workspace_dir or ""
    with db._conn() as conn:
        if inferred_project_id:
            row = conn.execute(
                "SELECT id, workspace_dir, coordinator_conversation_id FROM projects WHERE id = ?",
                (inferred_project_id,),
            ).fetchone()
            if not row:
                raise KeyError("Referenced project not found.")
            if row["coordinator_conversation_id"] and row["coordinator_conversation_id"] != conversation_id:
                raise PermissionError(
                    f"Conversation {conversation_id} does not match project {inferred_project_id}'s active run."
                )
            if expected_workspace_dir and Path(row["workspace_dir"]).resolve() != Path(expected_workspace_dir).resolve():
                raise PermissionError("Workspace scope mismatch for confirmation request.")
            inferred_workspace = row["workspace_dir"]
        else:
            row = conn.execute(
                "SELECT id, workspace_dir FROM projects WHERE coordinator_conversation_id = ?",
                (conversation_id,),
            ).fetchone()
            if row:
                inferred_project_id = row["id"]
                inferred_workspace = row["workspace_dir"]

    operation_key = (
        str(last_action.get("tool_name") or last_action.get("action", {}).get("kind") or "pending_action")
        if last_action
        else "pending_action"
    )
    computed_hash = _compute_action_hash(
        conversation_id=conversation_id,
        operation_key=operation_key,
        action_payload=last_action,
        workspace_dir=inferred_workspace,
    )
    if expected_action_hash and expected_action_hash != computed_hash:
        raise PermissionError("Approval scope mismatch: pending operation parameters changed before confirmation.")

    with db._conn() as conn:
        existing = conn.execute(
            "SELECT id, decision FROM permission_approvals WHERE conversation_id = ? AND action_hash = ?",
            (conversation_id, computed_hash),
        ).fetchone()
        if existing:
            raise ValueError(
                f"Confirmation replay blocked: this exact operation was already decided ({existing['decision']})."
            )

    base = get_agent_server_url()
    headers = get_agent_server_headers()
    decision_reason = reason or ("Approved by user in FOUNDRY" if accept else "Rejected by user in FOUNDRY")
    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.post(
            f"{base}/api/conversations/{conversation_id}/events/respond_to_confirmation",
            headers=headers,
            json={"accept": accept, "reason": decision_reason},
        )
    if resp.status_code not in (200, 202, 204):
        raise RuntimeError(f"Confirmation response failed ({resp.status_code}): {resp.text[:300]}")

    now = int(time.time())
    with db._conn() as conn:
        conn.execute(
            """
            INSERT INTO permission_approvals
            (id, project_id, conversation_id, operation_key, action_hash, workspace_dir, decision, reason, decided_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                uuid.uuid4().hex,
                inferred_project_id,
                conversation_id,
                operation_key,
                computed_hash,
                inferred_workspace,
                "approved" if accept else "rejected",
                decision_reason,
                now,
            ),
        )
    if inferred_project_id:
        db.log_run_event(
            project_id=inferred_project_id,
            conversation_id=conversation_id,
            event_type="permission_decision",
            title=f"Scoped action {'approved' if accept else 'rejected'}: {operation_key}",
            detail=decision_reason,
            payload={"action_hash": computed_hash, "workspace_dir": inferred_workspace},
            status="success" if accept else "warning",
        )
    db.log_activity(
        event_type="permission_decision",
        title=f"Action {'approved' if accept else 'rejected'} ({operation_key})",
        detail=f"Conversation {conversation_id}: {decision_reason}",
        status="success" if accept else "warning",
        project_id=inferred_project_id,
        source="permissions",
    )
    return {
        "accepted": accept,
        "conversation_id": conversation_id,
        "action_hash": computed_hash,
        "operation_key": operation_key,
        "workspace_dir": inferred_workspace,
    }


async def run_workspace_check(
    db: FoundryDB,
    *,
    project_id: str,
    kind: str,
    command: str,
    confirm_high_impact: bool = False,
) -> dict[str, Any]:
    """Execute a real build, test, or lint command inside the project's workspace."""
    with db._conn() as conn:
        row = conn.execute(
            "SELECT * FROM projects WHERE id = ?", (project_id,)
        ).fetchone()
        if not row:
            raise KeyError("Project not found")
        project = dict(row)
        prof_row = conn.execute(
            "SELECT * FROM permission_profiles WHERE id = ?",
            (project["permission_profile_id"],),
        ).fetchone()
        profile = dict(prof_row) if prof_row else None

    workspace = resolve_safe_workspace(project["workspace_dir"])
    if not workspace.exists():
        raise RuntimeError(f"Workspace directory does not exist: {workspace}")
    if not command.strip():
        raise ValueError("Check command must not be empty.")

    perm_check = evaluate_command_permission(
        profile, workspace, command, confirm_high_impact=confirm_high_impact
    )
    smoke = is_smoke_command(command)

    started = time.monotonic()
    proc = await asyncio.create_subprocess_shell(
        command,
        cwd=str(workspace),
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    try:
        stdout_b, stderr_b = await asyncio.wait_for(proc.communicate(), timeout=180.0)
        exit_code = proc.returncode
    except asyncio.TimeoutError:
        proc.kill()
        stdout_b, stderr_b = await proc.communicate()
        exit_code = -1

    duration_ms = int((time.monotonic() - started) * 1000)
    stdout = stdout_b.decode("utf-8", errors="replace")[:20000]
    stderr = stderr_b.decode("utf-8", errors="replace")[:20000]
    status = "passed" if exit_code == 0 else "failed"
    run_id = uuid.uuid4().hex
    now = int(time.time())

    with db._conn() as conn:
        conn.execute(
            """
            INSERT INTO build_runs (id, project_id, kind, command, working_dir, status, exit_code, stdout, stderr, duration_ms, is_smoke_check, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                run_id,
                project_id,
                kind,
                command,
                str(workspace),
                status,
                exit_code,
                stdout,
                stderr,
                duration_ms,
                1 if smoke else 0,
                now,
            ),
        )
        if kind == "build" and not smoke:
            conn.execute("UPDATE projects SET build_command = ?, updated_at = ? WHERE id = ?", (command, now, project_id))
        elif kind == "test" and not smoke:
            conn.execute("UPDATE projects SET test_command = ?, updated_at = ? WHERE id = ?", (command, now, project_id))

    db.log_run_event(
        project_id=project_id,
        event_type=f"{kind}_{status}",
        title=f"{kind.title()} {status}" + (" (smoke check only)" if smoke else ""),
        detail=f"`{command}` in {workspace} exited with {exit_code} in {duration_ms}ms",
        payload={"command": command, "working_dir": str(workspace), "exit_code": exit_code, "duration_ms": duration_ms, "is_smoke_check": smoke, "permission": perm_check},
        status="success" if exit_code == 0 else "error",
        source="checks",
    )
    db.log_activity(
        event_type=f"{kind}_{status}",
        title=f"{kind.title()} {status}: {project['name']}",
        detail=f"`{command}` in {workspace} exited with {exit_code} in {duration_ms}ms",
        status="success" if exit_code == 0 else "error",
        project_id=project_id,
        source="checks",
    )
    return {
        "id": run_id,
        "project_id": project_id,
        "kind": kind,
        "command": command,
        "working_dir": str(workspace),
        "status": status,
        "exit_code": exit_code,
        "stdout": stdout,
        "stderr": stderr,
        "duration_ms": duration_ms,
        "is_smoke_check": smoke,
        "created_at": now,
    }


def get_workspace_git_changes(workspace_dir: str) -> dict[str, Any]:
    """Inspect real git status and diff in the project's workspace."""
    workspace = resolve_safe_workspace(workspace_dir)
    if not workspace.exists():
        return {"is_git_repo": False, "status": "", "diff": "", "files": []}
    if not (workspace / ".git").exists():
        files = [
            str(p.relative_to(workspace))
            for p in workspace.rglob("*")
            if p.is_file() and ".git" not in p.parts and "node_modules" not in p.parts
        ][:200]
        return {
            "is_git_repo": False,
            "status": "Workspace is not initialized as a git repository.",
            "diff": "",
            "files": files,
        }
    status_res = subprocess.run(
        ["git", "status", "--short"],
        cwd=str(workspace),
        capture_output=True,
        text=True,
        timeout=10,
    )
    diff_res = subprocess.run(
        ["git", "diff", "--no-color"],
        cwd=str(workspace),
        capture_output=True,
        text=True,
        timeout=10,
    )
    return {
        "is_git_repo": True,
        "status": status_res.stdout.strip(),
        "diff": diff_res.stdout[:40000],
        "files": [
            line[3:].strip()
            for line in status_res.stdout.splitlines()
            if len(line) > 3
        ],
    }
