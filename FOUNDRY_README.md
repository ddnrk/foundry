# FOUNDRY Setup & Verification Guide

FOUNDRY (`foundry-orchestrator`) is a local-first development orchestration interface built on OpenHands Agent Canvas and OpenHands Agent Server. It provides a project registry, specification editor, provider and agent diagnostics, reusable workflow templates with visual stage diagrams, permission profiles, activity history, workspace checks, and a Matte Liquid Chrome interface. OpenHands supplies the underlying agent runtime. The upstream MIT license and attribution remain in [LICENSE](LICENSE).

## Local setup

Use Node.js 24 or newer, Python 3.12 or newer, and the OpenHands launcher prerequisites described in [README.windows.md](README.windows.md). From the repository root in PowerShell, install locked frontend dependencies and create the backend environment:

```powershell
npm ci
py -3.13 -m venv foundry_backend/.venv
& .\foundry_backend\.venv\Scripts\python.exe -m pip install -e './foundry_backend[dev]'
npm run foundry:dev
```

Open `http://localhost:8000`. The launcher starts the frontend, OpenHands Agent Server (`:18000`), Automations backend (`:18001`, optional), and the FOUNDRY sidecar (`:18002`). First startup can download runtime dependencies. For the production-style local launcher, run `npm run build` followed by `npm run foundry:start`.

Configure a provider in **AI Models** (`/models`), verify its credentials, and select an available agent in **Launch Studio** (`/projects/new`). Saving a draft does not require credentials. Starting an OpenHands conversation requires a verified provider and reachable Agent Server. Antigravity desktop control is intentionally listed as unsupported.

## Checks

```powershell
npm run foundry:test:backend
npm run foundry:test:ui
npm run typecheck
npm run build
```

Backend tests run in an isolated temporary database and encryption key. Provider and Agent Server dispatch tests use mocks and do not prove a live model can execute. Verify a real launch with your own configured provider in a disposable workspace before relying on autonomous runs. Simple smoke checks (such as `python -c "print(123)"`) are flagged as `is_smoke_check` and do not count as a full build or test suite pass.

## State and security

- Default database: `~/.foundry/foundry.db` (override with `FOUNDRY_DB_PATH`).
- Encryption key: `OH_SECRET_KEY` or `FOUNDRY_SECRET_KEY`, falling back to `~/.openhands/agent-canvas/secret-key.txt`. Keep the key stable and private or stored credentials may become unreadable.
- Project workspaces live outside the repository (default `~/.foundry` siblings such as `~/foundry-projects`).
- Do not commit databases, keys, `.env` files, `secret.json`/`secrets.json`, `*.log`, `*.pem`/`*.key`/`*.pfx`, `*.egg-info/`, virtual environments, or generated build output.
- Run services on loopback and do not expose the sidecar to the public internet.

Permission profiles express intended rules across 9 categories. OpenHands receives a translated `confirmation_policy` and `security_analyzer` (with the high-impact safety floor clamping `NeverConfirm` to `ConfirmRisky`). The sidecar additionally enforces workspace path boundaries and command guardrails in its check runner and prevents confirmation replay.

## Git handoff

This repository retains `upstream` pointing to `https://github.com/OpenHands/OpenHands.git` and `origin` pointing to `https://github.com/ddnrk/foundry.git`. Inspect `git remote -v` and `git status` before committing or pushing. Preserve [LICENSE](LICENSE) and upstream attribution. Review staged changes for credentials and local paths. No remote push is performed by the FOUNDRY launcher.
