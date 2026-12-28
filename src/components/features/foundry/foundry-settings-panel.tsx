import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Moon, Server, Sun, X } from "lucide-react";
import { FoundryApi, type FoundryPreferences } from "#/api/foundry-service";
import { FoundryStatusPill } from "#/components/features/foundry/foundry-shell";
import { useColorTheme } from "#/hooks/use-color-theme";
import { setColorTheme } from "#/themes/color-themes";
import { cn } from "#/utils/utils";

function PreferenceToggle({
  label,
  description,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div
      className={cn(
        "flex items-start justify-between gap-4 py-3.5",
        disabled && "opacity-45",
      )}
    >
      <div className="space-y-0.5">
        <div className="text-sm font-medium text-contrast">{label}</div>
        <div className="text-xs text-muted">{description}</div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition",
          checked
            ? "border-[var(--oh-accent)] bg-[var(--oh-accent)]"
            : "border-border bg-surface",
          disabled && "cursor-not-allowed",
        )}
      >
        <span
          className={cn(
            "inline-block h-4 w-4 rounded-full bg-white transition-transform",
            checked ? "translate-x-6" : "translate-x-1",
          )}
        />
      </button>
    </div>
  );
}

export function FoundrySettingsPanel() {
  const queryClient = useQueryClient();
  const activeTheme = useColorTheme();
  const [draft, setDraft] = useState<FoundryPreferences | null>(null);
  const [feedback, setFeedback] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);

  const settingsQuery = useQuery({
    queryKey: ["foundry", "settings"],
    queryFn: () => FoundryApi.getSettings(),
  });

  const healthQuery = useQuery({
    queryKey: ["foundry", "health"],
    queryFn: () => FoundryApi.getHealth(),
  });

  const profilesQuery = useQuery({
    queryKey: ["foundry", "permissions", "profiles"],
    queryFn: () => FoundryApi.listPermissionProfiles(),
  });

  const serverPrefs = settingsQuery.data?.preferences ?? null;
  const effectivePrefs = draft ?? serverPrefs;
  const isDirty = Boolean(draft);

  const updateField = <K extends keyof FoundryPreferences>(
    key: K,
    value: FoundryPreferences[K],
  ) => {
    if (!serverPrefs) return;
    setFeedback(null);
    setDraft((prev) => ({
      ...(prev ?? serverPrefs),
      [key]: value,
    }));
  };

  const saveMutation = useMutation({
    mutationFn: (prefs: FoundryPreferences) => FoundryApi.updateSettings(prefs),
    onSuccess: () => {
      setDraft(null);
      setFeedback({
        tone: "success",
        text: "FOUNDRY preferences saved.",
      });
      void queryClient.invalidateQueries({ queryKey: ["foundry", "settings"] });
      void queryClient.invalidateQueries({ queryKey: ["foundry", "activity"] });
    },
    onError: (err: unknown) => {
      setFeedback({
        tone: "error",
        text:
          err instanceof Error ? err.message : "Failed to save preferences.",
      });
    },
  });

  const profiles = profilesQuery.data?.profiles ?? [];
  const agentServerUrl =
    settingsQuery.data?.agent_server_url ??
    healthQuery.data?.agent_server_url ??
    "Unavailable";
  const agentServerConnected =
    healthQuery.data?.agent_server_connected ?? false;

  return (
    <div className="flex flex-col gap-10">
      {/* Header */}
      <div className="space-y-3 border-b border-dashed border-border pb-6">
        <span className="foundry-micro text-[var(--oh-color-logo)]">
          FOUNDRY // ORCHESTRATOR PREFERENCES
        </span>
        <h2 className="foundry-display text-3xl font-bold text-contrast">
          Workspace &amp; Orchestrator Preferences
        </h2>
        <p className="max-w-2xl text-sm text-muted">
          Configure FOUNDRY local workspace defaults, permission baselines,
          notification triggers, and visual theme. Runtime LLM profiles, sandbox
          limits, and MCP servers belong to the underlying OpenHands Agent
          Server settings tabs.
        </p>
      </div>

      {feedback ? (
        <div
          className={cn(
            "flex items-center justify-between gap-4 border-l-2 px-4 py-3 text-xs",
            feedback.tone === "success"
              ? "border-emerald-400/70 bg-emerald-500/5 text-emerald-200"
              : "border-rose-500/70 bg-rose-500/5 text-rose-200",
          )}
        >
          <span className="flex items-center gap-2">
            {feedback.tone === "success" ? (
              <Check className="h-3.5 w-3.5" />
            ) : null}
            {feedback.text}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss notification"
            className="text-muted hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      {/* Quick Theme Switcher */}
      <section className="space-y-4 border-b border-dashed border-border pb-8">
        <div className="space-y-1">
          <span className="foundry-micro text-muted">Appearance</span>
          <p className="text-xs text-muted">
            Switch between FOUNDRY&apos;s darkroom obsidian and studio alabaster
            themes immediately.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setColorTheme("foundry-obsidian")}
            className={cn(
              "flex items-center justify-between border px-5 py-4 text-left transition",
              activeTheme === "foundry-obsidian"
                ? "border-[var(--oh-accent)] bg-surface-raised"
                : "border-dashed border-border bg-surface/40 hover:border-border",
            )}
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-contrast">
                <Moon className="h-4 w-4 text-[var(--oh-accent)]" />
                FOUNDRY Obsidian
              </div>
              <div className="font-mono text-[11px] text-muted">
                foundry-obsidian // dark
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="h-4 w-4 rounded-full border border-white/15 bg-[#0B0A0F]" />
              <span className="h-4 w-4 rounded-full bg-[#8B5CF6]" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => setColorTheme("foundry-alabaster")}
            className={cn(
              "flex items-center justify-between border px-5 py-4 text-left transition",
              activeTheme === "foundry-alabaster"
                ? "border-[var(--oh-accent)] bg-surface-raised"
                : "border-dashed border-border bg-surface/40 hover:border-border",
            )}
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-contrast">
                <Sun className="h-4 w-4 text-[var(--oh-accent)]" />
                FOUNDRY Alabaster
              </div>
              <div className="font-mono text-[11px] text-muted">
                foundry-alabaster // light
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="h-4 w-4 rounded-full border border-black/15 bg-[#FAF9FC]" />
              <span className="h-4 w-4 rounded-full bg-[#6D28D9]" />
            </div>
          </button>
        </div>
      </section>

      {settingsQuery.isLoading ? (
        <p className="text-sm text-muted">Loading FOUNDRY preferences...</p>
      ) : settingsQuery.isError ? (
        <div className="border-l-2 border-rose-500/70 bg-rose-500/5 px-4 py-3 text-xs text-rose-200">
          Failed to load FOUNDRY settings:{" "}
          {settingsQuery.error instanceof Error
            ? settingsQuery.error.message
            : "Unknown error"}
        </div>
      ) : effectivePrefs ? (
        <>
          {/* Workspace & Defaults */}
          <section className="space-y-5 border-b border-dashed border-border pb-8">
            <span className="foundry-micro text-muted">
              Workspace &amp; Execution Defaults
            </span>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <label className="flex flex-col gap-2">
                <span className="foundry-micro text-muted">
                  Default Workspace Root
                </span>
                <input
                  type="text"
                  value={effectivePrefs.default_workspace_root}
                  onChange={(e) =>
                    updateField("default_workspace_root", e.target.value)
                  }
                  placeholder="C:\Users\...\projects"
                  className="rounded-none border-b border-border bg-surface px-3 py-2.5 font-mono text-sm text-foreground focus:border-[var(--oh-accent)] focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-2">
                <span className="foundry-micro text-muted">
                  Default Permission Profile
                </span>
                <select
                  value={effectivePrefs.default_permission_profile}
                  onChange={(e) =>
                    updateField("default_permission_profile", e.target.value)
                  }
                  className="rounded-none border-b border-border bg-surface px-3 py-2.5 text-sm text-foreground focus:border-[var(--oh-accent)] focus:outline-none"
                >
                  {(profiles.length > 0
                    ? profiles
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
            </div>

            <div className="border-t border-dashed border-border pt-2">
              <PreferenceToggle
                label="Auto-run build & test checks"
                description="Automatically invoke configured build and test verification commands after autonomous task completion."
                checked={effectivePrefs.auto_run_checks}
                onChange={(next) => updateField("auto_run_checks", next)}
              />
            </div>
          </section>

          {/* Notifications */}
          <section className="space-y-2 border-b border-dashed border-border pb-8">
            <span className="foundry-micro text-muted">Notifications</span>
            <div className="divide-y divide-dashed divide-border">
              <PreferenceToggle
                label="Enable notifications"
                description="Master switch for FOUNDRY event notifications."
                checked={effectivePrefs.notifications_enabled}
                onChange={(next) => updateField("notifications_enabled", next)}
              />
              <PreferenceToggle
                label="Notify on approval required"
                description="Alert when an agent action pauses for confirmation."
                checked={effectivePrefs.notify_on_approval}
                disabled={!effectivePrefs.notifications_enabled}
                onChange={(next) => updateField("notify_on_approval", next)}
              />
              <PreferenceToggle
                label="Notify on run completion"
                description="Alert when an orchestrated build or workflow finishes."
                checked={effectivePrefs.notify_on_completion}
                disabled={!effectivePrefs.notifications_enabled}
                onChange={(next) => updateField("notify_on_completion", next)}
              />
              <PreferenceToggle
                label="Notify on failure"
                description="Alert immediately on build, test, or agent execution errors."
                checked={effectivePrefs.notify_on_failure}
                disabled={!effectivePrefs.notifications_enabled}
                onChange={(next) => updateField("notify_on_failure", next)}
              />
            </div>
          </section>

          {/* Save actions */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-dashed border-border pb-8">
            <span className="text-xs text-muted">
              {isDirty
                ? "You have unsaved FOUNDRY preference changes."
                : "Preferences are up to date."}
            </span>
            <div className="flex items-center gap-3">
              {isDirty ? (
                <button
                  type="button"
                  onClick={() => setDraft(null)}
                  className="rounded-full border border-border px-4 py-2 text-xs font-medium text-muted hover:text-foreground"
                >
                  Discard
                </button>
              ) : null}
              <button
                type="button"
                disabled={!isDirty || saveMutation.isPending}
                onClick={() => saveMutation.mutate(effectivePrefs)}
                className="inline-flex items-center gap-2 rounded-full bg-[var(--oh-accent)] px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.14em] text-white transition hover:brightness-110 disabled:opacity-40"
              >
                <Check className="h-3.5 w-3.5" />
                {saveMutation.isPending ? "Saving..." : "Save Preferences"}
              </button>
            </div>
          </div>
        </>
      ) : null}

      {/* Agent Server Runtime Display */}
      <section className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-muted">
            <Server className="h-3.5 w-3.5 text-[var(--oh-color-logo)]" />
            <span className="foundry-micro">Agent Server Endpoint</span>
          </div>
          <code className="block font-mono text-sm text-foreground">
            {agentServerUrl}
          </code>
        </div>
        <FoundryStatusPill
          status={agentServerConnected ? "connected" : "offline"}
          label={agentServerConnected ? "Connected" : "Offline"}
        />
      </section>

      {/* Attribution & License */}
      <section className="flex flex-col gap-1 border-t border-dashed border-border pt-6 text-xs text-muted">
        <span className="foundry-micro">Attribution &amp; License</span>
        <p>
          FOUNDRY is built on{" "}
          <a
            href="https://github.com/OpenHands/OpenHands"
            target="_blank"
            rel="noreferrer"
            className="text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground"
          >
            OpenHands
          </a>{" "}
          (Agent Canvas &amp; Agent Server), distributed under the MIT License
          (Copyright &copy; 2025 OpenHands contributors). See{" "}
          <code className="font-mono text-foreground">LICENSE</code> in the
          repository root for full terms.
        </p>
      </section>
    </div>
  );
}

export default FoundrySettingsPanel;
