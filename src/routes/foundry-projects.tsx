import React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUpRight,
  ExternalLink,
  FolderOpen,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { FoundryApi, type FoundryProject } from "#/api/foundry-service";
import { FOUNDRY_CHROME_ASSETS } from "#/components/features/foundry/chrome-graphics";
import {
  FoundryPageShell,
  FoundryStatusPill,
} from "#/components/features/foundry/foundry-shell";
import { NavigationLink } from "#/components/shared/navigation-link";
import { cn } from "#/utils/utils";

const CATEGORIES = [
  "All",
  "Web application",
  "Desktop application",
  "Mobile application",
  "API/backend",
  "Automation",
  "Game",
  "Other",
] as const;

function getLatestRun(project: FoundryProject, kind: "build" | "test") {
  const runs = project.build_runs.filter(
    (run) => run.kind === kind && !run.is_smoke_check,
  );
  if (runs.length === 0) return null;
  return runs.reduce((latest, current) =>
    current.created_at > latest.created_at ? current : latest,
  );
}

export default function FoundryProjectsRoute() {
  const queryClient = useQueryClient();
  const [searchQuery, setSearchQuery] = React.useState("");
  const [activeCategory, setActiveCategory] = React.useState<string>("All");
  const [confirmDeleteId, setConfirmDeleteId] = React.useState<string | null>(
    null,
  );
  const [feedback, setFeedback] = React.useState<{
    tone: "error" | "success";
    text: string;
  } | null>(null);

  const projectsQuery = useQuery({
    queryKey: ["foundry", "projects"],
    queryFn: FoundryApi.listProjects,
    refetchInterval: 10000,
  });

  const openWorkspaceMutation = useMutation({
    mutationFn: (projectId: string) => FoundryApi.openWorkspace(projectId),
    onSuccess: (res) => {
      setFeedback({ tone: "success", text: `Opened folder: ${res.opened}` });
    },
    onError: (err) => {
      setFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "Failed to open workspace.",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (projectId: string) => FoundryApi.deleteProject(projectId),
    onSuccess: () => {
      setConfirmDeleteId(null);
      setFeedback({ tone: "success", text: "Project removed from registry." });
      void queryClient.invalidateQueries({ queryKey: ["foundry", "projects"] });
      void queryClient.invalidateQueries({ queryKey: ["foundry", "activity"] });
    },
    onError: (err) => {
      setFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "Failed to delete project.",
      });
    },
  });

  const projects = projectsQuery.data?.projects ?? [];

  const filteredProjects = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return projects.filter((project) => {
      const categoryMatch =
        activeCategory === "All" ||
        project.category.toLowerCase() === activeCategory.toLowerCase();
      if (!categoryMatch) return false;
      if (!q) return true;
      const haystack = [
        project.name,
        project.description,
        project.category,
        project.reasoning_provider,
        project.reasoning_model,
        project.agent_key,
        project.workspace_dir,
        ...project.tech_stack,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [projects, searchQuery, activeCategory]);

  return (
    <FoundryPageShell
      indexCode="01 // PROJECTS"
      eyebrow="WORKSPACE DIRECTORY"
      title="PROJECTS"
      subtitle="Every orchestrated build, draft specification, bound reasoning engine, coding agent, and verification record stored locally."
      heroImage={FOUNDRY_CHROME_ASSETS.linksAccent}
      heroImageClassName="object-right opacity-70"
      actions={
        <NavigationLink
          to="/projects/new"
          className="foundry-chrome-btn inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.14em]"
        >
          <Plus className="h-3.5 w-3.5" />
          New Project
        </NavigationLink>
      }
    >
      {/* Inline Feedback Banner */}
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
            className="text-current opacity-75 transition hover:opacity-100"
            aria-label="Dismiss notice"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      {/* Search + Category Filters */}
      <section className="flex flex-col gap-5 border-b border-dashed border-border pb-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="relative w-full max-w-md">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, stack, model, agent, path..."
              className="w-full rounded-full border border-border bg-surface py-2.5 pl-10 pr-4 text-sm text-foreground placeholder:text-muted focus:border-[var(--oh-accent)] focus:outline-none"
            />
          </div>
          <span className="foundry-micro text-muted">
            Showing {filteredProjects.length} of {projects.length} projects
          </span>
        </div>

        <div
          role="group"
          aria-label="Filter projects by category"
          className="flex flex-wrap items-center gap-2"
        >
          {CATEGORIES.map((category) => {
            const isSelected = activeCategory === category;
            return (
              <button
                key={category}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setActiveCategory(category)}
                className={cn(
                  "foundry-micro rounded-full border px-3.5 py-1.5 text-[11px] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--oh-accent)]",
                  isSelected
                    ? "border-[var(--oh-accent)] bg-[var(--oh-accent)]/20 text-contrast"
                    : "border-border bg-transparent text-muted hover:border-foreground/40 hover:text-foreground",
                )}
              >
                {category}
              </button>
            );
          })}
        </div>
      </section>

      {/* Directory Listing */}
      {projectsQuery.isLoading ? (
        <div className="space-y-4 py-4">
          <div className="skeleton h-28 w-full" />
          <div className="skeleton h-28 w-full" />
          <div className="skeleton h-28 w-full" />
        </div>
      ) : projectsQuery.isError ? (
        <div className="border-y border-dashed border-rose-500/40 py-10 text-sm text-rose-300">
          Failed to load projects:{" "}
          {projectsQuery.error instanceof Error
            ? projectsQuery.error.message
            : "Unknown error"}
        </div>
      ) : filteredProjects.length === 0 ? (
        <div className="flex flex-col items-start justify-between gap-6 border-b border-dashed border-border py-14 sm:flex-row sm:items-center">
          <div className="max-w-lg space-y-2">
            <p className="foundry-micro text-[var(--oh-accent)]">
              {projects.length === 0 ? "No Records" : "No Matches"}
            </p>
            <h2 className="text-xl font-semibold text-foreground">
              {projects.length === 0
                ? "Your project directory is empty"
                : "No projects match the current filter"}
            </h2>
            <p className="text-sm text-muted">
              {projects.length === 0
                ? "Use the guided New Project studio to generate an editable specification, select a verified model and coding agent, and launch autonomously."
                : "Clear your search query or switch back to the All category pill."}
            </p>
          </div>
          {projects.length === 0 ? (
            <NavigationLink
              to="/projects/new"
              className="inline-flex items-center gap-2 rounded-full bg-[var(--oh-accent)] px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.14em] text-white transition hover:brightness-110"
            >
              <Plus className="h-3.5 w-3.5" />
              New Project
            </NavigationLink>
          ) : (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setActiveCategory("All");
              }}
              className="rounded-full border border-border px-4 py-2 text-xs font-medium uppercase tracking-[0.12em] text-foreground transition hover:border-[var(--oh-accent)]"
            >
              Reset Filters
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5">
          {filteredProjects.map((project, index) => {
            const totalTasks = project.tasks.length;
            const completedTasks = project.tasks.filter(
              (t) => t.status === "completed",
            ).length;
            const progressPct =
              totalTasks > 0
                ? Math.round((completedTasks / totalTasks) * 100)
                : 0;
            const latestBuild = getLatestRun(project, "build");
            const latestTest = getLatestRun(project, "test");
            const isDeleting = confirmDeleteId === project.id;

            return (
              <article
                key={project.id}
                className="foundry-chrome-card flex flex-col gap-6 rounded-2xl p-6 lg:flex-row lg:items-start lg:justify-between"
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-[#FF2A42]/60 via-white/25 to-transparent"
                />
                {/* Left Asymmetric Editorial Details */}
                <div className="min-w-0 flex-1 space-y-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="foundry-micro text-text-subtle">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <NavigationLink
                      to={`/projects/${project.id}`}
                      className="foundry-display text-2xl font-bold tracking-tight text-foreground transition hover:text-[var(--oh-accent)]"
                    >
                      {project.name}
                    </NavigationLink>
                    <FoundryStatusPill status={project.status} />
                    <span className="foundry-micro rounded-full border border-border-subtle px-2.5 py-0.5 text-[10px] text-muted">
                      {project.category}
                    </span>
                  </div>

                  {project.description ? (
                    <p className="max-w-2xl text-sm leading-relaxed text-text-secondary">
                      {project.description}
                    </p>
                  ) : null}

                  <div className="flex flex-wrap items-center gap-2">
                    {project.tech_stack.map((tech) => (
                      <span
                        key={tech}
                        className="rounded-md border border-border-subtle bg-surface px-2 py-0.5 font-mono text-[11px] text-text-secondary"
                      >
                        {tech}
                      </span>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 gap-2 pt-1 text-xs text-muted sm:flex sm:flex-wrap sm:items-center sm:gap-x-5 sm:gap-y-2">
                    <span>
                      <strong className="foundry-micro mr-1.5 text-[9px] text-text-subtle">
                        Model
                      </strong>
                      <span className="font-mono text-text-secondary">
                        {project.reasoning_provider} / {project.reasoning_model}
                      </span>
                    </span>
                    <span>
                      <strong className="foundry-micro mr-1.5 text-[9px] text-text-subtle">
                        Agent
                      </strong>
                      <span className="font-mono text-text-secondary">
                        {project.agent_key}
                      </span>
                    </span>
                    <span
                      className="truncate max-w-md"
                      title={project.workspace_dir}
                    >
                      <strong className="foundry-micro mr-1.5 text-[9px] text-text-subtle">
                        Path
                      </strong>
                      <span className="font-mono text-muted">
                        {project.workspace_dir}
                      </span>
                    </span>
                  </div>
                </div>

                {/* Right Metrics + Actions Column */}
                <div className="flex w-full shrink-0 flex-col gap-4 border-t border-dashed border-border pt-4 lg:w-[320px] lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="foundry-micro text-[9px] text-muted">
                        Task Completion
                      </span>
                      <span className="font-mono text-xs text-foreground">
                        {completedTasks}/{totalTasks} ({progressPct}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/8">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#FF2A42] via-[#FF5E71] to-[#8B5CF6] shadow-[0_0_12px_rgba(255,42,66,0.55)] transition-all duration-300"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <FoundryStatusPill
                        status={latestBuild ? latestBuild.status : "offline"}
                        label={
                          latestBuild
                            ? `build: ${latestBuild.status}`
                            : "build: none"
                        }
                      />
                      <FoundryStatusPill
                        status={latestTest ? latestTest.status : "offline"}
                        label={
                          latestTest
                            ? `test: ${latestTest.status}`
                            : "test: none"
                        }
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <NavigationLink
                      to={`/projects/${project.id}`}
                      className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 py-1.5 text-[11px] font-medium uppercase tracking-[0.1em] text-foreground transition hover:border-[var(--oh-accent)] hover:text-[var(--oh-accent)]"
                    >
                      Open Details
                      <ArrowUpRight className="h-3 w-3" />
                    </NavigationLink>

                    <button
                      type="button"
                      onClick={() => openWorkspaceMutation.mutate(project.id)}
                      disabled={openWorkspaceMutation.isPending}
                      className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-[11px] font-medium uppercase tracking-[0.1em] text-muted transition hover:text-foreground disabled:opacity-50"
                      title="Open project folder in Explorer"
                    >
                      <FolderOpen className="h-3 w-3" />
                      Folder
                    </button>

                    {project.coordinator_conversation_id ? (
                      <NavigationLink
                        to={`/conversations/${project.coordinator_conversation_id}`}
                        className="inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-medium uppercase tracking-[0.1em] text-muted transition hover:text-foreground"
                        title="Open Live Agent Canvas"
                      >
                        Live
                        <ExternalLink className="h-3 w-3" />
                      </NavigationLink>
                    ) : null}

                    {!isDeleting ? (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(project.id)}
                        className="ml-auto inline-flex items-center gap-1 rounded-full p-1.5 text-muted transition hover:bg-rose-500/10 hover:text-rose-300"
                        aria-label={`Delete ${project.name}`}
                        title="Delete project"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                  </div>

                  {isDeleting ? (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-dashed border-rose-500/45 bg-rose-500/10 px-3 py-2 text-xs">
                      <span className="text-rose-200">Delete record?</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-full px-2.5 py-1 text-[10px] uppercase tracking-[0.1em] text-muted hover:text-foreground"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteMutation.mutate(project.id)}
                          disabled={deleteMutation.isPending}
                          className="rounded-full bg-rose-600 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-white hover:bg-rose-500 disabled:opacity-50"
                        >
                          {deleteMutation.isPending ? "Removing..." : "Confirm"}
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </FoundryPageShell>
  );
}
