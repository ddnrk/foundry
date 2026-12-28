/**
 * Typed frontend client for the FOUNDRY Orchestrator sidecar (`/foundry-api`).
 */

export interface FoundryHealth {
  status: string;
  service: string;
  db_path: string;
  agent_server_url: string;
  agent_server_connected: boolean;
}

export interface ProviderModelCapability {
  id: string;
  label: string;
  reasoning: boolean;
  coding: boolean;
  context_window: number;
  summary: string;
}

export interface ProviderCatalogEntry {
  id: string;
  display_name: string;
  default_base_url: string;
  litellm_prefix: string;
  auth_hint: string;
  curated_models: ProviderModelCapability[];
  verified_models: string[];
  status: "unconfigured" | "connected" | "error";
  key_configured: boolean;
  key_fingerprint: string | null;
  base_url: string;
  last_error: string | null;
  verified_at: number | null;
}

export interface ProviderTestResult {
  provider_id: string;
  display_name: string;
  connected: boolean;
  status: string;
  latency_ms: number;
  model_count: number;
  models: string[];
  key_fingerprint: string;
  base_url: string;
  error: string | null;
  verified_at: number | null;
  agent_server_sync?: {
    synced: boolean;
    connection_id?: string;
    reason?: string;
  };
}

export type AgentCapabilityState =
  | "detected_locally"
  | "available_for_install"
  | "authentication_required"
  | "connected"
  | "execution_verified"
  | "unavailable";

export interface AgentHealthCheck {
  checked: boolean;
  ok: boolean;
  version: string | null;
  latency_ms: number;
  error: string | null;
}

export interface AgentAdapterStatus {
  key: string;
  name: string;
  protocol: string;
  supported: boolean;
  available: boolean;
  execution_verified?: boolean;
  status: string;
  capability_state?: AgentCapabilityState;
  capability_label?: string;
  detail: string;
  acp_server: string | null;
  decoupled_model_selection: boolean;
  binary_path?: string | null;
  npx_fallback?: boolean;
  has_auth?: boolean;
  requirements?: string[];
  limitations?: string[];
  capabilities: string[];
  health_check?: AgentHealthCheck;
  diagnostics?: Record<string, unknown>;
}

export interface FoundryRunEvent {
  id: string;
  project_id: string;
  conversation_id: string | null;
  seq: number | null;
  event_type: string;
  source: string;
  title: string;
  detail: string;
  payload: Record<string, unknown>;
  status: string;
  created_at: number;
}

export interface FoundryTaskItem {
  id: string;
  project_id: string;
  title: string;
  description: string;
  stage: string;
  status: "pending" | "in_progress" | "completed" | "failed";
  order_index: number;
  conversation_id: string | null;
  error_message: string | null;
  created_at: number;
  updated_at: number;
}

export interface FoundryBuildRun {
  id: string;
  project_id: string;
  kind: "build" | "test" | "lint";
  command: string;
  working_dir?: string;
  status: "passed" | "failed";
  exit_code: number | null;
  stdout: string;
  stderr: string;
  duration_ms: number;
  is_smoke_check?: boolean;
  created_at: number;
}

export interface FoundryProjectSpec {
  overview: string;
  architecture: string;
  requirements: string[];
  tasks: Array<{ title: string; description: string; stage: string }>;
  build_command?: string;
  test_command?: string;
  risk_notes?: string[];
}

export interface FoundryProject {
  id: string;
  name: string;
  description: string;
  idea_prompt: string;
  category: string;
  tech_stack: string[];
  ui_theme: string;
  functionality: string;
  spec: FoundryProjectSpec;
  reasoning_provider: string;
  reasoning_model: string;
  agent_key: string;
  workspace_dir: string;
  permission_profile_id: string;
  openhands_project_id: string | null;
  coordinator_conversation_id: string | null;
  status: string;
  current_stage: string;
  build_command: string;
  test_command: string;
  delivery_summary: string;
  created_at: number;
  updated_at: number;
  tasks: FoundryTaskItem[];
  build_runs: FoundryBuildRun[];
  run_events?: FoundryRunEvent[];
}

export interface FoundryWorkflow {
  id: string;
  name: string;
  description: string;
  category: string;
  prompt_template: string;
  stages: string[];
  default_agent: string;
  default_permission_profile: string;
  is_builtin: boolean;
  created_at: number;
  updated_at: number;
}

export interface PermissionProfile {
  id: string;
  name: string;
  description: string;
  confirmation_mode: "AlwaysConfirm" | "ConfirmRisky" | "NeverConfirm";
  risk_threshold: "LOW" | "MEDIUM" | "HIGH";
  security_analyzer: "llm" | "none";
  rules: Record<string, string>;
  high_impact_always_confirm: boolean;
  is_builtin: boolean;
  is_default?: boolean;
  updated_at: number;
}

export interface PendingConfirmationItem {
  conversation_id: string;
  title: string;
  execution_status: string;
  tags: Record<string, string>;
  workspace_dir?: string;
  operation_key?: string;
  action_hash?: string;
  last_action: Record<string, unknown> | null;
}

export interface ActivityEventItem {
  id: string;
  project_id: string | null;
  project_exists?: boolean;
  event_type: string;
  title: string;
  detail: string;
  status: string;
  source: string;
  created_at: number;
}

export interface ModelAvailabilityResult {
  provider_id: string;
  provider_status: string;
  model_id: string;
  availability: "verified" | "curated" | "unverified" | "unavailable";
  verified: boolean;
  curated: boolean;
  available: boolean;
  reason: string | null;
}

export class FoundryApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "FoundryApiError";
    this.status = status;
  }
}

export function isFoundryNotFoundError(err: unknown): boolean {
  return err instanceof FoundryApiError && err.status === 404;
}

export interface FoundryPreferences {
  default_workspace_root: string;
  default_permission_profile: string;
  notifications_enabled: boolean;
  notify_on_approval: boolean;
  notify_on_completion: boolean;
  notify_on_failure: boolean;
  auto_run_checks: boolean;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/foundry-api${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    try {
      const payload = await res.json();
      if (payload?.detail) {
        message =
          typeof payload.detail === "string"
            ? payload.detail
            : JSON.stringify(payload.detail);
      }
    } catch {
      // ignore json parse failure
    }
    throw new FoundryApiError(res.status, message);
  }
  return res.json() as Promise<T>;
}

export const FoundryApi = {
  getHealth: () => request<FoundryHealth>("/health"),

  getConversationsSummary: () =>
    request<{
      reachable: boolean;
      total: number;
      running: number;
      waiting: number;
      recent: Array<{
        id: string;
        title: string;
        execution_status: string;
        tags: Record<string, string>;
      }>;
      error: string | null;
    }>("/conversations/summary"),

  getProviderCatalog: () =>
    request<{ providers: ProviderCatalogEntry[] }>("/providers/catalog"),

  testProvider: (body: {
    provider_id: string;
    api_key?: string;
    base_url?: string;
    save?: boolean;
  }) =>
    request<ProviderTestResult>("/providers/test", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  deleteProvider: (providerId: string) =>
    request<{ deleted: string }>(
      `/providers/${encodeURIComponent(providerId)}`,
      {
        method: "DELETE",
      },
    ),

  getAgentsStatus: () =>
    request<{ agents: AgentAdapterStatus[] }>("/agents/status"),

  checkAgentHealth: (agentKey: string) =>
    request<{ agent: AgentAdapterStatus }>(
      `/agents/${encodeURIComponent(agentKey)}/check`,
      { method: "POST" },
    ),

  validateWorkspace: (workspace_dir: string) =>
    request<{
      valid: boolean;
      resolved_path: string;
      exists: boolean;
      is_git_repo: boolean;
    }>("/projects/validate-workspace", {
      method: "POST",
      body: JSON.stringify({ workspace_dir }),
    }),

  validateModel: (provider_id: string, model_id: string) =>
    request<ModelAvailabilityResult>(
      `/providers/validate-model?provider_id=${encodeURIComponent(provider_id)}&model_id=${encodeURIComponent(model_id)}`,
    ),

  generateSpec: (body: {
    provider_id: string;
    model_id: string;
    project_name: string;
    idea_prompt: string;
    category: string;
    tech_stack: string[];
    ui_theme: string;
    functionality: string;
  }) =>
    request<{
      source: string;
      provider_id: string;
      model_id: string;
      spec: FoundryProjectSpec;
    }>("/projects/generate-spec", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  listProjects: () => request<{ projects: FoundryProject[] }>("/projects"),

  getProject: (projectId: string) =>
    request<{
      project: FoundryProject;
      live: {
        reachable: boolean;
        execution_status?: string;
        conversation?: Record<string, unknown>;
        events?: Array<Record<string, unknown>>;
        error?: string;
      } | null;
    }>(`/projects/${encodeURIComponent(projectId)}`),

  createProject: (body: {
    name: string;
    description: string;
    idea_prompt: string;
    category: string;
    tech_stack: string[];
    ui_theme: string;
    functionality: string;
    spec: FoundryProjectSpec;
    tasks: Array<{ title: string; description: string; stage: string }>;
    reasoning_provider: string;
    reasoning_model: string;
    agent_key: string;
    workspace_dir: string;
    permission_profile_id: string;
    build_command?: string;
    test_command?: string;
    run_events?: FoundryRunEvent[];
    start_immediately?: boolean;
    status?: "draft" | "ready";
  }) =>
    request<{ project: FoundryProject }>("/projects", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  updateProject: (projectId: string, body: Partial<FoundryProject>) =>
    request<{ project: FoundryProject }>(
      `/projects/${encodeURIComponent(projectId)}`,
      {
        method: "PATCH",
        body: JSON.stringify(body),
      },
    ),

  deleteProject: (projectId: string) =>
    request<{ deleted: string }>(`/projects/${encodeURIComponent(projectId)}`, {
      method: "DELETE",
    }),

  updateTask: (
    projectId: string,
    taskId: string,
    body: Partial<FoundryTaskItem>,
  ) =>
    request<{ task: FoundryTaskItem }>(
      `/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}`,
      {
        method: "PATCH",
        body: JSON.stringify(body),
      },
    ),

  orchestrate: (
    projectId: string,
    action: "start" | "pause" | "resume" | "stop" | "retry",
    instruction?: string,
  ) =>
    request<{ conversation_id?: string; status: string }>(
      `/projects/${encodeURIComponent(projectId)}/orchestrate/${action}`,
      {
        method: "POST",
        body: action === "start" ? JSON.stringify({ instruction }) : undefined,
      },
    ),

  runCheck: (
    projectId: string,
    body: {
      kind: "build" | "test" | "lint";
      command: string;
      confirm_high_impact?: boolean;
    },
  ) =>
    request<FoundryBuildRun>(
      `/projects/${encodeURIComponent(projectId)}/run-check`,
      {
        method: "POST",
        body: JSON.stringify(body),
      },
    ),

  listProjectEvents: (projectId: string) =>
    request<{ events: FoundryRunEvent[] }>(
      `/projects/${encodeURIComponent(projectId)}/events`,
    ),

  getGitChanges: (projectId: string) =>
    request<{
      is_git_repo: boolean;
      status: string;
      diff: string;
      files: string[];
    }>(`/projects/${encodeURIComponent(projectId)}/git-changes`),

  openWorkspace: (projectId: string) =>
    request<{ opened: string }>(
      `/projects/${encodeURIComponent(projectId)}/open-workspace`,
      { method: "POST" },
    ),

  getProjectReport: (projectId: string) =>
    request<{
      project_id: string;
      name: string;
      status: string;
      workspace_dir: string;
      task_summary: {
        total: number;
        completed: number;
        in_progress: number;
        failed: number;
        pending: number;
      };
      latest_build: FoundryBuildRun | null;
      latest_test: FoundryBuildRun | null;
      latest_smoke_check?: FoundryBuildRun | null;
      changed_files: string[];
      live_execution_status: string | null;
      delivery_summary: string;
    }>(`/projects/${encodeURIComponent(projectId)}/report`),

  listWorkflows: () => request<{ workflows: FoundryWorkflow[] }>("/workflows"),

  createWorkflow: (body: {
    name: string;
    description: string;
    category: string;
    prompt_template: string;
    stages: string[];
    default_agent: string;
    default_permission_profile: string;
  }) =>
    request<{ workflow: FoundryWorkflow }>("/workflows", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  updateWorkflow: (
    workflowId: string,
    body: {
      name?: string;
      description?: string;
      category?: string;
      prompt_template?: string;
      stages?: string[];
      default_agent?: string;
      default_permission_profile?: string;
    },
  ) =>
    request<{ workflow: FoundryWorkflow }>(
      `/workflows/${encodeURIComponent(workflowId)}`,
      {
        method: "PATCH",
        body: JSON.stringify(body),
      },
    ),

  deleteWorkflow: (workflowId: string) =>
    request<{ deleted: string }>(
      `/workflows/${encodeURIComponent(workflowId)}`,
      {
        method: "DELETE",
      },
    ),

  runWorkflow: (
    workflowId: string,
    body: {
      project_id?: string;
      workspace_dir?: string;
      provider_id?: string;
      model_id?: string;
      agent_key?: string;
    },
  ) =>
    request<Record<string, unknown>>(
      `/workflows/${encodeURIComponent(workflowId)}/run`,
      {
        method: "POST",
        body: JSON.stringify(body),
      },
    ),

  listPermissionProfiles: () =>
    request<{ profiles: PermissionProfile[]; default_profile_id?: string }>(
      "/permissions/profiles",
    ),

  updatePermissionProfile: (
    profileId: string,
    body: Partial<PermissionProfile>,
  ) =>
    request<{ profile: PermissionProfile }>(
      `/permissions/profiles/${encodeURIComponent(profileId)}`,
      {
        method: "PUT",
        body: JSON.stringify(body),
      },
    ),

  listPendingConfirmations: () =>
    request<{ pending: PendingConfirmationItem[] }>("/permissions/pending"),

  respondPermission: (body: {
    conversation_id: string;
    accept: boolean;
    reason?: string;
    project_id?: string;
    expected_workspace_dir?: string;
    expected_action_hash?: string;
  }) =>
    request<{ accepted: boolean; conversation_id: string }>(
      "/permissions/respond",
      {
        method: "POST",
        body: JSON.stringify(body),
      },
    ),

  emergencyStop: () =>
    request<{
      stopped_conversations: string[];
      failed_stops?: Array<{ conversation_id: string; error: string }>;
      affected_projects?: string[];
      agent_server_reachable?: boolean;
    }>("/permissions/emergency-stop", {
      method: "POST",
    }),

  listActivity: (projectId?: string) =>
    request<{ events: ActivityEventItem[] }>(
      projectId
        ? `/activity?project_id=${encodeURIComponent(projectId)}`
        : "/activity",
    ),

  getSettings: () =>
    request<{ preferences: FoundryPreferences; agent_server_url: string }>(
      "/settings",
    ),

  updateSettings: (prefs: Partial<FoundryPreferences>) =>
    request<{ preferences: FoundryPreferences }>("/settings", {
      method: "PATCH",
      body: JSON.stringify(prefs),
    }),
};
