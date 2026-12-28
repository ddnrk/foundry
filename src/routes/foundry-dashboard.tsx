import React from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Bot,
  Cpu,
  ExternalLink,
  FolderGit2,
  Plus,
  Server,
  ShieldAlert,
} from "lucide-react";
import {
  FoundryApi,
  type ActivityEventItem,
  type FoundryProject,
} from "#/api/foundry-service";
import { FOUNDRY_CHROME_ASSETS } from "#/components/features/foundry/chrome-graphics";
import {
  EmergencyStopButton,
  FoundryPageShell,
  FoundryStatusPill,
} from "#/components/features/foundry/foundry-shell";
import { NavigationLink } from "#/components/shared/navigation-link";
import { cn } from "#/utils/utils";

function formatRelativeTime(timestampSeconds: number): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const diff = Math.max(0, nowSec - timestampSeconds);
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return new Date(timestampSeconds * 1000).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

function getTaskProgress(project: FoundryProject): {
  completed: number;
  total: number;
  percent: number;
} {
  const total = project.tasks.length;
  const completed = project.tasks.filter(
    (t) => t.status === "completed",
  ).length;
  const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
  return { completed, total, percent };
}

function ActivityRow({ event }: { event: ActivityEventItem }) {
  const tone =
    event.status === "error" || event.status === "failed"
      ? "bg-rose-400"
      : event.status === "success" || event.status === "passed"
        ? "bg-emerald-400"
        : event.status === "warning" || event.status === "paused"
          ? "bg-amber-300"
          : "bg-[var(--oh-accent)]";

  return (
    <div className="grid grid-cols-1 gap-2 border-b border-dashed border-border py-3.5 last:border-b-0 sm:grid-cols-[120px_1fr_auto] sm:items-start sm:gap-4">
      <div className="flex items-center gap-2 pt-0.5">
        <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", tone)} />
        <span className="foundry-micro text-[10px] text-muted">
          {formatRelativeTime(event.created_at)}
        </span>
      </div>
      <div className="min-w-0 space-y-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-foreground">
            {event.title}
          </span>
          <span className="foundry-micro rounded-full border border-border-subtle px-2 py-0.5 text-[9px] text-muted">
            {event.event_type.replace(/_/g, " ")}
          </span>
        </div>
        {event.detail ? (
          <p className="truncate font-mono text-xs text-muted">
            {event.detail}
          </p>
        ) : null}
      </div>
      <div className="flex items-center gap-3">
        {event.project_id ? (
          event.project_exists === false ? (
            <span
              title={`Project ${event.project_id} was removed`}
              className="foundry-micro rounded-full border border-border-subtle px-2 py-0.5 text-[10px] text-text-subtle"
            >
              Archived
            </span>
          ) : (
            <NavigationLink
              to={`/projects/${event.project_id}`}
              className="foundry-micro inline-flex items-center gap-1 text-[10px] text-text-secondary transition hover:text-[var(--oh-accent)]"
            >
              Inspect
              <ArrowUpRight className="h-3 w-3" />
            </NavigationLink>
          )
        ) : null}
        <span className="foundry-micro text-[10px] text-text-subtle">
          {event.source}
        </span>
      </div>
    </div>
  );
}

export default function FoundryDashboardRoute() {
  const healthQuery = useQuery({
    queryKey: ["foundry", "health"],
    queryFn: FoundryApi.getHealth,
    refetchInterval: 15000,
  });

  const providersQuery = useQuery({
    queryKey: ["foundry", "providers"],
    queryFn: FoundryApi.getProviderCatalog,
    refetchInterval: 30000,
  });

  const agentsQuery = useQuery({
    queryKey: ["foundry", "agents"],
    queryFn: FoundryApi.getAgentsStatus,
    refetchInterval: 30000,
  });

  const projectsQuery = useQuery({
    queryKey: ["foundry", "projects"],
    queryFn: FoundryApi.listProjects,
    refetchInterval: 10000,
  });

  const activityQuery = useQuery({
    queryKey: ["foundry", "activity"],
    queryFn: () => FoundryApi.listActivity(),
    refetchInterval: 10000,
  });

  const pendingQuery = useQuery({
    queryKey: ["foundry", "permissions", "pending"],
    queryFn: FoundryApi.listPendingConfirmations,
    refetchInterval: 8000,
  });

  const conversationsQuery = useQuery({
    queryKey: ["foundry", "conversations", "summary"],
    queryFn: FoundryApi.getConversationsSummary,
    refetchInterval: 15000,
  });

  const providers = providersQuery.data?.providers ?? [];
  const verifiedProvidersCount = providers.filter(
    (p) => p.status === "connected",
  ).length;

  const agents = agentsQuery.data?.agents ?? [];
  const availableAgentsCount = agents.filter(
    (a) => a.supported && a.available,
  ).length;

  const projects = projectsQuery.data?.projects ?? [];
  const activeProjectsCount = projects.filter(
    (p) => p.status === "running" || p.status === "in_progress",
  ).length;

  const recentProjects = projects.slice(0, 6);
  const recentEvents = (activityQuery.data?.events ?? []).slice(0, 8);
  const pendingConfirmations = pendingQuery.data?.pending ?? [];

  const backendReachable =
    !healthQuery.isError && healthQuery.data?.status === "ok";
  const agentServerConnected = Boolean(
    healthQuery.data?.agent_server_connected,
  );

  return (
    <FoundryPageShell
      indexCode="00 // COMMAND CENTER"
      eyebrow="LIQUID CHROME ORCHESTRATOR"
      title="FOUNDRY"
      subtitle="Local-first multi-agent command center linking verified reasoning models, coding agents, sandboxed builds, and explicit approval gates."
      heroImage={FOUNDRY_CHROME_ASSETS.heroChain}
      heroImageClassName="object-right-bottom opacity-90"
      actions={
        <>
          <NavigationLink
            to="/projects/new"
            className="foundry-chrome-btn inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.14em]"
          >
            <Plus className="h-3.5 w-3.5" />
            New Project
          </NavigationLink>
          <EmergencyStopButton />
        </>
      }
    >
      {/* Pending Approval Alert Banner */}
      {pendingConfirmations.length > 0 ? (
        <section
          role="alert"
          className="foundry-enter flex flex-col gap-4 rounded-xl border border-amber-400/45 bg-amber-400/10 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
            <div className="space-y-1">
              <p className="foundry-micro text-amber-200">
                Action Required // {pendingConfirmations.length} Pending{" "}
                {pendingConfirmations.length === 1
                  ? "Confirmation"
                  : "Confirmations"}
              </p>
              <p className="text-sm text-foreground">
                One or more autonomous runs are paused at a permission gate
                awaiting your approval before executing a high-impact operation.
              </p>
            </div>
          </div>
          <NavigationLink
            to="/permissions"
            className="inline-flex shrink-0 items-center gap-2 rounded-full border border-amber-400/50 bg-amber-400/15 px-4 py-2 text-xs font-medium uppercase tracking-[0.12em] text-amber-100 transition hover:bg-amber-400/25"
          >
            Review Queue
            <ArrowRight className="h-3.5 w-3.5" />
          </NavigationLink>
        </section>
      ) : null}

      {/* Hero Split Layout */}
      <section className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
        {/* Left Command Brief */}
        <div className="foundry-chrome-card flex flex-col justify-between gap-8 rounded-2xl p-7 lg:col-span-7 lg:p-8">
          <div className="space-y-4">
            <p className="foundry-micro text-[#FF4D62]">
              Forge Architecture // Issue 02
            </p>
            <h2 className="foundry-display foundry-chrome-text text-2xl font-extrabold tracking-tight sm:text-4xl lg:text-[42px]">
              Chain reasoning models and coding agents with precision.
            </h2>
            <p className="max-w-xl text-sm leading-relaxed text-zinc-300 sm:text-base">
              Define blueprints, verify live API credentials, inspect diffs and
              real build output, and keep every high-impact command locked
              behind human approval gates — running locally on OpenHands Agent
              Server.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <NavigationLink
              to="/projects/new"
              className="foundry-chrome-btn inline-flex items-center gap-2 rounded-full px-6 py-3 text-xs font-semibold uppercase tracking-[0.14em]"
            >
              Start Autonomous Build
              <ArrowRight className="h-3.5 w-3.5" />
            </NavigationLink>
            <NavigationLink
              to="/models"
              className="foundry-steel-btn inline-flex items-center gap-2 rounded-full px-5 py-3 text-xs font-medium uppercase tracking-[0.14em]"
            >
              Manage Models
              <ArrowUpRight className="h-3.5 w-3.5" />
            </NavigationLink>
            <NavigationLink
              to="/agents"
              className="inline-flex items-center gap-2 rounded-full px-4 py-3 text-xs font-medium uppercase tracking-[0.14em] text-muted transition hover:text-foreground"
            >
              Inspect Agents
            </NavigationLink>
          </div>
        </div>

        {/* Right Live Orchestrator Telemetry Block */}
        <aside className="foundry-panel rounded-2xl p-6 lg:col-span-5">
          <div className="mb-5 flex items-center justify-between">
            <span className="foundry-micro text-text-secondary">
              Live Orchestrator Telemetry
            </span>
            <FoundryStatusPill
              status={
                healthQuery.isLoading
                  ? "pending"
                  : agentServerConnected
                    ? "connected"
                    : backendReachable
                      ? "warning"
                      : "offline"
              }
              label={
                healthQuery.isLoading
                  ? "probing"
                  : agentServerConnected
                    ? "server connected"
                    : backendReachable
                      ? "degraded"
                      : "offline"
              }
            />
          </div>

          {healthQuery.isError ? (
            <div className="mb-5 flex items-start gap-2.5 border border-dashed border-rose-500/40 bg-rose-500/5 px-3.5 py-3 text-xs text-rose-300">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                Unable to reach FOUNDRY Orchestrator at{" "}
                <code>/foundry-api</code>. Ensure the local backend service is
                running.
              </span>
            </div>
          ) : null}

          <dl className="divide-y divide-dashed divide-border">
            <div className="flex items-center justify-between gap-4 py-3.5">
              <dt className="flex items-center gap-2.5 text-sm text-text-secondary">
                <Server className="h-4 w-4 text-muted" />
                Agent Server
              </dt>
              <dd className="flex items-center gap-2">
                <span className="hidden font-mono text-[11px] text-muted sm:inline">
                  {healthQuery.data?.agent_server_url ?? "—"}
                </span>
                <FoundryStatusPill
                  status={
                    healthQuery.isLoading
                      ? "pending"
                      : agentServerConnected
                        ? "connected"
                        : "offline"
                  }
                  label={
                    healthQuery.isLoading
                      ? "checking"
                      : agentServerConnected
                        ? "connected"
                        : "unreachable"
                  }
                />
              </dd>
            </div>

            <div className="flex items-center justify-between gap-4 py-3.5">
              <dt className="flex items-center gap-2.5 text-sm text-text-secondary">
                <Cpu className="h-4 w-4 text-muted" />
                Verified Providers
              </dt>
              <dd className="flex items-baseline gap-2">
                <span className="foundry-display text-2xl font-bold text-foreground">
                  {providersQuery.isLoading ? "—" : verifiedProvidersCount}
                </span>
                <span className="foundry-micro text-[10px] text-muted">
                  / {providers.length} catalog
                </span>
              </dd>
            </div>

            <div className="flex items-center justify-between gap-4 py-3.5">
              <dt className="flex items-center gap-2.5 text-sm text-text-secondary">
                <Bot className="h-4 w-4 text-muted" />
                Available Agents
              </dt>
              <dd className="flex items-baseline gap-2">
                <span className="foundry-display text-2xl font-bold text-foreground">
                  {agentsQuery.isLoading ? "—" : availableAgentsCount}
                </span>
                <span className="foundry-micro text-[10px] text-muted">
                  / {agents.length} probed
                </span>
              </dd>
            </div>

            <div className="flex items-center justify-between gap-4 py-3.5">
              <dt className="flex items-center gap-2.5 text-sm text-text-secondary">
                <FolderGit2 className="h-4 w-4 text-muted" />
                Active Projects
              </dt>
              <dd className="flex items-baseline gap-2">
                <span className="foundry-display text-2xl font-bold text-foreground">
                  {projectsQuery.isLoading ? "—" : activeProjectsCount}
                </span>
                <span className="foundry-micro text-[10px] text-muted">
                  / {projects.length} total
                </span>
              </dd>
            </div>

            <div className="flex items-center justify-between gap-4 py-3.5">
              <dt className="flex items-center gap-2.5 text-sm text-text-secondary">
                <ExternalLink className="h-4 w-4 text-muted" />
                Live Canvas Sessions
              </dt>
              <dd className="flex items-baseline gap-2">
                <NavigationLink
                  to="/conversations"
                  className="foundry-display text-2xl font-bold text-foreground hover:text-[#FF4D62]"
                >
                  {conversationsQuery.data?.total ?? 0}
                </NavigationLink>
                <span className="foundry-micro text-[10px] text-muted">
                  {conversationsQuery.data?.running ?? 0} active
                </span>
              </dd>
            </div>
          </dl>

          {verifiedProvidersCount === 0 && !providersQuery.isLoading ? (
            <div className="mt-5 flex items-center justify-between gap-3 border-t border-dashed border-border pt-4 text-xs text-muted">
              <span>No provider keys verified yet.</span>
              <NavigationLink
                to="/models"
                className="foundry-micro text-[10px] text-[var(--oh-accent)] hover:underline"
              >
                Verify Model →
              </NavigationLink>
            </div>
          ) : null}
        </aside>
      </section>

      {/* Active & Recent Projects Editorial List */}
      <section className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <p className="foundry-micro text-muted">01 // Active Ledger</p>
            <h2 className="foundry-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Recent Projects
            </h2>
          </div>
          {projects.length > 0 ? (
            <NavigationLink
              to="/projects"
              className="foundry-micro inline-flex items-center gap-1.5 text-muted transition hover:text-foreground"
            >
              View Directory ({projects.length})
              <ArrowRight className="h-3.5 w-3.5" />
            </NavigationLink>
          ) : null}
        </div>

        {projectsQuery.isLoading ? (
          <div className="space-y-3 border-y border-dashed border-border py-8">
            <div className="skeleton h-10 w-full" />
            <div className="skeleton h-10 w-full" />
            <div className="skeleton h-10 w-3/4" />
          </div>
        ) : projectsQuery.isError ? (
          <div className="border-y border-dashed border-rose-500/40 py-8 text-sm text-rose-300">
            Failed to load projects:{" "}
            {projectsQuery.error instanceof Error
              ? projectsQuery.error.message
              : "Unknown error"}
          </div>
        ) : recentProjects.length === 0 ? (
          <div className="flex flex-col items-start justify-between gap-6 border-y border-dashed border-border py-12 sm:flex-row sm:items-center">
            <div className="max-w-lg space-y-2">
              <p className="foundry-micro text-[var(--oh-accent)]">
                Empty Ledger
              </p>
              <h3 className="text-lg font-semibold text-foreground">
                No projects orchestrated yet
              </h3>
              <p className="text-sm leading-relaxed text-muted">
                Launch the guided project wizard to draft a real technical
                specification, bind a verified reasoning model and coding agent,
                review permissions, and start an autonomous build.
              </p>
            </div>
            <NavigationLink
              to="/projects/new"
              className="inline-flex shrink-0 items-center gap-2 rounded-full bg-[var(--oh-accent)] px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.14em] text-white transition hover:brightness-110"
            >
              <Plus className="h-3.5 w-3.5" />
              Create First Project
            </NavigationLink>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4">
            {recentProjects.map((project, idx) => {
              const progress = getTaskProgress(project);
              const indexLabel = String(idx + 1).padStart(2, "0");
              return (
                <article
                  key={project.id}
                  className="foundry-chrome-card group grid grid-cols-1 gap-4 rounded-2xl p-5 lg:grid-cols-[44px_minmax(0,1.5fr)_minmax(0,1fr)_160px_auto] lg:items-center lg:gap-6"
                >
                  <span className="foundry-micro text-text-subtle">
                    {indexLabel}
                  </span>

                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <NavigationLink
                        to={`/projects/${project.id}`}
                        className="truncate text-lg font-semibold tracking-tight text-foreground transition group-hover:text-[var(--oh-accent)]"
                      >
                        {project.name}
                      </NavigationLink>
                      <FoundryStatusPill status={project.status} />
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                      <span>{project.category}</span>
                      <span className="text-border">•</span>
                      <span className="font-mono text-[11px]">
                        Stage: {project.current_stage}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="foundry-micro rounded-full border border-border-subtle bg-surface px-2.5 py-1 text-[10px] text-text-secondary">
                      {project.reasoning_provider} /{" "}
                      {project.reasoning_model.split("/").pop()}
                    </span>
                    <span className="foundry-micro rounded-full border border-border-subtle px-2.5 py-1 text-[10px] text-muted">
                      {project.agent_key}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="foundry-micro text-[9px] text-muted">
                        Tasks
                      </span>
                      <span className="font-mono text-text-secondary">
                        {progress.completed}/{progress.total}
                      </span>
                    </div>
                    <div className="h-1 w-full overflow-hidden rounded-full bg-surface-raised">
                      <div
                        className="h-full rounded-full bg-[var(--oh-accent)] transition-all duration-300"
                        style={{ width: `${progress.percent}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-2 lg:justify-end">
                    <NavigationLink
                      to={`/projects/${project.id}`}
                      className="inline-flex items-center gap-1.5 rounded-full border border-border px-3.5 py-1.5 text-[11px] font-medium uppercase tracking-[0.1em] text-foreground transition hover:border-[var(--oh-accent)]/60 hover:text-[var(--oh-accent)]"
                    >
                      Workspace
                    </NavigationLink>
                    {project.coordinator_conversation_id ? (
                      <NavigationLink
                        to={`/conversations/${project.coordinator_conversation_id}`}
                        className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-medium uppercase tracking-[0.1em] text-muted transition hover:text-foreground"
                        title="Open Live Agent Canvas"
                      >
                        Live
                        <ExternalLink className="h-3 w-3" />
                      </NavigationLink>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Live Activity Ticker */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <p className="foundry-micro inline-flex items-center gap-2 text-muted">
              <Activity className="h-3.5 w-3.5 text-[var(--oh-accent)]" />
              02 // Live Stream
            </p>
            <h2 className="foundry-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Activity Ticker
            </h2>
          </div>
          <NavigationLink
            to="/activity"
            className="foundry-micro inline-flex items-center gap-1.5 text-muted transition hover:text-foreground"
          >
            Full Log
            <ArrowRight className="h-3.5 w-3.5" />
          </NavigationLink>
        </div>

        <div className="border-y border-dashed border-border">
          {activityQuery.isLoading ? (
            <div className="space-y-2 py-6">
              <div className="skeleton h-6 w-full" />
              <div className="skeleton h-6 w-5/6" />
              <div className="skeleton h-6 w-2/3" />
            </div>
          ) : activityQuery.isError ? (
            <p className="py-6 text-sm text-rose-300">
              Could not load activity stream.
            </p>
          ) : recentEvents.length === 0 ? (
            <p className="py-8 text-sm text-muted">
              No orchestrator events recorded yet. Events from provider tests,
              project creation, builds, and approvals will appear here live.
            </p>
          ) : (
            <div className="px-1">
              {recentEvents.map((event) => (
                <ActivityRow key={event.id} event={event} />
              ))}
            </div>
          )}
        </div>
      </section>
    </FoundryPageShell>
  );
}
