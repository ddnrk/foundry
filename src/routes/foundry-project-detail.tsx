import React from "react";
import { useParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ExternalLink,
  FileCode2,
  FileText,
  FolderOpen,
  GitBranch,
  Layers,
  ListChecks,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Square,
  Terminal,
  X,
  XCircle,
} from "lucide-react";
import {
  FoundryApi,
  isFoundryNotFoundError,
  type FoundryBuildRun,
  type FoundryProject,
  type FoundryRunEvent,
  type FoundryTaskItem,
  type PermissionProfile,
} from "#/api/foundry-service";
import { FOUNDRY_CHROME_ASSETS } from "#/components/features/foundry/chrome-graphics";
import {
  EmergencyStopButton,
  FoundryPageShell,
  FoundryStatusPill,
} from "#/components/features/foundry/foundry-shell";
import { NavigationLink } from "#/components/shared/navigation-link";
import { cn } from "#/utils/utils";

const PIPELINE_STAGES = [
  "Specification",
  "Architecture",
  "Task Generation",
  "Task Execution",
  "File Creation & Editing",
  "Dependency Install",
  "Build Execution",
  "Automated Testing",
  "Error Diagnosis",
  "Error Correction",
  "Final Verification",
  "Delivery Summary",
] as const;

type WorkspaceTab =
  | "overview"
  | "requirements"
  | "tasks"
  | "files"
  | "builds"
  | "activity"
  | "permissions"
  | "report";

const TABS: Array<{
  id: WorkspaceTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "overview", label: "Overview & Live", icon: Terminal },
  { id: "requirements", label: "Requirements & Arch", icon: Layers },
  { id: "tasks", label: "Tasks", icon: ListChecks },
  { id: "files", label: "Files & Changes", icon: GitBranch },
  { id: "builds", label: "Builds & Tests", icon: FileCode2 },
  { id: "activity", label: "Logs & Activity", icon: Activity },
  { id: "permissions", label: "Permissions", icon: ShieldCheck },
  { id: "report", label: "Delivery Report", icon: FileText },
];

const PERMISSION_LABELS: Record<string, string> = {
  workspace_read: "Workspace Read",
  workspace_write: "Workspace Write",
  terminal_exec: "Terminal Execution",
  dependency_install: "Dependency Install",
  local_server: "Local Servers",
  network_access: "Network Access",
  external_integrations: "External Integrations",
  git_operations: "Git Operations",
  deploy_publish: "Deploy & Publish",
};

const TASK_STATUS_COLUMNS: Array<{
  key: FoundryTaskItem["status"];
  label: string;
}> = [
  { key: "pending", label: "Pending" },
  { key: "in_progress", label: "In Progress" },
  { key: "completed", label: "Completed" },
  { key: "failed", label: "Failed" },
];

function computeStageStates(project: FoundryProject): Array<{
  name: string;
  state: "completed" | "active" | "failed" | "upcoming";
}> {
  const latestCheck = (kind: "build" | "test") =>
    project.build_runs.find((run) => run.kind === kind && !run.is_smoke_check);
  const build = latestCheck("build");
  const test = latestCheck("test");
  const tasksComplete =
    project.tasks.length > 0 &&
    project.tasks.every((task) => task.status === "completed");
  const evidence: Record<string, boolean> = {
    Specification: Boolean(
      project.spec?.overview || project.spec?.requirements?.length,
    ),
    Architecture: Boolean(project.spec?.architecture?.trim()),
    "Task Generation": project.tasks.length > 0,
    "Task Execution": tasksComplete,
    "Build Execution": build?.status === "passed",
    "Automated Testing": test?.status === "passed",
    "Delivery Summary": Boolean(project.delivery_summary?.trim()),
  };
  return PIPELINE_STAGES.map((name) => {
    const check =
      name === "Build Execution"
        ? build
        : name === "Automated Testing"
          ? test
          : undefined;
    if (check?.status === "failed") return { name, state: "failed" as const };
    if (evidence[name]) return { name, state: "completed" as const };
    if (
      project.status === "running" &&
      project.current_stage.toLowerCase() === name.toLowerCase()
    ) {
      return { name, state: "active" as const };
    }
    return { name, state: "upcoming" as const };
  });
}

function formatEventText(event: Record<string, unknown>): {
  kind: string;
  source: string;
  body: string;
  timestamp: string | null;
  isError: boolean;
} {
  const kind = String(event.kind ?? event.type ?? event.action ?? "event");
  const source = String(event.source ?? "agent-server");
  const timestamp =
    typeof event.timestamp === "string" ? event.timestamp : null;

  let body = "";
  const llmMsg = event.llm_message;
  if (llmMsg && typeof llmMsg === "object") {
    const content = (llmMsg as Record<string, unknown>).content;
    if (Array.isArray(content)) {
      body = content
        .map((part) => {
          if (part && typeof part === "object") {
            const text = (part as Record<string, unknown>).text;
            return typeof text === "string" ? text : "";
          }
          return "";
        })
        .filter(Boolean)
        .join(" ");
    } else if (typeof content === "string") {
      body = content;
    }
  }
  if (!body && typeof event.message === "string") body = event.message;
  if (!body && typeof event.summary === "string") body = event.summary;
  if (!body && typeof event.error === "string") body = event.error;
  if (!body && event.action && typeof event.action === "object") {
    const actionObj = event.action as Record<string, unknown>;
    body = String(
      actionObj.command ??
        actionObj.path ??
        actionObj.kind ??
        JSON.stringify(actionObj),
    );
  }
  if (!body) {
    try {
      body = JSON.stringify(event);
    } catch {
      body = "[unserializable event]";
    }
  }

  const lowerKind = kind.toLowerCase();
  const isError =
    lowerKind.includes("error") ||
    lowerKind.includes("fail") ||
    typeof event.error === "string";

  return { kind, source, body: body.slice(0, 600), timestamp, isError };
}

function BuildRunCard({ run }: { run: FoundryBuildRun }) {
  const [expanded, setExpanded] = React.useState(run.status === "failed");
  return (
    <div className="rounded-xl border border-dashed border-border bg-surface/40">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-surface-raised/50"
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <FoundryStatusPill status={run.status} />
          <span className="foundry-micro rounded-full border border-border-subtle px-2 py-0.5 text-[10px] text-muted">
            {run.kind}
          </span>
          {run.is_smoke_check ? (
            <span className="rounded-full border border-amber-400/40 bg-amber-400/10 px-2 py-0.5 text-[10px] font-medium text-amber-200">
              Smoke Check Only
            </span>
          ) : null}
          <code className="font-mono text-xs text-foreground">
            {run.command}
          </code>
        </div>
        <div className="flex items-center gap-4 font-mono text-[11px] text-muted">
          <span>exit: {run.exit_code ?? "—"}</span>
          <span>{run.duration_ms} ms</span>
          <span>
            {new Date(run.created_at * 1000).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
            })}
          </span>
        </div>
      </button>
      {expanded ? (
        <div className="space-y-3 border-t border-dashed border-border p-4">
          {run.working_dir ? (
            <div className="font-mono text-[11px] text-muted">
              cwd: <span className="text-foreground">{run.working_dir}</span>
            </div>
          ) : null}
          {run.is_smoke_check ? (
            <p className="text-xs text-amber-200/90">
              Note: Simple print/echo commands do not validate an application
              build or test suite.
            </p>
          ) : null}
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <div className="space-y-1.5">
              <span className="foundry-micro text-[10px] text-muted">
                stdout
              </span>
              <pre className="max-h-60 overflow-auto rounded-lg bg-surface-deep p-3 font-mono text-[11px] leading-relaxed text-text-secondary">
                {run.stdout || "(empty)"}
              </pre>
            </div>
            <div className="space-y-1.5">
              <span className="foundry-micro text-[10px] text-muted">
                stderr
              </span>
              <pre className="max-h-60 overflow-auto rounded-lg bg-surface-deep p-3 font-mono text-[11px] leading-relaxed text-rose-200/90">
                {run.stderr || "(empty)"}
              </pre>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function useConversationEventStream(
  conversationId: string | null | undefined,
  enabled: boolean,
  onLifecycleSignal: () => void,
) {
  const [wsState, setWsState] = React.useState<
    "idle" | "connecting" | "connected" | "reconnecting" | "closed"
  >("idle");
  const [streamEvents, setStreamEvents] = React.useState<
    Array<Record<string, unknown>>
  >([]);
  const seenSeqRef = React.useRef<Set<number>>(new Set());
  const retryCountRef = React.useRef(0);

  React.useEffect(() => {
    setStreamEvents([]);
    seenSeqRef.current.clear();
    retryCountRef.current = 0;

    if (
      !conversationId ||
      !enabled ||
      typeof window === "undefined" ||
      typeof WebSocket === "undefined"
    ) {
      setWsState("idle");
      return;
    }

    let cancelled = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = (isReconnect: boolean) => {
      if (cancelled) return;
      setWsState(isReconnect ? "reconnecting" : "connecting");
      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const maxSeq =
        seenSeqRef.current.size > 0
          ? Math.max(...Array.from(seenSeqRef.current))
          : null;
      const qs = maxSeq !== null ? `?after_seq=${maxSeq}` : "";
      const url = `${protocol}//${window.location.host}/sockets/session/${encodeURIComponent(conversationId)}${qs}`;
      try {
        ws = new WebSocket(url);
      } catch {
        setWsState("reconnecting");
        return;
      }

      ws.onopen = () => {
        if (cancelled) return;
        retryCountRef.current = 0;
        setWsState("connected");
      };

      ws.onmessage = (msg) => {
        if (cancelled) return;
        try {
          const frame = JSON.parse(String(msg.data)) as Record<string, unknown>;
          if (
            frame.type === "durable" &&
            frame.event &&
            typeof frame.event === "object"
          ) {
            const seq = typeof frame.seq === "number" ? frame.seq : null;
            if (seq !== null) {
              if (seenSeqRef.current.has(seq)) return;
              seenSeqRef.current.add(seq);
            }
            const ev = {
              ...(frame.event as Record<string, unknown>),
              ...(seq !== null ? { seq } : {}),
            };
            setStreamEvents((prev) => [...prev.slice(-120), ev]);
            onLifecycleSignal();
          } else if (
            frame.type === "transient" &&
            frame.event &&
            typeof frame.event === "object"
          ) {
            setStreamEvents((prev) => [
              ...prev.slice(-120),
              frame.event as Record<string, unknown>,
            ]);
          } else if (frame.type === "error") {
            setStreamEvents((prev) => [
              ...prev.slice(-120),
              {
                kind: "StreamError",
                error: frame.detail ?? "Session stream error",
                source: "websocket",
              },
            ]);
          }
        } catch {
          // ignore malformed non-JSON frame
        }
      };

      ws.onclose = (ev) => {
        if (cancelled) return;
        if (ev.code === 1000) {
          setWsState("closed");
          return;
        }
        setWsState("reconnecting");
        const delay = Math.min(
          12000,
          1200 * Math.pow(1.6, retryCountRef.current),
        );
        retryCountRef.current += 1;
        reconnectTimer = setTimeout(() => connect(true), delay);
      };
    };

    connect(false);
    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws) {
        try {
          ws.close(1000, "unmount");
        } catch {
          // ignore
        }
      }
    };
  }, [conversationId, enabled, onLifecycleSignal]);

  return { wsState, streamEvents };
}

export default function FoundryProjectDetailRoute() {
  const { projectId = "" } = useParams<{ projectId: string }>();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = React.useState<WorkspaceTab>("overview");
  const [feedback, setFeedback] = React.useState<{
    tone: "error" | "success";
    text: string;
  } | null>(null);

  // Editable spec & assignment state
  const [specOverview, setSpecOverview] = React.useState("");
  const [specArchitecture, setSpecArchitecture] = React.useState("");
  const [specRequirementsText, setSpecRequirementsText] = React.useState("");
  const [assignedProvider, setAssignedProvider] = React.useState("");
  const [assignedModel, setAssignedModel] = React.useState("");
  const [assignedAgent, setAssignedAgent] = React.useState("");
  const [assignedProfile, setAssignedProfile] = React.useState("");

  // Check runner state
  const [checkKind, setCheckKind] = React.useState<"build" | "test" | "lint">(
    "build",
  );
  const [checkCommand, setCheckCommand] = React.useState("");

  // Delivery summary editor
  const [deliveryDraft, setDeliveryDraft] = React.useState("");
  const [rejectReason, setRejectReason] = React.useState("");

  const projectQuery = useQuery({
    queryKey: ["foundry", "project", projectId],
    queryFn: () => FoundryApi.getProject(projectId),
    enabled: Boolean(projectId),
    retry: (failureCount, err) =>
      isFoundryNotFoundError(err) ? false : failureCount < 1,
    refetchInterval: (query) => (query.state.error ? false : 5000),
  });

  const providersQuery = useQuery({
    queryKey: ["foundry", "providers"],
    queryFn: FoundryApi.getProviderCatalog,
  });

  const agentsQuery = useQuery({
    queryKey: ["foundry", "agents"],
    queryFn: FoundryApi.getAgentsStatus,
  });

  const profilesQuery = useQuery({
    queryKey: ["foundry", "permissions", "profiles"],
    queryFn: FoundryApi.listPermissionProfiles,
  });

  const gitQuery = useQuery({
    queryKey: ["foundry", "project", projectId, "git"],
    queryFn: () => FoundryApi.getGitChanges(projectId),
    enabled: Boolean(projectId) && activeTab === "files",
  });

  const activityQuery = useQuery({
    queryKey: ["foundry", "project", projectId, "activity"],
    queryFn: () => FoundryApi.listActivity(projectId),
    enabled:
      Boolean(projectId) &&
      (activeTab === "activity" || activeTab === "overview"),
    refetchInterval: activeTab === "activity" ? 6000 : false,
  });

  const reportQuery = useQuery({
    queryKey: ["foundry", "project", projectId, "report"],
    queryFn: () => FoundryApi.getProjectReport(projectId),
    enabled: Boolean(projectId) && activeTab === "report",
  });

  const project = projectQuery.data?.project;
  const live = projectQuery.data?.live ?? null;

  // Hydrate editable fields when project first loads / changes id
  const hydratedIdRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (project && hydratedIdRef.current !== project.id) {
      hydratedIdRef.current = project.id;
      setSpecOverview(project.spec?.overview ?? "");
      setSpecArchitecture(project.spec?.architecture ?? "");
      setSpecRequirementsText((project.spec?.requirements ?? []).join("\n"));
      setAssignedProvider(project.reasoning_provider);
      setAssignedModel(project.reasoning_model);
      setAssignedAgent(project.agent_key);
      setAssignedProfile(project.permission_profile_id);
      setCheckCommand(project.build_command || "npm run build");
      setDeliveryDraft(project.delivery_summary ?? "");
    }
  }, [project]);

  const invalidateProject = React.useCallback(() => {
    void queryClient.invalidateQueries({
      queryKey: ["foundry", "project", projectId],
    });
    void queryClient.invalidateQueries({ queryKey: ["foundry", "projects"] });
    void queryClient.invalidateQueries({ queryKey: ["foundry", "activity"] });
    void queryClient.invalidateQueries({
      queryKey: ["foundry", "project", projectId, "report"],
    });
  }, [queryClient, projectId]);

  const { wsState, streamEvents } = useConversationEventStream(
    project?.coordinator_conversation_id,
    Boolean(project?.coordinator_conversation_id),
    invalidateProject,
  );

  const orchestrateMutation = useMutation({
    mutationFn: (action: "start" | "pause" | "resume" | "stop" | "retry") =>
      FoundryApi.orchestrate(projectId, action),
    onSuccess: (res, action) => {
      setFeedback({
        tone: "success",
        text: `Action "${action}" dispatched (${res.status}).`,
      });
      invalidateProject();
    },
    onError: (err) => {
      setFeedback({
        tone: "error",
        text:
          err instanceof Error ? err.message : "Orchestration command failed.",
      });
    },
  });

  const openWorkspaceMutation = useMutation({
    mutationFn: () => FoundryApi.openWorkspace(projectId),
    onSuccess: (res) => {
      setFeedback({ tone: "success", text: `Opened workspace: ${res.opened}` });
    },
    onError: (err) => {
      setFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "Failed to open folder.",
      });
    },
  });

  const updateProjectMutation = useMutation({
    mutationFn: (body: Partial<FoundryProject>) =>
      FoundryApi.updateProject(projectId, body),
    onSuccess: () => {
      setFeedback({ tone: "success", text: "Project settings saved." });
      invalidateProject();
    },
    onError: (err) => {
      setFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "Failed to save changes.",
      });
    },
  });

  const updateTaskMutation = useMutation({
    mutationFn: ({
      taskId,
      status,
    }: {
      taskId: string;
      status: FoundryTaskItem["status"];
    }) => FoundryApi.updateTask(projectId, taskId, { status }),
    onSuccess: () => {
      invalidateProject();
    },
    onError: (err) => {
      setFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "Failed to update task.",
      });
    },
  });

  const runCheckMutation = useMutation({
    mutationFn: (payload: {
      kind: "build" | "test" | "lint";
      command: string;
    }) => FoundryApi.runCheck(projectId, payload),
    onSuccess: (run) => {
      setFeedback({
        tone: run.status === "passed" ? "success" : "error",
        text: `${run.kind.toUpperCase()} ${run.status} (exit ${run.exit_code ?? "—"}, ${run.duration_ms}ms)`,
      });
      invalidateProject();
    },
    onError: (err) => {
      setFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "Check execution failed.",
      });
    },
  });

  const respondPermissionMutation = useMutation({
    mutationFn: ({ accept }: { accept: boolean }) =>
      FoundryApi.respondPermission({
        conversation_id: project?.coordinator_conversation_id ?? "",
        accept,
        reason: accept ? undefined : rejectReason.trim() || "Rejected by user",
        project_id: projectId,
      }),
    onSuccess: (res) => {
      setRejectReason("");
      setFeedback({
        tone: "success",
        text: res.accepted
          ? "Pending confirmation approved."
          : "Pending confirmation rejected.",
      });
      invalidateProject();
    },
    onError: (err) => {
      setFeedback({
        tone: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to respond to confirmation.",
      });
    },
  });

  if (projectQuery.isLoading) {
    return (
      <FoundryPageShell
        indexCode="PROJECT WORKSPACE"
        eyebrow="LOADING"
        title="Loading..."
      >
        <div className="space-y-4">
          <div className="skeleton h-16 w-full" />
          <div className="skeleton h-40 w-full" />
          <div className="skeleton h-64 w-full" />
        </div>
      </FoundryPageShell>
    );
  }

  if (projectQuery.isError || !project) {
    const isNotFound = !projectId || isFoundryNotFoundError(projectQuery.error);
    return (
      <FoundryPageShell
        indexCode="PROJECT WORKSPACE"
        eyebrow={isNotFound ? "RECORD UNAVAILABLE" : "LOAD FAILURE"}
        title={isNotFound ? "Project Not Found" : "Could Not Load Project"}
        subtitle={
          isNotFound
            ? "This project record is no longer present in the local FOUNDRY directory."
            : "The orchestrator backend returned an unexpected error while loading this project."
        }
        actions={
          <>
            <NavigationLink
              to="/projects"
              className="inline-flex items-center gap-2 rounded-full bg-[var(--oh-accent)] px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.14em] text-white transition hover:brightness-110"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Projects
            </NavigationLink>
            <NavigationLink
              to="/activity"
              className="inline-flex items-center gap-2 rounded-full border border-border px-4 py-2.5 text-xs font-medium uppercase tracking-[0.14em] text-foreground transition hover:border-[var(--oh-accent)]"
            >
              View Activity Feed
            </NavigationLink>
          </>
        }
      >
        <div
          role="alert"
          className="space-y-3 rounded-xl border border-dashed border-rose-500/45 bg-rose-500/10 p-6 text-sm text-rose-100"
        >
          <p className="font-semibold">
            {isNotFound
              ? `No active project found with ID "${projectId}".`
              : projectQuery.error instanceof Error
                ? projectQuery.error.message
                : "This project record does not exist or could not be fetched."}
          </p>
          <p className="text-xs leading-relaxed text-rose-200/85">
            {isNotFound
              ? "If you followed a historical link from Activity, the project was likely deleted after those events were recorded. Audit events are retained for traceability while files remain untouched in their workspace folder."
              : "Verify that the FOUNDRY orchestrator backend (:18002) is running and retry."}
          </p>
        </div>
      </FoundryPageShell>
    );
  }

  const stageStates = computeStageStates(project);
  const profiles: PermissionProfile[] = profilesQuery.data?.profiles ?? [];
  const activeProfile = profiles.find(
    (p) => p.id === project.permission_profile_id,
  );
  const providers = providersQuery.data?.providers ?? [];
  const agents = agentsQuery.data?.agents ?? [];
  const persistedRunEvents: Array<Record<string, unknown>> = (
    project.run_events ?? []
  ).map((ev: FoundryRunEvent) => ({
    kind: ev.event_type,
    source: ev.source,
    summary: `${ev.title}${ev.detail ? ` — ${ev.detail}` : ""}`,
    timestamp: new Date(ev.created_at * 1000).toISOString(),
    seq: ev.seq ?? undefined,
  }));
  const liveEvents = (() => {
    const baseEvents = (live?.events ?? []) as Array<Record<string, unknown>>;
    const combined = [
      ...persistedRunEvents.slice().reverse(),
      ...baseEvents,
      ...streamEvents,
    ];
    const seenKeys = new Set<string>();
    const deduped: Array<Record<string, unknown>> = [];
    for (const ev of combined) {
      const seq = typeof ev.seq === "number" ? `seq:${ev.seq}` : null;
      const fallback = `${String(ev.kind ?? "")}:${String(ev.timestamp ?? "")}:${String(ev.summary ?? "")}`;
      const key = seq ?? fallback;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        deduped.push(ev);
      }
    }
    return deduped;
  })();
  const waitingForConfirmation =
    project.status === "waiting_for_approval" ||
    live?.execution_status === "WAITING_FOR_CONFIRMATION";
  const hasConversation = Boolean(project.coordinator_conversation_id);
  const isRunning =
    project.status === "running" ||
    project.status === "queued" ||
    project.status === "in_progress" ||
    live?.execution_status === "RUNNING";
  const isPaused =
    project.status === "paused" || live?.execution_status === "PAUSED";
  const selectedAgent = agents.find((agent) => agent.key === project.agent_key);
  const selectedProvider = providers.find(
    (provider) => provider.id === project.reasoning_provider,
  );
  const startBlockedReason =
    isRunning || isPaused || waitingForConfirmation
      ? "Stop or resume the current execution before starting another."
      : !selectedAgent?.available
        ? "Configure an available coding agent before starting."
        : project.agent_key === "openhands" &&
            (selectedProvider?.status !== "connected" ||
              !project.reasoning_model.trim())
          ? "Verify the selected provider and model in AI Models before starting."
          : null;

  const completedCount = project.tasks.filter(
    (t) => t.status === "completed",
  ).length;

  return (
    <FoundryPageShell
      indexCode="PROJECT WORKSPACE"
      eyebrow={project.category}
      title={project.name}
      subtitle={project.description || project.idea_prompt}
      heroImage={FOUNDRY_CHROME_ASSETS.linksAccent}
      heroImageClassName="object-right opacity-70"
      actions={
        <>
          <NavigationLink
            to="/projects"
            className="inline-flex items-center gap-1.5 rounded-full border border-border px-3.5 py-2 text-[11px] font-medium uppercase tracking-[0.12em] text-muted transition hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Directory
          </NavigationLink>
          <EmergencyStopButton />
        </>
      }
    >
      {/* Status & Badges Strip */}
      <section className="flex flex-wrap items-center gap-2.5 border-b border-dashed border-border pb-5">
        <FoundryStatusPill status={project.status} />
        {live?.execution_status ? (
          <FoundryStatusPill
            status={
              live.execution_status === "WAITING_FOR_CONFIRMATION"
                ? "warning"
                : live.execution_status.toLowerCase()
            }
            label={`live: ${live.execution_status}`}
          />
        ) : null}
        <span className="foundry-micro rounded-full border border-border-subtle bg-surface px-3 py-1 text-[10px] text-text-secondary">
          Model: {project.reasoning_provider} / {project.reasoning_model}
        </span>
        <span className="foundry-micro rounded-full border border-border-subtle bg-surface px-3 py-1 text-[10px] text-text-secondary">
          Agent: {project.agent_key}
        </span>
        <span
          className="foundry-micro max-w-sm truncate rounded-full border border-border-subtle px-3 py-1 text-[10px] text-muted"
          title={project.workspace_dir}
        >
          {project.workspace_dir}
        </span>
        <span className="foundry-micro ml-auto text-[10px] text-muted">
          Tasks {completedCount}/{project.tasks.length}
        </span>
      </section>

      {/* Control Bar */}
      <section className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          disabled={
            orchestrateMutation.isPending || Boolean(startBlockedReason)
          }
          title={startBlockedReason ?? undefined}
          onClick={() =>
            orchestrateMutation.mutate(hasConversation ? "retry" : "start")
          }
          className="inline-flex items-center gap-2 rounded-full bg-[var(--oh-accent)] px-5 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-white transition hover:brightness-110 disabled:opacity-50"
        >
          {orchestrateMutation.isPending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : hasConversation ? (
            <RotateCcw className="h-3.5 w-3.5" />
          ) : (
            <Play className="h-3.5 w-3.5" />
          )}
          {hasConversation ? "Retry / Restart" : "Start Autonomous Build"}
        </button>

        <button
          type="button"
          disabled={
            orchestrateMutation.isPending || !hasConversation || !isRunning
          }
          onClick={() => orchestrateMutation.mutate("pause")}
          className="inline-flex items-center gap-1.5 rounded-full border border-border px-4 py-2 text-xs font-medium uppercase tracking-[0.12em] text-foreground transition hover:border-amber-400/60 disabled:opacity-40"
        >
          <Pause className="h-3.5 w-3.5" />
          Pause
        </button>

        <button
          type="button"
          disabled={
            orchestrateMutation.isPending || !hasConversation || !isPaused
          }
          onClick={() => orchestrateMutation.mutate("resume")}
          className="inline-flex items-center gap-1.5 rounded-full border border-border px-4 py-2 text-xs font-medium uppercase tracking-[0.12em] text-foreground transition hover:border-emerald-400/60 disabled:opacity-40"
        >
          <Play className="h-3.5 w-3.5" />
          Resume
        </button>

        <button
          type="button"
          disabled={orchestrateMutation.isPending || !hasConversation}
          onClick={() => orchestrateMutation.mutate("stop")}
          className="inline-flex items-center gap-1.5 rounded-full border border-border px-4 py-2 text-xs font-medium uppercase tracking-[0.12em] text-rose-300 transition hover:border-rose-400/60 disabled:opacity-40"
        >
          <Square className="h-3.5 w-3.5" />
          Stop
        </button>

        <button
          type="button"
          disabled={openWorkspaceMutation.isPending}
          onClick={() => openWorkspaceMutation.mutate()}
          className="inline-flex items-center gap-1.5 rounded-full border border-border px-4 py-2 text-xs font-medium uppercase tracking-[0.12em] text-text-secondary transition hover:text-foreground disabled:opacity-50"
        >
          <FolderOpen className="h-3.5 w-3.5" />
          Open Workspace
        </button>

        {project.coordinator_conversation_id ? (
          <NavigationLink
            to={`/conversations/${project.coordinator_conversation_id}`}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--oh-accent)]/45 bg-[var(--oh-accent)]/10 px-4 py-2 text-xs font-medium uppercase tracking-[0.12em] text-foreground transition hover:bg-[var(--oh-accent)]/20"
          >
            Open Live Agent Canvas
            <ExternalLink className="h-3.5 w-3.5" />
          </NavigationLink>
        ) : null}
      </section>

      {startBlockedReason ? (
        <p className="text-xs text-muted" role="status">
          {startBlockedReason}
        </p>
      ) : null}

      {/* Feedback Banner */}
      {feedback ? (
        <div
          role={feedback.tone === "error" ? "alert" : "status"}
          className={cn(
            "flex items-center justify-between gap-4 rounded-xl border border-dashed px-4 py-3 text-xs",
            feedback.tone === "error"
              ? "border-rose-500/45 bg-rose-500/10 text-rose-200"
              : "border-emerald-500/40 bg-emerald-500/10 text-emerald-200",
          )}
        >
          <span className="font-mono">{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss notice"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      {/* Confirmation Alert Banner when live session is waiting */}
      {waitingForConfirmation ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-amber-400/50 bg-amber-400/10 px-5 py-4"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
            <div className="space-y-1">
              <p className="foundry-micro text-amber-200">
                Waiting for Confirmation
              </p>
              <p className="text-sm text-foreground">
                The active agent session paused before executing an action that
                matches your permission gate.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab("permissions")}
            className="rounded-full border border-amber-400/60 bg-amber-400/20 px-4 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-amber-100 hover:bg-amber-400/30"
          >
            Review Action
          </button>
        </div>
      ) : null}

      {/* 12-Stage Autonomous Pipeline */}
      <section className="space-y-3 border-y border-dashed border-border py-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="foundry-micro text-muted">Execution Plan</span>
          <span className="foundry-micro text-[10px] text-[var(--oh-accent)]">
            Current: {project.current_stage}
          </span>
        </div>
        <p className="text-xs text-muted">
          Stages are marked complete when recorded evidence is available.
        </p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {stageStates.map((stage, idx) => (
            <div
              key={stage.name}
              className={cn(
                "flex flex-col gap-1 rounded-lg border px-3 py-2 text-left transition",
                stage.state === "completed"
                  ? "border-emerald-500/35 bg-emerald-500/10"
                  : stage.state === "active"
                    ? "border-[var(--oh-accent)] bg-[var(--oh-accent)]/15"
                    : stage.state === "failed"
                      ? "border-rose-500/45 bg-rose-500/10"
                      : "border-dashed border-border-subtle bg-transparent opacity-65",
              )}
            >
              <div className="flex items-center justify-between">
                <span className="foundry-micro text-[9px] text-muted">
                  {String(idx + 1).padStart(2, "0")}
                </span>
                {stage.state === "completed" ? (
                  <Check className="h-3 w-3 text-emerald-400" />
                ) : stage.state === "active" ? (
                  <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--oh-accent)]" />
                ) : stage.state === "failed" ? (
                  <XCircle className="h-3 w-3 text-rose-400" />
                ) : null}
              </div>
              <span className="text-[11px] font-medium leading-tight text-foreground">
                {stage.name}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Workspace Tab Bar */}
      <nav
        aria-label="Project workspace tabs"
        className="flex flex-wrap items-center gap-1.5 border-b border-dashed border-border pb-3"
      >
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[11px] font-medium uppercase tracking-[0.1em] transition",
                active
                  ? "border-[var(--oh-accent)] bg-[var(--oh-accent)]/15 text-foreground"
                  : "border-transparent text-muted hover:border-border hover:text-foreground",
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
              {tab.id === "permissions" && waitingForConfirmation ? (
                <span className="h-1.5 w-1.5 rounded-full bg-amber-300" />
              ) : null}
            </button>
          );
        })}
      </nav>

      {/* TAB: Overview & Live Execution */}
      {activeTab === "overview" ? (
        <section className="foundry-enter grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="foundry-micro text-muted">
                Live Agent Execution Stream &amp; Task Graph
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {wsState !== "idle" ? (
                  <FoundryStatusPill
                    status={
                      wsState === "connected"
                        ? "connected"
                        : wsState === "reconnecting"
                          ? "warning"
                          : "pending"
                    }
                    label={`ws: ${wsState}`}
                  />
                ) : null}
                {live ? (
                  <FoundryStatusPill
                    status={live.reachable ? "connected" : "offline"}
                    label={
                      live.reachable
                        ? (live.execution_status ?? "reachable")
                        : "agent-server unreachable"
                    }
                  />
                ) : (
                  <FoundryStatusPill status="offline" label="not started" />
                )}
              </div>
            </div>

            {/* Stage Execution Graph */}
            <div className="grid grid-cols-2 gap-2 rounded-xl border border-dashed border-border bg-surface/35 p-3.5 sm:grid-cols-3 md:grid-cols-4">
              {stageStates.map((st, idx) => (
                <div
                  key={st.name}
                  className={cn(
                    "flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[11px]",
                    st.state === "completed"
                      ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-200"
                      : st.state === "active"
                        ? "border-[var(--oh-accent)]/60 bg-[var(--oh-accent)]/15 text-[#EDE9FE]"
                        : st.state === "failed"
                          ? "border-rose-500/45 bg-rose-500/10 text-rose-200"
                          : "border-border-subtle bg-canvas-base/40 text-muted",
                  )}
                >
                  <span className="font-mono text-[10px] opacity-70">
                    {String(idx + 1).padStart(2, "0")}
                  </span>
                  <span className="truncate font-medium">{st.name}</span>
                </div>
              ))}
            </div>

            {live?.error ? (
              <div className="rounded-xl border border-dashed border-rose-500/40 bg-rose-500/5 px-4 py-3 font-mono text-xs text-rose-300">
                {live.error}
              </div>
            ) : null}

            {!hasConversation ? (
              <div className="rounded-xl border border-dashed border-border p-8 text-sm text-muted">
                This project has not started an autonomous Agent Server
                conversation yet. Click{" "}
                <strong className="text-foreground">
                  Start Autonomous Build
                </strong>{" "}
                above to launch execution.
              </div>
            ) : liveEvents.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border p-8 text-sm text-muted">
                Conversation{" "}
                <code className="font-mono text-text-secondary">
                  {project.coordinator_conversation_id}
                </code>{" "}
                is linked, but no events have been streamed yet.
              </div>
            ) : (
              <div className="divide-y divide-dashed divide-border rounded-xl border border-dashed border-border bg-surface/40 px-4">
                {liveEvents
                  .slice(-20)
                  .reverse()
                  .map((rawEvent, idx) => {
                    const parsed = formatEventText(rawEvent);
                    return (
                      <div key={idx} className="space-y-1 py-3.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={cn(
                              "foundry-micro rounded-full border px-2 py-0.5 text-[9px]",
                              parsed.isError
                                ? "border-rose-500/40 bg-rose-500/10 text-rose-300"
                                : "border-border-subtle bg-surface-raised text-text-secondary",
                            )}
                          >
                            {parsed.kind}
                          </span>
                          <span className="foundry-micro text-[9px] text-text-subtle">
                            {parsed.source}
                          </span>
                          {parsed.timestamp ? (
                            <span className="ml-auto font-mono text-[10px] text-muted">
                              {parsed.timestamp}
                            </span>
                          ) : null}
                        </div>
                        <p className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-foreground">
                          {parsed.body}
                        </p>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>

          {/* Right Quick Check Runner */}
          <aside className="space-y-6 border-t border-dashed border-border pt-6 lg:col-span-4 lg:border-l lg:border-t-0 lg:pl-7 lg:pt-0">
            <div className="space-y-3">
              <span className="foundry-micro block text-muted">
                Quick Build / Test Runner
              </span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={
                    runCheckMutation.isPending || !project.build_command
                  }
                  onClick={() =>
                    runCheckMutation.mutate({
                      kind: "build",
                      command: project.build_command,
                    })
                  }
                  className="rounded-full border border-border px-3.5 py-1.5 text-[11px] font-medium uppercase tracking-[0.1em] text-foreground transition hover:border-[var(--oh-accent)] disabled:opacity-40"
                >
                  Run Build
                </button>
                <button
                  type="button"
                  disabled={runCheckMutation.isPending || !project.test_command}
                  onClick={() =>
                    runCheckMutation.mutate({
                      kind: "test",
                      command: project.test_command,
                    })
                  }
                  className="rounded-full border border-border px-3.5 py-1.5 text-[11px] font-medium uppercase tracking-[0.1em] text-foreground transition hover:border-[var(--oh-accent)] disabled:opacity-40"
                >
                  Run Tests
                </button>
              </div>
              <div className="space-y-1 font-mono text-[11px] text-muted">
                <p>build: {project.build_command || "(not configured)"}</p>
                <p>test: {project.test_command || "(not configured)"}</p>
              </div>
            </div>

            <div className="space-y-2 border-t border-dashed border-border pt-5">
              <span className="foundry-micro block text-muted">
                Latest Check Results
              </span>
              {project.build_runs.length === 0 ? (
                <p className="text-xs text-muted">No checks executed yet.</p>
              ) : (
                <div className="space-y-2">
                  {project.build_runs.slice(0, 4).map((run) => (
                    <div
                      key={run.id}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="truncate font-mono text-text-secondary">
                        {run.kind}: {run.command}
                      </span>
                      <FoundryStatusPill status={run.status} />
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2 border-t border-dashed border-border pt-5">
              <span className="foundry-micro block text-muted">
                Technology Stack
              </span>
              <div className="flex flex-wrap gap-1.5">
                {project.tech_stack.map((tech) => (
                  <span
                    key={tech}
                    className="rounded-md border border-border-subtle bg-surface px-2 py-0.5 font-mono text-[11px] text-text-secondary"
                  >
                    {tech}
                  </span>
                ))}
              </div>
            </div>
          </aside>
        </section>
      ) : null}

      {/* TAB: Requirements & Architecture */}
      {activeTab === "requirements" ? (
        <section className="foundry-enter space-y-8">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div className="space-y-2">
              <label
                htmlFor="edit-overview"
                className="foundry-micro block text-muted"
              >
                Specification Overview
              </label>
              <textarea
                id="edit-overview"
                rows={5}
                value={specOverview}
                onChange={(e) => setSpecOverview(e.target.value)}
                className="w-full rounded-xl border border-border bg-surface p-3.5 text-sm leading-relaxed text-foreground focus:border-[var(--oh-accent)] focus:outline-none"
              />
            </div>
            <div className="space-y-2">
              <label
                htmlFor="edit-architecture"
                className="foundry-micro block text-muted"
              >
                Architecture
              </label>
              <textarea
                id="edit-architecture"
                rows={5}
                value={specArchitecture}
                onChange={(e) => setSpecArchitecture(e.target.value)}
                className="w-full rounded-xl border border-border bg-surface p-3.5 text-sm leading-relaxed text-foreground focus:border-[var(--oh-accent)] focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="edit-requirements"
              className="foundry-micro block text-muted"
            >
              Requirements (one per line)
            </label>
            <textarea
              id="edit-requirements"
              rows={6}
              value={specRequirementsText}
              onChange={(e) => setSpecRequirementsText(e.target.value)}
              className="w-full rounded-xl border border-border bg-surface p-3.5 font-mono text-xs leading-relaxed text-foreground focus:border-[var(--oh-accent)] focus:outline-none"
            />
          </div>

          {/* Model / Agent / Permission Reassignment */}
          <div className="grid grid-cols-1 gap-4 border-t border-dashed border-border pt-6 md:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-2">
              <label
                htmlFor="reassign-provider"
                className="foundry-micro block text-muted"
              >
                Reasoning Provider
              </label>
              <select
                id="reassign-provider"
                value={assignedProvider}
                onChange={(e) => setAssignedProvider(e.target.value)}
                className="w-full rounded-xl border border-border bg-surface px-3 py-2.5 text-xs text-foreground focus:border-[var(--oh-accent)] focus:outline-none"
              >
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.display_name} ({p.status})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <label
                htmlFor="reassign-model"
                className="foundry-micro block text-muted"
              >
                Reasoning Model
              </label>
              <input
                id="reassign-model"
                type="text"
                value={assignedModel}
                onChange={(e) => setAssignedModel(e.target.value)}
                className="w-full rounded-xl border border-border bg-surface px-3 py-2.5 font-mono text-xs text-foreground focus:border-[var(--oh-accent)] focus:outline-none"
              />
            </div>
            <div className="space-y-2">
              <label
                htmlFor="reassign-agent"
                className="foundry-micro block text-muted"
              >
                Coding Agent
              </label>
              <select
                id="reassign-agent"
                value={assignedAgent}
                onChange={(e) => setAssignedAgent(e.target.value)}
                className="w-full rounded-xl border border-border bg-surface px-3 py-2.5 text-xs text-foreground focus:border-[var(--oh-accent)] focus:outline-none"
              >
                {agents
                  .filter((a) => a.supported)
                  .map((a) => (
                    <option key={a.key} value={a.key}>
                      {a.name} ({a.status})
                    </option>
                  ))}
              </select>
            </div>
            <div className="space-y-2">
              <label
                htmlFor="reassign-profile"
                className="foundry-micro block text-muted"
              >
                Permission Profile
              </label>
              <select
                id="reassign-profile"
                value={assignedProfile}
                onChange={(e) => setAssignedProfile(e.target.value)}
                className="w-full rounded-xl border border-border bg-surface px-3 py-2.5 text-xs text-foreground focus:border-[var(--oh-accent)] focus:outline-none"
              >
                {profiles.map((prof) => (
                  <option key={prof.id} value={prof.id}>
                    {prof.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={updateProjectMutation.isPending}
              onClick={() =>
                updateProjectMutation.mutate({
                  reasoning_provider: assignedProvider,
                  reasoning_model: assignedModel,
                  agent_key: assignedAgent,
                  permission_profile_id: assignedProfile,
                  spec: {
                    ...project.spec,
                    overview: specOverview,
                    architecture: specArchitecture,
                    requirements: specRequirementsText
                      .split("\n")
                      .map((line) => line.trim())
                      .filter(Boolean),
                  },
                })
              }
              className="inline-flex items-center gap-2 rounded-full bg-[var(--oh-accent)] px-6 py-2.5 text-xs font-semibold uppercase tracking-[0.14em] text-white transition hover:brightness-110 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {updateProjectMutation.isPending
                ? "Saving..."
                : "Save Specification & Assignments"}
            </button>
          </div>
        </section>
      ) : null}

      {/* TAB: Tasks Board */}
      {activeTab === "tasks" ? (
        <section className="foundry-enter grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {TASK_STATUS_COLUMNS.map((col) => {
            const colTasks = project.tasks
              .filter((t) => t.status === col.key)
              .sort((a, b) => a.order_index - b.order_index);
            return (
              <div
                key={col.key}
                className="flex flex-col gap-3 rounded-xl border border-dashed border-border bg-surface/30 p-3.5"
              >
                <div className="flex items-center justify-between border-b border-dashed border-border pb-2.5">
                  <span className="foundry-micro text-[10px] text-foreground">
                    {col.label}
                  </span>
                  <span className="font-mono text-xs text-muted">
                    {colTasks.length}
                  </span>
                </div>
                {colTasks.length === 0 ? (
                  <p className="py-4 text-center text-xs text-text-subtle">
                    No tasks
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {colTasks.map((task) => (
                      <article
                        key={task.id}
                        className="space-y-2 rounded-lg border border-border-subtle bg-canvas-base p-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-xs font-semibold leading-snug text-foreground">
                            {task.title}
                          </h3>
                        </div>
                        {task.description ? (
                          <p className="text-[11px] leading-relaxed text-muted">
                            {task.description}
                          </p>
                        ) : null}
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <span className="foundry-micro truncate text-[9px] text-text-subtle">
                            {task.stage}
                          </span>
                          <select
                            aria-label={`Status for ${task.title}`}
                            value={task.status}
                            disabled={updateTaskMutation.isPending}
                            onChange={(e) =>
                              updateTaskMutation.mutate({
                                taskId: task.id,
                                status: e.target
                                  .value as FoundryTaskItem["status"],
                              })
                            }
                            className="rounded-md border border-border bg-surface px-2 py-0.5 font-mono text-[10px] text-text-secondary focus:border-[var(--oh-accent)] focus:outline-none"
                          >
                            <option value="pending">pending</option>
                            <option value="in_progress">in_progress</option>
                            <option value="completed">completed</option>
                            <option value="failed">failed</option>
                          </select>
                        </div>
                        {task.error_message ? (
                          <p className="rounded bg-rose-500/10 px-2 py-1 font-mono text-[10px] text-rose-300">
                            {task.error_message}
                          </p>
                        ) : null}
                      </article>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </section>
      ) : null}

      {/* TAB: Files & Changes (Git Status & Diff) */}
      {activeTab === "files" ? (
        <section className="foundry-enter space-y-5">
          <div className="flex items-center justify-between">
            <span className="foundry-micro text-muted">
              Workspace Git Status &amp; Diff
            </span>
            <button
              type="button"
              onClick={() => void gitQuery.refetch()}
              className="inline-flex items-center gap-1.5 rounded-full border border-border px-3.5 py-1.5 text-[11px] font-medium uppercase tracking-[0.1em] text-foreground hover:border-[var(--oh-accent)]"
            >
              <RefreshCw
                className={cn("h-3 w-3", gitQuery.isFetching && "animate-spin")}
              />
              Refresh
            </button>
          </div>

          {gitQuery.isLoading ? (
            <div className="skeleton h-48 w-full" />
          ) : gitQuery.isError ? (
            <div className="rounded-xl border border-dashed border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-200">
              {gitQuery.error instanceof Error
                ? gitQuery.error.message
                : "Failed to read git changes."}
            </div>
          ) : !gitQuery.data?.is_git_repo ? (
            <div className="rounded-xl border border-dashed border-border p-8 text-sm text-muted">
              Workspace{" "}
              <code className="font-mono text-text-secondary">
                {project.workspace_dir}
              </code>{" "}
              is not currently a Git repository.
            </div>
          ) : (
            <div className="space-y-5">
              <div className="space-y-2">
                <span className="foundry-micro text-[10px] text-muted">
                  Changed Files ({gitQuery.data.files.length})
                </span>
                <pre className="max-h-56 overflow-auto rounded-xl border border-dashed border-border bg-surface-deep p-4 font-mono text-xs leading-relaxed text-text-secondary">
                  {gitQuery.data.status || "Working tree clean."}
                </pre>
              </div>
              <div className="space-y-2">
                <span className="foundry-micro text-[10px] text-muted">
                  git diff
                </span>
                <pre className="max-h-[480px] overflow-auto rounded-xl border border-dashed border-border bg-surface-deep p-4 font-mono text-[11px] leading-relaxed text-foreground">
                  {gitQuery.data.diff || "No unstaged diff output."}
                </pre>
              </div>
            </div>
          )}
        </section>
      ) : null}

      {/* TAB: Builds & Tests */}
      {activeTab === "builds" ? (
        <section className="foundry-enter space-y-6">
          <div className="flex flex-col gap-3 rounded-xl border border-dashed border-border bg-surface/40 p-4 md:flex-row md:items-center">
            <select
              value={checkKind}
              onChange={(e) => {
                const next = e.target.value as "build" | "test" | "lint";
                setCheckKind(next);
                if (next === "build" && project.build_command) {
                  setCheckCommand(project.build_command);
                } else if (next === "test" && project.test_command) {
                  setCheckCommand(project.test_command);
                }
              }}
              aria-label="Check type"
              className="rounded-xl border border-border bg-canvas-base px-3.5 py-2.5 text-xs font-medium text-foreground focus:border-[var(--oh-accent)] focus:outline-none"
            >
              <option value="build">build</option>
              <option value="test">test</option>
              <option value="lint">lint</option>
            </select>
            <input
              type="text"
              value={checkCommand}
              onChange={(e) => setCheckCommand(e.target.value)}
              placeholder="Enter shell command (e.g. npm run build)"
              className="flex-1 rounded-xl border border-border bg-canvas-base px-4 py-2.5 font-mono text-xs text-foreground placeholder:text-muted focus:border-[var(--oh-accent)] focus:outline-none"
            />
            <button
              type="button"
              disabled={runCheckMutation.isPending || !checkCommand.trim()}
              onClick={() =>
                runCheckMutation.mutate({
                  kind: checkKind,
                  command: checkCommand.trim(),
                })
              }
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-[var(--oh-accent)] px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.12em] text-white transition hover:brightness-110 disabled:opacity-50"
            >
              {runCheckMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              Run Check
            </button>
          </div>

          <div className="space-y-3">
            <span className="foundry-micro text-muted">
              Execution History ({project.build_runs.length})
            </span>
            {project.build_runs.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border p-8 text-sm text-muted">
                No build, test, or lint checks recorded for this project yet.
              </p>
            ) : (
              project.build_runs.map((run) => (
                <BuildRunCard key={run.id} run={run} />
              ))
            )}
          </div>
        </section>
      ) : null}

      {/* TAB: Logs & Activity */}
      {activeTab === "activity" ? (
        <section className="foundry-enter space-y-4">
          <div className="flex items-center justify-between">
            <span className="foundry-micro text-muted">
              Project Activity Timeline
            </span>
            <button
              type="button"
              onClick={() => void activityQuery.refetch()}
              className="inline-flex items-center gap-1.5 rounded-full border border-border px-3.5 py-1.5 text-[11px] font-medium uppercase tracking-[0.1em] text-foreground hover:border-[var(--oh-accent)]"
            >
              <RefreshCw
                className={cn(
                  "h-3 w-3",
                  activityQuery.isFetching && "animate-spin",
                )}
              />
              Refresh
            </button>
          </div>
          {activityQuery.isLoading ? (
            <div className="skeleton h-40 w-full" />
          ) : (activityQuery.data?.events ?? []).length === 0 ? (
            <p className="rounded-xl border border-dashed border-border p-8 text-sm text-muted">
              No project-scoped activity events yet.
            </p>
          ) : (
            <div className="divide-y divide-dashed divide-border border-y border-dashed border-border">
              {(activityQuery.data?.events ?? []).map((evt) => (
                <div
                  key={evt.id}
                  className="grid grid-cols-1 gap-2 py-3.5 sm:grid-cols-[150px_1fr_auto] sm:items-start"
                >
                  <span className="font-mono text-[11px] text-muted">
                    {new Date(evt.created_at * 1000).toLocaleString()}
                  </span>
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-foreground">
                        {evt.title}
                      </span>
                      <FoundryStatusPill status={evt.status} />
                    </div>
                    {evt.detail ? (
                      <p className="break-words font-mono text-xs text-muted">
                        {evt.detail}
                      </p>
                    ) : null}
                  </div>
                  <span className="foundry-micro text-[10px] text-text-subtle">
                    {evt.source}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : null}

      {/* TAB: Permissions */}
      {activeTab === "permissions" ? (
        <section className="foundry-enter space-y-6">
          {waitingForConfirmation ? (
            <div className="space-y-4 rounded-xl border border-amber-400/50 bg-amber-400/10 p-5">
              <div className="space-y-1">
                <span className="foundry-micro text-amber-200">
                  Live Pending Confirmation
                </span>
                <h3 className="text-lg font-semibold text-foreground">
                  Approve or Reject Paused Agent Action
                </h3>
                <p className="text-xs text-text-secondary">
                  Conversation{" "}
                  <code className="font-mono">
                    {project.coordinator_conversation_id}
                  </code>{" "}
                  is currently in <code>WAITING_FOR_CONFIRMATION</code>.
                </p>
              </div>
              <input
                type="text"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Optional rejection reason..."
                className="w-full rounded-xl border border-amber-400/35 bg-canvas-base px-4 py-2.5 text-xs text-foreground placeholder:text-muted focus:outline-none"
              />
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={respondPermissionMutation.isPending}
                  onClick={() =>
                    respondPermissionMutation.mutate({ accept: true })
                  }
                  className="inline-flex items-center gap-2 rounded-full bg-emerald-600 px-5 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-white hover:bg-emerald-500 disabled:opacity-50"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Approve Action
                </button>
                <button
                  type="button"
                  disabled={respondPermissionMutation.isPending}
                  onClick={() =>
                    respondPermissionMutation.mutate({ accept: false })
                  }
                  className="inline-flex items-center gap-2 rounded-full border border-rose-500/50 bg-rose-950/40 px-5 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-rose-200 hover:bg-rose-900/60 disabled:opacity-50"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  Reject Action
                </button>
              </div>
            </div>
          ) : null}

          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-1">
                <span className="foundry-micro text-muted">
                  Active Permission Profile
                </span>
                <h3 className="text-xl font-semibold text-foreground">
                  {activeProfile?.name ?? project.permission_profile_id}
                </h3>
                {activeProfile?.description ? (
                  <p className="text-sm text-muted">
                    {activeProfile.description}
                  </p>
                ) : null}
              </div>
              <NavigationLink
                to="/permissions"
                className="foundry-micro rounded-full border border-border px-4 py-2 text-[10px] text-foreground hover:border-[var(--oh-accent)]"
              >
                Manage All Profiles →
              </NavigationLink>
            </div>

            {activeProfile ? (
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
                {Object.entries(activeProfile.rules).map(([key, value]) => (
                  <div
                    key={key}
                    className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-border bg-surface/40 px-4 py-3"
                  >
                    <span className="text-xs font-medium text-foreground">
                      {PERMISSION_LABELS[key] ?? key.replace(/_/g, " ")}
                    </span>
                    <FoundryStatusPill
                      status={
                        value === "allow"
                          ? "passed"
                          : value === "deny"
                            ? "failed"
                            : value === "ask_risky"
                              ? "warning"
                              : "running"
                      }
                      label={value.replace(/_/g, " ")}
                    />
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </section>
      ) : null}

      {/* TAB: Delivery Report */}
      {activeTab === "report" ? (
        <section className="foundry-enter space-y-6">
          {reportQuery.isLoading ? (
            <div className="skeleton h-48 w-full" />
          ) : reportQuery.isError ? (
            <div className="rounded-xl border border-dashed border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-200">
              Could not compile delivery report.
            </div>
          ) : reportQuery.data ? (
            <>
              <div className="grid grid-cols-2 gap-4 border-b border-dashed border-border pb-6 md:grid-cols-5">
                {[
                  {
                    label: "Total Tasks",
                    value: reportQuery.data.task_summary.total,
                  },
                  {
                    label: "Completed",
                    value: reportQuery.data.task_summary.completed,
                  },
                  {
                    label: "In Progress",
                    value: reportQuery.data.task_summary.in_progress,
                  },
                  {
                    label: "Pending",
                    value: reportQuery.data.task_summary.pending,
                  },
                  {
                    label: "Failed",
                    value: reportQuery.data.task_summary.failed,
                  },
                ].map((stat) => (
                  <div key={stat.label} className="space-y-1">
                    <span className="foundry-micro text-[9px] text-muted">
                      {stat.label}
                    </span>
                    <p className="foundry-display text-3xl font-bold text-foreground">
                      {stat.value}
                    </p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                <div className="space-y-2 rounded-xl border border-dashed border-border bg-surface/40 p-4">
                  <span className="foundry-micro text-[10px] text-muted">
                    Latest Build
                  </span>
                  {reportQuery.data.latest_build ? (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <code className="font-mono text-xs text-foreground">
                          {reportQuery.data.latest_build.command}
                        </code>
                        <FoundryStatusPill
                          status={reportQuery.data.latest_build.status}
                        />
                      </div>
                      <p className="font-mono text-[11px] text-muted">
                        exit {reportQuery.data.latest_build.exit_code ?? "—"} ·{" "}
                        {reportQuery.data.latest_build.duration_ms} ms
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs text-muted">No build run recorded.</p>
                  )}
                </div>

                <div className="space-y-2 rounded-xl border border-dashed border-border bg-surface/40 p-4">
                  <span className="foundry-micro text-[10px] text-muted">
                    Latest Test
                  </span>
                  {reportQuery.data.latest_test ? (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <code className="font-mono text-xs text-foreground">
                          {reportQuery.data.latest_test.command}
                        </code>
                        <FoundryStatusPill
                          status={reportQuery.data.latest_test.status}
                        />
                      </div>
                      <p className="font-mono text-[11px] text-muted">
                        exit {reportQuery.data.latest_test.exit_code ?? "—"} ·{" "}
                        {reportQuery.data.latest_test.duration_ms} ms
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <p className="text-xs text-muted">
                        No full application test suite recorded yet.
                      </p>
                      {reportQuery.data.latest_smoke_check ? (
                        <p className="rounded-lg border border-amber-400/35 bg-amber-400/10 px-3 py-2 text-[11px] text-amber-200">
                          Smoke check (
                          {reportQuery.data.latest_smoke_check.command}) passed,
                          but simple print/echo checks do not verify the
                          application test suite.
                        </p>
                      ) : null}
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <span className="foundry-micro text-[10px] text-muted">
                  Changed Files ({reportQuery.data.changed_files.length})
                </span>
                {reportQuery.data.changed_files.length === 0 ? (
                  <p className="text-xs text-muted">
                    No changed files detected in git status.
                  </p>
                ) : (
                  <div className="max-h-48 overflow-auto rounded-xl border border-dashed border-border bg-surface-deep p-3 font-mono text-xs text-text-secondary">
                    {reportQuery.data.changed_files.map((file) => (
                      <div key={file}>{file}</div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-3 border-t border-dashed border-border pt-6">
                <label
                  htmlFor="delivery-summary"
                  className="foundry-micro block text-muted"
                >
                  Final Delivery Summary (Editable)
                </label>
                <textarea
                  id="delivery-summary"
                  rows={6}
                  value={deliveryDraft}
                  onChange={(e) => setDeliveryDraft(e.target.value)}
                  placeholder="Document verified outcomes, launch commands, known limitations, and handoff notes..."
                  className="w-full rounded-xl border border-border bg-surface p-4 text-sm leading-relaxed text-foreground placeholder:text-muted focus:border-[var(--oh-accent)] focus:outline-none"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={updateProjectMutation.isPending}
                    onClick={() =>
                      updateProjectMutation.mutate({
                        delivery_summary: deliveryDraft,
                      })
                    }
                    className="inline-flex items-center gap-2 rounded-full bg-[var(--oh-accent)] px-6 py-2.5 text-xs font-semibold uppercase tracking-[0.14em] text-white transition hover:brightness-110 disabled:opacity-50"
                  >
                    <Save className="h-3.5 w-3.5" />
                    Save Delivery Summary
                  </button>
                </div>
              </div>
            </>
          ) : null}
        </section>
      ) : null}
    </FoundryPageShell>
  );
}
