"""Comprehensive regression tests for FOUNDRY backend persistence, security, providers, agents, permissions, and workflows."""

from __future__ import annotations

import os
import sys
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock, patch

import httpx
import pytest
from fastapi.testclient import TestClient

from foundry_backend import app as app_module
from foundry_backend.db import FoundryDB
from foundry_backend.orchestrator import _confirmation_policy_payload, map_agent_execution_status
from foundry_backend.security import (
    decrypt_secret,
    encrypt_secret,
    ensure_path_within_workspace,
    mask_api_key,
    redact_secrets,
    resolve_safe_workspace,
    validate_provider_base_url,
)


@pytest.fixture()
def isolated_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    db_path = tmp_path / "foundry-test.db"
    key_path = tmp_path / "secret-key.txt"
    monkeypatch.setenv("OH_SECRET_KEY_PATH", str(key_path))
    test_db = FoundryDB(db_path=db_path)
    monkeypatch.setattr(app_module, "db", test_db)
    return TestClient(app_module.app)


def test_secret_encryption_and_redaction(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("OH_SECRET_KEY_PATH", str(tmp_path / "k.txt"))
    # FAKE TEST FIXTURE — synthetic string used only to exercise Fernet encryption and redaction.
    secret = "fake-test-secret-987654321"
    encrypted = encrypt_secret(secret)
    assert encrypted != secret
    assert decrypt_secret(encrypted) == secret
    assert mask_api_key(secret) == "fake...4321"
    assert secret not in redact_secrets(f"Failed with key {secret}", [secret])


def test_invalid_workspace_and_rejected_launch_do_not_create_folders(
    isolated_client: TestClient, tmp_path: Path
) -> None:
    traversal = str(tmp_path / ".." / "outside")
    assert isolated_client.post(
        "/foundry-api/projects/validate-workspace", json={"workspace_dir": traversal}
    ).status_code == 400
    workspace = tmp_path / "rejected-launch"
    result = isolated_client.post(
        "/foundry-api/projects",
        json={"name": "Rejected", "workspace_dir": str(workspace), "start_immediately": True},
    )
    assert result.status_code == 400
    assert not workspace.exists()


def test_denied_check_is_never_executed(
    isolated_client: TestClient, tmp_path: Path
) -> None:
    workspace = tmp_path / "denied"
    project = isolated_client.post(
        "/foundry-api/projects", json={"name": "Denied", "workspace_dir": str(workspace)}
    ).json()["project"]
    assert isolated_client.put(
        "/foundry-api/permissions/profiles/supervised-standard",
        json={"rules": {"terminal_exec": "deny"}},
    ).status_code == 200
    result = isolated_client.post(
        f"/foundry-api/projects/{project['id']}/run-check",
        json={"kind": "test", "command": "echo should-not-run", "confirm_high_impact": True},
    )
    assert result.status_code == 403
    assert isolated_client.get(f"/foundry-api/projects/{project['id']}/report").json()["latest_test"] is None


def test_launch_dispatches_and_persists_agent_state(
    isolated_client: TestClient, tmp_path: Path
) -> None:
    with (
        patch("foundry_backend.providers._probe_openai_compatible", new=AsyncMock(return_value=(True, ["gpt-5.2"], None))),
        patch("foundry_backend.app.sync_provider_to_agent_server", new=AsyncMock(return_value={"synced": True})),
    ):
        assert isolated_client.post("/foundry-api/providers/test", json={
            "provider_id": "openai", "api_key": "test-credential-123456", "save": True,
        }).json()["connected"]

    requests: list[httpx.Request] = []

    def agent_server(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return httpx.Response(201, json={"id": "qa-conversation", "execution_status": "RUNNING"})

    client_type = httpx.AsyncClient

    def mock_client(**kwargs: object) -> httpx.AsyncClient:
        return client_type(transport=httpx.MockTransport(agent_server), **kwargs)

    workspace = tmp_path / "dispatch"
    with patch("foundry_backend.orchestrator.httpx.AsyncClient", side_effect=mock_client):
        response = isolated_client.post("/foundry-api/projects", json={
            "name": "Dispatch QA", "workspace_dir": str(workspace), "reasoning_provider": "openai",
            "reasoning_model": "gpt-5.2", "start_immediately": True,
            "tasks": [{"title": "Implement", "stage": "Implementation"}],
        })
    assert response.status_code == 200
    project = response.json()["project"]
    assert project["coordinator_conversation_id"] == "qa-conversation"
    assert project["status"] == "running"
    assert project["tasks"][0]["status"] == "in_progress"
    assert workspace.is_dir()
    assert requests[0].url.path == "/api/conversations"
    assert "test-credential-123456" not in response.text


def test_workspace_safety_rejects_empty_root_and_escapes(tmp_path: Path) -> None:
    with pytest.raises(ValueError):
        resolve_safe_workspace("")
    with pytest.raises(ValueError):
        resolve_safe_workspace("C:\\")
    with pytest.raises(ValueError):
        resolve_safe_workspace("relative/path")

    ws = tmp_path / "ws"
    ws.mkdir()
    inside = ensure_path_within_workspace(ws, "src/index.ts")
    assert ws.resolve() in inside.parents
    with pytest.raises(ValueError):
        ensure_path_within_workspace(ws, "../outside.txt")
    with pytest.raises(ValueError):
        ensure_path_within_workspace(ws, str(tmp_path / "sibling.txt"))


def test_health_catalog_workflows_and_permissions_seed(isolated_client: TestClient) -> None:
    resp = isolated_client.get("/foundry-api/health")
    assert resp.status_code == 200
    assert resp.json()["service"] == "foundry-orchestrator"

    catalog = isolated_client.get("/foundry-api/providers/catalog").json()["providers"]
    ids = [p["id"] for p in catalog]
    assert {"openai", "gemini", "anthropic", "custom"}.issubset(ids)
    assert all(p["status"] == "unconfigured" for p in catalog)

    workflows = isolated_client.get("/foundry-api/workflows").json()["workflows"]
    assert len(workflows) >= 8

    perm_data = isolated_client.get("/foundry-api/permissions/profiles").json()
    assert perm_data["default_profile_id"] == "supervised-standard"
    assert perm_data["profiles"][0]["id"] == "supervised-standard"


def test_provider_url_validation_and_error_handling(isolated_client: TestClient) -> None:
    assert validate_provider_base_url("custom", "http://127.0.0.1:11434/v1") == "http://127.0.0.1:11434/v1"
    for bad in [
        ("openai", "http://api.openai.com/v1"),
        ("custom", "http://169.254.169.254/latest/meta-data"),
        ("custom", "http://metadata.google.internal/computeMetadata/v1"),
        ("openai", "ftp://api.openai.com/v1"),
        ("openai", "https://user:pass@api.openai.com/v1"),
    ]:
        with pytest.raises(ValueError):
            validate_provider_base_url(bad[0], bad[1])

    # FAKE TEST FIXTURE — synthetic placeholder only (never a real provider credential).
    secret_key = "fake-test-key-abcdef123456"
    with (
        patch(
            "foundry_backend.providers._probe_openai_compatible",
            new=AsyncMock(return_value=(True, ["gpt-5.2", "gpt-4.1"], None)),
        ),
        patch(
            "foundry_backend.app.sync_provider_to_agent_server",
            new=AsyncMock(return_value={"synced": True}),
        ),
    ):
        res = isolated_client.post(
            "/foundry-api/providers/test",
            json={"provider_id": "openai", "api_key": secret_key, "save": True},
        )
    assert res.status_code == 200
    body = res.json()
    assert body["connected"] is True
    assert body["key_fingerprint"] == "fake...3456"
    assert secret_key not in res.text

    # Model availability distinction: verified vs unavailable
    v_ok = isolated_client.get(
        "/foundry-api/providers/validate-model",
        params={"provider_id": "openai", "model_id": "gpt-5.2"},
    ).json()
    assert v_ok["availability"] == "verified"
    assert v_ok["available"] is True

    v_bad = isolated_client.get(
        "/foundry-api/providers/validate-model",
        params={"provider_id": "openai", "model_id": "nonexistent-model-xyz"},
    ).json()
    assert v_bad["availability"] == "unavailable"
    assert v_bad["available"] is False

    # Rate-limit / timeout resilience never leaks key
    with patch(
        "foundry_backend.providers._probe_openai_compatible",
        new=AsyncMock(side_effect=httpx.TimeoutException("timed out")),
    ):
        fail_res = isolated_client.post(
            "/foundry-api/providers/test",
            json={"provider_id": "openai", "api_key": secret_key, "save": False},
        )
    assert fail_res.status_code == 200
    assert fail_res.json()["connected"] is False
    assert "timed out" in fail_res.json()["error"].lower()
    assert secret_key not in fail_res.text


def test_project_crud_restart_persistence_and_smoke_check_separation(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    db_path = tmp_path / "restart.db"
    monkeypatch.setenv("OH_SECRET_KEY_PATH", str(tmp_path / "k.txt"))
    db1 = FoundryDB(db_path=db_path)
    monkeypatch.setattr(app_module, "db", db1)
    client1 = TestClient(app_module.app)

    workspace = tmp_path / "demo-project"
    res = client1.post(
        "/foundry-api/projects",
        json={
            "name": "Demo App",
            "description": "Test project",
            "idea_prompt": "Build a CLI",
            "category": "Automation",
            "tech_stack": ["Python"],
            "workspace_dir": str(workspace),
            "tasks": [{"title": "Init", "description": "Scaffold", "stage": "Setup"}],
        },
    )
    assert res.status_code == 200
    project = res.json()["project"]
    pid = project["id"]
    assert project["status"] == "draft"
    assert len(project["tasks"]) == 1
    assert Path(project["workspace_dir"]).exists()

    # Trivial print(123) check must NOT be treated as verified test suite
    smoke_res = client1.post(
        f"/foundry-api/projects/{pid}/run-check",
        json={"kind": "test", "command": "echo 123"},
    )
    assert smoke_res.status_code == 200
    assert smoke_res.json()["is_smoke_check"] is True
    assert smoke_res.json()["working_dir"] == str(workspace.resolve())

    report_after_smoke = client1.get(f"/foundry-api/projects/{pid}/report").json()
    assert report_after_smoke["latest_test"] is None
    assert report_after_smoke["latest_smoke_check"]["is_smoke_check"] is True

    # Real test check sets latest_test
    test_script = workspace / "test_example.py"
    test_script.write_text("assert 2 + 2 == 4\nprint('suite-ok')\n", encoding="utf-8")
    monkeypatch.setenv("PATH", str(Path(sys.executable).parent) + os.pathsep + os.environ.get("PATH", ""))
    real_res = client1.post(
        f"/foundry-api/projects/{pid}/run-check",
        json={"kind": "test", "command": "python test_example.py"},
    )
    assert real_res.status_code == 200
    assert real_res.json()["is_smoke_check"] is False
    report = client1.get(f"/foundry-api/projects/{pid}/report").json()
    assert report["latest_test"]["status"] == "passed"

    # Simulate process restart with fresh FoundryDB pointing at same SQLite file
    db2 = FoundryDB(db_path=db_path)
    monkeypatch.setattr(app_module, "db", db2)
    client2 = TestClient(app_module.app)
    fetched = client2.get(f"/foundry-api/projects/{pid}")
    assert fetched.status_code == 200
    assert fetched.json()["project"]["name"] == "Demo App"
    assert len(fetched.json()["project"]["run_events"]) >= 2

    # Missing record returns 404
    assert client2.get("/foundry-api/projects/does-not-exist").status_code == 404

    # Deleting project cleans row and marks activity events with project_exists=False
    del_res = client2.delete(f"/foundry-api/projects/{pid}")
    assert del_res.status_code == 200
    assert client2.get(f"/foundry-api/projects/{pid}").status_code == 404
    activity = client2.get("/foundry-api/activity").json()["events"]
    assert any(ev["event_type"] == "project_deleted" and ev["project_id"] == pid for ev in activity)
    assert all(ev["project_exists"] is False for ev in activity if ev["project_id"] == pid)


def test_agents_six_states_npx_non_verified_and_antigravity_audit(
    isolated_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    def fake_which(name: str) -> str | None:
        if name in ("npx", "npx.cmd", "node"):
            return f"C:\\fake\\{name}.exe"
        return None

    monkeypatch.setattr("foundry_backend.agents.shutil.which", fake_which)
    with patch(
        "foundry_backend.agents._probe_agent_server",
        new=AsyncMock(return_value={"online": True, "version": "1.73.1", "latency_ms": 5, "error": None}),
    ):
        res = isolated_client.get("/foundry-api/agents/status")
    assert res.status_code == 200
    agents = {a["key"]: a for a in res.json()["agents"]}

    # OpenHands requires auth when no provider key exists
    assert agents["openhands"]["capability_state"] == "authentication_required"
    assert agents["openhands"]["execution_verified"] is False

    # Bare npx launchers must NOT count as execution_verified
    assert agents["claude-code"]["capability_state"] == "available_for_install"
    assert agents["claude-code"]["execution_verified"] is False
    assert agents["claude-code"]["available"] is False

    # Antigravity remains strictly unsupported
    assert agents["antigravity"]["supported"] is False
    assert agents["antigravity"]["status"] == "unsupported"


def test_permissions_safety_floor_boundaries_replay_and_emergency_stop(
    isolated_client: TestClient, tmp_path: Path
) -> None:
    # Safety floor never emits raw NeverConfirm
    assert _confirmation_policy_payload({"confirmation_mode": "NeverConfirm"}) == {
        "kind": "ConfirmRisky",
        "threshold": "HIGH",
        "confirm_unknown": True,
    }
    # Updating profile to NeverConfirm clamps back to ConfirmRisky
    upd = isolated_client.put(
        "/foundry-api/permissions/profiles/balanced-autonomous",
        json={"confirmation_mode": "NeverConfirm", "high_impact_always_confirm": False},
    )
    assert upd.status_code == 200
    assert upd.json()["profile"]["confirmation_mode"] == "ConfirmRisky"
    assert upd.json()["profile"]["high_impact_always_confirm"] is True

    workspace = tmp_path / "perm-ws"
    proj = isolated_client.post(
        "/foundry-api/projects",
        json={
            "name": "Safety Test",
            "idea_prompt": "Test guardrails",
            "workspace_dir": str(workspace),
            "permission_profile_id": "balanced-autonomous",
        },
    ).json()["project"]
    pid = proj["id"]

    # Path traversal and high-impact command blocked under backend enforcement
    bad_path = isolated_client.post(
        f"/foundry-api/projects/{pid}/run-check",
        json={"kind": "test", "command": "type ..\\secret-key.txt"},
    )
    assert bad_path.status_code == 403

    high_impact = isolated_client.post(
        f"/foundry-api/projects/{pid}/run-check",
        json={"kind": "test", "command": "git reset --hard HEAD~1"},
    )
    assert high_impact.status_code == 403

    # Confirmation approval scoping and replay protection
    mock_resp = MagicMock(status_code=200)
    with (
        patch(
            "foundry_backend.orchestrator.fetch_conversation_snapshot",
            new=AsyncMock(
                return_value={
                    "reachable": True,
                    "execution_status": "WAITING_FOR_CONFIRMATION",
                    "events": [{"kind": "ActionEvent", "tool_name": "terminal", "action": {"command": "rm -rf build"}}],
                }
            ),
        ),
        patch("foundry_backend.orchestrator.httpx.AsyncClient") as mock_client_cls,
    ):
        instance = mock_client_cls.return_value.__aenter__.return_value
        instance.post = AsyncMock(return_value=mock_resp)
        with app_module.db._conn() as conn:
            conn.execute(
                "UPDATE projects SET coordinator_conversation_id = 'conv-123', status = 'waiting_for_approval' WHERE id = ?",
                (pid,),
            )

        # Mismatched workspace fails with 403
        mismatch = isolated_client.post(
            "/foundry-api/permissions/respond",
            json={
                "conversation_id": "conv-123",
                "accept": True,
                "project_id": pid,
                "expected_workspace_dir": str(tmp_path / "wrong-ws"),
            },
        )
        assert mismatch.status_code == 403

        first = isolated_client.post(
            "/foundry-api/permissions/respond",
            json={
                "conversation_id": "conv-123",
                "accept": True,
                "project_id": pid,
                "expected_workspace_dir": str(workspace),
            },
        )
        assert first.status_code == 200

        replay = isolated_client.post(
            "/foundry-api/permissions/respond",
            json={
                "conversation_id": "conv-123",
                "accept": True,
                "project_id": pid,
                "expected_workspace_dir": str(workspace),
            },
        )
        assert replay.status_code == 409

    # Emergency stop cancels active projects even when Agent Server is unreachable, reporting reachability accurately
    with patch(
        "foundry_backend.app.httpx.AsyncClient.__aenter__",
        side_effect=httpx.ConnectError("Agent Server down"),
    ):
        stop_res = isolated_client.post("/foundry-api/permissions/emergency-stop")
    assert stop_res.status_code == 200
    assert stop_res.json()["agent_server_reachable"] is False
    assert pid in stop_res.json()["affected_projects"]
    assert isolated_client.get(f"/foundry-api/projects/{pid}").json()["project"]["status"] == "cancelled"


def test_workflows_edit_and_execution_failure_handling(
    isolated_client: TestClient, tmp_path: Path
) -> None:
    created = isolated_client.post(
        "/foundry-api/workflows",
        json={
            "name": "Custom QA Sweep",
            "description": "Audit tests",
            "category": "Quality",
            "prompt_template": "Run QA checks",
            "stages": ["Inspect", "Verify"],
        },
    )
    assert created.status_code == 200
    wf_id = created.json()["workflow"]["id"]

    edited = isolated_client.patch(
        f"/foundry-api/workflows/{wf_id}",
        json={"name": "Custom QA Sweep v2", "stages": ["Inspect", "Fix", "Verify"]},
    )
    assert edited.status_code == 200
    assert edited.json()["workflow"]["name"] == "Custom QA Sweep v2"
    assert edited.json()["workflow"]["stages"] == ["Inspect", "Fix", "Verify"]

    # Running without verified credentials must return 400 (never fake a passing run)
    bad_run = isolated_client.post(
        f"/foundry-api/workflows/{wf_id}/run",
        json={"workspace_dir": str(tmp_path / "wf-ws"), "provider_id": "openai", "model_id": "gpt-5.2"},
    )
    assert bad_run.status_code == 400
    assert map_agent_execution_status("WAITING_FOR_CONFIRMATION") == "waiting_for_approval"
    assert map_agent_execution_status("IDLE") == "awaiting_review"


def test_settings_validation_and_conversations_summary(
    isolated_client: TestClient, tmp_path: Path
) -> None:
    bad_root = isolated_client.patch(
        "/foundry-api/settings",
        json={"default_workspace_root": "C:\\"},
    )
    assert bad_root.status_code == 400

    bad_prof = isolated_client.patch(
        "/foundry-api/settings",
        json={"default_permission_profile": "does-not-exist"},
    )
    assert bad_prof.status_code == 400

    good_ws = tmp_path / "valid-root"
    ok_res = isolated_client.patch(
        "/foundry-api/settings",
        json={
            "default_workspace_root": str(good_ws),
            "default_permission_profile": "strict-review",
        },
    )
    assert ok_res.status_code == 200
    assert ok_res.json()["preferences"]["default_permission_profile"] == "strict-review"

    with patch(
        "foundry_backend.app.httpx.AsyncClient.__aenter__",
        side_effect=httpx.ConnectError("offline"),
    ):
        summary = isolated_client.get("/foundry-api/conversations/summary")
    assert summary.status_code == 200
    assert summary.json()["reachable"] is False
    assert summary.json()["total"] == 0
