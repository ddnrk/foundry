import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders, useParamsMock } from "../../test-utils";

vi.mock("#/components/features/settings/agent-profiles", () => ({
  AgentProfilesLocalView: () => null,
}));
import { COLOR_THEMES, DEFAULT_COLOR_THEME } from "#/themes/color-themes";
import { getTerminalTheme } from "#/themes/terminal-themes";
import { getSyntaxHighlighterTheme } from "#/themes/syntax-highlighter-themes";
import {
  FoundryApi,
  FoundryApiError,
  type ActivityEventItem,
  type AgentAdapterStatus,
  type FoundryProject,
  type FoundryWorkflow,
  type PermissionProfile,
  type ProviderCatalogEntry,
} from "#/api/foundry-service";
import { createCommandMenuItems } from "#/components/features/command-menu/command-menu-items";
import { FoundryLiquidBackdrop } from "#/components/features/foundry/foundry-liquid-backdrop";
import FoundryDashboardRoute from "#/routes/foundry-dashboard";
import FoundryProjectsRoute from "#/routes/foundry-projects";
import FoundryProjectDetailRoute from "#/routes/foundry-project-detail";
import FoundryModelsRoute from "#/routes/foundry-models";
import FoundryAgentsRoute from "#/routes/foundry-agents";
import FoundryWorkflowsRoute from "#/routes/foundry-workflows";
import FoundryPermissionsRoute from "#/routes/foundry-permissions";
import FoundryNewProjectRoute from "#/routes/foundry-new-project";
import FoundryActivityRoute from "#/routes/foundry-activity";

const mockProviders: ProviderCatalogEntry[] = [
  {
    id: "openai",
    display_name: "OpenAI",
    default_base_url: "https://api.openai.com/v1",
    litellm_prefix: "openai",
    auth_hint: "Create a key at platform.openai.com",
    curated_models: [
      {
        id: "gpt-5.2",
        label: "GPT-5.2",
        reasoning: true,
        coding: true,
        context_window: 256000,
        summary: "Flagship reasoning and coding model.",
      },
    ],
    verified_models: ["gpt-5.2"],
    status: "connected",
    key_configured: true,
    key_fingerprint: "sk-proj-...9f2a",
    base_url: "https://api.openai.com/v1",
    last_error: null,
    verified_at: 1735300000,
  },
  {
    id: "google",
    display_name: "Google Gemini",
    default_base_url:
      "https://generativelanguage.googleapis.com/v1beta/openai/",
    litellm_prefix: "gemini",
    auth_hint: "Create a key in Google AI Studio",
    curated_models: [
      {
        id: "gemini-2.5-pro",
        label: "Gemini 2.5 Pro",
        reasoning: true,
        coding: true,
        context_window: 1000000,
        summary: "High-context multimodal reasoning model.",
      },
    ],
    verified_models: [],
    status: "unconfigured",
    key_configured: false,
    key_fingerprint: null,
    base_url: "https://generativelanguage.googleapis.com/v1beta/openai/",
    last_error: null,
    verified_at: null,
  },
  {
    id: "anthropic",
    display_name: "Anthropic Claude",
    default_base_url: "https://api.anthropic.com",
    litellm_prefix: "anthropic",
    auth_hint: "Create a key in Anthropic Console",
    curated_models: [
      {
        id: "claude-sonnet-4-5",
        label: "Claude Sonnet 4.5",
        reasoning: true,
        coding: true,
        context_window: 200000,
        summary: "Balanced agentic coding and architecture model.",
      },
    ],
    verified_models: [],
    status: "unconfigured",
    key_configured: false,
    key_fingerprint: null,
    base_url: "https://api.anthropic.com",
    last_error: null,
    verified_at: null,
  },
  {
    id: "custom",
    display_name: "Custom",
    default_base_url: "",
    litellm_prefix: "openai",
    auth_hint: "Any OpenAI-compatible endpoint",
    curated_models: [],
    verified_models: [],
    status: "unconfigured",
    key_configured: false,
    key_fingerprint: null,
    base_url: "",
    last_error: null,
    verified_at: null,
  },
];

const mockAgents: AgentAdapterStatus[] = [
  {
    key: "openhands",
    name: "OpenHands Native Agent",
    protocol: "Agent Server REST/WS",
    supported: true,
    available: true,
    status: "ready",
    detail: "Local OpenHands Agent Server is reachable and ready.",
    acp_server: null,
    decoupled_model_selection: true,
    capabilities: ["File Editing", "Terminal Execution", "Diff Review"],
  },
  {
    key: "antigravity",
    name: "Google Antigravity",
    protocol: "Unsupported / Read-Only Probe",
    supported: false,
    available: false,
    status: "unsupported",
    detail:
      "Antigravity Desktop does not expose a documented public control API or ACP protocol.",
    acp_server: null,
    decoupled_model_selection: false,
    capabilities: ["Local Binary Probe"],
    diagnostics: {
      desktop_binary: false,
      agy_cli: false,
      python_sdk_installed: false,
      node_available: true,
    },
  },
];

const mockProjects: FoundryProject[] = [
  {
    id: "proj-alpha",
    name: "Orbital Telemetry UI",
    description: "Real-time dashboard for telemetry streams.",
    idea_prompt: "Build an orbital telemetry console.",
    category: "Web application",
    tech_stack: ["TypeScript", "React", "Tailwind CSS"],
    ui_theme: "foundry-obsidian",
    functionality: "Live telemetry and alerting.",
    spec: {
      overview: "Telemetry overview.",
      architecture: "React frontend + FastAPI backend.",
      requirements: ["Display live status"],
      tasks: [
        {
          title: "Scaffold workspace",
          description: "Set up project files",
          stage: "Architecture",
        },
      ],
    },
    reasoning_provider: "openai",
    reasoning_model: "openai/gpt-5.2",
    agent_key: "openhands",
    workspace_dir: "C:\\workspace\\orbital-telemetry",
    permission_profile_id: "supervised-standard",
    openhands_project_id: "oh-proj-1",
    coordinator_conversation_id: "conv-123",
    status: "running",
    current_stage: "Task Execution",
    build_command: "npm run build",
    test_command: "npm test",
    delivery_summary: "",
    created_at: 1735300100,
    updated_at: 1735300200,
    tasks: [
      {
        id: "task-1",
        project_id: "proj-alpha",
        title: "Scaffold workspace",
        description: "Set up project files",
        stage: "Architecture",
        status: "completed",
        order_index: 0,
        conversation_id: "conv-123",
        error_message: null,
        created_at: 1735300100,
        updated_at: 1735300150,
      },
      {
        id: "task-2",
        project_id: "proj-alpha",
        title: "Implement charts",
        description: "Build telemetry charts",
        stage: "Task Execution",
        status: "in_progress",
        order_index: 1,
        conversation_id: "conv-123",
        error_message: null,
        created_at: 1735300150,
        updated_at: 1735300200,
      },
    ],
    build_runs: [],
  },
];

const mockWorkflows: FoundryWorkflow[] = [
  {
    id: "wf-fullstack",
    name: "Full-Stack Feature Build",
    description:
      "End-to-end spec, implementation, build, and test verification.",
    category: "Engineering",
    prompt_template: "Plan and implement the requested feature cleanly.",
    stages: ["Analyze", "Plan", "Implement", "Verify"],
    default_agent: "openhands",
    default_permission_profile: "supervised-standard",
    is_builtin: true,
    created_at: 1735300000,
    updated_at: 1735300000,
  },
  {
    id: "wf-security",
    name: "Security Audit Playbook",
    description:
      "Static review of auth, secrets handling, and dependency risks.",
    category: "Governance",
    prompt_template: "Audit the repository for security regressions.",
    stages: ["Scan", "Report", "Remediate"],
    default_agent: "openhands",
    default_permission_profile: "strict-supervised",
    is_builtin: true,
    created_at: 1735300000,
    updated_at: 1735300000,
  },
];

const mockProfiles: PermissionProfile[] = [
  {
    id: "supervised-standard",
    name: "Supervised Standard",
    description: "Balanced human-in-the-loop profile for daily engineering.",
    confirmation_mode: "ConfirmRisky",
    risk_threshold: "MEDIUM",
    security_analyzer: "llm",
    rules: {
      workspace_read: "allow",
      workspace_write: "allow",
      terminal_exec: "ask_risky",
      dependency_install: "ask_risky",
      local_server: "allow",
      network_access: "ask_risky",
      external_integrations: "ask",
      git_operations: "ask_risky",
      deploy_publish: "ask",
    },
    high_impact_always_confirm: true,
    is_builtin: true,
    updated_at: 1735300000,
  },
];

const mockActivityEvents: ActivityEventItem[] = [
  {
    id: "evt-1",
    project_id: "proj-alpha",
    event_type: "provider_verified",
    title: "OpenAI provider verified live",
    detail: "Discovered 1 model in 142 ms.",
    status: "success",
    source: "providers",
    created_at: Math.floor(Date.now() / 1000) - 45,
  },
  {
    id: "evt-2",
    project_id: "proj-alpha",
    event_type: "build_passed",
    title: "Build check succeeded",
    detail: "npm run build exited with code 0.",
    status: "passed",
    source: "checks",
    created_at: Math.floor(Date.now() / 1000) - 180,
  },
];

function stubDefaultFoundryApis() {
  vi.spyOn(FoundryApi, "getHealth").mockResolvedValue({
    status: "ok",
    service: "foundry-orchestrator",
    db_path: "C:\\foundry\\state.db",
    agent_server_url: "http://127.0.0.1:8000",
    agent_server_connected: true,
  });
  vi.spyOn(FoundryApi, "getConversationsSummary").mockResolvedValue({
    reachable: true,
    total: 0,
    running: 0,
    waiting: 0,
    recent: [],
    error: null,
  });
  vi.spyOn(FoundryApi, "getProviderCatalog").mockResolvedValue({
    providers: mockProviders,
  });
  vi.spyOn(FoundryApi, "getAgentsStatus").mockResolvedValue({
    agents: mockAgents,
  });
  vi.spyOn(FoundryApi, "listProjects").mockResolvedValue({
    projects: mockProjects,
  });
  vi.spyOn(FoundryApi, "listWorkflows").mockResolvedValue({
    workflows: mockWorkflows,
  });
  vi.spyOn(FoundryApi, "listPermissionProfiles").mockResolvedValue({
    profiles: mockProfiles,
  });
  vi.spyOn(FoundryApi, "listPendingConfirmations").mockResolvedValue({
    pending: [],
  });
  vi.spyOn(FoundryApi, "listActivity").mockResolvedValue({
    events: mockActivityEvents,
  });
  vi.spyOn(FoundryApi, "getSettings").mockResolvedValue({
    preferences: {
      default_workspace_root: "C:\\workspace",
      default_permission_profile: "supervised-standard",
      notifications_enabled: true,
      notify_on_approval: true,
      notify_on_completion: true,
      notify_on_failure: true,
      auto_run_checks: true,
    },
    agent_server_url: "http://127.0.0.1:8000",
  });
}

describe("FOUNDRY theme registry", () => {
  it("sets foundry-obsidian (dark) as the default color theme", () => {
    expect(DEFAULT_COLOR_THEME).toBe("foundry-obsidian");
    expect(COLOR_THEMES["foundry-obsidian"]).toBeDefined();
    expect(COLOR_THEMES["foundry-obsidian"].appearance).toBe("dark");
  });

  it("registers foundry-alabaster with light appearance", () => {
    expect(COLOR_THEMES["foundry-alabaster"]).toBeDefined();
    expect(COLOR_THEMES["foundry-alabaster"].appearance).toBe("light");
  });

  it("returns valid terminal and syntax highlighter theme objects for foundry-obsidian", () => {
    const terminalTheme = getTerminalTheme("foundry-obsidian", "#fff");
    expect(terminalTheme).toBeTypeOf("object");
    expect(terminalTheme).not.toBeNull();
    expect(terminalTheme.foreground).toBe("#fff");
    expect(terminalTheme.cursor).toBe("#fff");
    expect(terminalTheme.background).toBe("rgba(0, 0, 0, 0)");

    const syntaxTheme = getSyntaxHighlighterTheme("foundry-obsidian");
    expect(syntaxTheme).toBeTypeOf("object");
    expect(syntaxTheme).not.toBeNull();
    expect(Object.keys(syntaxTheme).length).toBeGreaterThan(0);
  });
});

describe("FoundryApi client", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("posts to /foundry-api/providers/test and returns parsed verification payload", async () => {
    const mockResponsePayload = {
      provider_id: "openai",
      display_name: "OpenAI",
      connected: true,
      status: "connected",
      latency_ms: 120,
      model_count: 2,
      models: ["gpt-5.2", "gpt-5-mini"],
      key_fingerprint: "sk-proj-...1234",
      base_url: "https://api.openai.com/v1",
      error: null,
      verified_at: 1735300000,
    };

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify(mockResponsePayload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const payload = {
      provider_id: "openai",
      api_key: "sk-test-key",
      save: true,
    };

    const result = await FoundryApi.testProvider(payload);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledWith(
      "/foundry-api/providers/test",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify(payload),
        headers: expect.objectContaining({
          "Content-Type": "application/json",
        }),
      }),
    );
    expect(result).toEqual(mockResponsePayload);
  });

  it("surfaces backend detail errors cleanly when testProvider fails", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ detail: "Invalid API key provided" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      }),
    );

    await expect(
      FoundryApi.testProvider({
        provider_id: "openai",
        api_key: "sk-bad",
        save: false,
      }),
    ).rejects.toThrow("Invalid API key provided");
  });

  it("falls back to HTTP status error when error body is not JSON", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("Bad Gateway", {
        status: 502,
        headers: { "Content-Type": "text/plain" },
      }),
    );

    await expect(
      FoundryApi.testProvider({ provider_id: "custom" }),
    ).rejects.toThrow("HTTP 502");
  });
});

describe("FOUNDRY route components", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    stubDefaultFoundryApis();
  });

  it("renders FoundryDashboardRoute with FOUNDRY title, telemetry, and active projects", async () => {
    renderWithProviders(<FoundryDashboardRoute />);

    expect(
      screen.getByRole("heading", { level: 1, name: "FOUNDRY" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Live Orchestrator Telemetry/i),
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("Orbital Telemetry UI")).toBeInTheDocument();
    });

    expect(screen.getByText("server connected")).toBeInTheDocument();
    expect(screen.getByText("http://127.0.0.1:8000")).toBeInTheDocument();
    expect(screen.getByText("1/2")).toBeInTheDocument();
  });

  it("renders FoundryModelsRoute with all four providers and masked keys only", async () => {
    renderWithProviders(<FoundryModelsRoute />);

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "OpenAI" }),
      ).toBeInTheDocument();
    });

    expect(screen.getAllByText("OpenAI").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Google Gemini")).toBeInTheDocument();
    expect(screen.getByText("Anthropic Claude")).toBeInTheDocument();
    expect(screen.getByText("Custom")).toBeInTheDocument();

    // Fingerprint is displayed; API key field uses password masking by default
    expect(
      screen.getAllByText("sk-proj-...9f2a").length,
    ).toBeGreaterThanOrEqual(1);
    const keyInput = screen.getByPlaceholderText(/saved securely/i);
    expect(keyInput).toHaveAttribute("type", "password");
    expect(keyInput).toHaveValue("");
  });

  it("renders FoundryAgentsRoute with OpenHands Native Agent and honest Antigravity diagnostics", async () => {
    renderWithProviders(<FoundryAgentsRoute />);

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "OpenHands Native Agent" }),
      ).toBeInTheDocument();
    });

    expect(
      screen.getByRole("heading", { name: "Google Antigravity" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Why Antigravity Desktop App is marked unsupported/i),
    ).toBeInTheDocument();
    expect(screen.getByText("desktop_binary")).toBeInTheDocument();
    expect(screen.getByText("agy_cli")).toBeInTheDocument();
    expect(screen.getByText("python_sdk_installed")).toBeInTheDocument();
    expect(screen.getByText("Read-Only Audit")).toBeInTheDocument();
  });

  it("renders FoundryWorkflowsRoute with built-in workflows from FoundryApi.listWorkflows", async () => {
    renderWithProviders(<FoundryWorkflowsRoute />);

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "Full-Stack Feature Build" }),
      ).toBeInTheDocument();
    });

    expect(
      screen.getByRole("heading", { name: "Security Audit Playbook" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Built-in Playbooks \(2\)/i)).toBeInTheDocument();
  });

  it("opens a fresh workflow after cancelling an edit", async () => {
    const user = userEvent.setup();
    renderWithProviders(<FoundryWorkflowsRoute />);
    await user.click(
      await screen.findByRole("button", {
        name: "Edit Full-Stack Feature Build",
      }),
    );
    expect(
      screen.getByRole("dialog", { name: "Edit Workflow" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(
      screen.getAllByRole("button", { name: "Create Custom Workflow" })[0],
    );
    const dialog = screen.getByRole("dialog", {
      name: "Create Custom Workflow",
    });
    expect(within(dialog).getByLabelText("Workflow Name")).toHaveValue("");
    expect(within(dialog).getByLabelText("Prompt Template")).toHaveValue("");
  });

  it("does not present a smoke check as a passed project test", async () => {
    vi.spyOn(FoundryApi, "listProjects").mockResolvedValue({
      projects: [
        {
          ...mockProjects[0],
          build_runs: [
            {
              id: "smoke",
              project_id: mockProjects[0].id,
              kind: "test",
              command: "echo ok",
              status: "passed",
              exit_code: 0,
              stdout: "ok",
              stderr: "",
              duration_ms: 10,
              is_smoke_check: true,
              created_at: 1735300300,
            },
          ],
        },
      ],
    });
    renderWithProviders(<FoundryProjectsRoute />);
    expect(await screen.findByText("test: none")).toBeInTheDocument();
    expect(screen.queryByText("test: passed")).not.toBeInTheDocument();
  });

  it("renders FoundryPermissionsRoute with all 9 permission categories and Emergency Stop button", async () => {
    renderWithProviders(<FoundryPermissionsRoute />);

    expect(screen.getByTestId("foundry-emergency-stop")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Emergency Stop/i }),
    ).toBeInTheDocument();

    const expectedCategories = [
      "Workspace file access",
      "File creation & editing",
      "Terminal execution",
      "Dependency installation",
      "Local server execution",
      "Network access",
      "External integrations",
      "Git operations",
      "Deployment & publishing",
    ];

    await waitFor(() => {
      expect(screen.getByText("Workspace file access")).toBeInTheDocument();
    });

    for (const label of expectedCategories) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });

  it("renders FoundryNewProjectRoute guided wizard across steps A through J", async () => {
    const user = userEvent.setup();
    renderWithProviders(<FoundryNewProjectRoute />);

    const stepNav = screen.getByRole("navigation", {
      name: /Project creation steps/i,
    });
    expect(within(stepNav).getByText("01 // A – C")).toBeInTheDocument();
    expect(within(stepNav).getByText("02 // D – F")).toBeInTheDocument();
    expect(within(stepNav).getByText("03 // G – I")).toBeInTheDocument();
    expect(within(stepNav).getByText("04 // J")).toBeInTheDocument();

    // Step 1: A - C
    expect(screen.getByText(/A \/\/ Idea Prompt/i)).toBeInTheDocument();
    expect(screen.getByText(/B \/\/ Project Name/i)).toBeInTheDocument();
    expect(screen.getByText(/C \/\/ Project Category/i)).toBeInTheDocument();

    // Step 2: D - F
    await user.click(
      within(stepNav).getByRole("button", { name: /02 \/\/ D – F/i }),
    );
    expect(
      screen.getByText(/D \/\/ Preferred Technology Stack/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/E \/\/ UI Theme & Visual Direction/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/F \/\/ Required Functionality & Constraints/i),
    ).toBeInTheDocument();

    // Step 3: G - I
    await user.click(
      within(stepNav).getByRole("button", { name: /03 \/\/ G – I/i }),
    );
    await waitFor(() => {
      expect(
        screen.getByText(/G \/\/ Reasoning Provider & Model/i),
      ).toBeInTheDocument();
    });
    expect(
      screen.getByText(/H \/\/ Execution Coding Agent/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/I \/\/ Workspace Location/i)).toBeInTheDocument();

    // Step 4: J
    await user.click(
      within(stepNav).getByRole("button", { name: /04 \/\/ J/i }),
    );
    expect(
      screen.getByText(/J \/\/ Implementation Specification & Task Graph/i),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(
        screen.getByText(/Consolidated Permission Review \(9 Categories\)/i),
      ).toBeInTheDocument();
    });
  });

  it("renders FoundryActivityRoute with events from FoundryApi.listActivity", async () => {
    renderWithProviders(<FoundryActivityRoute />);

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "OpenAI provider verified live" }),
      ).toBeInTheDocument();
    });

    expect(
      screen.getByRole("heading", { name: "Build check succeeded" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Discovered 1 model in 142 ms."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("npm run build exited with code 0."),
    ).toBeInTheDocument();
  });

  it("includes all FOUNDRY routes including Projects in CommandMenu items", () => {
    const items = createCommandMenuItems({
      toggleSidebar: vi.fn(),
      backendKind: "local",
      includeDesktopSidebarToggle: false,
      agentProfilesAvailable: true,
    });
    const routes = Object.fromEntries(
      items.map((item) => [item.title ?? item.id, item.to]),
    );
    expect(routes["Dashboard"]).toBe("/");
    expect(routes["Projects"]).toBe("/projects");
    expect(routes["New Project"]).toBe("/projects/new");
    expect(routes["AI Models"]).toBe("/models");
    expect(routes["Agents"]).toBe("/agents");
    expect(routes["Workflows"]).toBe("/workflows");
    expect(routes["Permissions"]).toBe("/permissions");
    expect(routes["Activity"]).toBe("/activity");
  });

  it("supports accessible category filtering, multi-field search, and empty states in FoundryProjectsRoute", async () => {
    const user = userEvent.setup();
    renderWithProviders(<FoundryProjectsRoute />);

    await waitFor(() => {
      expect(screen.getByText("Orbital Telemetry UI")).toBeInTheDocument();
    });

    const allPill = screen.getByRole("button", { name: "All" });
    expect(allPill).toHaveAttribute("aria-pressed", "true");

    await user.type(
      screen.getByPlaceholderText(/Search name, stack, model, agent, path/i),
      "nonexistent-xyz",
    );
    expect(
      screen.getByText("No projects match the current filter"),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Reset Filters/i }));
    await waitFor(() => {
      expect(screen.getByText("Orbital Telemetry UI")).toBeInTheDocument();
    });
  });

  it("immediately shows clear Project Not Found UI on 404 without infinite loading", async () => {
    useParamsMock.mockReturnValue({ projectId: "missing-proj-404" } as never);
    vi.spyOn(FoundryApi, "getProject").mockRejectedValue(
      new FoundryApiError(404, "Project not found"),
    );

    renderWithProviders(<FoundryProjectDetailRoute />);

    try {
      await waitFor(() => {
        expect(
          screen.getByRole("heading", { name: "Project Not Found" }),
        ).toBeInTheDocument();
      });
      expect(
        screen.getByRole("link", { name: /Back to Projects/i }),
      ).toHaveAttribute("href", "/projects");
    } finally {
      useParamsMock.mockReturnValue({ conversationId: "test-conversation-id" });
    }
  });

  it("shows Archived/Deleted indicator for missing projects in FoundryActivityRoute", async () => {
    vi.spyOn(FoundryApi, "listActivity").mockResolvedValue({
      events: [
        {
          ...mockActivityEvents[0],
          project_id: "90f156cc13e6440e9a5877fc096b9444",
          project_exists: false,
        },
      ],
    });

    renderWithProviders(<FoundryActivityRoute />);

    await waitFor(() => {
      expect(
        screen.getByText(/Archived \/ Deleted Project/i),
      ).toBeInTheDocument();
    });
  });

  it("selects application default supervised-standard instead of alphabetically first balanced-autonomous", async () => {
    vi.spyOn(FoundryApi, "listPermissionProfiles").mockResolvedValue({
      default_profile_id: "supervised-standard",
      profiles: [
        {
          ...mockProfiles[0],
          id: "balanced-autonomous",
          name: "Balanced Autonomous",
          is_default: false,
        },
        {
          ...mockProfiles[0],
          id: "supervised-standard",
          name: "Supervised Standard",
          is_default: true,
        },
      ],
    });

    renderWithProviders(<FoundryPermissionsRoute />);

    await waitFor(() => {
      expect(
        screen.getByText(/Application default is "supervised-standard"/i),
      ).toBeInTheDocument();
    });
  });

  it("disables AI spec generation in Launch Studio when provider credentials are unverified", async () => {
    const user = userEvent.setup();
    vi.spyOn(FoundryApi, "getProviderCatalog").mockResolvedValue({
      providers: mockProviders.map((p) => ({ ...p, status: "unconfigured" })),
    });

    renderWithProviders(<FoundryNewProjectRoute />);

    await user.type(
      screen.getByLabelText(/A \/\/ Idea Prompt/i),
      "Build a billing dashboard",
    );
    const stepNav = screen.getByRole("navigation", {
      name: /Project creation steps/i,
    });
    await user.click(
      within(stepNav).getByRole("button", { name: /04 \/\/ J/i }),
    );

    const genBtn = await screen.findByRole("button", {
      name: /Generate Specification with AI/i,
    });
    expect(genBtn).toBeDisabled();
    expect(
      screen.getByText(/AI specification generation is disabled because/i),
    ).toBeInTheDocument();
  });

  it("renders FoundryLiquidBackdrop non-interactively with static fallback when WebGL is unavailable", async () => {
    renderWithProviders(<FoundryLiquidBackdrop />);
    const backdrop = await screen.findByTestId("foundry-liquid-backdrop");
    expect(backdrop).toHaveAttribute("aria-hidden", "true");
    expect(backdrop.className).toContain("pointer-events-none");
    expect(backdrop).toHaveAttribute("data-mode", "static-fallback");
  });

  it("renders Verify & Save Connection button with matte styling and zero icons or images", async () => {
    renderWithProviders(<FoundryModelsRoute />);
    const btn = await screen.findByTestId("verify-save-connection-btn");
    expect(btn).toHaveTextContent("Verify & Save Connection");
    expect(btn.className).toContain("foundry-matte-btn");
    expect(btn).toHaveAttribute("data-state", "idle");
    expect(btn.querySelector("svg")).toBeNull();
    expect(btn.querySelector("img")).toBeNull();
  });
});
