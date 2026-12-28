"""FastAPI application for the FOUNDRY Orchestrator sidecar service."""

from __future__ import annotations

import json
import os
import subprocess
import sys
import time
import uuid
from pathlib import Path
from typing import Any

import httpx
from fastapi import FastAPI, HTTPException, Query
from pydantic import BaseModel, Field

from .agents import probe_agents_status
from .db import FoundryDB
from .orchestrator import (
    _compute_action_hash,
    control_conversation,
    fetch_conversation_snapshot,
    get_agent_server_headers,
    get_agent_server_url,
    get_workspace_git_changes,
    respond_to_confirmation,
    run_workspace_check,
    start_project_orchestration,
    sync_provider_to_agent_server,
)
from .providers import (
    delete_provider_verification,
    generate_structured_spec,
    get_provider_catalog,
    validate_model_availability,
    verify_and_store_provider,
)
from .security import resolve_safe_workspace


app = FastAPI(title="FOUNDRY Orchestrator API", version="1.0.0")
db = FoundryDB()


class ProviderTestRequest(BaseModel):
    provider_id: str
    api_key: str | None = None
    base_url: str | None = None
    save: bool = True


class GenerateSpecRequest(BaseModel):
    provider_id: str
    model_id: str
    project_name: str
    idea_prompt: str
    category: str = "Web application"
    tech_stack: list[str] = Field(default_factory=list)
    ui_theme: str = "foundry-obsidian"
    functionality: str = ""


class TaskInput(BaseModel):
    title: str
    description: str = ""
    stage: str = "Task Execution"


class ProjectCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=140)
    description: str = ""
    idea_prompt: str = ""
    category: str = "Web application"
    tech_stack: list[str] = Field(default_factory=list)
    ui_theme: str = "foundry-obsidian"
    functionality: str = ""
    spec: dict[str, Any] = Field(default_factory=dict)
    tasks: list[TaskInput] = Field(default_factory=list)
    reasoning_provider: str = "openai"
    reasoning_model: str = ""
    agent_key: str = "openhands"
    workspace_dir: str = ""
    permission_profile_id: str = "supervised-standard"
    build_command: str = ""
    test_command: str = ""
    status: str | None = None
    start_immediately: bool = False


class ProjectUpdateRequest(BaseModel):
    name: str | None = None
    description: str | None = None
    reasoning_provider: str | None = None
    reasoning_model: str | None = None
    agent_key: str | None = None
    permission_profile_id: str | None = None
    spec: dict[str, Any] | None = None
    build_command: str | None = None
    test_command: str | None = None
    delivery_summary: str | None = None
    status: str | None = None
    current_stage: str | None = None


class TaskPatchRequest(BaseModel):
    status: str | None = None
    title: str | None = None
    description: str | None = None
    stage: str | None = None
    error_message: str | None = None


class OrchestrateStartRequest(BaseModel):
    instruction: str | None = None


class RunCheckRequest(BaseModel):
    kind: str = "test"
    command: str
    confirm_high_impact: bool = False


class WorkspaceValidateRequest(BaseModel):
    workspace_dir: str


class WorkflowCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=140)
    description: str = ""
    category: str = "Custom"
    prompt_template: str = Field(..., min_length=1)
    stages: list[str] = Field(default_factory=list)
    default_agent: str = "openhands"
    default_permission_profile: str = "supervised-standard"


class WorkflowUpdateRequest(BaseModel):
    name: str | None = None
    description: str | None = None
    category: str | None = None
    prompt_template: str | None = None
    stages: list[str] | None = None
    default_agent: str | None = None
    default_permission_profile: str | None = None


class WorkflowRunRequest(BaseModel):
    project_id: str | None = None
    workspace_dir: str | None = None
    provider_id: str = "openai"
    model_id: str = ""
    agent_key: str | None = None


class PermissionProfileUpdateRequest(BaseModel):
    name: str | None = None
    description: str | None = None
    confirmation_mode: str | None = None
    risk_threshold: str | None = None
    security_analyzer: str | None = None
    rules: dict[str, str] | None = None
    high_impact_always_confirm: bool | None = None


class PermissionDecisionRequest(BaseModel):
    conversation_id: str
    accept: bool
    reason: str = ""
    project_id: str | None = None
    expected_workspace_dir: str | None = None
    expected_action_hash: str | None = None


def _row_to_project(row: Any, db_inst: FoundryDB) -> dict[str, Any]:
    item = dict(row)
    item["tech_stack"] = json.loads(item.pop("tech_stack_json", "[]") or "[]")
    item["spec"] = json.loads(item.pop("spec_json", "{}") or "{}")
    with db_inst._conn() as conn:
        tasks = [
            dict(t)
            for t in conn.execute(
                "SELECT * FROM project_tasks WHERE project_id = ? ORDER BY order_index ASC",
                (item["id"],),
            ).fetchall()
        ]
        builds = [
            {**dict(b), "is_smoke_check": bool(b["is_smoke_check"]) if "is_smoke_check" in b.keys() else False}
            for b in conn.execute(
                "SELECT * FROM build_runs WHERE project_id = ? ORDER BY created_at DESC LIMIT 25",
                (item["id"],),
            ).fetchall()
        ]
    item["tasks"] = tasks
    item["build_runs"] = builds
    item["run_events"] = db_inst.list_run_events(item["id"], limit=80)
    return item


@app.get("/foundry-api/health")
async def health() -> dict[str, Any]:
    agent_server_ok = False
    try:
        async with httpx.AsyncClient(timeout=2.0) as client:
            resp = await client.get(f"{get_agent_server_url()}/server_info")
            agent_server_ok = resp.status_code == 200
    except Exception:
        agent_server_ok = False
    return {
        "status": "ok",
        "service": "foundry-orchestrator",
        "db_path": str(db.db_path),
        "agent_server_url": get_agent_server_url(),
        "agent_server_connected": agent_server_ok,
    }


@app.get("/foundry-api/providers/catalog")
async def providers_catalog() -> dict[str, Any]:
    return {"providers": get_provider_catalog(db)}


@app.post("/foundry-api/providers/test")
async def providers_test(body: ProviderTestRequest) -> dict[str, Any]:
    try:
        result = await verify_and_store_provider(
            db,
            provider_id=body.provider_id,
            api_key=body.api_key,
            base_url=body.base_url,
            save=body.save,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    if result["connected"] and body.save:
        sync_res = await sync_provider_to_agent_server(
            db, body.provider_id, result["display_name"]
        )
        result["agent_server_sync"] = sync_res
    return result


@app.delete("/foundry-api/providers/{provider_id}")
async def providers_delete(provider_id: str) -> dict[str, Any]:
    delete_provider_verification(db, provider_id)
    return {"deleted": provider_id}


@app.get("/foundry-api/agents/status")
async def agents_status(verify: str | None = Query(default=None)) -> dict[str, Any]:
    agents = await probe_agents_status(
        get_agent_server_url(), db=db, verify_agent_key=verify
    )
    return {"agents": agents}


@app.post("/foundry-api/agents/{agent_key}/check")
async def check_agent_health(agent_key: str) -> dict[str, Any]:
    agents = await probe_agents_status(
        get_agent_server_url(), db=db, verify_agent_key=agent_key
    )
    match = next((a for a in agents if a["key"] == agent_key), None)
    if not match:
        raise HTTPException(status_code=404, detail=f"Unknown agent adapter: {agent_key}")
    return {"agent": match}


@app.post("/foundry-api/projects/validate-workspace")
async def projects_validate_workspace(body: WorkspaceValidateRequest) -> dict[str, Any]:
    try:
        resolved = resolve_safe_workspace(body.workspace_dir)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {
        "valid": True,
        "resolved_path": str(resolved),
        "exists": resolved.exists(),
        "is_git_repo": (resolved / ".git").exists() if resolved.exists() else False,
    }


@app.get("/foundry-api/providers/validate-model")
async def providers_validate_model(
    provider_id: str = Query(...), model_id: str = Query(default="")
) -> dict[str, Any]:
    return validate_model_availability(db, provider_id, model_id)


@app.post("/foundry-api/projects/generate-spec")
async def projects_generate_spec(body: GenerateSpecRequest) -> dict[str, Any]:
    try:
        return await generate_structured_spec(
            db,
            provider_id=body.provider_id,
            model_id=body.model_id,
            project_name=body.project_name,
            idea_prompt=body.idea_prompt,
            category=body.category,
            tech_stack=body.tech_stack,
            ui_theme=body.ui_theme,
            functionality=body.functionality,
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/foundry-api/projects")
async def list_projects() -> dict[str, Any]:
    with db._conn() as conn:
        rows = conn.execute(
            "SELECT * FROM projects ORDER BY updated_at DESC"
        ).fetchall()
    return {"projects": [_row_to_project(r, db) for r in rows]}


@app.post("/foundry-api/projects")
async def create_project(body: ProjectCreateRequest) -> dict[str, Any]:
    now = int(time.time())
    project_id = uuid.uuid4().hex
    slug = "".join(ch if ch.isalnum() or ch in "-_" else "-" for ch in body.name.lower()).strip("-") or project_id[:8]
    workspace_str = body.workspace_dir.strip()
    if not workspace_str:
        with db._conn() as conn:
            pref = conn.execute(
                "SELECT value_json FROM app_settings WHERE key = 'preferences'"
            ).fetchone()
        root = (
            json.loads(pref["value_json"]).get("default_workspace_root")
            if pref
            else str(Path.home() / "foundry-projects")
        )
        workspace_str = str(Path(root) / slug)

    try:
        resolved_workspace = resolve_safe_workspace(workspace_str)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    initial_status = (
        body.status
        if body.status in ("draft", "ready")
        else ("ready" if body.start_immediately else "draft")
    )

    if body.start_immediately:
        if body.agent_key == "antigravity":
            raise HTTPException(
                status_code=400,
                detail="Google Antigravity Desktop App does not provide a supported autonomous control API.",
            )
        if body.agent_key == "openhands":
            availability = validate_model_availability(db, body.reasoning_provider, body.reasoning_model)
            if not availability["available"]:
                raise HTTPException(
                    status_code=400,
                    detail=availability.get("reason")
                    or "Selected provider/model is not verified for autonomous launch.",
                )

    try:
        resolved_workspace.mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        raise HTTPException(status_code=400, detail=f"Cannot create workspace: {exc}") from exc

    spec_payload = body.spec or {
        "overview": body.description or body.idea_prompt,
        "architecture": "",
        "requirements": [],
        "tasks": [t.model_dump() for t in body.tasks],
        "build_command": body.build_command,
        "test_command": body.test_command,
        "risk_notes": [],
    }
    tasks_to_insert = body.tasks or [
        TaskInput(
            title=str(t.get("title", "Implement core feature")),
            description=str(t.get("description", "")),
            stage=str(t.get("stage", "Task Execution")),
        )
        for t in spec_payload.get("tasks", [])
        if isinstance(t, dict)
    ]

    with db._conn() as conn:
        conn.execute(
            """
            INSERT INTO projects (
                id, name, description, idea_prompt, category, tech_stack_json,
                ui_theme, functionality, spec_json, reasoning_provider, reasoning_model,
                agent_key, workspace_dir, permission_profile_id, status, current_stage,
                build_command, test_command, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                project_id,
                body.name.strip(),
                body.description.strip(),
                body.idea_prompt.strip(),
                body.category,
                json.dumps(body.tech_stack),
                body.ui_theme,
                body.functionality.strip(),
                json.dumps(spec_payload),
                body.reasoning_provider,
                body.reasoning_model,
                body.agent_key,
                str(resolved_workspace),
                body.permission_profile_id,
                initial_status,
                "Specification",
                body.build_command or str(spec_payload.get("build_command", "")),
                body.test_command or str(spec_payload.get("test_command", "")),
                now,
                now,
            ),
        )
        for idx, task in enumerate(tasks_to_insert):
            conn.execute(
                """
                INSERT INTO project_tasks (id, project_id, title, description, stage, status, order_index, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, ?)
                """,
                (uuid.uuid4().hex, project_id, task.title, task.description, task.stage, idx, now, now),
            )

    db.log_activity(
        event_type="project_created",
        title=f"Created project {body.name}",
        detail=f"Category={body.category}, Model={body.reasoning_model}, Agent={body.agent_key}, Workspace={resolved_workspace}",
        status="success",
        project_id=project_id,
        source="projects",
    )

    if body.start_immediately:
        try:
            await start_project_orchestration(db, project_id)
        except Exception as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    with db._conn() as conn:
        row = conn.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
    return {"project": _row_to_project(row, db)}


@app.get("/foundry-api/projects/{project_id}")
async def get_project(project_id: str) -> dict[str, Any]:
    with db._conn() as conn:
        row = conn.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Project not found")
    project = _row_to_project(row, db)
    live = None
    if project.get("coordinator_conversation_id"):
        live = await fetch_conversation_snapshot(
            project["coordinator_conversation_id"], db=db, project_id=project_id
        )
        # Re-read row if live sync updated status or run_events
        with db._conn() as conn:
            fresh = conn.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
        if fresh:
            project = _row_to_project(fresh, db)
    return {"project": project, "live": live}


@app.patch("/foundry-api/projects/{project_id}")
async def update_project(project_id: str, body: ProjectUpdateRequest) -> dict[str, Any]:
    with db._conn() as conn:
        row = conn.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Project not found")
        fields: dict[str, Any] = {"updated_at": int(time.time())}
        for key in (
            "name",
            "description",
            "reasoning_provider",
            "reasoning_model",
            "agent_key",
            "permission_profile_id",
            "build_command",
            "test_command",
            "delivery_summary",
            "status",
            "current_stage",
        ):
            val = getattr(body, key)
            if val is not None:
                fields[key] = val
        if body.spec is not None:
            fields["spec_json"] = json.dumps(body.spec)

        assignments = ", ".join(f"{k} = ?" for k in fields)
        conn.execute(
            f"UPDATE projects SET {assignments} WHERE id = ?",
            (*fields.values(), project_id),
        )
        updated = conn.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
    return {"project": _row_to_project(updated, db)}


@app.delete("/foundry-api/projects/{project_id}")
async def delete_project(project_id: str) -> dict[str, Any]:
    with db._conn() as conn:
        row = conn.execute(
            "SELECT id, name, workspace_dir FROM projects WHERE id = ?", (project_id,)
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Project not found")
        proj = dict(row)
        conn.execute("DELETE FROM projects WHERE id = ?", (project_id,))
    db.log_activity(
        event_type="project_deleted",
        title=f"Deleted project {proj['name']}",
        detail=f"Removed project record (workspace retained at {proj['workspace_dir']})",
        status="info",
        project_id=project_id,
        source="projects",
    )
    return {"deleted": project_id}


@app.patch("/foundry-api/projects/{project_id}/tasks/{task_id}")
async def update_task(project_id: str, task_id: str, body: TaskPatchRequest) -> dict[str, Any]:
    with db._conn() as conn:
        row = conn.execute(
            "SELECT * FROM project_tasks WHERE id = ? AND project_id = ?",
            (task_id, project_id),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Task not found")
        fields: dict[str, Any] = {"updated_at": int(time.time())}
        for key in ("status", "title", "description", "stage", "error_message"):
            val = getattr(body, key)
            if val is not None:
                fields[key] = val
        assignments = ", ".join(f"{k} = ?" for k in fields)
        conn.execute(
            f"UPDATE project_tasks SET {assignments} WHERE id = ?",
            (*fields.values(), task_id),
        )
        updated = conn.execute("SELECT * FROM project_tasks WHERE id = ?", (task_id,)).fetchone()
    return {"task": dict(updated)}


@app.post("/foundry-api/projects/{project_id}/orchestrate/start")
async def orchestrate_start(project_id: str, body: OrchestrateStartRequest | None = None) -> dict[str, Any]:
    try:
        return await start_project_orchestration(
            db, project_id, body.instruction if body else None
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except (RuntimeError, ValueError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/foundry-api/projects/{project_id}/orchestrate/{action}")
async def orchestrate_control(project_id: str, action: str) -> dict[str, Any]:
    if action == "retry":
        try:
            return await start_project_orchestration(
                db,
                project_id,
                "Resume the project, diagnose any remaining build or test failures, fix them, and verify completion.",
            )
        except Exception as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
    try:
        return await control_conversation(db, project_id, action)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except (RuntimeError, ValueError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/foundry-api/projects/{project_id}/run-check")
async def project_run_check(project_id: str, body: RunCheckRequest) -> dict[str, Any]:
    try:
        return await run_workspace_check(
            db,
            project_id=project_id,
            kind=body.kind,
            command=body.command,
            confirm_high_impact=body.confirm_high_impact,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except (RuntimeError, ValueError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/foundry-api/projects/{project_id}/events")
async def project_run_events(
    project_id: str, limit: int = Query(default=100, ge=1, le=500)
) -> dict[str, Any]:
    with db._conn() as conn:
        row = conn.execute("SELECT id, coordinator_conversation_id FROM projects WHERE id = ?", (project_id,)).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Project not found")
    if row["coordinator_conversation_id"]:
        await fetch_conversation_snapshot(row["coordinator_conversation_id"], db=db, project_id=project_id)
    return {"events": db.list_run_events(project_id, limit=limit)}


@app.get("/foundry-api/projects/{project_id}/git-changes")
async def project_git_changes(project_id: str) -> dict[str, Any]:
    with db._conn() as conn:
        row = conn.execute(
            "SELECT workspace_dir FROM projects WHERE id = ?", (project_id,)
        ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Project not found")
    return get_workspace_git_changes(row["workspace_dir"])


@app.post("/foundry-api/projects/{project_id}/open-workspace")
async def project_open_workspace(project_id: str) -> dict[str, Any]:
    with db._conn() as conn:
        row = conn.execute(
            "SELECT workspace_dir FROM projects WHERE id = ?", (project_id,)
        ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Project not found")
    workspace = resolve_safe_workspace(row["workspace_dir"])
    workspace.mkdir(parents=True, exist_ok=True)
    if sys.platform == "win32":
        subprocess.Popen(["explorer", str(workspace)])
    return {"opened": str(workspace)}


@app.get("/foundry-api/projects/{project_id}/report")
async def project_report(project_id: str) -> dict[str, Any]:
    with db._conn() as conn:
        row = conn.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Project not found")
    project = _row_to_project(row, db)
    git_changes = get_workspace_git_changes(project["workspace_dir"])
    live = (
        await fetch_conversation_snapshot(project["coordinator_conversation_id"])
        if project.get("coordinator_conversation_id")
        else None
    )
    return {
        "project_id": project_id,
        "name": project["name"],
        "status": project["status"],
        "workspace_dir": project["workspace_dir"],
        "task_summary": {
            "total": len(project["tasks"]),
            "completed": sum(1 for t in project["tasks"] if t["status"] == "completed"),
            "in_progress": sum(1 for t in project["tasks"] if t["status"] == "in_progress"),
            "failed": sum(1 for t in project["tasks"] if t["status"] == "failed"),
            "pending": sum(1 for t in project["tasks"] if t["status"] == "pending"),
        },
        "latest_build": next((b for b in project["build_runs"] if b["kind"] == "build" and not b.get("is_smoke_check")), None),
        "latest_test": next((b for b in project["build_runs"] if b["kind"] == "test" and not b.get("is_smoke_check")), None),
        "latest_smoke_check": next((b for b in project["build_runs"] if b.get("is_smoke_check")), None),
        "changed_files": git_changes.get("files", []),
        "live_execution_status": live.get("execution_status") if live else None,
        "delivery_summary": project["delivery_summary"],
    }


@app.get("/foundry-api/workflows")
async def list_workflows() -> dict[str, Any]:
    with db._conn() as conn:
        rows = conn.execute(
            "SELECT * FROM workflows ORDER BY is_builtin DESC, updated_at DESC"
        ).fetchall()
    items = []
    for r in rows:
        item = dict(r)
        item["stages"] = json.loads(item.pop("stages_json", "[]") or "[]")
        item["is_builtin"] = bool(item["is_builtin"])
        items.append(item)
    return {"workflows": items}


@app.post("/foundry-api/workflows")
async def create_workflow(body: WorkflowCreateRequest) -> dict[str, Any]:
    now = int(time.time())
    wf_id = f"wf-{uuid.uuid4().hex[:10]}"
    with db._conn() as conn:
        conn.execute(
            """
            INSERT INTO workflows (id, name, description, category, prompt_template, stages_json, default_agent, default_permission_profile, is_builtin, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
            """,
            (
                wf_id,
                body.name,
                body.description,
                body.category,
                body.prompt_template,
                json.dumps(body.stages),
                body.default_agent,
                body.default_permission_profile,
                now,
                now,
            ),
        )
        row = conn.execute("SELECT * FROM workflows WHERE id = ?", (wf_id,)).fetchone()
    item = dict(row)
    item["stages"] = json.loads(item.pop("stages_json", "[]"))
    item["is_builtin"] = bool(item["is_builtin"])
    db.log_activity(
        event_type="workflow_created",
        title=f"Saved workflow '{body.name}'",
        status="success",
        source="workflows",
    )
    return {"workflow": item}


@app.patch("/foundry-api/workflows/{workflow_id}")
@app.put("/foundry-api/workflows/{workflow_id}")
async def update_workflow(workflow_id: str, body: WorkflowUpdateRequest) -> dict[str, Any]:
    now = int(time.time())
    with db._conn() as conn:
        row = conn.execute(
            "SELECT * FROM workflows WHERE id = ?", (workflow_id,)
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Workflow not found")
        fields: dict[str, Any] = {"updated_at": now}
        for key in (
            "name",
            "description",
            "category",
            "prompt_template",
            "default_agent",
            "default_permission_profile",
        ):
            val = getattr(body, key)
            if val is not None:
                fields[key] = val
        if body.stages is not None:
            fields["stages_json"] = json.dumps(body.stages)
        assignments = ", ".join(f"{k} = ?" for k in fields)
        conn.execute(
            f"UPDATE workflows SET {assignments} WHERE id = ?",
            (*fields.values(), workflow_id),
        )
        updated = conn.execute("SELECT * FROM workflows WHERE id = ?", (workflow_id,)).fetchone()
    item = dict(updated)
    item["stages"] = json.loads(item.pop("stages_json", "[]") or "[]")
    item["is_builtin"] = bool(item["is_builtin"])
    db.log_activity(
        event_type="workflow_updated",
        title=f"Updated workflow '{item['name']}'",
        status="info",
        source="workflows",
    )
    return {"workflow": item}


@app.delete("/foundry-api/workflows/{workflow_id}")
async def delete_workflow(workflow_id: str) -> dict[str, Any]:
    with db._conn() as conn:
        row = conn.execute(
            "SELECT is_builtin FROM workflows WHERE id = ?", (workflow_id,)
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Workflow not found")
        if row["is_builtin"]:
            raise HTTPException(status_code=400, detail="Built-in workflows cannot be deleted")
        conn.execute("DELETE FROM workflows WHERE id = ?", (workflow_id,))
    return {"deleted": workflow_id}


@app.post("/foundry-api/workflows/{workflow_id}/run")
async def run_workflow(workflow_id: str, body: WorkflowRunRequest) -> dict[str, Any]:
    with db._conn() as conn:
        wf_row = conn.execute("SELECT * FROM workflows WHERE id = ?", (workflow_id,)).fetchone()
    if not wf_row:
        raise HTTPException(status_code=404, detail="Workflow not found")
    wf = dict(wf_row)

    if body.project_id:
        try:
            return await start_project_orchestration(
                db,
                body.project_id,
                f"Execute workflow '{wf['name']}':\n{wf['prompt_template']}",
            )
        except Exception as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    if not body.workspace_dir:
        raise HTTPException(
            status_code=400,
            detail="Select an existing project or specify a workspace directory to run this workflow.",
        )

    created = await create_project(
        ProjectCreateRequest(
            name=f"{wf['name']} Run",
            description=wf["description"],
            idea_prompt=wf["prompt_template"],
            category="Automation",
            reasoning_provider=body.provider_id,
            reasoning_model=body.model_id,
            agent_key=body.agent_key or wf["default_agent"],
            workspace_dir=body.workspace_dir,
            permission_profile_id=wf["default_permission_profile"],
            tasks=[
                TaskInput(title=stage, stage=stage)
                for stage in json.loads(wf["stages_json"] or "[]")
            ],
            start_immediately=True,
        )
    )
    return created


@app.get("/foundry-api/permissions/profiles")
async def list_permission_profiles() -> dict[str, Any]:
    with db._conn() as conn:
        rows = conn.execute(
            """
            SELECT * FROM permission_profiles
            ORDER BY CASE id
                WHEN 'supervised-standard' THEN 0
                WHEN 'balanced-autonomous' THEN 1
                WHEN 'strict-review' THEN 2
                ELSE 3
            END, is_builtin DESC, name ASC
            """
        ).fetchall()
        pref_row = conn.execute(
            "SELECT value_json FROM app_settings WHERE key = 'preferences'"
        ).fetchone()
    default_profile_id = "supervised-standard"
    if pref_row:
        try:
            default_profile_id = (
                json.loads(pref_row["value_json"]).get("default_permission_profile")
                or "supervised-standard"
            )
        except json.JSONDecodeError:
            pass
    profiles = []
    for r in rows:
        item = dict(r)
        item["rules"] = json.loads(item.pop("rules_json", "{}") or "{}")
        item["high_impact_always_confirm"] = bool(item["high_impact_always_confirm"])
        item["is_builtin"] = bool(item["is_builtin"])
        item["is_default"] = item["id"] == default_profile_id
        profiles.append(item)
    return {"profiles": profiles, "default_profile_id": default_profile_id}


@app.put("/foundry-api/permissions/profiles/{profile_id}")
async def update_permission_profile(
    profile_id: str, body: PermissionProfileUpdateRequest
) -> dict[str, Any]:
    with db._conn() as conn:
        row = conn.execute(
            "SELECT * FROM permission_profiles WHERE id = ?", (profile_id,)
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Permission profile not found")
        fields: dict[str, Any] = {"updated_at": int(time.time())}
        # Respect immutable safety floor: never disable high-impact confirmations.
        if body.confirmation_mode is not None:
            fields["confirmation_mode"] = (
                "ConfirmRisky" if body.confirmation_mode == "NeverConfirm" else body.confirmation_mode
            )
        if body.high_impact_always_confirm is not None:
            fields["high_impact_always_confirm"] = 1
        for key in ("name", "description", "risk_threshold", "security_analyzer"):
            val = getattr(body, key)
            if val is not None:
                fields[key] = val
        if body.rules is not None:
            fields["rules_json"] = json.dumps(body.rules)
        fields["high_impact_always_confirm"] = 1
        assignments = ", ".join(f"{k} = ?" for k in fields)
        conn.execute(
            f"UPDATE permission_profiles SET {assignments} WHERE id = ?",
            (*fields.values(), profile_id),
        )
        updated = conn.execute(
            "SELECT * FROM permission_profiles WHERE id = ?", (profile_id,)
        ).fetchone()
    item = dict(updated)
    item["rules"] = json.loads(item.pop("rules_json", "{}"))
    item["high_impact_always_confirm"] = bool(item["high_impact_always_confirm"])
    item["is_builtin"] = bool(item["is_builtin"])
    db.log_activity(
        event_type="permission_profile_updated",
        title=f"Updated permission profile '{item['name']}'",
        status="info",
        source="permissions",
    )
    return {"profile": item}


@app.get("/foundry-api/permissions/pending")
async def list_pending_confirmations() -> dict[str, Any]:
    """Query Agent Server for conversations currently waiting for user confirmation."""
    base = get_agent_server_url()
    headers = get_agent_server_headers()
    pending: list[dict[str, Any]] = []
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.get(
                f"{base}/api/conversations/search",
                headers=headers,
                params={"status": "WAITING_FOR_CONFIRMATION", "limit": 25},
            )
            if resp.status_code == 200:
                items = resp.json().get("items", [])
                for conv in items:
                    cid = conv.get("id")
                    snap = await fetch_conversation_snapshot(cid)
                    events = snap.get("events", [])
                    last_action = next(
                        (e for e in reversed(events) if e.get("kind") == "ActionEvent"),
                        None,
                    )
                    proj_id = (conv.get("tags") or {}).get("foundry_project_id")
                    ws_dir = ""
                    if proj_id:
                        with db._conn() as conn:
                            prow = conn.execute(
                                "SELECT workspace_dir FROM projects WHERE id = ?",
                                (proj_id,),
                            ).fetchone()
                            if prow:
                                ws_dir = prow["workspace_dir"]
                    op_key = (
                        str(last_action.get("tool_name") or last_action.get("action", {}).get("kind") or "pending_action")
                        if isinstance(last_action, dict)
                        else "pending_action"
                    )
                    action_hash = _compute_action_hash(
                        conversation_id=cid,
                        operation_key=op_key,
                        action_payload=last_action if isinstance(last_action, dict) else None,
                        workspace_dir=ws_dir,
                    )
                    pending.append(
                        {
                            "conversation_id": cid,
                            "title": conv.get("title") or cid,
                            "execution_status": conv.get("execution_status"),
                            "tags": conv.get("tags", {}),
                            "workspace_dir": ws_dir,
                            "operation_key": op_key,
                            "action_hash": action_hash,
                            "last_action": last_action,
                        }
                    )
    except Exception:
        pending = []
    return {"pending": pending}


@app.post("/foundry-api/permissions/respond")
async def respond_permission(body: PermissionDecisionRequest) -> dict[str, Any]:
    try:
        return await respond_to_confirmation(
            db,
            conversation_id=body.conversation_id,
            accept=body.accept,
            reason=body.reason,
            project_id=body.project_id,
            expected_workspace_dir=body.expected_workspace_dir,
            expected_action_hash=body.expected_action_hash,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/foundry-api/permissions/emergency-stop")
async def emergency_stop() -> dict[str, Any]:
    """Pause/stop all running conversations on Agent Server and mark running projects cancelled."""
    base = get_agent_server_url()
    headers = get_agent_server_headers()
    stopped_ids: list[str] = []
    failed_stops: list[dict[str, Any]] = []
    agent_server_reachable = True
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(
                f"{base}/api/conversations/search",
                headers=headers,
                params={"limit": 50},
            )
            if resp.status_code != 200:
                agent_server_reachable = False
                failed_stops.append({"conversation_id": "*", "error": f"Search returned HTTP {resp.status_code}"})
            else:
                for conv in resp.json().get("items", []):
                    if conv.get("execution_status") in ("RUNNING", "WAITING_FOR_CONFIRMATION", "QUEUED"):
                        cid = conv["id"]
                        stop_resp = await client.post(
                            f"{base}/api/conversations/{cid}/pause", headers=headers
                        )
                        if stop_resp.status_code in (200, 202, 204):
                            stopped_ids.append(cid)
                        else:
                            failed_stops.append({"conversation_id": cid, "error": f"HTTP {stop_resp.status_code}"})
    except Exception as exc:
        agent_server_reachable = False
        failed_stops.append({"conversation_id": "*", "error": str(exc)})

    now = int(time.time())
    affected_projects: list[str] = []
    with db._conn() as conn:
        active_rows = conn.execute(
            "SELECT id, coordinator_conversation_id FROM projects WHERE status IN ('queued', 'running', 'waiting_for_approval', 'paused')"
        ).fetchall()
        affected_projects = [r["id"] for r in active_rows]
        conn.execute(
            "UPDATE projects SET status = 'cancelled', updated_at = ? WHERE status IN ('queued', 'running', 'waiting_for_approval', 'paused')",
            (now,),
        )
    for pid in affected_projects:
        db.log_run_event(
            project_id=pid,
            event_type="emergency_stop",
            title="Execution halted via Emergency Stop",
            detail=f"Halted {len(stopped_ids)} Agent Server conversation(s).",
            status="warning",
            source="permissions",
        )
    db.log_activity(
        event_type="emergency_stop",
        title="Emergency Stop Triggered",
        detail=(
            f"Halted {len(stopped_ids)} active execution(s), updated {len(affected_projects)} project(s)."
            + (f" Warnings: {len(failed_stops)} error(s)." if failed_stops else "")
        ),
        status="warning" if (not failed_stops and agent_server_reachable) else "error",
        source="permissions",
    )
    return {
        "stopped_conversations": stopped_ids,
        "failed_stops": failed_stops,
        "affected_projects": affected_projects,
        "agent_server_reachable": agent_server_reachable,
    }


@app.get("/foundry-api/activity")
async def list_activity(
    project_id: str | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
) -> dict[str, Any]:
    with db._conn() as conn:
        if project_id:
            rows = conn.execute(
                """
                SELECT a.*, CASE WHEN p.id IS NOT NULL THEN 1 ELSE 0 END AS project_exists
                FROM activity_events a
                LEFT JOIN projects p ON p.id = a.project_id
                WHERE a.project_id = ?
                ORDER BY a.created_at DESC LIMIT ?
                """,
                (project_id, limit),
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT a.*, CASE WHEN p.id IS NOT NULL THEN 1 ELSE 0 END AS project_exists
                FROM activity_events a
                LEFT JOIN projects p ON p.id = a.project_id
                ORDER BY a.created_at DESC LIMIT ?
                """,
                (limit,),
            ).fetchall()
    events = []
    for r in rows:
        item = dict(r)
        item["project_exists"] = bool(item.get("project_exists")) if item.get("project_id") else False
        events.append(item)
    return {"events": events}


@app.get("/foundry-api/conversations/summary")
async def conversations_summary() -> dict[str, Any]:
    """Read live OpenHands Agent Server conversation counts for unified dashboard telemetry."""
    base = get_agent_server_url()
    headers = get_agent_server_headers()
    try:
        async with httpx.AsyncClient(timeout=4.0) as client:
            resp = await client.get(
                f"{base}/api/conversations/search",
                headers=headers,
                params={"limit": 25, "sort_order": "UPDATED_AT_DESC"},
            )
            if resp.status_code != 200:
                return {
                    "reachable": False,
                    "total": 0,
                    "running": 0,
                    "waiting": 0,
                    "recent": [],
                    "error": f"HTTP {resp.status_code}",
                }
            items = resp.json().get("items", []) if isinstance(resp.json(), dict) else []
            return {
                "reachable": True,
                "total": len(items),
                "running": sum(1 for c in items if c.get("execution_status") == "RUNNING"),
                "waiting": sum(
                    1 for c in items if c.get("execution_status") == "WAITING_FOR_CONFIRMATION"
                ),
                "recent": [
                    {
                        "id": c.get("id"),
                        "title": c.get("title") or c.get("id"),
                        "execution_status": c.get("execution_status"),
                        "tags": c.get("tags") or {},
                    }
                    for c in items[:6]
                ],
                "error": None,
            }
    except Exception as exc:
        return {
            "reachable": False,
            "total": 0,
            "running": 0,
            "waiting": 0,
            "recent": [],
            "error": str(exc),
        }


@app.get("/foundry-api/settings")
async def get_foundry_settings() -> dict[str, Any]:
    with db._conn() as conn:
        row = conn.execute(
            "SELECT value_json FROM app_settings WHERE key = 'preferences'"
        ).fetchone()
    prefs = json.loads(row["value_json"]) if row else {}
    return {
        "preferences": prefs,
        "agent_server_url": get_agent_server_url(),
    }


@app.patch("/foundry-api/settings")
async def update_foundry_settings(body: dict[str, Any]) -> dict[str, Any]:
    if "default_workspace_root" in body and body["default_workspace_root"] is not None:
        try:
            body["default_workspace_root"] = str(
                resolve_safe_workspace(str(body["default_workspace_root"]))
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
    if "default_permission_profile" in body and body["default_permission_profile"]:
        with db._conn() as conn:
            prof = conn.execute(
                "SELECT id FROM permission_profiles WHERE id = ?",
                (str(body["default_permission_profile"]),),
            ).fetchone()
            if not prof:
                raise HTTPException(
                    status_code=400,
                    detail=f"Unknown permission profile '{body['default_permission_profile']}'.",
                )
    now = int(time.time())
    with db._conn() as conn:
        row = conn.execute(
            "SELECT value_json FROM app_settings WHERE key = 'preferences'"
        ).fetchone()
        current = json.loads(row["value_json"]) if row else {}
        current.update(body)
        conn.execute(
            """
            INSERT INTO app_settings (key, value_json, updated_at)
            VALUES ('preferences', ?, ?)
            ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at
            """,
            (json.dumps(current), now),
        )
    return {"preferences": current}
