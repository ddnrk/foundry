import React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bot,
  Check,
  Cpu,
  FolderGit2,
  Loader2,
  Plus,
  Rocket,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  FoundryApi,
  type AgentAdapterStatus,
  type FoundryProjectSpec,
  type PermissionProfile,
  type ProviderCatalogEntry,
} from "#/api/foundry-service";
import {
  AgentChromeEmblem,
  FOUNDRY_CHROME_ASSETS,
} from "#/components/features/foundry/chrome-graphics";
import {
  FoundryPageShell,
  FoundryStatusPill,
} from "#/components/features/foundry/foundry-shell";
import { NavigationLink } from "#/components/shared/navigation-link";
import { useNavigation } from "#/context/navigation-context";
import { cn } from "#/utils/utils";

const CATEGORIES = [
  "Web application",
  "Desktop application",
  "Mobile application",
  "API/backend",
  "Automation",
  "Game",
  "Other",
] as const;

const CURATED_STACK = [
  "TypeScript",
  "React",
  "Next.js",
  "Python",
  "FastAPI",
  "Node.js",
  "Electron",
  "SQLite",
  "Tailwind CSS",
  "Rust",
  "Go",
  "PostgreSQL",
  "Vite",
  "Docker",
] as const;

const UI_DIRECTIONS = [
  {
    id: "foundry-obsidian",
    label: "Obsidian Darkroom",
    summary: "Deep charcoal surfaces, bone-white type, electric violet accent.",
    swatches: ["#0B0A0F", "#18161F", "#8B5CF6", "#EAE7F2"],
  },
  {
    id: "foundry-alabaster",
    label: "Studio Alabaster",
    summary:
      "High-contrast warm paper canvas, deep ink, violet structural rules.",
    swatches: ["#FAF9FC", "#EFEBF7", "#6D28D9", "#12101A"],
  },
  {
    id: "minimal-editorial",
    label: "Minimal Editorial",
    summary: "Generous negative space, hairline grids, typographic hierarchy.",
    swatches: ["#111114", "#242429", "#A1A1AA", "#F4F4F5"],
  },
  {
    id: "high-density-workbench",
    label: "High-Density Workbench",
    summary:
      "Precision multi-pane telemetry, compact rows, monospace readouts.",
    swatches: ["#0C1017", "#161B22", "#38BDF8", "#E6EDF3"],
  },
  {
    id: "custom",
    label: "Custom Direction",
    summary:
      "Follow custom palette, layout, and component guidance in the spec.",
    swatches: ["#18161F", "#2E2A3A", "#C4B5FD", "#34D399"],
  },
] as const;

const PERMISSION_CATEGORY_META: Array<{
  key: string;
  label: string;
  description: string;
}> = [
  {
    key: "workspace_read",
    label: "Workspace Read",
    description:
      "Inspect files, directories, and git history inside workspace.",
  },
  {
    key: "workspace_write",
    label: "Workspace Write",
    description: "Create, edit, rename, and remove project files.",
  },
  {
    key: "terminal_exec",
    label: "Terminal Execution",
    description: "Run shell scripts, build tools, linters, and test suites.",
  },
  {
    key: "dependency_install",
    label: "Dependency Install",
    description: "Download packages via npm, pip, uv, cargo, or go.",
  },
  {
    key: "local_server",
    label: "Local Servers",
    description: "Start local dev servers and preview ports on loopback.",
  },
  {
    key: "network_access",
    label: "Network Access",
    description: "Fetch remote docs, APIs, or external HTTP endpoints.",
  },
  {
    key: "external_integrations",
    label: "External Integrations",
    description: "Interact with third-party SaaS APIs, webhooks, or MCP tools.",
  },
  {
    key: "git_operations",
    label: "Git Operations",
    description: "Stage, commit, branch, push, or rewrite repository history.",
  },
  {
    key: "deploy_publish",
    label: "Deploy & Publish",
    description:
      "Release builds, publish packages, or mutate live environments.",
  },
];

const PIPELINE_STAGE_OPTIONS = [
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

const WIZARD_STEPS = [
  { id: 1, code: "01", title: "Idea & Brief", range: "A – C" },
  { id: 2, code: "02", title: "Stack & Direction", range: "D – F" },
  { id: 3, code: "03", title: "Engine & Workspace", range: "G – I" },
  { id: 4, code: "04", title: "Spec & Permissions", range: "J" },
] as const;

function slugifyProjectName(value: string): string {
  return (
    value
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "new-foundry-project"
  );
}

function ruleTone(rule: string): string {
  switch (rule) {
    case "allow":
      return "border-emerald-500/35 bg-emerald-500/10 text-emerald-300";
    case "ask_risky":
      return "border-amber-400/35 bg-amber-400/10 text-amber-200";
    case "ask":
      return "border-[var(--oh-accent)]/45 bg-[var(--oh-accent)]/15 text-[#DDD6FE]";
    case "deny":
      return "border-rose-500/40 bg-rose-500/10 text-rose-300";
    default:
      return "border-border bg-surface text-muted";
  }
}

export default function FoundryNewProjectRoute() {
  const { navigate } = useNavigation();
  const queryClient = useQueryClient();
  const [step, setStep] = React.useState<number>(1);

  // A–C
  const [ideaPrompt, setIdeaPrompt] = React.useState("");
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [category, setCategory] = React.useState<string>(CATEGORIES[0]);

  // D–F
  const [techStack, setTechStack] = React.useState<string[]>([
    "TypeScript",
    "React",
    "Tailwind CSS",
  ]);
  const [customTech, setCustomTech] = React.useState("");
  const [uiTheme, setUiTheme] = React.useState<string>("foundry-obsidian");
  const [functionality, setFunctionality] = React.useState("");

  // G–I
  const [reasoningProvider, setReasoningProvider] = React.useState("");
  const [reasoningModel, setReasoningModel] = React.useState("");
  const [agentKey, setAgentKey] = React.useState(() => {
    if (typeof window === "undefined") return "openhands";
    const param = new URLSearchParams(window.location.search).get("agent");
    return param && param !== "antigravity" ? param : "openhands";
  });
  const [workspaceRoot, setWorkspaceRoot] = React.useState("");
  const [workspaceEdited, setWorkspaceEdited] = React.useState(false);
  const [workspaceCheck, setWorkspaceCheck] = React.useState<{
    tone: "ok" | "error";
    text: string;
  } | null>(null);

  // J
  const [spec, setSpec] = React.useState<FoundryProjectSpec>({
    overview: "",
    architecture: "",
    requirements: [],
    tasks: [],
    build_command: "",
    test_command: "",
    risk_notes: [],
  });
  const [specSource, setSpecSource] = React.useState<string | null>(null);
  const [buildCommand, setBuildCommand] = React.useState("");
  const [testCommand, setTestCommand] = React.useState("");
  const [newRequirement, setNewRequirement] = React.useState("");
  const [permissionProfileId, setPermissionProfileId] = React.useState(
    "supervised-standard",
  );
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const providersQuery = useQuery({
    queryKey: ["foundry", "providers"],
    queryFn: FoundryApi.getProviderCatalog,
  });

  const agentsQuery = useQuery({
    queryKey: ["foundry", "agents"],
    queryFn: FoundryApi.getAgentsStatus,
  });

  const settingsQuery = useQuery({
    queryKey: ["foundry", "settings"],
    queryFn: FoundryApi.getSettings,
  });

  const permissionsQuery = useQuery({
    queryKey: ["foundry", "permissions", "profiles"],
    queryFn: FoundryApi.listPermissionProfiles,
  });

  const providers: ProviderCatalogEntry[] =
    providersQuery.data?.providers ?? [];
  const agents: AgentAdapterStatus[] = agentsQuery.data?.agents ?? [];
  const permissionProfiles: PermissionProfile[] =
    permissionsQuery.data?.profiles ?? [];

  // Initialize defaults once backend data loads
  React.useEffect(() => {
    if (!reasoningProvider && providers.length > 0) {
      const preferred =
        providers.find((p) => p.status === "connected") ?? providers[0];
      setReasoningProvider(preferred.id);
      const firstModel =
        preferred.verified_models[0] ?? preferred.curated_models[0]?.id ?? "";
      setReasoningModel(firstModel);
    }
  }, [providers, reasoningProvider]);

  React.useEffect(() => {
    if (
      !workspaceEdited &&
      settingsQuery.data?.preferences?.default_workspace_root
    ) {
      setWorkspaceRoot(settingsQuery.data.preferences.default_workspace_root);
    }
  }, [settingsQuery.data, workspaceEdited]);

  React.useEffect(() => {
    if (
      settingsQuery.data?.preferences?.default_permission_profile &&
      permissionProfiles.some(
        (p) =>
          p.id === settingsQuery.data?.preferences.default_permission_profile,
      )
    ) {
      setPermissionProfileId(
        settingsQuery.data.preferences.default_permission_profile,
      );
    }
  }, [settingsQuery.data, permissionProfiles]);

  const selectedProvider = providers.find((p) => p.id === reasoningProvider);
  const selectedAgent = agents.find((a) => a.key === agentKey);
  const selectedProfile = permissionProfiles.find(
    (p) => p.id === permissionProfileId,
  );

  const projectSlug = slugifyProjectName(name);
  const workspacePreview = React.useMemo(() => {
    const cleanRoot = workspaceRoot.trim().replace(/[\\/]+$/, "");
    if (!cleanRoot) return projectSlug;
    const sep = cleanRoot.includes("\\") ? "\\" : "/";
    return `${cleanRoot}${sep}${projectSlug}`;
  }, [workspaceRoot, projectSlug]);

  const generateSpecMutation = useMutation({
    mutationFn: () =>
      FoundryApi.generateSpec({
        provider_id: reasoningProvider,
        model_id: reasoningModel,
        project_name: name.trim() || "Untitled Project",
        idea_prompt: ideaPrompt.trim(),
        category,
        tech_stack: techStack,
        ui_theme: uiTheme,
        functionality: functionality.trim(),
      }),
    onSuccess: (res) => {
      setErrorMsg(null);
      setSpecSource(res.source);
      setSpec({
        overview: res.spec.overview ?? "",
        architecture: res.spec.architecture ?? "",
        requirements: res.spec.requirements ?? [],
        tasks: res.spec.tasks ?? [],
        build_command: res.spec.build_command ?? "",
        test_command: res.spec.test_command ?? "",
        risk_notes: res.spec.risk_notes ?? [],
      });
      if (res.spec.build_command) setBuildCommand(res.spec.build_command);
      if (res.spec.test_command) setTestCommand(res.spec.test_command);
    },
    onError: (err) => {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Failed to generate project specification.",
      );
    },
  });

  const hasSubmittedRef = React.useRef(false);
  const createProjectMutation = useMutation({
    mutationFn: (startImmediately: boolean) =>
      FoundryApi.createProject({
        name: name.trim(),
        description: description.trim() || spec.overview.trim().slice(0, 220),
        idea_prompt: ideaPrompt.trim(),
        category,
        tech_stack: techStack,
        ui_theme: uiTheme,
        functionality: functionality.trim(),
        spec: {
          ...spec,
          build_command: buildCommand.trim(),
          test_command: testCommand.trim(),
        },
        tasks: spec.tasks.filter((t) => t.title.trim().length > 0),
        reasoning_provider: reasoningProvider,
        reasoning_model: reasoningModel,
        agent_key: agentKey,
        workspace_dir: workspacePreview,
        permission_profile_id: permissionProfileId,
        build_command: buildCommand.trim(),
        test_command: testCommand.trim(),
        status: startImmediately ? "ready" : "draft",
        start_immediately: startImmediately,
      }),
    onSuccess: (res) => {
      hasSubmittedRef.current = false;
      void queryClient.invalidateQueries({ queryKey: ["foundry", "projects"] });
      void queryClient.invalidateQueries({ queryKey: ["foundry", "activity"] });
      navigate(`/projects/${res.project.id}`);
    },
    onError: (err) => {
      hasSubmittedRef.current = false;
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to create project.",
      );
    },
  });

  const toggleStack = (tech: string) => {
    setTechStack((prev) =>
      prev.includes(tech)
        ? prev.filter((item) => item !== tech)
        : [...prev, tech],
    );
  };

  const addCustomTech = () => {
    const cleaned = customTech.trim();
    if (!cleaned) return;
    if (!techStack.includes(cleaned)) {
      setTechStack((prev) => [...prev, cleaned]);
    }
    setCustomTech("");
  };

  const addRequirement = () => {
    const cleaned = newRequirement.trim();
    if (!cleaned) return;
    setSpec((prev) => ({
      ...prev,
      requirements: [...prev.requirements, cleaned],
    }));
    setNewRequirement("");
  };

  const moveTask = (index: number, direction: -1 | 1) => {
    setSpec((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.tasks.length) return prev;
      const next = [...prev.tasks];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return { ...prev, tasks: next };
    });
  };

  const handleLaunch = async (startImmediately: boolean) => {
    if (createProjectMutation.isPending || hasSubmittedRef.current) return;
    setErrorMsg(null);
    if (!name.trim() || name.trim().length < 2) {
      setStep(1);
      setErrorMsg(
        "Please enter a meaningful project name (at least 2 characters).",
      );
      return;
    }
    if (!ideaPrompt.trim()) {
      setStep(1);
      setErrorMsg("Please provide a project brief describing what to build.");
      return;
    }
    if (!workspaceRoot.trim()) {
      setStep(3);
      setErrorMsg("Please specify a valid local workspace directory.");
      return;
    }
    try {
      await FoundryApi.validateWorkspace(workspacePreview);
    } catch (wsErr) {
      setStep(3);
      setErrorMsg(
        wsErr instanceof Error
          ? wsErr.message
          : "Workspace path failed safety validation.",
      );
      return;
    }
    if (!reasoningProvider || !reasoningModel) {
      setStep(3);
      setErrorMsg("Please select a reasoning provider and model.");
      return;
    }
    if (selectedAgent && !selectedAgent.supported) {
      setStep(3);
      setErrorMsg(
        `Agent "${selectedAgent.name}" is unsupported. Please choose an available coding agent.`,
      );
      return;
    }
    if (startImmediately) {
      if (
        !selectedProvider ||
        selectedProvider.status !== "connected" ||
        selectedModelAvailability.status === "unavailable"
      ) {
        setStep(3);
        setErrorMsg(
          "Verify the selected provider and model in AI Models, or save this project as a draft.",
        );
        return;
      }
      if (!selectedAgent?.supported || !selectedAgent.available) {
        setStep(3);
        setErrorMsg(
          "Select an available coding agent before starting a build.",
        );
        return;
      }
      if (
        !spec.architecture.trim() &&
        spec.requirements.length === 0 &&
        spec.tasks.filter((t) => t.title.trim()).length === 0
      ) {
        setStep(4);
        setErrorMsg(
          "Provide architecture notes, requirements, or at least one ordered task before starting autonomous execution.",
        );
        return;
      }
    }
    hasSubmittedRef.current = true;
    createProjectMutation.mutate(startImmediately);
  };

  const selectedModelAvailability = React.useMemo(() => {
    if (!selectedProvider || !reasoningModel) {
      return { status: "unavailable" as const, label: "No model selected" };
    }
    const isConnected = selectedProvider.status === "connected";
    const isVerified =
      selectedProvider.verified_models.includes(reasoningModel);
    const isCurated = selectedProvider.curated_models.some(
      (m) => m.id === reasoningModel,
    );
    if (!isConnected) {
      return {
        status: "unverified" as const,
        label: isCurated
          ? "Curated (Provider unverified)"
          : "Unverified credentials",
      };
    }
    if (isVerified) {
      return { status: "verified" as const, label: "Discovered & Verified" };
    }
    if (selectedProvider.verified_models.length > 0) {
      return {
        status: "unavailable" as const,
        label: "Unavailable on endpoint",
      };
    }
    return { status: "curated" as const, label: "Curated metadata" };
  }, [selectedProvider, reasoningModel]);

  const readinessChecks = React.useMemo(
    () => [
      {
        label: "Project Name & Brief",
        ok: name.trim().length >= 2 && ideaPrompt.trim().length > 0,
        hint:
          name.trim().length >= 2 && ideaPrompt.trim()
            ? name.trim()
            : "Enter name and brief in Step 1",
      },
      {
        label: "Workspace Directory",
        ok: Boolean(workspaceRoot.trim()),
        hint: workspaceRoot.trim()
          ? workspacePreview
          : "Choose an absolute workspace path in Step 3",
      },
      {
        label: "Provider & Model",
        ok:
          Boolean(reasoningProvider && reasoningModel) &&
          selectedProvider?.status === "connected" &&
          selectedModelAvailability.status !== "unavailable",
        hint:
          selectedProvider?.status === "connected"
            ? `${selectedProvider.display_name} / ${reasoningModel} (${selectedModelAvailability.label})`
            : `Verify ${selectedProvider?.display_name ?? "provider"} in AI Models`,
      },
      {
        label: "Coding Agent",
        ok: Boolean(selectedAgent?.supported && selectedAgent?.available),
        hint: selectedAgent?.supported
          ? `${selectedAgent.name} (${selectedAgent.capability_label ?? selectedAgent.status})`
          : "Select OpenHands Native Agent or an available ACP adapter",
      },
      {
        label: "Specification & Plan",
        ok:
          Boolean(spec.architecture.trim()) ||
          spec.requirements.length > 0 ||
          spec.tasks.some((t) => t.title.trim().length > 0),
        hint:
          spec.tasks.filter((t) => t.title.trim()).length > 0
            ? `${spec.tasks.filter((t) => t.title.trim()).length} ordered task(s)`
            : "Add architecture, requirements, or tasks in Step 4",
      },
    ],
    [
      name,
      ideaPrompt,
      workspaceRoot,
      workspacePreview,
      reasoningProvider,
      reasoningModel,
      selectedProvider,
      selectedModelAvailability,
      selectedAgent,
      spec.architecture,
      spec.requirements.length,
      spec.tasks,
    ],
  );

  const availableModelOptions = React.useMemo(() => {
    if (!selectedProvider) return [];
    const seen = new Set<string>();
    const options: Array<{ id: string; label: string; verified: boolean }> = [];
    for (const model of selectedProvider.curated_models) {
      seen.add(model.id);
      options.push({
        id: model.id,
        label: model.label,
        verified: selectedProvider.verified_models.includes(model.id),
      });
    }
    for (const id of selectedProvider.verified_models) {
      if (!seen.has(id)) {
        seen.add(id);
        options.push({ id, label: id, verified: true });
      }
    }
    return options;
  }, [selectedProvider]);

  return (
    <FoundryPageShell
      indexCode="02 // NEW PROJECT"
      eyebrow="GUIDED SPECIFICATION (A – J)"
      title="LAUNCH STUDIO"
      subtitle="Draft requirements, select stack and visual direction, bind a verified reasoning model and coding agent, review all 9 permission categories, and start autonomous execution."
      heroImage={FOUNDRY_CHROME_ASSETS.wizardSculpture}
      heroImageClassName="object-right opacity-88"
      actions={
        <NavigationLink
          to="/projects"
          className="foundry-steel-btn inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-medium uppercase tracking-[0.14em]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Projects
        </NavigationLink>
      }
    >
      {/* Interactive Step Rail */}
      <nav
        aria-label="Project creation steps"
        className="grid grid-cols-2 gap-3 border-b border-dashed border-border pb-6 md:grid-cols-4"
      >
        {WIZARD_STEPS.map((item) => {
          const active = step === item.id;
          const completed = step > item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setStep(item.id)}
              className={cn(
                "flex flex-col items-start gap-1.5 rounded-xl border px-4 py-3 text-left transition",
                active
                  ? "border-[var(--oh-accent)] bg-[var(--oh-accent)]/12 text-foreground"
                  : completed
                    ? "border-dashed border-emerald-500/40 bg-surface/50 text-foreground hover:border-emerald-400/70"
                    : "border-dashed border-border bg-transparent text-muted hover:border-foreground/30 hover:text-foreground",
              )}
            >
              <div className="flex w-full items-center justify-between">
                <span className="foundry-micro text-[10px]">
                  {`${item.code} // ${item.range}`}
                </span>
                {completed ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : null}
              </div>
              <span className="text-sm font-semibold">{item.title}</span>
            </button>
          );
        })}
      </nav>

      {/* Error Alert */}
      {errorMsg ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-dashed border-rose-500/45 bg-rose-500/10 px-4 py-3.5 text-sm text-rose-200"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <p>{errorMsg}</p>
        </div>
      ) : null}

      {/* STEP 1: A, B, C */}
      {step === 1 ? (
        <section className="foundry-enter space-y-8">
          <div className="space-y-3">
            <label
              htmlFor="foundry-idea-prompt"
              className="foundry-micro block text-[var(--oh-accent)]"
            >
              A // Idea Prompt *
            </label>
            <textarea
              id="foundry-idea-prompt"
              rows={6}
              value={ideaPrompt}
              onChange={(e) => setIdeaPrompt(e.target.value)}
              placeholder="Describe the software you want to build: target users, core workflows, data model, integrations, and what 'done' looks like..."
              className="w-full rounded-2xl border border-border bg-surface p-5 text-sm leading-relaxed text-foreground placeholder:text-muted focus:border-[var(--oh-accent)] focus:outline-none sm:text-base"
            />
          </div>

          <div className="grid grid-cols-1 gap-6 border-t border-dashed border-border pt-7 md:grid-cols-2">
            <div className="space-y-2.5">
              <label
                htmlFor="foundry-project-name"
                className="foundry-micro block text-muted"
              >
                B // Project Name *
              </label>
              <input
                id="foundry-project-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. PulseOps Telemetry Console"
                className="w-full rounded-xl border border-border bg-surface px-4 py-3 text-sm text-foreground placeholder:text-muted focus:border-[var(--oh-accent)] focus:outline-none"
              />
            </div>

            <div className="space-y-2.5">
              <label
                htmlFor="foundry-project-desc"
                className="foundry-micro block text-muted"
              >
                B // Short Description
              </label>
              <input
                id="foundry-project-desc"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Concise one-line summary for your directory"
                className="w-full rounded-xl border border-border bg-surface px-4 py-3 text-sm text-foreground placeholder:text-muted focus:border-[var(--oh-accent)] focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-3 border-t border-dashed border-border pt-7">
            <span className="foundry-micro block text-muted">
              C // Project Category
            </span>
            <div className="flex flex-wrap gap-2.5">
              {CATEGORIES.map((item) => {
                const active = category === item;
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setCategory(item)}
                    className={cn(
                      "rounded-full border px-4 py-2 text-xs font-medium transition",
                      active
                        ? "border-[var(--oh-accent)] bg-[var(--oh-accent)]/15 text-foreground"
                        : "border-border bg-transparent text-muted hover:border-foreground/40 hover:text-foreground",
                    )}
                  >
                    {item}
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      ) : null}

      {/* STEP 2: D, E, F */}
      {step === 2 ? (
        <section className="foundry-enter space-y-8">
          <div className="space-y-4">
            <span className="foundry-micro block text-[var(--oh-accent)]">
              D // Preferred Technology Stack
            </span>
            <div className="flex flex-wrap gap-2">
              {CURATED_STACK.map((tech) => {
                const selected = techStack.includes(tech);
                return (
                  <button
                    key={tech}
                    type="button"
                    onClick={() => toggleStack(tech)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 font-mono text-xs transition",
                      selected
                        ? "border-[var(--oh-accent)] bg-[var(--oh-accent)]/15 text-foreground"
                        : "border-border bg-surface text-muted hover:border-foreground/40 hover:text-foreground",
                    )}
                  >
                    {selected ? (
                      <Check className="h-3 w-3 text-[var(--oh-accent)]" />
                    ) : null}
                    {tech}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2">
              <input
                type="text"
                value={customTech}
                onChange={(e) => setCustomTech(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addCustomTech();
                  }
                }}
                placeholder="Add custom technology tag..."
                className="w-64 rounded-full border border-border bg-surface px-4 py-2 text-xs text-foreground placeholder:text-muted focus:border-[var(--oh-accent)] focus:outline-none"
              />
              <button
                type="button"
                onClick={addCustomTech}
                className="inline-flex items-center gap-1.5 rounded-full border border-border px-4 py-2 text-xs font-medium uppercase tracking-[0.1em] text-foreground transition hover:border-[var(--oh-accent)]"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Tag
              </button>
            </div>

            {techStack.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="foundry-micro text-[10px] text-muted">
                  Selected ({techStack.length}):
                </span>
                {techStack.map((tech) => (
                  <button
                    key={tech}
                    type="button"
                    onClick={() => toggleStack(tech)}
                    className="rounded-md border border-[var(--oh-accent)]/35 bg-[var(--oh-accent)]/10 px-2.5 py-0.5 font-mono text-[11px] text-foreground hover:border-rose-400/50"
                    title="Click to remove"
                  >
                    {tech} ×
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <div className="space-y-4 border-t border-dashed border-border pt-7">
            <span className="foundry-micro block text-muted">
              E // UI Theme &amp; Visual Direction
            </span>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {UI_DIRECTIONS.map((dir) => {
                const active = uiTheme === dir.id;
                return (
                  <button
                    key={dir.id}
                    type="button"
                    onClick={() => setUiTheme(dir.id)}
                    className={cn(
                      "flex flex-col items-start gap-3 rounded-xl border p-4 text-left transition",
                      active
                        ? "border-[var(--oh-accent)] bg-[var(--oh-accent)]/10"
                        : "border-dashed border-border bg-surface/40 hover:border-foreground/35",
                    )}
                  >
                    <div className="flex w-full items-center justify-between">
                      <span className="text-sm font-semibold text-foreground">
                        {dir.label}
                      </span>
                      <div className="flex items-center -space-x-1">
                        {dir.swatches.map((hex) => (
                          <span
                            key={hex}
                            className="h-3.5 w-3.5 rounded-full border border-black/30"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                    </div>
                    <p className="text-xs leading-relaxed text-muted">
                      {dir.summary}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-3 border-t border-dashed border-border pt-7">
            <label
              htmlFor="foundry-functionality"
              className="foundry-micro block text-muted"
            >
              F // Required Functionality &amp; Constraints
            </label>
            <textarea
              id="foundry-functionality"
              rows={5}
              value={functionality}
              onChange={(e) => setFunctionality(e.target.value)}
              placeholder="List mandatory features, authentication rules, performance targets, local-only requirements, accessibility goals, or things to explicitly avoid..."
              className="w-full rounded-2xl border border-border bg-surface p-4 text-sm leading-relaxed text-foreground placeholder:text-muted focus:border-[var(--oh-accent)] focus:outline-none"
            />
          </div>
        </section>
      ) : null}

      {/* STEP 3: G, H, I */}
      {step === 3 ? (
        <section className="foundry-enter space-y-9">
          {/* G: Reasoning Model Selection */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="foundry-micro inline-flex items-center gap-2 text-[var(--oh-accent)]">
                <Cpu className="h-3.5 w-3.5" />G // Reasoning Provider &amp;
                Model
              </span>
              <NavigationLink
                to="/models"
                className="foundry-micro text-[10px] text-text-secondary underline-offset-4 hover:text-[var(--oh-accent)] hover:underline"
              >
                Configure &amp; Verify Providers →
              </NavigationLink>
            </div>

            {providersQuery.isLoading ? (
              <div className="skeleton h-24 w-full" />
            ) : providers.length === 0 ? (
              <p className="text-sm text-muted">
                No providers loaded from backend catalog.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                {providers.map((provider) => {
                  const active = reasoningProvider === provider.id;
                  return (
                    <button
                      key={provider.id}
                      type="button"
                      onClick={() => {
                        setReasoningProvider(provider.id);
                        const nextModel =
                          provider.verified_models[0] ??
                          provider.curated_models[0]?.id ??
                          "";
                        setReasoningModel(nextModel);
                      }}
                      className={cn(
                        "flex flex-col items-start gap-2 rounded-xl border p-4 text-left transition",
                        active
                          ? "border-[var(--oh-accent)] bg-[var(--oh-accent)]/12"
                          : "border-dashed border-border bg-surface/40 hover:border-foreground/35",
                      )}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-foreground">
                          {provider.display_name}
                        </span>
                        <FoundryStatusPill status={provider.status} />
                      </div>
                      <span className="font-mono text-[11px] text-muted">
                        {provider.key_fingerprint
                          ? `Key ${provider.key_fingerprint}`
                          : "No key verified"}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {selectedProvider && selectedProvider.status !== "connected" ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-amber-400/45 bg-amber-400/10 px-4 py-3 text-xs text-amber-100">
                <span>
                  {selectedProvider.display_name} is currently{" "}
                  <strong>{selectedProvider.status}</strong>. You can still
                  draft a project, but AI spec generation and autonomous launch
                  need a verified API key.
                </span>
                <NavigationLink
                  to="/models"
                  className="foundry-micro rounded-full border border-amber-400/50 px-3 py-1 text-[10px] text-amber-100 hover:bg-amber-400/20"
                >
                  Open AI Models
                </NavigationLink>
              </div>
            ) : null}

            <div className="grid grid-cols-1 gap-4 pt-2 md:grid-cols-2">
              <div className="space-y-2">
                <label
                  htmlFor="foundry-model-select"
                  className="foundry-micro block text-muted"
                >
                  Select Model
                </label>
                <select
                  id="foundry-model-select"
                  value={
                    availableModelOptions.some((o) => o.id === reasoningModel)
                      ? reasoningModel
                      : ""
                  }
                  onChange={(e) => setReasoningModel(e.target.value)}
                  className="w-full rounded-xl border border-border bg-surface px-4 py-3 font-mono text-xs text-foreground focus:border-[var(--oh-accent)] focus:outline-none"
                >
                  <option value="" disabled>
                    Choose a model...
                  </option>
                  {availableModelOptions.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.label} ({option.id})
                      {option.verified ? " [verified]" : ""}
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-2 pt-1">
                  <FoundryStatusPill
                    status={
                      selectedModelAvailability.status === "verified"
                        ? "connected"
                        : selectedModelAvailability.status === "curated"
                          ? "ready"
                          : selectedModelAvailability.status === "unverified"
                            ? "warning"
                            : "error"
                    }
                    label={selectedModelAvailability.label}
                  />
                </div>
              </div>
              <div className="space-y-2">
                <label
                  htmlFor="foundry-model-custom"
                  className="foundry-micro block text-muted"
                >
                  Or Enter Model ID
                </label>
                <input
                  id="foundry-model-custom"
                  type="text"
                  value={reasoningModel}
                  onChange={(e) => setReasoningModel(e.target.value)}
                  placeholder="e.g. gpt-5.2 or claude-sonnet-4-5"
                  className="w-full rounded-xl border border-border bg-surface px-4 py-3 font-mono text-xs text-foreground placeholder:text-muted focus:border-[var(--oh-accent)] focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* H: Coding Agent Selection */}
          <div className="space-y-4 border-t border-dashed border-border pt-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="foundry-micro inline-flex items-center gap-2 text-muted">
                <Bot className="h-3.5 w-3.5" />H // Execution Coding Agent
              </span>
              <NavigationLink
                to="/agents"
                className="foundry-micro text-[10px] text-text-secondary underline-offset-4 hover:text-[var(--oh-accent)] hover:underline"
              >
                Inspect Agent Diagnostics →
              </NavigationLink>
            </div>

            {agentsQuery.isLoading ? (
              <div className="skeleton h-32 w-full" />
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {agents.map((agent) => {
                  const disabled = !agent.supported;
                  const active = agentKey === agent.key;
                  return (
                    <button
                      key={agent.key}
                      type="button"
                      aria-pressed={active}
                      disabled={disabled}
                      onClick={() => {
                        if (!disabled) setAgentKey(agent.key);
                      }}
                      className={cn(
                        "flex flex-col items-start gap-2.5 rounded-xl border p-4 text-left transition",
                        disabled
                          ? "cursor-not-allowed border-dashed border-border-subtle bg-surface-deep/60 opacity-65"
                          : active
                            ? "border-[var(--oh-accent)] bg-[var(--oh-accent)]/12"
                            : "border-dashed border-border bg-surface/40 hover:border-foreground/35",
                      )}
                    >
                      <div className="flex w-full items-start justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <AgentChromeEmblem
                            agentKey={agent.key}
                            className="h-10 w-10"
                          />
                          <div className="space-y-0.5">
                            <span className="block text-sm font-semibold text-foreground">
                              {agent.name}
                            </span>
                            <span className="font-mono text-[10px] text-muted">
                              {agent.protocol}
                            </span>
                          </div>
                        </div>
                        <FoundryStatusPill
                          status={agent.capability_state ?? agent.status}
                          label={agent.capability_label ?? agent.status}
                        />
                      </div>
                      <p className="text-xs leading-relaxed text-muted">
                        {agent.detail}
                      </p>
                      {!agent.supported ? (
                        <span className="foundry-micro text-[9px] text-rose-300">
                          Unavailable — selection disabled
                        </span>
                      ) : agent.decoupled_model_selection ? (
                        <span className="foundry-micro text-[9px] text-emerald-300">
                          Supports decoupled model selection
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* I: Workspace Location */}
          <div className="space-y-4 border-t border-dashed border-border pt-7">
            <span className="foundry-micro inline-flex items-center gap-2 text-muted">
              <FolderGit2 className="h-3.5 w-3.5" />I // Workspace Location
            </span>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <label
                  htmlFor="foundry-workspace-root"
                  className="foundry-micro block text-muted"
                >
                  Workspace Root Directory
                </label>
                <input
                  id="foundry-workspace-root"
                  type="text"
                  value={workspaceRoot}
                  onChange={(e) => {
                    setWorkspaceEdited(true);
                    setWorkspaceRoot(e.target.value);
                  }}
                  placeholder="C:\Users\you\projects"
                  className="w-full rounded-xl border border-border bg-surface px-4 py-3 font-mono text-xs text-foreground placeholder:text-muted focus:border-[var(--oh-accent)] focus:outline-none"
                />
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="foundry-micro block text-muted">
                    Resolved Project Folder Preview
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      setWorkspaceCheck(null);
                      try {
                        const res =
                          await FoundryApi.validateWorkspace(workspacePreview);
                        setWorkspaceCheck({
                          tone: "ok",
                          text: res.exists
                            ? `Valid existing path${res.is_git_repo ? " (git repo)" : ""}`
                            : "Valid path (will be created on save)",
                        });
                      } catch (err) {
                        setWorkspaceCheck({
                          tone: "error",
                          text:
                            err instanceof Error
                              ? err.message
                              : "Invalid workspace path",
                        });
                      }
                    }}
                    className="foundry-micro rounded-full border border-white/15 px-2.5 py-0.5 text-[10px] text-zinc-200 hover:border-[#FF2A42]/60"
                  >
                    Validate Path
                  </button>
                </div>
                <div className="flex h-[42px] items-center overflow-hidden rounded-xl border border-dashed border-border bg-surface-deep px-4 font-mono text-xs text-text-secondary">
                  <span className="truncate">{workspacePreview}</span>
                </div>
                {workspaceCheck ? (
                  <p
                    className={cn(
                      "font-mono text-[11px]",
                      workspaceCheck.tone === "ok"
                        ? "text-emerald-300"
                        : "text-[#FF7A89]",
                    )}
                  >
                    {workspaceCheck.text}
                  </p>
                ) : null}
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {/* STEP 4: J (AI Spec + Editable Spec + 9-Category Permission Review + Launch) */}
      {step === 4 ? (
        <section className="foundry-enter space-y-10">
          {/* AI Specification Generator Banner */}
          <div className="flex flex-col gap-5 border-b border-dashed border-border pb-7 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1.5">
              <span className="foundry-micro text-[var(--oh-accent)]">
                J // Implementation Specification &amp; Task Graph
              </span>
              <h2 className="foundry-display text-2xl font-bold text-foreground">
                Editable Architecture Blueprint
              </h2>
              <p className="text-sm text-muted">
                Generate a structured specification with{" "}
                <strong className="font-mono text-foreground">
                  {reasoningProvider || "provider"}/{reasoningModel || "model"}
                </strong>
                , or edit every section directly before launching.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {specSource ? (
                <FoundryStatusPill
                  status="connected"
                  label={`source: ${specSource}`}
                />
              ) : null}
              <button
                type="button"
                disabled={
                  generateSpecMutation.isPending ||
                  !ideaPrompt.trim() ||
                  selectedProvider?.status !== "connected"
                }
                title={
                  selectedProvider?.status !== "connected"
                    ? "Verify provider credentials in AI Models before AI generation."
                    : undefined
                }
                onClick={() => generateSpecMutation.mutate()}
                className="inline-flex items-center gap-2 rounded-full bg-[var(--oh-accent)] px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.14em] text-white transition hover:brightness-110 disabled:opacity-50"
              >
                {generateSpecMutation.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                {generateSpecMutation.isPending
                  ? "Generating..."
                  : "Generate Specification with AI"}
              </button>
            </div>
          </div>

          {selectedProvider?.status !== "connected" ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/35 bg-amber-400/10 px-4 py-3 text-xs text-amber-100">
              <span>
                AI specification generation is disabled because{" "}
                <strong>
                  {selectedProvider?.display_name ?? "the selected provider"}
                </strong>{" "}
                credentials are unverified. Edit the specification manually
                below, or verify an API key in AI Models.
              </span>
              <NavigationLink
                to="/models"
                className="shrink-0 rounded-full border border-amber-400/50 px-3 py-1 font-medium text-amber-100 hover:bg-amber-400/20"
              >
                Open AI Models →
              </NavigationLink>
            </div>
          ) : null}

          {/* Overview & Architecture */}
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div className="space-y-2">
              <label
                htmlFor="spec-overview"
                className="foundry-micro block text-muted"
              >
                Overview
              </label>
              <textarea
                id="spec-overview"
                rows={4}
                value={spec.overview}
                onChange={(e) =>
                  setSpec((prev) => ({ ...prev, overview: e.target.value }))
                }
                placeholder="Executive summary of the application scope and core outcomes..."
                className="w-full rounded-xl border border-border bg-surface p-3.5 text-sm leading-relaxed text-foreground placeholder:text-muted focus:border-[var(--oh-accent)] focus:outline-none"
              />
            </div>
            <div className="space-y-2">
              <label
                htmlFor="spec-architecture"
                className="foundry-micro block text-muted"
              >
                Architecture
              </label>
              <textarea
                id="spec-architecture"
                rows={4}
                value={spec.architecture}
                onChange={(e) =>
                  setSpec((prev) => ({ ...prev, architecture: e.target.value }))
                }
                placeholder="Modules, API boundaries, storage engine, state management, and runtime topology..."
                className="w-full rounded-xl border border-border bg-surface p-3.5 text-sm leading-relaxed text-foreground placeholder:text-muted focus:border-[var(--oh-accent)] focus:outline-none"
              />
            </div>
          </div>

          {/* Build & Test Commands */}
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div className="space-y-2">
              <label
                htmlFor="spec-build-cmd"
                className="foundry-micro block text-muted"
              >
                Build Command
              </label>
              <input
                id="spec-build-cmd"
                type="text"
                value={buildCommand}
                onChange={(e) => setBuildCommand(e.target.value)}
                placeholder="e.g. npm run build"
                className="w-full rounded-xl border border-border bg-surface px-4 py-2.5 font-mono text-xs text-foreground placeholder:text-muted focus:border-[var(--oh-accent)] focus:outline-none"
              />
            </div>
            <div className="space-y-2">
              <label
                htmlFor="spec-test-cmd"
                className="foundry-micro block text-muted"
              >
                Test Command
              </label>
              <input
                id="spec-test-cmd"
                type="text"
                value={testCommand}
                onChange={(e) => setTestCommand(e.target.value)}
                placeholder="e.g. npm test"
                className="w-full rounded-xl border border-border bg-surface px-4 py-2.5 font-mono text-xs text-foreground placeholder:text-muted focus:border-[var(--oh-accent)] focus:outline-none"
              />
            </div>
          </div>

          {/* Requirements List Editor */}
          <div className="space-y-3 border-t border-dashed border-border pt-6">
            <span className="foundry-micro block text-muted">
              Requirements ({spec.requirements.length})
            </span>
            <div className="space-y-2">
              {spec.requirements.map((req, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <span className="foundry-micro w-7 text-[10px] text-text-subtle">
                    R{idx + 1}
                  </span>
                  <input
                    type="text"
                    value={req}
                    onChange={(e) =>
                      setSpec((prev) => {
                        const next = [...prev.requirements];
                        next[idx] = e.target.value;
                        return { ...prev, requirements: next };
                      })
                    }
                    className="flex-1 rounded-lg border border-border bg-surface px-3 py-2 text-xs text-foreground focus:border-[var(--oh-accent)] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setSpec((prev) => ({
                        ...prev,
                        requirements: prev.requirements.filter(
                          (_, i) => i !== idx,
                        ),
                      }))
                    }
                    className="rounded-lg p-2 text-muted transition hover:bg-rose-500/10 hover:text-rose-300"
                    aria-label="Remove requirement"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <input
                type="text"
                value={newRequirement}
                onChange={(e) => setNewRequirement(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addRequirement();
                  }
                }}
                placeholder="Add a concrete requirement..."
                className="min-w-[260px] flex-1 rounded-full border border-border bg-surface px-4 py-2 text-xs text-foreground placeholder:text-muted focus:border-[var(--oh-accent)] focus:outline-none"
              />
              <button
                type="button"
                onClick={addRequirement}
                className="inline-flex items-center gap-1.5 rounded-full border border-border px-4 py-2 text-xs font-medium uppercase tracking-[0.1em] text-foreground hover:border-[var(--oh-accent)]"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </div>
          </div>

          {/* Ordered Task List Editor */}
          <div className="space-y-3 border-t border-dashed border-border pt-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="foundry-micro text-muted">
                Ordered Task Plan ({spec.tasks.length})
              </span>
              <button
                type="button"
                onClick={() =>
                  setSpec((prev) => ({
                    ...prev,
                    tasks: [
                      ...prev.tasks,
                      {
                        title: "",
                        description: "",
                        stage: "Task Execution",
                      },
                    ],
                  }))
                }
                className="inline-flex items-center gap-1.5 rounded-full border border-border px-3.5 py-1.5 text-[11px] font-medium uppercase tracking-[0.1em] text-foreground hover:border-[var(--oh-accent)]"
              >
                <Plus className="h-3 w-3" />
                Add Task
              </button>
            </div>

            {spec.tasks.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border px-4 py-5 text-xs text-muted">
                No tasks drafted yet. Click &ldquo;Generate Specification with
                AI&rdquo; or add tasks manually.
              </p>
            ) : (
              <div className="space-y-3">
                {spec.tasks.map((task, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-1 gap-3 rounded-xl border border-dashed border-border bg-surface/40 p-4 md:grid-cols-[40px_1fr_200px_auto] md:items-start"
                  >
                    <span className="foundry-micro pt-2 text-[10px] text-text-subtle">
                      {String(idx + 1).padStart(2, "0")}
                    </span>
                    <div className="space-y-2">
                      <input
                        type="text"
                        value={task.title}
                        onChange={(e) =>
                          setSpec((prev) => {
                            const next = [...prev.tasks];
                            next[idx] = { ...next[idx], title: e.target.value };
                            return { ...prev, tasks: next };
                          })
                        }
                        placeholder="Task title"
                        className="w-full rounded-lg border border-border bg-canvas-base px-3 py-1.5 text-sm font-medium text-foreground focus:border-[var(--oh-accent)] focus:outline-none"
                      />
                      <input
                        type="text"
                        value={task.description}
                        onChange={(e) =>
                          setSpec((prev) => {
                            const next = [...prev.tasks];
                            next[idx] = {
                              ...next[idx],
                              description: e.target.value,
                            };
                            return { ...prev, tasks: next };
                          })
                        }
                        placeholder="Implementation details and acceptance criteria"
                        className="w-full rounded-lg border border-border-subtle bg-canvas-base px-3 py-1.5 text-xs text-muted focus:border-[var(--oh-accent)] focus:outline-none"
                      />
                    </div>
                    <select
                      value={task.stage}
                      onChange={(e) =>
                        setSpec((prev) => {
                          const next = [...prev.tasks];
                          next[idx] = { ...next[idx], stage: e.target.value };
                          return { ...prev, tasks: next };
                        })
                      }
                      className="rounded-lg border border-border bg-canvas-base px-2.5 py-2 font-mono text-[11px] text-text-secondary focus:border-[var(--oh-accent)] focus:outline-none"
                    >
                      {PIPELINE_STAGE_OPTIONS.map((stage) => (
                        <option key={stage} value={stage}>
                          {stage}
                        </option>
                      ))}
                    </select>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveTask(idx, -1)}
                        className="rounded-lg p-1.5 text-muted hover:text-foreground disabled:opacity-30"
                        aria-label="Move task up"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === spec.tasks.length - 1}
                        onClick={() => moveTask(idx, 1)}
                        className="rounded-lg p-1.5 text-muted hover:text-foreground disabled:opacity-30"
                        aria-label="Move task down"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setSpec((prev) => ({
                            ...prev,
                            tasks: prev.tasks.filter((_, i) => i !== idx),
                          }))
                        }
                        className="rounded-lg p-1.5 text-muted hover:bg-rose-500/10 hover:text-rose-300"
                        aria-label="Remove task"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Consolidated Permission Review (All 9 Categories) */}
          <div className="space-y-5 border-t border-dashed border-border pt-7">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="space-y-1">
                <span className="foundry-micro inline-flex items-center gap-2 text-[var(--oh-accent)]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Consolidated Permission Review (9 Categories)
                </span>
                <p className="text-sm text-muted">
                  Review the exact operational boundaries before approving the
                  autonomous build.
                </p>
              </div>
              <select
                value={permissionProfileId}
                onChange={(e) => setPermissionProfileId(e.target.value)}
                aria-label="Permission profile"
                className="rounded-full border border-border bg-surface px-4 py-2 text-xs font-medium text-foreground focus:border-[var(--oh-accent)] focus:outline-none"
              >
                {permissionProfiles.map((profile) => (
                  <option key={profile.id} value={profile.id}>
                    {profile.name} ({profile.confirmation_mode})
                  </option>
                ))}
              </select>
            </div>

            {selectedProfile ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-3 text-xs text-text-secondary">
                  <span>{selectedProfile.description}</span>
                  <span className="foundry-micro rounded-full border border-border-subtle px-2.5 py-0.5 text-[10px] text-muted">
                    Mode: {selectedProfile.confirmation_mode}
                  </span>
                  <span className="foundry-micro rounded-full border border-border-subtle px-2.5 py-0.5 text-[10px] text-muted">
                    Risk: {selectedProfile.risk_threshold}
                  </span>
                  {selectedProfile.high_impact_always_confirm ? (
                    <span className="foundry-micro rounded-full border border-amber-400/35 bg-amber-400/10 px-2.5 py-0.5 text-[10px] text-amber-200">
                      High-impact always confirms
                    </span>
                  ) : null}
                </div>

                <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
                  {PERMISSION_CATEGORY_META.map((cat) => {
                    const ruleValue = selectedProfile.rules[cat.key] ?? "ask";
                    return (
                      <div
                        key={cat.key}
                        className="flex flex-col justify-between gap-2 rounded-xl border border-dashed border-border bg-surface/40 p-3.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-semibold text-foreground">
                            {cat.label}
                          </span>
                          <span
                            className={cn(
                              "foundry-micro shrink-0 rounded-full border px-2 py-0.5 text-[9px]",
                              ruleTone(ruleValue),
                            )}
                          >
                            {ruleValue.replace(/_/g, " ")}
                          </span>
                        </div>
                        <p className="text-[11px] leading-relaxed text-muted">
                          {cat.description}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <p className="text-xs text-muted">
                Loading permission profiles...
              </p>
            )}
          </div>

          {/* Launch Readiness Summary */}
          <div className="space-y-3 border-t border-dashed border-border pt-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="foundry-micro text-muted">
                Launch Readiness Summary
              </span>
              <FoundryStatusPill
                status={
                  readinessChecks.every((c) => c.ok) ? "ready" : "warning"
                }
                label={
                  readinessChecks.every((c) => c.ok)
                    ? "Ready to Launch"
                    : "Draft Only (Checks Incomplete)"
                }
              />
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
              {readinessChecks.map((check) => (
                <div
                  key={check.label}
                  className={cn(
                    "rounded-xl border px-3 py-2.5 text-xs",
                    check.ok
                      ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-100"
                      : "border-dashed border-border bg-surface/40 text-muted",
                  )}
                >
                  <div className="flex items-center justify-between gap-1 font-medium text-foreground">
                    <span>{check.label}</span>
                    <span>{check.ok ? "✓" : "○"}</span>
                  </div>
                  <p
                    className="mt-1 truncate text-[11px] opacity-85"
                    title={check.hint}
                  >
                    {check.hint}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Launch Actions */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-dashed border-border pt-7">
            <div className="text-xs text-muted">
              Workspace:{" "}
              <span className="font-mono text-text-secondary">
                {workspacePreview}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={createProjectMutation.isPending}
                onClick={() => void handleLaunch(false)}
                className="inline-flex items-center gap-2 rounded-full border border-border bg-transparent px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.14em] text-foreground transition hover:border-[var(--oh-accent)] disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                Save Project Draft
              </button>
              <button
                type="button"
                disabled={
                  createProjectMutation.isPending ||
                  !readinessChecks.every((c) => c.ok)
                }
                onClick={() => void handleLaunch(true)}
                className="inline-flex items-center gap-2 rounded-full bg-[var(--oh-accent)] px-6 py-2.5 text-xs font-semibold uppercase tracking-[0.14em] text-white transition hover:brightness-110 disabled:opacity-50"
              >
                {createProjectMutation.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Rocket className="h-3.5 w-3.5" />
                )}
                Approve Permissions &amp; Start Autonomous Build
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {/* Step Footer Navigation (Steps 1–3) */}
      {step < 4 ? (
        <div className="flex items-center justify-between border-t border-dashed border-border pt-6">
          <button
            type="button"
            disabled={step === 1}
            onClick={() => setStep((s) => Math.max(1, s - 1))}
            className="inline-flex items-center gap-2 rounded-full border border-border px-5 py-2.5 text-xs font-medium uppercase tracking-[0.14em] text-foreground transition hover:border-foreground/40 disabled:opacity-40"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Previous
          </button>
          <button
            type="button"
            onClick={() => setStep((s) => Math.min(4, s + 1))}
            className="inline-flex items-center gap-2 rounded-full bg-[var(--oh-accent)] px-6 py-2.5 text-xs font-semibold uppercase tracking-[0.14em] text-white transition hover:brightness-110"
          >
            Next Step
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}
    </FoundryPageShell>
  );
}
