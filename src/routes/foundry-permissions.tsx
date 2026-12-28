import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUpRight,
  Check,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  FoundryApi,
  type PendingConfirmationItem,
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

const PERMISSION_CATEGORIES: Array<{
  key: string;
  label: string;
  description: string;
}> = [
  {
    key: "workspace_read",
    label: "Workspace file access",
    description:
      "Read files, inspect trees, and search source inside workspace.",
  },
  {
    key: "workspace_write",
    label: "File creation & editing",
    description: "Create, modify, or delete source files within workspace.",
  },
  {
    key: "terminal_exec",
    label: "Terminal execution",
    description: "Run shell commands, scripts, builds, and diagnostic probes.",
  },
  {
    key: "dependency_install",
    label: "Dependency installation",
    description: "Install or upgrade packages via npm, pip, uv, or cargo.",
  },
  {
    key: "local_server",
    label: "Local server execution",
    description: "Start dev servers or temporary local verification processes.",
  },
  {
    key: "network_access",
    label: "Network access",
    description: "Fetch remote documentation, packages, or API endpoints.",
  },
  {
    key: "external_integrations",
    label: "External integrations",
    description: "Call authenticated third-party APIs, webhooks, or MCP tools.",
  },
  {
    key: "git_operations",
    label: "Git operations",
    description: "Commit, branch, rebase, push, or alter repository history.",
  },
  {
    key: "deploy_publish",
    label: "Deployment & publishing",
    description: "Publish packages, push container images, or deploy remotely.",
  },
];

const RULE_OPTIONS: Array<{
  value: "allow" | "ask_risky" | "ask";
  label: string;
}> = [
  { value: "allow", label: "Allow" },
  { value: "ask_risky", label: "Ask Risky" },
  { value: "ask", label: "Ask" },
];

const HIGH_IMPACT_GUARDRAILS = [
  {
    title: "Deleting outside the workspace",
    detail:
      "Removing files, directories, or system paths outside the project root.",
  },
  {
    title: "Credentials & secrets access",
    detail:
      "Reading, printing, exporting, or rotating API keys, tokens, or SSH keys.",
  },
  {
    title: "Public publishing",
    detail:
      "Publishing npm/PyPI packages, container images, or public repositories.",
  },
  {
    title: "External deployments",
    detail:
      "Deploying to cloud providers, staging/production hosts, or DNS/CDNs.",
  },
  {
    title: "Destructive git operations",
    detail:
      "Force-pushing, hard resets, branch deletion, or history rewriting.",
  },
  {
    title: "Financial & paid provisioning",
    detail:
      "Actions that incur billing charges, provision paid cloud resources, or modify plans.",
  },
];

function PendingConfirmationRow({
  item,
  onRespond,
  isBusy,
}: {
  item: PendingConfirmationItem;
  onRespond: (args: {
    conversation_id: string;
    accept: boolean;
    reason?: string;
    project_id?: string;
    expected_workspace_dir?: string;
    expected_action_hash?: string;
  }) => void;
  isBusy: boolean;
}) {
  const [reason, setReason] = useState("");
  const projectId = item.tags?.project_id ?? item.tags?.foundry_project_id;

  return (
    <article className="flex flex-col gap-4 border-l-2 border-l-amber-400/70 bg-surface/60 px-5 py-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <FoundryStatusPill status="warning" label="Awaiting Approval" />
            <code className="font-mono text-[11px] text-muted">
              {item.conversation_id}
            </code>
            {item.operation_key ? (
              <span className="rounded-full border border-border px-2 py-0.5 font-mono text-[10px] text-foreground">
                op: {item.operation_key}
              </span>
            ) : null}
          </div>
          <h3 className="text-base font-semibold text-contrast">
            {item.title || "Untitled conversation"}
          </h3>
          {item.workspace_dir ? (
            <p className="font-mono text-[11px] text-muted">
              Scoped workspace: {item.workspace_dir}
            </p>
          ) : null}
        </div>
        <NavigationLink
          to={`/conversations/${item.conversation_id}`}
          className="inline-flex items-center gap-1 text-xs font-medium text-[var(--oh-color-logo)] hover:underline"
        >
          Inspect Conversation
          <ArrowUpRight className="h-3.5 w-3.5" />
        </NavigationLink>
      </div>

      {item.last_action ? (
        <pre className="max-h-56 overflow-auto border border-dashed border-border bg-canvas-base p-3.5 font-mono text-[11px] leading-relaxed text-foreground/90">
          {JSON.stringify(item.last_action, null, 2)}
        </pre>
      ) : null}

      <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between">
        <input
          type="text"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Optional note or rejection reason..."
          className="w-full rounded-none border-b border-border bg-transparent px-2 py-1.5 text-xs text-foreground placeholder:text-muted/60 focus:border-[var(--oh-accent)] focus:outline-none sm:max-w-sm"
        />
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            disabled={isBusy}
            onClick={() =>
              onRespond({
                conversation_id: item.conversation_id,
                accept: false,
                reason: reason.trim() || undefined,
                project_id: projectId,
                expected_workspace_dir: item.workspace_dir,
                expected_action_hash: item.action_hash,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/50 bg-rose-950/30 px-4 py-2 text-xs font-medium text-rose-200 transition hover:bg-rose-900/50 disabled:opacity-50"
          >
            <X className="h-3.5 w-3.5" />
            Reject
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={() =>
              onRespond({
                conversation_id: item.conversation_id,
                accept: true,
                reason: reason.trim() || undefined,
                project_id: projectId,
                expected_workspace_dir: item.workspace_dir,
                expected_action_hash: item.action_hash,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
          >
            <Check className="h-3.5 w-3.5" />
            Approve
          </button>
        </div>
      </div>
    </article>
  );
}

export default function FoundryPermissionsRoute() {
  const queryClient = useQueryClient();
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(
    null,
  );
  const [drafts, setDrafts] = useState<Record<string, PermissionProfile>>({});
  const [feedback, setFeedback] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);

  const pendingQuery = useQuery({
    queryKey: ["foundry", "permissions", "pending"],
    queryFn: () => FoundryApi.listPendingConfirmations(),
    refetchInterval: 4000,
  });

  const profilesQuery = useQuery({
    queryKey: ["foundry", "permissions", "profiles"],
    queryFn: () => FoundryApi.listPermissionProfiles(),
  });

  const settingsQuery = useQuery({
    queryKey: ["foundry", "settings"],
    queryFn: () => FoundryApi.getSettings(),
  });

  const pending = pendingQuery.data?.pending ?? [];
  const profiles = useMemo(
    () => profilesQuery.data?.profiles ?? [],
    [profilesQuery.data],
  );
  const appDefaultProfileId =
    settingsQuery.data?.preferences?.default_permission_profile ??
    profilesQuery.data?.default_profile_id ??
    "supervised-standard";
  const appDefaultProfile = profiles.find((p) => p.id === appDefaultProfileId);

  const activeServerProfile = useMemo(() => {
    if (profiles.length === 0) return null;
    if (selectedProfileId) {
      const found = profiles.find((p) => p.id === selectedProfileId);
      if (found) return found;
    }
    return profiles.find((p) => p.id === appDefaultProfileId) ?? profiles[0];
  }, [profiles, selectedProfileId, appDefaultProfileId]);

  const setDefaultMutation = useMutation({
    mutationFn: (profileId: string) =>
      FoundryApi.updateSettings({ default_permission_profile: profileId }),
    onSuccess: (res) => {
      setFeedback({
        tone: "success",
        text: `Application default permission profile set to "${res.preferences.default_permission_profile}".`,
      });
      void queryClient.invalidateQueries({ queryKey: ["foundry", "settings"] });
      void queryClient.invalidateQueries({
        queryKey: ["foundry", "permissions", "profiles"],
      });
    },
    onError: (err: unknown) => {
      setFeedback({
        tone: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to update default profile.",
      });
    },
  });

  const activeProfile: PermissionProfile | null = activeServerProfile
    ? (drafts[activeServerProfile.id] ?? activeServerProfile)
    : null;

  const isDirty = Boolean(
    activeServerProfile && drafts[activeServerProfile.id],
  );

  const patchActiveDraft = (
    updater: (prev: PermissionProfile) => PermissionProfile,
  ) => {
    if (!activeServerProfile) return;
    setFeedback(null);
    setDrafts((prev) => {
      const current = prev[activeServerProfile.id] ?? activeServerProfile;
      return { ...prev, [activeServerProfile.id]: updater(current) };
    });
  };

  const respondMutation = useMutation({
    mutationFn: (payload: {
      conversation_id: string;
      accept: boolean;
      reason?: string;
      project_id?: string;
      expected_workspace_dir?: string;
      expected_action_hash?: string;
    }) => FoundryApi.respondPermission(payload),
    onSuccess: (res) => {
      setFeedback({
        tone: "success",
        text: `${res.accepted ? "Approved" : "Rejected"} pending action for ${res.conversation_id}.`,
      });
      void queryClient.invalidateQueries({
        queryKey: ["foundry", "permissions", "pending"],
      });
      void queryClient.invalidateQueries({ queryKey: ["foundry", "activity"] });
    },
    onError: (err: unknown) => {
      setFeedback({
        tone: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to respond to confirmation.",
      });
    },
  });

  const saveProfileMutation = useMutation({
    mutationFn: (profile: PermissionProfile) =>
      FoundryApi.updatePermissionProfile(profile.id, {
        name: profile.name,
        description: profile.description,
        confirmation_mode: profile.confirmation_mode,
        risk_threshold: profile.risk_threshold,
        security_analyzer: profile.security_analyzer,
        rules: profile.rules,
        high_impact_always_confirm: profile.high_impact_always_confirm,
      }),
    onSuccess: (res) => {
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[res.profile.id];
        return next;
      });
      setFeedback({
        tone: "success",
        text: `Saved "${res.profile.name}" permission profile.`,
      });
      void queryClient.invalidateQueries({
        queryKey: ["foundry", "permissions", "profiles"],
      });
      void queryClient.invalidateQueries({ queryKey: ["foundry", "activity"] });
    },
    onError: (err: unknown) => {
      setFeedback({
        tone: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to save permission profile.",
      });
    },
  });

  return (
    <FoundryPageShell
      indexCode="06 // PERMISSIONS"
      eyebrow="SAFETY & GOVERNANCE"
      title="Permission Manager"
      subtitle="Approve or reject live agent confirmations, configure 9-category autonomy profiles, and enforce immutable high-impact guardrails."
      heroImage={FOUNDRY_CHROME_ASSETS.linksAccent}
      heroImageClassName="object-right opacity-70"
      actions={
        <>
          <button
            type="button"
            onClick={() => {
              void pendingQuery.refetch();
              void profilesQuery.refetch();
            }}
            className="inline-flex items-center gap-2 rounded-full border border-border px-4 py-2 text-xs font-medium text-foreground transition hover:border-[var(--oh-accent)]/60"
          >
            <RefreshCw
              className={cn(
                "h-3.5 w-3.5",
                pendingQuery.isFetching && "animate-spin",
              )}
            />
            Refresh Queue
          </button>
          <EmergencyStopButton />
        </>
      }
    >
      {feedback ? (
        <div
          className={cn(
            "flex items-center justify-between gap-4 border-l-2 px-5 py-3 text-xs",
            feedback.tone === "success"
              ? "border-emerald-400/70 bg-emerald-500/5 text-emerald-200"
              : "border-rose-500/70 bg-rose-500/5 text-rose-200",
          )}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss message"
            className="text-muted hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      {/* Live Approval Queue */}
      <section className="space-y-4 border-b border-dashed border-border pb-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="foundry-micro text-muted">
              Live Approval Queue
            </span>
            <FoundryStatusPill
              status={pending.length > 0 ? "warning" : "ready"}
              label={`${pending.length} pending`}
            />
          </div>
          <span className="foundry-micro text-muted">
            <span className="mr-1.5 inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
            Polling every 4s
          </span>
        </div>

        {pendingQuery.isLoading ? (
          <p className="py-4 text-sm text-muted">
            Checking Agent Server confirmation queue...
          </p>
        ) : pendingQuery.isError ? (
          <div className="border-l-2 border-rose-500/70 bg-rose-500/5 px-4 py-3 text-xs text-rose-200">
            Could not reach pending confirmations endpoint:{" "}
            {pendingQuery.error instanceof Error
              ? pendingQuery.error.message
              : "Unknown error"}
          </div>
        ) : pending.length === 0 ? (
          <div className="flex items-center gap-3 border border-dashed border-border bg-surface/40 px-5 py-6 text-sm text-muted">
            <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-400" />
            <span>
              Zero pending confirmations. All autonomous runs are clear to
              proceed under their assigned profile.
            </span>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {pending.map((item) => (
              <PendingConfirmationRow
                key={item.conversation_id}
                item={item}
                isBusy={respondMutation.isPending}
                onRespond={(args) => respondMutation.mutate(args)}
              />
            ))}
          </div>
        )}
      </section>

      {/* Scope Hierarchy Explainer */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="foundry-chrome-card space-y-1.5 rounded-2xl p-5">
          <span className="foundry-micro text-[10px] text-[#FF4D62]">
            01 // Application Default
          </span>
          <p className="text-base font-semibold text-contrast">
            {appDefaultProfile?.name ?? appDefaultProfileId}
          </p>
          <p className="text-xs leading-relaxed text-muted">
            Pre-selected for new projects in Launch Studio and Settings.
          </p>
        </div>
        <div className="foundry-chrome-card space-y-1.5 rounded-2xl p-5">
          <span className="foundry-micro text-[10px] text-zinc-300">
            02 // Project Profile
          </span>
          <p className="text-base font-semibold text-contrast">
            Per-project binding
          </p>
          <p className="text-xs leading-relaxed text-muted">
            Each project stores its own profile ID and enforces its 9-category
            backend checks.
          </p>
        </div>
        <div className="foundry-chrome-card space-y-1.5 rounded-2xl p-5">
          <span className="foundry-micro text-[10px] text-[#A78BFA]">
            03 // Active Run Policy
          </span>
          <p className="text-base font-semibold text-contrast">
            Snapshot at Launch + Safety Floor
          </p>
          <p className="text-xs leading-relaxed text-muted">
            Sent to Agent Server on start; high-impact guardrails always require
            confirmation.
          </p>
        </div>
      </section>

      {/* Permission Profiles & 9-category matrix */}
      <section className="space-y-6 border-b border-dashed border-border pb-10">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-2">
            <span className="foundry-micro text-muted">
              Permission Profiles
            </span>
            <h2 className="foundry-display text-3xl font-bold text-contrast">
              9-Category Autonomy Matrix
            </h2>
          </div>

          <div className="flex flex-wrap gap-2">
            {profiles.map((profile) => {
              const selected = activeProfile?.id === profile.id;
              const isAppDefault = profile.id === appDefaultProfileId;
              return (
                <button
                  key={profile.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    setSelectedProfileId(profile.id);
                    setFeedback(null);
                  }}
                  className={cn(
                    "foundry-micro rounded-full border px-3.5 py-2 text-[10px] transition",
                    selected
                      ? "border-[var(--oh-accent)] bg-[var(--oh-accent)]/15 text-[#DDD6FE]"
                      : "border-border text-muted hover:text-foreground",
                  )}
                >
                  {profile.name}
                  {isAppDefault ? " (Default)" : ""}
                  {drafts[profile.id] ? " *" : ""}
                </button>
              );
            })}
          </div>
        </div>

        {profilesQuery.isLoading ? (
          <p className="text-sm text-muted">Loading permission profiles...</p>
        ) : profilesQuery.isError ? (
          <div className="border-l-2 border-rose-500/70 bg-rose-500/5 px-4 py-3 text-xs text-rose-200">
            Failed to load profiles:{" "}
            {profilesQuery.error instanceof Error
              ? profilesQuery.error.message
              : "Unknown error"}
          </div>
        ) : activeProfile ? (
          <div className="space-y-6">
            <p className="max-w-2xl text-sm text-muted">
              {activeProfile.description}
            </p>

            {/* Profile policy header controls */}
            <div className="grid grid-cols-1 gap-5 border-y border-dashed border-border py-5 sm:grid-cols-3">
              <label className="flex flex-col gap-2">
                <span className="foundry-micro text-muted">
                  Confirmation Mode
                </span>
                <select
                  value={activeProfile.confirmation_mode}
                  onChange={(e) => {
                    const value = e.target
                      .value as PermissionProfile["confirmation_mode"];
                    patchActiveDraft((prev) => ({
                      ...prev,
                      confirmation_mode: value,
                    }));
                  }}
                  className="border-b border-border bg-surface px-3 py-2 font-mono text-xs text-foreground focus:border-[var(--oh-accent)] focus:outline-none"
                >
                  <option value="AlwaysConfirm">AlwaysConfirm</option>
                  <option value="ConfirmRisky">ConfirmRisky</option>
                  <option value="NeverConfirm">NeverConfirm</option>
                </select>
              </label>

              <label className="flex flex-col gap-2">
                <span className="foundry-micro text-muted">Risk Threshold</span>
                <select
                  value={activeProfile.risk_threshold}
                  onChange={(e) => {
                    const value = e.target
                      .value as PermissionProfile["risk_threshold"];
                    patchActiveDraft((prev) => ({
                      ...prev,
                      risk_threshold: value,
                    }));
                  }}
                  className="border-b border-border bg-surface px-3 py-2 font-mono text-xs text-foreground focus:border-[var(--oh-accent)] focus:outline-none"
                >
                  <option value="LOW">LOW</option>
                  <option value="MEDIUM">MEDIUM</option>
                  <option value="HIGH">HIGH</option>
                </select>
              </label>

              <label className="flex flex-col gap-2">
                <span className="foundry-micro text-muted">
                  Security Analyzer
                </span>
                <select
                  value={activeProfile.security_analyzer}
                  onChange={(e) => {
                    const value = e.target
                      .value as PermissionProfile["security_analyzer"];
                    patchActiveDraft((prev) => ({
                      ...prev,
                      security_analyzer: value,
                    }));
                  }}
                  className="border-b border-border bg-surface px-3 py-2 font-mono text-xs text-foreground focus:border-[var(--oh-accent)] focus:outline-none"
                >
                  <option value="llm">llm</option>
                  <option value="none">none</option>
                </select>
              </label>
            </div>

            {/* 9-category rows */}
            <div className="divide-y divide-dashed divide-border border-b border-dashed border-border">
              {PERMISSION_CATEGORIES.map((category, idx) => {
                const currentValue =
                  activeProfile.rules[category.key] ?? "ask_risky";
                return (
                  <div
                    key={category.key}
                    className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2.5">
                        <span className="foundry-micro text-muted">
                          0{idx + 1}
                        </span>
                        <span className="text-sm font-medium text-contrast">
                          {category.label}
                        </span>
                      </div>
                      <p className="pl-7 text-xs text-muted">
                        {category.description}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-1 rounded-full border border-border bg-surface p-1 pl-1">
                      {RULE_OPTIONS.map((option) => {
                        const active = currentValue === option.value;
                        return (
                          <button
                            key={option.value}
                            type="button"
                            onClick={() =>
                              patchActiveDraft((prev) => ({
                                ...prev,
                                rules: {
                                  ...prev.rules,
                                  [category.key]: option.value,
                                },
                              }))
                            }
                            className={cn(
                              "foundry-micro rounded-full px-3 py-1 text-[10px] transition",
                              active &&
                                option.value === "allow" &&
                                "bg-emerald-500/20 text-emerald-200",
                              active &&
                                option.value === "ask_risky" &&
                                "bg-amber-400/20 text-amber-200",
                              active &&
                                option.value === "ask" &&
                                "bg-[var(--oh-accent)]/25 text-[#DDD6FE]",
                              !active && "text-muted hover:text-foreground",
                            )}
                          >
                            {option.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
              <span className="text-xs text-muted">
                {isDirty
                  ? `Unsaved matrix edits for ${activeProfile.name}.`
                  : `Inspecting profile "${activeProfile.id}" · Application default is "${appDefaultProfileId}".`}
              </span>
              <div className="flex flex-wrap items-center gap-3">
                {activeProfile.id !== appDefaultProfileId ? (
                  <button
                    type="button"
                    disabled={setDefaultMutation.isPending}
                    onClick={() => setDefaultMutation.mutate(activeProfile.id)}
                    className="rounded-full border border-border px-4 py-2 text-xs font-medium text-foreground transition hover:border-[var(--oh-accent)]/60 disabled:opacity-40"
                  >
                    Set as Application Default
                  </button>
                ) : null}
                {isDirty ? (
                  <button
                    type="button"
                    onClick={() =>
                      setDrafts((prev) => {
                        const next = { ...prev };
                        delete next[activeProfile.id];
                        return next;
                      })
                    }
                    className="rounded-full border border-border px-4 py-2 text-xs font-medium text-muted hover:text-foreground"
                  >
                    Reset Changes
                  </button>
                ) : null}
                <button
                  type="button"
                  disabled={!isDirty || saveProfileMutation.isPending}
                  onClick={() => saveProfileMutation.mutate(activeProfile)}
                  className="foundry-chrome-btn inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.14em] disabled:opacity-40"
                >
                  <Check className="h-3.5 w-3.5" />
                  {saveProfileMutation.isPending ? "Saving..." : "Save Profile"}
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </section>

      {/* High-Impact Guardrails Callout */}
      <section className="space-y-5 border-l-2 border-l-amber-400/75 pl-6">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-amber-300">
            <ShieldAlert className="h-4 w-4" />
            <span className="foundry-micro">Immutable Safety Floor</span>
          </div>
          <h2 className="foundry-display text-2xl font-bold text-contrast">
            High-Impact Guardrails
          </h2>
          <p className="max-w-2xl text-sm text-muted">
            Regardless of the active permission profile — including{" "}
            <strong className="font-medium text-foreground">
              Balanced Autonomous
            </strong>{" "}
            — the following operations always require fresh explicit human
            confirmation:
          </p>
        </div>

        <div className="grid grid-cols-1 gap-x-8 gap-y-4 pt-2 sm:grid-cols-2 lg:grid-cols-3">
          {HIGH_IMPACT_GUARDRAILS.map((guardrail, idx) => (
            <div
              key={guardrail.title}
              className="space-y-1 border-t border-dashed border-border pt-3"
            >
              <span className="foundry-micro text-amber-200/80">
                G-0{idx + 1}
              </span>
              <h3 className="text-sm font-semibold text-contrast">
                {guardrail.title}
              </h3>
              <p className="text-xs leading-relaxed text-muted">
                {guardrail.detail}
              </p>
            </div>
          ))}
        </div>
      </section>
    </FoundryPageShell>
  );
}
