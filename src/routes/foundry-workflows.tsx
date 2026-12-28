import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  ArrowUpRight,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import {
  FoundryApi,
  type FoundryProject,
  type FoundryWorkflow,
} from "#/api/foundry-service";
import {
  FOUNDRY_CHROME_ASSETS,
  WorkflowChainDiagram,
} from "#/components/features/foundry/chrome-graphics";
import {
  FoundryPageShell,
  FoundryStatusPill,
} from "#/components/features/foundry/foundry-shell";
import { FoundryDialog } from "#/components/features/foundry/foundry-dialog";
import { NavigationLink } from "#/components/shared/navigation-link";
import { cn } from "#/utils/utils";

function extractRunOutcome(payload: Record<string, unknown>): {
  projectId: string | null;
  conversationId: string | null;
  status: string;
} {
  const maybeProject = payload.project;
  if (maybeProject && typeof maybeProject === "object") {
    const projectObj = maybeProject as Record<string, unknown>;
    const id = typeof projectObj.id === "string" ? projectObj.id : null;
    const conv =
      typeof projectObj.coordinator_conversation_id === "string"
        ? projectObj.coordinator_conversation_id
        : null;
    const status =
      typeof projectObj.status === "string" ? projectObj.status : "started";
    return { projectId: id, conversationId: conv, status };
  }
  const conversationId =
    typeof payload.conversation_id === "string"
      ? payload.conversation_id
      : null;
  const status =
    typeof payload.status === "string" ? payload.status : "started";
  return { projectId: null, conversationId, status };
}

export default function FoundryWorkflowsRoute() {
  const queryClient = useQueryClient();
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [editingWorkflowId, setEditingWorkflowId] = useState<string | null>(
    null,
  );
  const [runTarget, setRunTarget] = useState<FoundryWorkflow | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{
    tone: "success" | "error";
    message: string;
    projectId?: string | null;
    conversationId?: string | null;
  } | null>(null);

  // Create form state
  const [wfName, setWfName] = useState("");
  const [wfDescription, setWfDescription] = useState("");
  const [wfCategory, setWfCategory] = useState("Custom");
  const [wfPrompt, setWfPrompt] = useState("");
  const [wfStagesText, setWfStagesText] = useState(
    "Analyze, Plan, Implement, Verify",
  );
  const [wfDefaultAgent, setWfDefaultAgent] = useState("openhands");
  const [wfDefaultProfile, setWfDefaultProfile] = useState(
    "supervised-standard",
  );

  const openNewWorkflow = () => {
    setEditingWorkflowId(null);
    setWfName("");
    setWfDescription("");
    setWfCategory("Custom");
    setWfPrompt("");
    setWfStagesText("Analyze, Plan, Implement, Verify");
    setWfDefaultAgent("openhands");
    setWfDefaultProfile("supervised-standard");
    setBanner(null);
    setCreateOpen(true);
  };

  // Run form state
  const [targetMode, setTargetMode] = useState<"project" | "workspace">(
    "project",
  );
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [workspaceDir, setWorkspaceDir] = useState("");
  const [selectedProviderId, setSelectedProviderId] = useState("");
  const [selectedModelId, setSelectedModelId] = useState("");
  const [selectedAgentKey, setSelectedAgentKey] = useState("openhands");

  const workflowsQuery = useQuery({
    queryKey: ["foundry", "workflows"],
    queryFn: () => FoundryApi.listWorkflows(),
  });

  const projectsQuery = useQuery({
    queryKey: ["foundry", "projects"],
    queryFn: () => FoundryApi.listProjects(),
  });

  const providersQuery = useQuery({
    queryKey: ["foundry", "providers", "catalog"],
    queryFn: () => FoundryApi.getProviderCatalog(),
  });

  const agentsQuery = useQuery({
    queryKey: ["foundry", "agents", "status"],
    queryFn: () => FoundryApi.getAgentsStatus(),
  });

  const profilesQuery = useQuery({
    queryKey: ["foundry", "permissions", "profiles"],
    queryFn: () => FoundryApi.listPermissionProfiles(),
  });

  const settingsQuery = useQuery({
    queryKey: ["foundry", "settings"],
    queryFn: () => FoundryApi.getSettings(),
  });

  const workflows = useMemo(
    () => workflowsQuery.data?.workflows ?? [],
    [workflowsQuery.data],
  );
  const projects: FoundryProject[] = useMemo(
    () => projectsQuery.data?.projects ?? [],
    [projectsQuery.data],
  );
  const providers = useMemo(
    () => providersQuery.data?.providers ?? [],
    [providersQuery.data],
  );
  const supportedAgents = useMemo(
    () => (agentsQuery.data?.agents ?? []).filter((a) => a.supported),
    [agentsQuery.data],
  );
  const permissionProfiles = useMemo(
    () => profilesQuery.data?.profiles ?? [],
    [profilesQuery.data],
  );

  const categories = useMemo(() => {
    const unique = new Set(workflows.map((w) => w.category));
    return ["all", ...Array.from(unique)];
  }, [workflows]);

  const filteredWorkflows = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return workflows.filter((wf) => {
      if (categoryFilter !== "all" && wf.category !== categoryFilter) {
        return false;
      }
      if (!needle) return true;
      return (
        wf.name.toLowerCase().includes(needle) ||
        wf.description.toLowerCase().includes(needle) ||
        wf.category.toLowerCase().includes(needle)
      );
    });
  }, [workflows, categoryFilter, search]);

  const builtinWorkflows = filteredWorkflows.filter((w) => w.is_builtin);
  const customWorkflows = filteredWorkflows.filter((w) => !w.is_builtin);

  const activeRunProvider = useMemo(
    () =>
      providers.find((p) => p.id === selectedProviderId) ??
      providers.find((p) => p.status === "connected") ??
      providers[0] ??
      null,
    [providers, selectedProviderId],
  );

  const availableModelsForRun = useMemo(() => {
    if (!activeRunProvider) return [];
    const curatedIds = activeRunProvider.curated_models.map((m) => ({
      id: m.id,
      label: m.label,
    }));
    const curatedSet = new Set(curatedIds.map((m) => m.id));
    const extras = activeRunProvider.verified_models
      .filter((id) => !curatedSet.has(id))
      .map((id) => ({ id, label: id }));
    return [...curatedIds, ...extras];
  }, [activeRunProvider]);

  const saveWorkflowMutation = useMutation({
    mutationFn: () => {
      const stages = wfStagesText
        .split(/[\n,]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const body = {
        name: wfName.trim(),
        description: wfDescription.trim(),
        category: wfCategory.trim() || "Custom",
        prompt_template: wfPrompt.trim(),
        stages: stages.length > 0 ? stages : ["Execute", "Verify"],
        default_agent: wfDefaultAgent,
        default_permission_profile: wfDefaultProfile,
      };
      if (editingWorkflowId) {
        return FoundryApi.updateWorkflow(editingWorkflowId, body);
      }
      return FoundryApi.createWorkflow(body);
    },
    onSuccess: (res) => {
      const wasEdit = Boolean(editingWorkflowId);
      setCreateOpen(false);
      setEditingWorkflowId(null);
      setWfName("");
      setWfDescription("");
      setWfPrompt("");
      setWfStagesText("Analyze, Plan, Implement, Verify");
      setBanner({
        tone: "success",
        message: `${wasEdit ? "Updated" : "Created"} workflow "${res.workflow.name}".`,
      });
      void queryClient.invalidateQueries({
        queryKey: ["foundry", "workflows"],
      });
      void queryClient.invalidateQueries({ queryKey: ["foundry", "activity"] });
    },
    onError: (err: unknown) => {
      setBanner({
        tone: "error",
        message:
          err instanceof Error ? err.message : "Failed to save workflow.",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => FoundryApi.deleteWorkflow(id),
    onSuccess: () => {
      setConfirmDeleteId(null);
      setBanner({ tone: "success", message: "Custom workflow deleted." });
      void queryClient.invalidateQueries({
        queryKey: ["foundry", "workflows"],
      });
    },
    onError: (err: unknown) => {
      setBanner({
        tone: "error",
        message:
          err instanceof Error ? err.message : "Failed to delete workflow.",
      });
    },
  });

  const runMutation = useMutation({
    mutationFn: () => {
      if (!runTarget) throw new Error("No workflow selected.");
      if (targetMode === "project") {
        if (!selectedProjectId) {
          throw new Error("Select an existing project.");
        }
        return FoundryApi.runWorkflow(runTarget.id, {
          project_id: selectedProjectId,
        });
      }
      if (!workspaceDir.trim()) {
        throw new Error("Enter a workspace directory path.");
      }
      return FoundryApi.runWorkflow(runTarget.id, {
        workspace_dir: workspaceDir.trim(),
        provider_id: activeRunProvider?.id,
        model_id: selectedModelId || availableModelsForRun[0]?.id || undefined,
        agent_key: selectedAgentKey || runTarget.default_agent,
      });
    },
    onSuccess: (payload) => {
      const outcome = extractRunOutcome(payload);
      const wfNameLabel = runTarget?.name ?? "Workflow";
      setRunTarget(null);
      setBanner({
        tone: "success",
        message: `"${wfNameLabel}" dispatched (${outcome.status}).`,
        projectId: outcome.projectId,
        conversationId: outcome.conversationId,
      });
      void queryClient.invalidateQueries({ queryKey: ["foundry", "projects"] });
      void queryClient.invalidateQueries({ queryKey: ["foundry", "activity"] });
    },
    onError: (err: unknown) => {
      setBanner({
        tone: "error",
        message: err instanceof Error ? err.message : "Failed to run workflow.",
      });
    },
  });

  const openRunModal = (wf: FoundryWorkflow) => {
    setRunTarget(wf);
    setSelectedAgentKey(wf.default_agent || "openhands");
    setTargetMode(projects.length > 0 ? "project" : "workspace");
    if (projects.length > 0 && !selectedProjectId) {
      setSelectedProjectId(projects[0].id);
    }
    if (
      !workspaceDir &&
      settingsQuery.data?.preferences.default_workspace_root
    ) {
      setWorkspaceDir(settingsQuery.data.preferences.default_workspace_root);
    }
    const preferredProvider =
      providers.find((p) => p.status === "connected") ?? providers[0];
    if (preferredProvider) {
      setSelectedProviderId(preferredProvider.id);
      setSelectedModelId(
        preferredProvider.curated_models[0]?.id ??
          preferredProvider.verified_models[0] ??
          "",
      );
    }
  };

  const renderWorkflowRow = (wf: FoundryWorkflow, idx: number) => (
    <article
      key={wf.id}
      className="foundry-chrome-card flex flex-col gap-5 rounded-2xl p-6 lg:flex-row lg:items-start lg:justify-between"
    >
      <div className="max-w-3xl space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="foundry-micro text-[#FF4D62]">
            {String(idx + 1).padStart(2, "0")} &#47;&#47; {wf.category}
          </span>
          <span className="foundry-micro rounded-full border border-white/15 bg-black/40 px-2.5 py-0.5 text-[10px] text-zinc-300">
            {wf.is_builtin ? "Built-in" : "Custom"}
          </span>
          <span className="font-mono text-[11px] text-muted">
            agent: {wf.default_agent}
          </span>
        </div>

        <h3 className="foundry-display foundry-chrome-text text-2xl font-bold">
          {wf.name}
        </h3>

        <p className="text-sm leading-relaxed text-zinc-300">
          {wf.description}
        </p>

        {wf.stages.length > 0 ? (
          <div className="pt-2">
            <WorkflowChainDiagram stages={wf.stages} />
          </div>
        ) : null}
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          onClick={() => openRunModal(wf)}
          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--oh-accent)]/60 bg-[var(--oh-accent)]/15 px-4 py-2 text-xs font-medium text-[#DDD6FE] transition hover:bg-[var(--oh-accent)] hover:text-white"
        >
          <Play className="h-3.5 w-3.5" />
          Run Workflow
        </button>

        <button
          type="button"
          onClick={() => {
            setEditingWorkflowId(wf.id);
            setWfName(wf.name);
            setWfDescription(wf.description);
            setWfCategory(wf.category);
            setWfPrompt(wf.prompt_template);
            setWfStagesText(wf.stages.join(", "));
            setWfDefaultAgent(wf.default_agent);
            setWfDefaultProfile(wf.default_permission_profile);
            setCreateOpen(true);
          }}
          aria-label={`Edit ${wf.name}`}
          className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-2 text-xs text-muted transition hover:border-[var(--oh-accent)]/50 hover:text-foreground"
        >
          <Pencil className="h-3.5 w-3.5" />
          Edit
        </button>

        {!wf.is_builtin ? (
          confirmDeleteId === wf.id ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={deleteMutation.isPending}
                onClick={() => deleteMutation.mutate(wf.id)}
                className="rounded-full border border-rose-500/60 bg-rose-950/40 px-3 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-900/60"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="px-2 py-1 text-xs text-muted hover:text-foreground"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDeleteId(wf.id)}
              aria-label={`Delete ${wf.name}`}
              className="inline-flex items-center rounded-full p-2 text-muted transition hover:bg-rose-500/10 hover:text-rose-300"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )
        ) : null}
      </div>
    </article>
  );

  return (
    <FoundryPageShell
      indexCode="05 // WORKFLOWS"
      eyebrow="AUTOMATION TEMPLATES"
      title="Reusable Workflow Engine"
      subtitle="Launch battle-tested multi-stage engineering playbooks or author custom workflows wired to any project or local workspace."
      heroImage={FOUNDRY_CHROME_ASSETS.linksAccent}
      heroImageClassName="object-right opacity-70"
      actions={
        <>
          <NavigationLink
            to="/automations"
            className="inline-flex items-center gap-1.5 rounded-full border border-border px-4 py-2 text-xs font-medium text-foreground transition hover:border-[var(--oh-accent)]/60"
          >
            Scheduled Automations
            <ArrowUpRight className="h-3.5 w-3.5" />
          </NavigationLink>
          <button
            type="button"
            onClick={() => {
              openNewWorkflow();
            }}
            className="foundry-chrome-btn inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.14em]"
          >
            <Plus className="h-3.5 w-3.5" />
            Create Custom Workflow
          </button>
        </>
      }
    >
      {banner ? (
        <div
          className={cn(
            "flex flex-wrap items-center justify-between gap-4 border-l-2 px-5 py-3.5 text-sm",
            banner.tone === "success"
              ? "border-emerald-400/70 bg-emerald-500/5 text-emerald-200"
              : "border-rose-500/70 bg-rose-500/5 text-rose-200",
          )}
        >
          <span>{banner.message}</span>
          <div className="flex items-center gap-4">
            {banner.projectId ? (
              <NavigationLink
                to={`/projects/${banner.projectId}`}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#DDD6FE] hover:underline"
              >
                Open Project Workspace
                <ArrowUpRight className="h-3.5 w-3.5" />
              </NavigationLink>
            ) : null}
            {banner.conversationId ? (
              <NavigationLink
                to={`/conversations/${banner.conversationId}`}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#DDD6FE] hover:underline"
              >
                Open Live Conversation
                <ArrowUpRight className="h-3.5 w-3.5" />
              </NavigationLink>
            ) : null}
            <button
              type="button"
              onClick={() => setBanner(null)}
              aria-label="Dismiss notification"
              className="text-muted hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : null}

      {/* Filter & search bar */}
      <section className="flex flex-col gap-4 border-b border-dashed border-border pb-6 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={cn(
                "foundry-micro rounded-full border px-3 py-1.5 text-[10px] transition",
                categoryFilter === cat
                  ? "border-[var(--oh-accent)] bg-[var(--oh-accent)]/15 text-[#DDD6FE]"
                  : "border-border text-muted hover:border-border hover:text-foreground",
              )}
            >
              {cat}
            </button>
          ))}
        </div>

        <label className="relative flex items-center md:w-72">
          <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-muted" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search workflows..."
            className="w-full rounded-none border-b border-border bg-transparent py-1.5 pl-8 pr-2 text-sm text-foreground placeholder:text-muted/60 focus:border-[var(--oh-accent)] focus:outline-none"
          />
        </label>
      </section>

      {workflowsQuery.isLoading ? (
        <div className="py-12 text-sm text-muted">Loading workflows...</div>
      ) : workflowsQuery.isError ? (
        <div className="border-l-2 border-rose-500/70 bg-rose-500/5 px-5 py-4 text-sm text-rose-200">
          Failed to load workflows:{" "}
          {workflowsQuery.error instanceof Error
            ? workflowsQuery.error.message
            : "Unknown error"}
        </div>
      ) : (
        <div className="flex flex-col gap-12">
          {/* Custom Workflows */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="foundry-micro text-[var(--oh-color-logo)]">
                Custom Workflows ({customWorkflows.length})
              </span>
            </div>
            {customWorkflows.length === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-dashed border-border bg-surface/35 px-5 py-5 text-xs text-muted">
                <span>
                  No custom reusable workflows saved yet. Create a custom
                  workflow to save your own stage templates and prompts.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    openNewWorkflow();
                  }}
                  className="rounded-full border border-border px-3.5 py-1.5 font-medium text-foreground hover:border-[var(--oh-accent)]"
                >
                  + Create Custom Workflow
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4">
                {customWorkflows.map((wf, idx) => renderWorkflowRow(wf, idx))}
              </div>
            )}
          </section>

          {/* Scheduled Automations vs Reusable Workflows separation notice */}
          <section className="rounded-xl border border-dashed border-border bg-surface/35 p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <span className="foundry-micro text-[10px] text-muted">
                  OpenHands Automations Separation
                </span>
                <h2 className="text-base font-semibold text-contrast">
                  Reusable Workflow Definitions vs Scheduled / Webhook
                  Automations
                </h2>
                <p className="max-w-2xl text-xs leading-relaxed text-muted">
                  FOUNDRY workflows above are on-demand multi-stage engineering
                  playbooks. Cron schedules and webhook triggers execute via the
                  OpenHands Automations service — external actions keep explicit
                  confirmation rules active.
                </p>
              </div>
              <NavigationLink
                to="/automations"
                className="inline-flex items-center gap-1.5 rounded-full border border-border px-4 py-2 text-xs font-medium text-foreground hover:border-[var(--oh-accent)]/60"
              >
                Open Scheduled Automations
                <ArrowUpRight className="h-3.5 w-3.5" />
              </NavigationLink>
            </div>
          </section>

          {/* Built-in Templates */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="foundry-micro text-muted">
                Built-in Playbooks ({builtinWorkflows.length})
              </span>
              <span className="text-xs text-muted">
                Need cron/scheduled runs?{" "}
                <NavigationLink
                  to="/automations"
                  className="text-[var(--oh-color-logo)] hover:underline"
                >
                  Open Automations
                </NavigationLink>
              </span>
            </div>
            {builtinWorkflows.length === 0 ? (
              <p className="py-6 text-sm text-muted">
                No built-in workflows match the active filter.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-4">
                {builtinWorkflows.map((wf, idx) => renderWorkflowRow(wf, idx))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Create Custom Workflow Slide-over Drawer */}
      {createOpen ? (
        <FoundryDialog
          label={editingWorkflowId ? "Edit Workflow" : "Create Custom Workflow"}
          onDismiss={() => setCreateOpen(false)}
          className="fixed inset-0 m-0 flex h-full max-h-none w-full max-w-none justify-end border-0 bg-black/70 p-0 text-foreground backdrop-blur-xs"
        >
          <div className="flex h-full w-full max-w-xl flex-col overflow-y-auto border-l border-dashed border-border bg-canvas-base p-8">
            <div className="mb-8 flex items-start justify-between border-b border-dashed border-border pb-5">
              <div className="space-y-1">
                <span className="foundry-micro text-[var(--oh-color-logo)]">
                  {editingWorkflowId ? "EDIT WORKFLOW" : "NEW TEMPLATE"}
                </span>
                <h2 className="foundry-display text-2xl font-bold text-contrast">
                  {editingWorkflowId
                    ? "Edit Workflow"
                    : "Create Custom Workflow"}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCreateOpen(false);
                  setEditingWorkflowId(null);
                }}
                aria-label="Close drawer"
                className="rounded-full border border-border p-2 text-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              className="flex flex-1 flex-col gap-5"
              onSubmit={(e) => {
                e.preventDefault();
                if (!wfName.trim() || !wfPrompt.trim()) return;
                saveWorkflowMutation.mutate();
              }}
            >
              <label className="flex flex-col gap-2">
                <span className="foundry-micro text-muted">Workflow Name</span>
                <input
                  required
                  value={wfName}
                  onChange={(e) => setWfName(e.target.value)}
                  placeholder="e.g. API Contract Audit"
                  className="border-b border-border bg-surface px-3 py-2.5 text-sm text-foreground focus:border-[var(--oh-accent)] focus:outline-none"
                />
              </label>

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <label className="flex flex-col gap-2">
                  <span className="foundry-micro text-muted">Category</span>
                  <input
                    value={wfCategory}
                    onChange={(e) => setWfCategory(e.target.value)}
                    placeholder="Custom"
                    className="border-b border-border bg-surface px-3 py-2.5 text-sm text-foreground focus:border-[var(--oh-accent)] focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-2">
                  <span className="foundry-micro text-muted">
                    Default Agent
                  </span>
                  <select
                    value={wfDefaultAgent}
                    onChange={(e) => setWfDefaultAgent(e.target.value)}
                    className="border-b border-border bg-surface px-3 py-2.5 text-sm text-foreground focus:border-[var(--oh-accent)] focus:outline-none"
                  >
                    {(supportedAgents.length > 0
                      ? supportedAgents
                      : [{ key: "openhands", name: "OpenHands Native Agent" }]
                    ).map((agent) => (
                      <option key={agent.key} value={agent.key}>
                        {agent.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="flex flex-col gap-2">
                <span className="foundry-micro text-muted">
                  Default Permission Profile
                </span>
                <select
                  value={wfDefaultProfile}
                  onChange={(e) => setWfDefaultProfile(e.target.value)}
                  className="border-b border-border bg-surface px-3 py-2.5 text-sm text-foreground focus:border-[var(--oh-accent)] focus:outline-none"
                >
                  {(permissionProfiles.length > 0
                    ? permissionProfiles
                    : [
                        {
                          id: "supervised-standard",
                          name: "Supervised Standard",
                        },
                      ]
                  ).map((profile) => (
                    <option key={profile.id} value={profile.id}>
                      {profile.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-2">
                <span className="foundry-micro text-muted">Description</span>
                <input
                  value={wfDescription}
                  onChange={(e) => setWfDescription(e.target.value)}
                  placeholder="Short summary of when to run this playbook..."
                  className="border-b border-border bg-surface px-3 py-2.5 text-sm text-foreground focus:border-[var(--oh-accent)] focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-2">
                <span className="foundry-micro text-muted">
                  Prompt Template
                </span>
                <textarea
                  required
                  rows={5}
                  value={wfPrompt}
                  onChange={(e) => setWfPrompt(e.target.value)}
                  placeholder="Instructions dispatched to the coding agent when this workflow runs..."
                  className="border border-dashed border-border bg-surface p-3 text-sm leading-relaxed text-foreground focus:border-[var(--oh-accent)] focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-2">
                <span className="foundry-micro text-muted">
                  Stages (comma or newline separated)
                </span>
                <textarea
                  rows={2}
                  value={wfStagesText}
                  onChange={(e) => setWfStagesText(e.target.value)}
                  className="border border-dashed border-border bg-surface p-3 font-mono text-xs text-foreground focus:border-[var(--oh-accent)] focus:outline-none"
                />
              </label>

              <div className="mt-auto flex items-center justify-end gap-3 border-t border-dashed border-border pt-6">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-full border border-border px-4 py-2 text-xs font-medium text-muted hover:text-foreground"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saveWorkflowMutation.isPending}
                  className="rounded-full bg-[var(--oh-accent)] px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.14em] text-white transition hover:brightness-110 disabled:opacity-50"
                >
                  {saveWorkflowMutation.isPending
                    ? "Saving..."
                    : "Save Workflow"}
                </button>
              </div>
            </form>
          </div>
        </FoundryDialog>
      ) : null}

      {/* Run Workflow Modal */}
      {runTarget ? (
        <FoundryDialog
          label={`Run ${runTarget.name}`}
          onDismiss={() => setRunTarget(null)}
          className="fixed inset-0 m-0 flex h-full max-h-none w-full max-w-none items-center justify-center border-0 bg-black/75 p-4 text-foreground backdrop-blur-xs"
        >
          <div className="foundry-panel w-full max-w-xl rounded-2xl p-7">
            <div className="mb-5 flex items-start justify-between border-b border-white/10 pb-4">
              <div className="space-y-1">
                <span className="foundry-micro text-[#FF4D62]">
                  DISPATCH WORKFLOW
                </span>
                <h2 className="foundry-display foundry-chrome-text text-2xl font-bold">
                  {runTarget.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setRunTarget(null)}
                aria-label="Close modal"
                className="rounded-full border border-white/15 p-1.5 text-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {runTarget.stages.length > 0 ? (
              <div className="mb-5 rounded-xl border border-white/10 bg-black/40 p-3">
                <WorkflowChainDiagram stages={runTarget.stages} compact />
              </div>
            ) : null}

            <div className="flex flex-col gap-5">
              {/* Target mode switch */}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setTargetMode("project")}
                  className={cn(
                    "foundry-micro flex-1 rounded-full border py-2 text-[10px] transition",
                    targetMode === "project"
                      ? "border-[var(--oh-accent)] bg-[var(--oh-accent)]/15 text-[#DDD6FE]"
                      : "border-border text-muted hover:text-foreground",
                  )}
                >
                  Existing Project ({projects.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTargetMode("workspace")}
                  className={cn(
                    "foundry-micro flex-1 rounded-full border py-2 text-[10px] transition",
                    targetMode === "workspace"
                      ? "border-[var(--oh-accent)] bg-[var(--oh-accent)]/15 text-[#DDD6FE]"
                      : "border-border text-muted hover:text-foreground",
                  )}
                >
                  Workspace Directory
                </button>
              </div>

              {targetMode === "project" ? (
                <label className="flex flex-col gap-2">
                  <span className="foundry-micro text-muted">Project</span>
                  {projects.length === 0 ? (
                    <p className="text-xs text-muted">
                      No existing projects found. Switch to Workspace Directory
                      to launch a new run.
                    </p>
                  ) : (
                    <select
                      value={selectedProjectId}
                      onChange={(e) => setSelectedProjectId(e.target.value)}
                      className="border-b border-border bg-surface px-3 py-2.5 text-sm text-foreground focus:border-[var(--oh-accent)] focus:outline-none"
                    >
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.status})
                        </option>
                      ))}
                    </select>
                  )}
                </label>
              ) : (
                <>
                  <label className="flex flex-col gap-2">
                    <span className="foundry-micro text-muted">
                      Workspace Directory
                    </span>
                    <input
                      value={workspaceDir}
                      onChange={(e) => setWorkspaceDir(e.target.value)}
                      placeholder="C:\path\to\project"
                      className="border-b border-border bg-surface px-3 py-2.5 font-mono text-sm text-foreground focus:border-[var(--oh-accent)] focus:outline-none"
                    />
                  </label>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <label className="flex flex-col gap-2">
                      <span className="foundry-micro text-muted">
                        Reasoning Provider
                      </span>
                      <select
                        value={activeRunProvider?.id ?? ""}
                        onChange={(e) => {
                          const nextId = e.target.value;
                          setSelectedProviderId(nextId);
                          const nextProvider = providers.find(
                            (p) => p.id === nextId,
                          );
                          setSelectedModelId(
                            nextProvider?.curated_models[0]?.id ??
                              nextProvider?.verified_models[0] ??
                              "",
                          );
                        }}
                        className="border-b border-border bg-surface px-3 py-2.5 text-sm text-foreground focus:border-[var(--oh-accent)] focus:outline-none"
                      >
                        {providers.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.display_name} ({p.status})
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="flex flex-col gap-2">
                      <span className="foundry-micro text-muted">Model</span>
                      <select
                        value={selectedModelId}
                        onChange={(e) => setSelectedModelId(e.target.value)}
                        className="border-b border-border bg-surface px-3 py-2.5 font-mono text-xs text-foreground focus:border-[var(--oh-accent)] focus:outline-none"
                      >
                        {availableModelsForRun.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <label className="flex flex-col gap-2">
                    <span className="foundry-micro text-muted">
                      Coding Agent
                    </span>
                    <select
                      value={selectedAgentKey}
                      onChange={(e) => setSelectedAgentKey(e.target.value)}
                      className="border-b border-border bg-surface px-3 py-2.5 text-sm text-foreground focus:border-[var(--oh-accent)] focus:outline-none"
                    >
                      {(supportedAgents.length > 0
                        ? supportedAgents
                        : [{ key: "openhands", name: "OpenHands Native Agent" }]
                      ).map((agent) => (
                        <option key={agent.key} value={agent.key}>
                          {agent.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </>
              )}

              {activeRunProvider && targetMode === "workspace" ? (
                <div className="flex items-center justify-between text-xs text-muted">
                  <span>Provider status:</span>
                  <FoundryStatusPill status={activeRunProvider.status} />
                </div>
              ) : null}

              <div className="flex items-center justify-end gap-3 border-t border-dashed border-border pt-5">
                <button
                  type="button"
                  onClick={() => setRunTarget(null)}
                  className="rounded-full border border-border px-4 py-2 text-xs font-medium text-muted hover:text-foreground"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={
                    runMutation.isPending ||
                    (targetMode === "project" && !selectedProjectId) ||
                    (targetMode === "workspace" && !workspaceDir.trim())
                  }
                  onClick={() => runMutation.mutate()}
                  className="inline-flex items-center gap-2 rounded-full bg-[var(--oh-accent)] px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.14em] text-white transition hover:brightness-110 disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5" />
                  {runMutation.isPending ? "Dispatching..." : "Start Execution"}
                </button>
              </div>
            </div>
          </div>
        </FoundryDialog>
      ) : null}
    </FoundryPageShell>
  );
}
