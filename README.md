# FOUNDRY

**FOUNDRY** is a local-first autonomous software development orchestrator built on top of [OpenHands Agent Canvas](https://github.com/OpenHands/OpenHands) and the OpenHands Agent Server / Software Agent SDK (MIT License).

FOUNDRY adds a project planning and orchestration workspace—persistent project records, guided A–J specification wizard, provider verification, coding-agent readiness diagnostics, reusable workflows with visual stage diagrams, 9-category permission governance with an immutable high-impact safety floor, activity auditing, and a Matte Liquid Chrome interface—while delegating the underlying agent runtime, tool execution, ACP subprocess hosting, WebSocket session streaming, and automations backend to OpenHands.

> **Attribution:** FOUNDRY inherits its base UI shell, live conversation canvas, Agent Server integration, SDK clients, automations interface, and packaging tooling from OpenHands. See [Attribution & License](#attribution--license) below and [LICENSE](LICENSE).

---

## Core Capabilities

### Added by FOUNDRY
- **Command Center Dashboard (`/`)**: Live orchestrator readiness telemetry, recent projects, activity ticker, and live OpenHands conversation counts (`GET /foundry-api/conversations/summary`).
- **Project Registry & Workspace (`/projects`, `/projects/:projectId`)**: Persistent SQLite-backed project records, task plans, workspace path validation, `git status`/`git diff` inspection, real build/test/lint check runner (separating trivial smoke commands from verified suites), and delivery reports.
- **Launch Studio (`/projects/new`)**: Four-step guided wizard (A–J) covering idea brief, stack/direction, engine & workspace validation, editable specification, readiness summary, and 9-category permission review. AI specification generation stays disabled until provider credentials are verified.
- **AI Model Provider Management (`/models`)**: OpenAI, Google Gemini, Anthropic Claude, and custom OpenAI-compatible endpoints with URL validation, live endpoint probing, encrypted backend secret storage (Fernet), masked fingerprints, and curated vs. verified model separation.
- **Coding Agent Readiness (`/agents`)**: Honest capability reporting across six states (`detected_locally`, `available_for_install`, `authentication_required`, `connected`, `execution_verified`, `unavailable`), bounded 2.5s health checks, and explicit non-control diagnostics for Google Antigravity Desktop App.
- **Reusable Workflow Engine (`/workflows`)**: Eight built-in playbooks plus custom workflow creation, editing, deletion, visual connected stage diagrams, and clear separation from OpenHands Scheduled Automations (`/automations`).
- **Permission Manager (`/permissions`)**: Three-tier scope hierarchy (`Application Default`, `Project Profile`, `Active Run Policy`), 9-category matrix, immutable high-impact safety floor (`NeverConfirm` is clamped to `ConfirmRisky`), scoped anti-replay approvals, and emergency stop reporting.
- **Activity & Audit Log (`/activity`)**: Chronological audit timeline with source filters, search, and graceful handling of deleted/archived project references.
- **Matte Liquid Chrome Interface**: Local chrome-chain artwork (`public/foundry/*.jpg`), bespoke metallic vector emblems/dividers, and a lightweight WebGL liquid-metal cursor-reactive backdrop (`FoundryLiquidBackdrop`) with static fallback, `prefers-reduced-motion` support, and automatic pause when hidden.

### Inherited from OpenHands (Not Original FOUNDRY Work)
- OpenHands Agent Server (`openhands-agent-server` / `openhands-sdk`): agent loop, terminal/file/git tools, LiteLLM routing, confirmation policy execution, `ProviderConnectionStore`, `FileSecretsStore`, and WebSocket envelope streaming (`/sockets/session/{id}`).
- OpenHands Agent Canvas shell: Live Canvas conversations (`/conversations`), Customize/Skills/Plugins/MCP hubs, Automations UI (`/automations`), Settings panels (`/settings/*`), Electron wrapper, Docker/Helm packaging, and upstream `i18n` tooling.
- ACP agent hosting (`claude-code`, `codex`, `gemini-cli`, `opencode`, `pi`) via OpenHands SDK `ACPAgent`.

---

## Architecture & Technology Stack

FOUNDRY runs as a three-tier loopback stack orchestrated by `bin/foundry.mjs` (production static mode) or `scripts/dev-with-automation.mjs` (dev mode):

| Layer | Port | Stack |
| --- | --- | --- |
| **Ingress Proxy** (`scripts/ingress.mjs`) | `127.0.0.1:8000` | Node.js HTTP/WebSocket proxy routing `/foundry-api/*` → `:18002`, `/api/automation/*` → `:18001`, `/api/*` & `/sockets/*` → `:18000`, `/*` → frontend |
| **Frontend UI** (`src/`) | `127.0.0.1:3001` (or static `build/`) | React 19, React Router, TypeScript, TanStack Query, Tailwind CSS v4, HeroUI, WebGL GLSL shader, Vitest |
| **FOUNDRY Orchestrator Sidecar** (`foundry_backend/`) | `127.0.0.1:18002` | Python 3.12+, FastAPI, Uvicorn, SQLite (`~/.foundry/foundry.db`), httpx, Pydantic, cryptography (Fernet), pytest |
| **OpenHands Agent Server** | `127.0.0.1:18000` | `openhands-agent-server` / `openhands-sdk` (`1.73.1`) |
| **OpenHands Automations** *(optional)* | `127.0.0.1:18001` | OpenHands automation backend |

Additional documentation:
- [FOUNDRY Setup & Notes](FOUNDRY_README.md)
- [FOUNDRY Architecture Specification](FOUNDRY_SPEC.md)
- [Windows Prerequisites](README.windows.md)
- [OpenHands Self-Hosting & Architecture Docs](docs/README.md)

---

## Installation & Development

### Prerequisites
- **Node.js** `>= 24` and npm
- **Python** `>= 3.12` (`3.13` used in local verification)
- OpenHands launcher prerequisites (see [README.windows.md](README.windows.md) on Windows)

### Setup

```powershell
git clone https://github.com/ddnrk/foundry.git
cd foundry
npm ci

py -3.13 -m venv foundry_backend/.venv
& .\foundry_backend\.venv\Scripts\python.exe -m pip install -e './foundry_backend[dev]'
```

### Run Locally

**Development mode** (Vite HMR + OpenHands Agent Server + Automations + FOUNDRY sidecar):

```powershell
npm run foundry:dev
```

**Production-style local mode** (pre-built `build/` static bundle):

```powershell
npm run build
npm run foundry:start
```

Open `http://localhost:8000`. Configure and verify a provider API key under **AI Models** (`/models`) before enabling AI specification generation or launching autonomous OpenHands runs.

### Local State & Security
- Default SQLite database: `~/.foundry/foundry.db` (override with `FOUNDRY_DB_PATH`).
- Encryption key: `OH_SECRET_KEY` or `FOUNDRY_SECRET_KEY`, falling back to `~/.openhands/agent-canvas/secret-key.txt`.
- Keep databases, keys, `.env` files, virtual environments, `*.egg-info/`, and generated builds outside Git. Bind services to loopback and do not expose the sidecar directly to the public internet.

---

## Testing & Verification

```powershell
# FOUNDRY backend pytest suite (uses isolated temp DB & key, mocked provider/server calls)
npm run foundry:test:backend

# FOUNDRY frontend Vitest suite (routes, themes, liquid backdrop fallback, matte button)
npm run foundry:test:ui

# TypeScript route typegen & typecheck
npm run typecheck

# Production SPA + SSR build
npm run build
```

> **Note:** Unit and integration tests use mocked HTTP probes and temporary SQLite databases. Live external LLM discovery, AI spec generation, full OpenHands autonomous runs, and live confirmation round-trips require verifying a real provider API key in `/models` against a disposable workspace.

---

## Attribution & License

FOUNDRY is built on [OpenHands](https://github.com/OpenHands/OpenHands) (`@openhands/agent-canvas` and `openhands-agent-server` / `openhands-sdk`).

- Upstream copyright and license terms remain in full in [LICENSE](LICENSE):
  **The MIT License (MIT) — Copyright © 2025 OpenHands contributors.**
- All upstream OpenHands documentation and source notices remain preserved in this repository.
- Local FOUNDRY chrome artwork under `public/foundry/` is bundled inside this repository with no external image URL dependencies.
