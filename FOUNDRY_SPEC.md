# FOUNDRY — Authoritative Architecture & Implementation Specification

## 1. Identity & Foundation
- **Product**: FOUNDRY (`foundry-orchestrator`) — Local-First Autonomous AI Software Development Orchestrator
- **Foundation**: Built on OpenHands Agent Canvas (`1.60.0`, MIT License) + OpenHands `openhands-agent-server` / `openhands-sdk` (`1.73.1`, MIT License).
- **Attribution**: Preserve OpenHands MIT license and attributions in `LICENSE`, `README.md`, and `FOUNDRY_README.md`.
- **Workspace**: Project workspaces are stored locally outside the repository root (default `~/foundry-projects`).

## 2. System Architecture (3-Tier Local-First Stack)
1. **Ingress Proxy (`scripts/ingress.mjs` on `127.0.0.1:8000`)**
   - `/foundry-api/*` -> FOUNDRY Orchestrator Service (`127.0.0.1:18002`)
   - `/api/automation/*` -> OpenHands Automation Backend (`127.0.0.1:18001`, optional)
   - `/api/*`, `/sockets/*`, `/vscode/*` -> OpenHands Agent Server (`127.0.0.1:18000`)
   - `/*` -> React/Vite Frontend (`127.0.0.1:3001` dev or `build/` static)
2. **OpenHands Agent Server (`127.0.0.1:18000`)**
   - Owns conversations, WebSocket session envelope streaming (`/sockets/session/{id}`), tools (terminal, file editor, git, task tracker), LiteLLM runtime, encrypted `ProviderConnectionStore` & `FileSecretsStore`, `AgentProfileStore`, `ACPAgent` subprocess management (`claude-code`, `codex`, `gemini-cli`, `opencode`, `pi`), `ConfirmationPolicy`, and `/api/projects`.
3. **FOUNDRY Orchestrator Backend (`foundry_backend/` on `127.0.0.1:18002`)**
   - FastAPI + SQLite (`~/.foundry/foundry.db`, override via `FOUNDRY_DB_PATH`) + `httpx` + `pydantic` + `cryptography`.
   - **Never returns plaintext API keys** in provider responses. Stored credentials use Fernet with a SHA-256-derived key from `OH_SECRET_KEY`, `FOUNDRY_SECRET_KEY`, or `~/.openhands/agent-canvas/secret-key.txt`.
   - Endpoints under `/foundry-api`:
     - `GET /health` — backend status, DB path, and agent-server connectivity.
     - `GET /conversations/summary` — live OpenHands Agent Server conversation counts and recent items.
     - `GET /providers/catalog` — OpenAI, Google Gemini, Anthropic Claude, and Custom OpenAI-Compatible endpoints, curated vs. verified models, masked fingerprints, timestamps, and errors.
     - `POST /providers/test` — live API verification with URL validation (SSRF/metadata protection while allowing explicit local `custom` loopback endpoints) and secret redaction. Never reports connected unless verified.
     - `GET /providers/validate-model` — distinguishes `verified`, `curated`, `unverified`, and `unavailable` model states.
     - `DELETE /providers/{provider_id}` — removes stored provider verification and key.
     - `GET /agents/status`, `POST /agents/{agent_key}/check` — real local probing and bounded 2.5s health checks distinguishing `detected_locally`, `available_for_install`, `authentication_required`, `connected`, `execution_verified`, and `unavailable` (never counting bare `npx` as execution-verified; Google Antigravity desktop app stays explicitly `unsupported`).
     - `POST /projects/validate-workspace` — validates absolute workspace paths against root/system/traversal escapes without creating directories.
     - `POST /projects/generate-spec` — generates an editable specification using a verified LLM provider (rejected when unverified).
     - `GET /projects`, `POST /projects`, `GET /projects/{id}`, `PATCH /projects/{id}`, `DELETE /projects/{id}` — persistent project records (`draft`/`ready`/`queued`/`running`/`waiting_for_approval`/`paused`/`completed`/`failed`/`cancelled`), deletion audit logging, and `404` on missing records.
     - `POST /projects/{id}/orchestrate/start|pause|resume|stop|retry` — execution coordinator with duplicate-launch prevention and persisted `run_events`.
     - `GET /projects/{id}/events` — merged persisted and live execution timeline events deduplicated by `(conversation_id, seq)`.
     - `PATCH /projects/{id}/tasks/{task_id}` — persistent task updates.
     - `POST /projects/{id}/run-check` — executes workspace build/test/lint checks with permission & path-boundary enforcement, records `working_dir`/`exit_code`/`duration_ms`/`stdout`/`stderr`, and flags trivial commands with `is_smoke_check`.
     - `GET /projects/{id}/git-changes` — real `git status` & `git diff` in project workspace.
     - `POST /projects/{id}/open-workspace` — opens project workspace folder in Windows Explorer (local loopback helper).
     - `GET /projects/{id}/report` — compiles delivery summary excluding `is_smoke_check` runs from verified build/test proof.
     - `GET /workflows`, `POST /workflows`, `PATCH`/`PUT /workflows/{id}`, `DELETE /workflows/{id}`, `POST /workflows/{id}/run` — 8 built-in playbooks plus custom workflow management separated from OpenHands Scheduled Automations (`/automations`).
     - `GET /permissions/profiles`, `PUT /permissions/profiles/{id}`, `GET /permissions/pending`, `POST /permissions/respond`, `POST /permissions/emergency-stop` — 9-category profiles with deterministic ordering (`default_profile_id`), immutable high-impact safety floor (clamping `NeverConfirm` to `ConfirmRisky`), scoped non-replayable confirmations (`action_hash` + `workspace_dir`), and audited emergency stop reporting.
     - `GET /activity` — unified chronological activity stream annotated with `project_exists` so deleted project references render gracefully.
     - `GET /settings`, `PATCH /settings` — validated persistent FOUNDRY preferences (`default_workspace_root`, `default_permission_profile`, notifications, check behavior).

## 3. Visual Design System (Matte Liquid Chrome)
- **Themes** (registered in `src/themes/color-theme/definitions/`):
  - `foundry-obsidian` (**default**, dark): pitch-black obsidian `#050507` and stepped charcoal `#0C0C11`–`#14141B` surfaces, chrome-silver text `#EAEAF0`, electric-red primary accent `#FF2A42`, restrained violet secondary reflection `#8B5CF6`, translucent matte cards (`.foundry-chrome-card`, `.foundry-panel`), and neutral matte cursor-glow action button (`.foundry-matte-btn` with no icons/images for **Verify & Save Connection**).
  - `foundry-alabaster` (light): `#FAF9FC` / `#F3F1F7` studio paper canvas, `#121118` deep ink, accessible contrast overrides.
- **Local Chrome Graphics & Motion**:
  - Three local JPEG assets bundled under `public/foundry/` (`chrome-chain-hero.jpg`, `chrome-sculpture-wizard.jpg`, `chrome-links-accent.jpg`) with zero external image URLs. Embedded C2PA metadata identifies them as Google Generative AI outputs with SynthID watermarking; redistribution licensing has not yet been established in this repository.
  - Reusable SVG components in `src/components/features/foundry/chrome-graphics.tsx` (`ChromeChainDivider`, `AgentChromeEmblem`, `WorkflowChainDiagram`).
  - Full-application WebGL liquid-metal backdrop (`src/components/features/foundry/foundry-liquid-backdrop.tsx`) with localized cursor-following electric-red/violet glow and decaying ripples, static fallback (`prefers-reduced-motion` or unavailable WebGL), reduced mobile intensity (`<768px`), and `visibilitychange` pause when hidden.
- **Typography**:
  - Display: `"Syne"`, `"Outfit"`, sans-serif.
  - Body: `"Outfit"`, system sans-serif.
  - Mono/Micro-labels: `"IBM Plex Mono"`, monospace (`11px`, uppercase, `tracking-[0.11em]`).

## 4. Main Navigation (9 Sections + Workspaces)
1. **Dashboard** (`/`) — Chrome-chain command center header, live orchestrator & Live Canvas telemetry, recent projects, activity ticker, quick actions.
2. **Projects** (`/projects`) — Metallic project cards, accessible `aria-pressed` category filters, multi-field search, empty vs. filtered-empty states.
3. **New Project** (`/projects/new`) — Sculptural chrome wizard (A–J) with workspace validation, unverified-provider AI generation gate, model availability badges, readiness summary, and 9-category permission review.
4. **AI Models** (`/models`) — Provider verification, matte charcoal cursor-glow **Verify & Save Connection** button, encrypted key storage, curated vs. discovered models.
5. **Agents** (`/agents`) — Distinct metallic agent emblems, 6-state capability ledger, bounded health checks, honest Antigravity unsupported audit, OpenHands profile integration.
6. **Workflows** (`/workflows`) — Connected `WorkflowChainDiagram` stage graphs, custom create/edit/delete, separation from OpenHands Scheduled Automations.
7. **Permissions** (`/permissions`) — Scope hierarchy (`Application Default`, `Project Profile`, `Active Run Policy`), 9-category matrix, scoped anti-replay approval queue, Emergency Stop.
8. **Activity** (`/activity`) — Metallic vertical timeline rail, live source counters, archived/deleted project handling.
9. **Settings** (`/settings`) — Clear boundary between FOUNDRY orchestrator preferences and OpenHands runtime/LLM/MCP settings.

Plus `/projects/:projectId` (multi-tab workspace with WebSocket live stream, 12-stage execution graph, builds/tests, git diffs, permissions, report) and `/conversations/:conversationId` (OpenHands Live Canvas execution view).
