"""SQLite persistence layer for FOUNDRY projects, workflows, permissions, and telemetry."""

from __future__ import annotations

import json
import os
import sqlite3
import threading
import time
import uuid
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator


DEFAULT_DB_PATH = Path.home() / ".foundry" / "foundry.db"

BUILTIN_PERMISSION_PROFILES = [
    {
        "id": "supervised-standard",
        "name": "Supervised Standard",
        "description": "Routine file edits and reads proceed automatically; risky shell, git, network, and external actions require explicit approval.",
        "confirmation_mode": "ConfirmRisky",
        "risk_threshold": "HIGH",
        "security_analyzer": "llm",
        "rules": {
            "workspace_read": "allow",
            "workspace_write": "allow",
            "terminal_exec": "ask_risky",
            "dependency_install": "ask_risky",
            "local_server": "ask_risky",
            "network_access": "ask_risky",
            "external_integrations": "ask",
            "git_operations": "ask_risky",
            "deploy_publish": "ask",
        },
        "high_impact_always_confirm": True,
        "is_builtin": True,
    },
    {
        "id": "strict-review",
        "name": "Strict Review Gate",
        "description": "Every agent action—including file writes, terminal commands, and package installs—pauses for user confirmation before execution.",
        "confirmation_mode": "AlwaysConfirm",
        "risk_threshold": "LOW",
        "security_analyzer": "llm",
        "rules": {
            "workspace_read": "allow",
            "workspace_write": "ask",
            "terminal_exec": "ask",
            "dependency_install": "ask",
            "local_server": "ask",
            "network_access": "ask",
            "external_integrations": "ask",
            "git_operations": "ask",
            "deploy_publish": "ask",
        },
        "high_impact_always_confirm": True,
        "is_builtin": True,
    },
    {
        "id": "balanced-autonomous",
        "name": "Balanced Autonomous",
        "description": "Reversible workspace edits, builds, and local tests run autonomously; high-impact deletes, credential access, deploys, and destructive git still confirm.",
        "confirmation_mode": "ConfirmRisky",
        "risk_threshold": "HIGH",
        "security_analyzer": "llm",
        "rules": {
            "workspace_read": "allow",
            "workspace_write": "allow",
            "terminal_exec": "allow",
            "dependency_install": "allow",
            "local_server": "allow",
            "network_access": "ask_risky",
            "external_integrations": "ask",
            "git_operations": "ask_risky",
            "deploy_publish": "ask",
        },
        "high_impact_always_confirm": True,
        "is_builtin": True,
    },
]

BUILTIN_WORKFLOWS = [
    {
        "id": "wf-build-new-app",
        "name": "Build a New Application",
        "description": "End-to-end 12-stage orchestration from architecture specification through implementation, dependency install, build, tests, and delivery summary.",
        "category": "Greenfield",
        "prompt_template": "Design and build the application according to the approved project specification. Install dependencies, verify the build, write and run automated tests, fix any failures, and produce a final verification summary.",
        "stages": ["Specification", "Architecture", "Task Generation", "Implementation", "Dependency Install", "Build", "Testing", "Verification"],
        "default_agent": "openhands",
        "default_permission_profile": "supervised-standard",
    },
    {
        "id": "wf-fix-existing-app",
        "name": "Fix an Existing Application",
        "description": "Reproduce reported defects, inspect failing logs and tests, implement targeted fixes, and validate regression suites.",
        "category": "Diagnostics",
        "prompt_template": "Inspect the codebase, reproduce existing build or runtime failures, diagnose root causes, apply clean fixes, and verify all tests pass.",
        "stages": ["Inspect Codebase", "Reproduce Failure", "Diagnose Root Cause", "Apply Fix", "Regression Test"],
        "default_agent": "openhands",
        "default_permission_profile": "supervised-standard",
    },
    {
        "id": "wf-refactor-codebase",
        "name": "Refactor a Codebase",
        "description": "Improve modularity, extract shared abstractions, eliminate dead code, and prove behavior parity via tests.",
        "category": "Architecture",
        "prompt_template": "Audit the target modules for duplication and structural debt, plan safe incremental refactors, preserve public APIs, and run the full test suite after changes.",
        "stages": ["Audit Structure", "Refactor Plan", "Modularize", "Verify Parity"],
        "default_agent": "openhands",
        "default_permission_profile": "supervised-standard",
    },
    {
        "id": "wf-add-feature",
        "name": "Add a Feature",
        "description": "Implement a scoped capability cleanly inside an existing architecture with full tests and documentation.",
        "category": "Feature",
        "prompt_template": "Explore existing conventions, design the new feature cleanly, implement backend and frontend layers, add unit/integration tests, and verify build.",
        "stages": ["Explore Conventions", "Design Interface", "Implement", "Test & Verify"],
        "default_agent": "openhands",
        "default_permission_profile": "supervised-standard",
    },
    {
        "id": "wf-security-review",
        "name": "Run a Security Review",
        "description": "Audit authentication, secret handling, input validation, path boundaries, and dependency vulnerabilities.",
        "category": "Security",
        "prompt_template": "Perform a thorough security audit of the repository: check credential handling, injection vectors, path traversal, auth boundaries, and dependency advisories. Report findings with severity and remediation.",
        "stages": ["Threat Surface Map", "Static & Secret Audit", "Dependency Check", "Security Report"],
        "default_agent": "openhands",
        "default_permission_profile": "strict-review",
    },
    {
        "id": "wf-generate-tests",
        "name": "Generate Tests",
        "description": "Expand unit, integration, and edge-case test coverage and run the suite to prove green execution.",
        "category": "Quality",
        "prompt_template": "Analyze untested code paths and edge cases, write clean isolated tests matching existing runner conventions, and execute the suite to confirm all pass.",
        "stages": ["Coverage Gap Analysis", "Write Tests", "Execute Suite", "Stabilize"],
        "default_agent": "openhands",
        "default_permission_profile": "supervised-standard",
    },
    {
        "id": "wf-review-code",
        "name": "Review Code",
        "description": "Perform a principal-engineer diff and architecture review checking correctness, edge cases, and maintainability.",
        "category": "Quality",
        "prompt_template": "Inspect recent changes and core modules for correctness bugs, race conditions, error handling gaps, and architectural drift. Produce an actionable review.",
        "stages": ["Inspect Diff", "Correctness & Edge Cases", "Review Summary"],
        "default_agent": "openhands",
        "default_permission_profile": "strict-review",
    },
    {
        "id": "wf-update-dependencies",
        "name": "Update Dependencies",
        "description": "Check outdated or vulnerable packages, upgrade safely, resolve breaking changes, and verify build and tests.",
        "category": "Maintenance",
        "prompt_template": "Audit outdated dependencies and security advisories, update packages incrementally, adapt to any breaking API changes, and confirm build + tests pass.",
        "stages": ["Audit Outdated", "Upgrade Packages", "Fix Breaking Changes", "Verify Build & Tests"],
        "default_agent": "openhands",
        "default_permission_profile": "supervised-standard",
    },
]


class FoundryDB:
    """Thread-safe SQLite store for FOUNDRY state."""

    def __init__(self, db_path: Path | None = None) -> None:
        self.db_path = db_path or Path(os.getenv("FOUNDRY_DB_PATH", str(DEFAULT_DB_PATH)))
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._init_schema()
        self._seed_defaults()

    @contextmanager
    def _conn(self) -> Iterator[sqlite3.Connection]:
        with self._lock:
            conn = sqlite3.connect(str(self.db_path), check_same_thread=False)
            conn.row_factory = sqlite3.Row
            conn.execute("PRAGMA journal_mode=WAL")
            conn.execute("PRAGMA foreign_keys=ON")
            try:
                yield conn
                conn.commit()
            finally:
                conn.close()

    def _init_schema(self) -> None:
        with self._conn() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS projects (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    description TEXT NOT NULL DEFAULT '',
                    idea_prompt TEXT NOT NULL DEFAULT '',
                    category TEXT NOT NULL DEFAULT 'Web application',
                    tech_stack_json TEXT NOT NULL DEFAULT '[]',
                    ui_theme TEXT NOT NULL DEFAULT 'foundry-obsidian',
                    functionality TEXT NOT NULL DEFAULT '',
                    spec_json TEXT NOT NULL DEFAULT '{}',
                    reasoning_provider TEXT NOT NULL DEFAULT 'openai',
                    reasoning_model TEXT NOT NULL DEFAULT '',
                    agent_key TEXT NOT NULL DEFAULT 'openhands',
                    workspace_dir TEXT NOT NULL DEFAULT '',
                    permission_profile_id TEXT NOT NULL DEFAULT 'supervised-standard',
                    openhands_project_id TEXT,
                    coordinator_conversation_id TEXT,
                    status TEXT NOT NULL DEFAULT 'draft',
                    current_stage TEXT NOT NULL DEFAULT 'Specification',
                    build_command TEXT NOT NULL DEFAULT '',
                    test_command TEXT NOT NULL DEFAULT '',
                    delivery_summary TEXT NOT NULL DEFAULT '',
                    created_at INTEGER NOT NULL,
                    updated_at INTEGER NOT NULL
                );

                CREATE TABLE IF NOT EXISTS project_tasks (
                    id TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                    title TEXT NOT NULL,
                    description TEXT NOT NULL DEFAULT '',
                    stage TEXT NOT NULL DEFAULT 'Task Execution',
                    status TEXT NOT NULL DEFAULT 'pending',
                    order_index INTEGER NOT NULL DEFAULT 0,
                    conversation_id TEXT,
                    error_message TEXT,
                    created_at INTEGER NOT NULL,
                    updated_at INTEGER NOT NULL
                );

                CREATE TABLE IF NOT EXISTS build_runs (
                    id TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                    kind TEXT NOT NULL,
                    command TEXT NOT NULL,
                    working_dir TEXT NOT NULL DEFAULT '',
                    status TEXT NOT NULL,
                    exit_code INTEGER,
                    stdout TEXT NOT NULL DEFAULT '',
                    stderr TEXT NOT NULL DEFAULT '',
                    duration_ms INTEGER NOT NULL DEFAULT 0,
                    is_smoke_check INTEGER NOT NULL DEFAULT 0,
                    created_at INTEGER NOT NULL
                );

                CREATE TABLE IF NOT EXISTS run_events (
                    id TEXT PRIMARY KEY,
                    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                    conversation_id TEXT,
                    seq INTEGER,
                    event_type TEXT NOT NULL,
                    source TEXT NOT NULL DEFAULT 'orchestrator',
                    title TEXT NOT NULL DEFAULT '',
                    detail TEXT NOT NULL DEFAULT '',
                    payload_json TEXT NOT NULL DEFAULT '{}',
                    status TEXT NOT NULL DEFAULT 'info',
                    created_at INTEGER NOT NULL
                );

                CREATE UNIQUE INDEX IF NOT EXISTS idx_run_events_conv_seq
                ON run_events (conversation_id, seq)
                WHERE conversation_id IS NOT NULL AND seq IS NOT NULL;

                CREATE TABLE IF NOT EXISTS permission_approvals (
                    id TEXT PRIMARY KEY,
                    project_id TEXT,
                    conversation_id TEXT NOT NULL,
                    operation_key TEXT NOT NULL,
                    action_hash TEXT NOT NULL,
                    workspace_dir TEXT NOT NULL DEFAULT '',
                    decision TEXT NOT NULL,
                    reason TEXT NOT NULL DEFAULT '',
                    decided_at INTEGER NOT NULL,
                    UNIQUE (conversation_id, action_hash)
                );

                CREATE TABLE IF NOT EXISTS provider_verifications (
                    provider_id TEXT PRIMARY KEY,
                    display_name TEXT NOT NULL,
                    base_url TEXT,
                    key_fingerprint TEXT NOT NULL,
                    key_encrypted TEXT NOT NULL,
                    verified_models_json TEXT NOT NULL DEFAULT '[]',
                    status TEXT NOT NULL DEFAULT 'unverified',
                    last_error TEXT,
                    verified_at INTEGER,
                    updated_at INTEGER NOT NULL
                );

                CREATE TABLE IF NOT EXISTS workflows (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    description TEXT NOT NULL DEFAULT '',
                    category TEXT NOT NULL DEFAULT 'Custom',
                    prompt_template TEXT NOT NULL DEFAULT '',
                    stages_json TEXT NOT NULL DEFAULT '[]',
                    default_agent TEXT NOT NULL DEFAULT 'openhands',
                    default_permission_profile TEXT NOT NULL DEFAULT 'supervised-standard',
                    is_builtin INTEGER NOT NULL DEFAULT 0,
                    created_at INTEGER NOT NULL,
                    updated_at INTEGER NOT NULL
                );

                CREATE TABLE IF NOT EXISTS permission_profiles (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    description TEXT NOT NULL DEFAULT '',
                    confirmation_mode TEXT NOT NULL DEFAULT 'ConfirmRisky',
                    risk_threshold TEXT NOT NULL DEFAULT 'HIGH',
                    security_analyzer TEXT NOT NULL DEFAULT 'llm',
                    rules_json TEXT NOT NULL DEFAULT '{}',
                    high_impact_always_confirm INTEGER NOT NULL DEFAULT 1,
                    is_builtin INTEGER NOT NULL DEFAULT 0,
                    updated_at INTEGER NOT NULL
                );

                CREATE TABLE IF NOT EXISTS activity_events (
                    id TEXT PRIMARY KEY,
                    project_id TEXT,
                    event_type TEXT NOT NULL,
                    title TEXT NOT NULL,
                    detail TEXT NOT NULL DEFAULT '',
                    status TEXT NOT NULL DEFAULT 'info',
                    source TEXT NOT NULL DEFAULT 'foundry',
                    created_at INTEGER NOT NULL
                );

                CREATE TABLE IF NOT EXISTS app_settings (
                    key TEXT PRIMARY KEY,
                    value_json TEXT NOT NULL,
                    updated_at INTEGER NOT NULL
                );
                """
            )
            self._ensure_column(conn, "build_runs", "working_dir", "TEXT NOT NULL DEFAULT ''")
            self._ensure_column(conn, "build_runs", "is_smoke_check", "INTEGER NOT NULL DEFAULT 0")

    def _ensure_column(
        self, conn: sqlite3.Connection, table: str, column: str, definition: str
    ) -> None:
        cols = {row[1] for row in conn.execute(f"PRAGMA table_info({table})").fetchall()}
        if column not in cols:
            conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {definition}")

    def _seed_defaults(self) -> None:
        now = int(time.time())
        with self._conn() as conn:
            for profile in BUILTIN_PERMISSION_PROFILES:
                conn.execute(
                    """
                    INSERT OR IGNORE INTO permission_profiles
                    (id, name, description, confirmation_mode, risk_threshold, security_analyzer, rules_json, high_impact_always_confirm, is_builtin, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        profile["id"],
                        profile["name"],
                        profile["description"],
                        profile["confirmation_mode"],
                        profile["risk_threshold"],
                        profile["security_analyzer"],
                        json.dumps(profile["rules"]),
                        1 if profile["high_impact_always_confirm"] else 0,
                        1,
                        now,
                    ),
                )

            for wf in BUILTIN_WORKFLOWS:
                conn.execute(
                    """
                    INSERT OR IGNORE INTO workflows
                    (id, name, description, category, prompt_template, stages_json, default_agent, default_permission_profile, is_builtin, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
                    """,
                    (
                        wf["id"],
                        wf["name"],
                        wf["description"],
                        wf["category"],
                        wf["prompt_template"],
                        json.dumps(wf["stages"]),
                        wf["default_agent"],
                        wf["default_permission_profile"],
                        now,
                        now,
                    ),
                )

            default_workspace_root = str(Path.home() / "foundry-projects")
            conn.execute(
                """
                INSERT OR IGNORE INTO app_settings (key, value_json, updated_at)
                VALUES (?, ?, ?)
                """,
                (
                    "preferences",
                    json.dumps(
                        {
                            "default_workspace_root": default_workspace_root,
                            "default_permission_profile": "supervised-standard",
                            "notifications_enabled": True,
                            "notify_on_approval": True,
                            "notify_on_completion": True,
                            "notify_on_failure": True,
                            "auto_run_checks": True,
                        }
                    ),
                    now,
                ),
            )

    def log_activity(
        self,
        *,
        event_type: str,
        title: str,
        detail: str = "",
        status: str = "info",
        project_id: str | None = None,
        source: str = "foundry",
    ) -> dict[str, Any]:
        now = int(time.time())
        event_id = uuid.uuid4().hex
        with self._conn() as conn:
            conn.execute(
                """
                INSERT INTO activity_events (id, project_id, event_type, title, detail, status, source, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (event_id, project_id, event_type, title, detail, status, source, now),
            )
        return {
            "id": event_id,
            "project_id": project_id,
            "event_type": event_type,
            "title": title,
            "detail": detail,
            "status": status,
            "source": source,
            "created_at": now,
        }

    def log_run_event(
        self,
        *,
        project_id: str,
        event_type: str,
        title: str,
        detail: str = "",
        conversation_id: str | None = None,
        seq: int | None = None,
        source: str = "orchestrator",
        payload: dict[str, Any] | None = None,
        status: str = "info",
    ) -> dict[str, Any] | None:
        """Persist an execution timeline event, deduplicating by (conversation_id, seq)."""
        now = int(time.time())
        event_id = uuid.uuid4().hex
        payload_str = json.dumps(payload or {})
        with self._conn() as conn:
            try:
                conn.execute(
                    """
                    INSERT INTO run_events
                    (id, project_id, conversation_id, seq, event_type, source, title, detail, payload_json, status, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        event_id,
                        project_id,
                        conversation_id,
                        seq,
                        event_type,
                        source,
                        title,
                        detail,
                        payload_str,
                        status,
                        now,
                    ),
                )
            except sqlite3.IntegrityError:
                return None
        return {
            "id": event_id,
            "project_id": project_id,
            "conversation_id": conversation_id,
            "seq": seq,
            "event_type": event_type,
            "source": source,
            "title": title,
            "detail": detail,
            "payload": payload or {},
            "status": status,
            "created_at": now,
        }

    def list_run_events(self, project_id: str, limit: int = 120) -> list[dict[str, Any]]:
        with self._conn() as conn:
            rows = conn.execute(
                "SELECT * FROM run_events WHERE project_id = ? ORDER BY created_at DESC, seq DESC LIMIT ?",
                (project_id, limit),
            ).fetchall()
        events = []
        for row in rows:
            item = dict(row)
            try:
                item["payload"] = json.loads(item.pop("payload_json", "{}") or "{}")
            except json.JSONDecodeError:
                item["payload"] = {}
            events.append(item)
        return events
