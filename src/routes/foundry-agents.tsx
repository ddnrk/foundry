import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Cpu,
  Layers,
  RefreshCw,
  Terminal,
} from "lucide-react";
import { FoundryApi, type AgentAdapterStatus } from "#/api/foundry-service";
import {
  AgentChromeEmblem,
  FOUNDRY_CHROME_ASSETS,
} from "#/components/features/foundry/chrome-graphics";
import {
  FoundryPageShell,
  FoundryStatusPill,
} from "#/components/features/foundry/foundry-shell";
import { AgentProfilesLocalView } from "#/components/features/settings/agent-profiles";
import { NavigationLink } from "#/components/shared/navigation-link";
import { cn } from "#/utils/utils";

function formatDiagnosticValue(value: unknown): {
  text: string;
  positive: boolean;
} {
  if (typeof value === "boolean") {
    return {
      text: value ? "Detected / Installed" : "Not detected",
      positive: value,
    };
  }
  if (typeof value === "string" && value.trim().length > 0) {
    return { text: value, positive: true };
  }
  return { text: "Not found", positive: false };
}

function DiagnosticRow({ label, value }: { label: string; value: unknown }) {
  const formatted = formatDiagnosticValue(value);
  return (
    <div className="flex flex-col gap-1 border-b border-dashed border-border py-2.5 last:border-b-0 sm:flex-row sm:items-center sm:justify-between">
      <span className="foundry-micro text-muted">{label}</span>
      <span
        className={cn(
          "break-all font-mono text-xs",
          formatted.positive ? "text-emerald-300" : "text-muted",
        )}
      >
        {formatted.text}
      </span>
    </div>
  );
}

function agentCapabilityTone(
  state: string | undefined,
  status: string,
): string {
  const effective = state ?? status;
  switch (effective) {
    case "execution_verified":
      return "connected";
    case "connected":
    case "detected_locally":
      return "ready";
    case "authentication_required":
    case "available_for_install":
      return "warning";
    case "unavailable":
    case "unsupported":
      return "error";
    default:
      return status;
  }
}

function AgentAdapterRow({
  agent,
  index,
  onRunCheck,
  isChecking,
}: {
  agent: AgentAdapterStatus;
  index: number;
  onRunCheck: (agentKey: string) => void;
  isChecking: boolean;
}) {
  const isAntigravity = agent.key === "antigravity" || !agent.supported;
  const diagnostics = agent.diagnostics ?? null;
  const pillLabel = agent.capability_label ?? agent.status;
  const pillTone = agentCapabilityTone(agent.capability_state, agent.status);

  return (
    <article
      className={cn(
        "foundry-chrome-card flex flex-col gap-5 rounded-2xl p-6",
        isAntigravity && "border-l-2 border-l-amber-400/70",
      )}
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex max-w-3xl items-start gap-4">
          <AgentChromeEmblem agentKey={agent.key} />
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-3">
              <span className="foundry-micro text-muted">
                0{index + 1} &#47;&#47; {agent.key}
              </span>
              <FoundryStatusPill status={pillTone} label={pillLabel} />
              {agent.npx_fallback ? (
                <span className="rounded-full border border-amber-400/35 bg-amber-400/10 px-2.5 py-0.5 text-[11px] text-amber-200">
                  npx on-demand only (not execution-verified)
                </span>
              ) : null}
              {agent.decoupled_model_selection ? (
                <span className="foundry-micro rounded-full border border-[var(--oh-accent)]/40 bg-[var(--oh-accent)]/10 px-2.5 py-0.5 text-[10px] text-[#DDD6FE]">
                  Decoupled Model
                </span>
              ) : (
                <span className="foundry-micro rounded-full border border-border px-2.5 py-0.5 text-[10px] text-muted">
                  Harness-Bound Auth
                </span>
              )}
            </div>

            <h2 className="foundry-display text-2xl font-bold text-contrast sm:text-3xl">
              {agent.name}
            </h2>

            <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-muted">
              <Terminal className="h-3.5 w-3.5 text-[var(--oh-color-logo)]" />
              <span>{agent.protocol}</span>
              {agent.acp_server ? (
                <>
                  <span aria-hidden="true">•</span>
                  <span>acp_server: {agent.acp_server}</span>
                </>
              ) : null}
            </div>

            <p className="text-sm leading-relaxed text-foreground/85">
              {agent.detail}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isChecking}
            onClick={() => onRunCheck(agent.key)}
            className="foundry-steel-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium disabled:opacity-50"
          >
            <Activity
              className={cn(
                "h-3.5 w-3.5 text-[#FF4D62]",
                isChecking && "animate-pulse",
              )}
            />
            {isChecking ? "Checking..." : "Health Check"}
          </button>
          {agent.supported ? (
            <NavigationLink
              to={`/projects/new?agent=${encodeURIComponent(agent.key)}`}
              className="foundry-chrome-btn inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold"
            >
              Use in New Project
              <ArrowUpRight className="h-3.5 w-3.5" />
            </NavigationLink>
          ) : (
            <span className="foundry-micro rounded-full border border-amber-400/35 bg-amber-400/10 px-3 py-1.5 text-[10px] text-amber-200">
              Read-Only Audit
            </span>
          )}
        </div>
      </div>

      {/* Capabilities, Requirements & Limitations */}
      {agent.capabilities.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {agent.capabilities.map((cap) => (
            <span
              key={cap}
              className="rounded-full border border-border bg-surface px-3 py-1 text-xs text-muted"
            >
              {cap}
            </span>
          ))}
        </div>
      ) : null}

      {agent.requirements?.length ||
      agent.limitations?.length ||
      agent.health_check?.checked ? (
        <div className="grid grid-cols-1 gap-4 rounded-xl border border-dashed border-border bg-surface/40 p-4 text-xs md:grid-cols-3">
          <div className="space-y-1">
            <span className="foundry-micro text-[10px] text-muted">
              Requirements
            </span>
            <ul className="space-y-1 text-muted">
              {(agent.requirements ?? []).map((req) => (
                <li key={req}>• {req}</li>
              ))}
            </ul>
          </div>
          <div className="space-y-1">
            <span className="foundry-micro text-[10px] text-muted">
              Limitations
            </span>
            <ul className="space-y-1 text-muted">
              {(agent.limitations ?? []).map((lim) => (
                <li key={lim}>• {lim}</li>
              ))}
            </ul>
          </div>
          <div className="space-y-1">
            <span className="foundry-micro text-[10px] text-muted">
              Health Probe
            </span>
            {agent.health_check?.checked ? (
              <div className="space-y-0.5 font-mono text-[11px]">
                <p
                  className={
                    agent.health_check.ok
                      ? "text-emerald-300"
                      : "text-amber-200"
                  }
                >
                  status: {agent.health_check.ok ? "ok" : "incomplete"} (
                  {agent.health_check.latency_ms}ms)
                </p>
                {agent.health_check.version ? (
                  <p className="text-foreground">
                    version: {agent.health_check.version}
                  </p>
                ) : null}
                {agent.health_check.error ? (
                  <p className="text-rose-300">{agent.health_check.error}</p>
                ) : null}
              </div>
            ) : (
              <p className="text-muted">
                Click Health Check to run a bounded probe.
              </p>
            )}
          </div>
        </div>
      ) : null}

      {/* Honest Diagnostics block (Antigravity & any probed diagnostic map) */}
      {diagnostics ? (
        <div className="mt-1 space-y-4 border-t border-dashed border-border pt-4">
          <div className="flex items-start gap-2.5 text-xs leading-relaxed text-amber-200/90">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
            <div>
              <strong className="font-semibold text-amber-100">
                Why Antigravity Desktop App is marked unsupported:
              </strong>{" "}
              Antigravity Desktop does not expose a documented public local
              control API or ACP stdio protocol. Rather than fabricating
              automation hooks, FOUNDRY runs a real local probe and surfaces the
              exact binary/CLI/SDK status below. Use{" "}
              <strong className="font-medium text-contrast">
                Gemini CLI (ACP)
              </strong>{" "}
              or{" "}
              <strong className="font-medium text-contrast">
                OpenHands + Gemini API
              </strong>{" "}
              for live orchestrated runs.
            </div>
          </div>

          <div className="bg-surface px-4 py-2">
            <DiagnosticRow
              label="desktop_binary"
              value={diagnostics.desktop_binary}
            />
            <DiagnosticRow label="agy_cli" value={diagnostics.agy_cli} />
            <DiagnosticRow
              label="python_sdk_installed"
              value={diagnostics.python_sdk_installed}
            />
            {"node_available" in diagnostics ? (
              <DiagnosticRow
                label="node_available"
                value={diagnostics.node_available}
              />
            ) : null}
          </div>
        </div>
      ) : null}
    </article>
  );
}

export default function FoundryAgentsRoute() {
  const queryClient = useQueryClient();
  const [profilesExpanded, setProfilesExpanded] = useState(false);
  const [checkingKey, setCheckingKey] = useState<string | null>(null);

  const agentsQuery = useQuery({
    queryKey: ["foundry", "agents", "status"],
    queryFn: () => FoundryApi.getAgentsStatus(),
  });

  const healthCheckMutation = useMutation({
    mutationFn: (agentKey: string) => {
      setCheckingKey(agentKey);
      return FoundryApi.checkAgentHealth(agentKey);
    },
    onSuccess: (res) => {
      queryClient.setQueryData<{ agents: AgentAdapterStatus[] }>(
        ["foundry", "agents", "status"],
        (prev) => {
          if (!prev) return { agents: [res.agent] };
          return {
            agents: prev.agents.map((a) =>
              a.key === res.agent.key ? res.agent : a,
            ),
          };
        },
      );
    },
    onSettled: () => {
      setCheckingKey(null);
    },
  });

  const agents = agentsQuery.data?.agents ?? [];
  const supportedCount = agents.filter(
    (a) => a.supported && a.available,
  ).length;
  const totalSupported = agents.filter((a) => a.supported).length;

  return (
    <FoundryPageShell
      indexCode="04 // CODING AGENTS"
      eyebrow="EXECUTION LAYER"
      title="Coding Agent System"
      subtitle="Real local availability probes across OpenHands Native Agent, ACP CLI adapters, and honest investigation diagnostics."
      heroImage={FOUNDRY_CHROME_ASSETS.linksAccent}
      heroImageClassName="object-right opacity-70"
      actions={
        <>
          <button
            type="button"
            onClick={() => void agentsQuery.refetch()}
            disabled={agentsQuery.isFetching}
            className="inline-flex items-center gap-2 rounded-full border border-border px-4 py-2 text-xs font-medium text-foreground transition hover:border-[var(--oh-accent)]/60 disabled:opacity-50"
          >
            <RefreshCw
              className={cn(
                "h-3.5 w-3.5",
                agentsQuery.isFetching && "animate-spin",
              )}
            />
            Re-probe Host
          </button>
          <NavigationLink
            to="/settings/agent"
            className="inline-flex items-center gap-1.5 rounded-full border border-border px-4 py-2 text-xs font-medium text-foreground transition hover:border-[var(--oh-accent)]/60"
          >
            Agent Settings
            <ArrowUpRight className="h-3.5 w-3.5" />
          </NavigationLink>
        </>
      }
    >
      {/* Architecture separation callout */}
      <section className="grid grid-cols-1 gap-8 border-b border-dashed border-border pb-8 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-8">
          <div className="flex items-center gap-2 text-[var(--oh-color-logo)]">
            <Layers className="h-4 w-4" />
            <span className="foundry-micro">Decoupled Architecture</span>
          </div>
          <h2 className="foundry-display text-2xl font-bold text-contrast">
            Reasoning Model ≠ Coding Agent
          </h2>
          <p className="max-w-2xl text-sm leading-relaxed text-muted">
            FOUNDRY treats the{" "}
            <strong className="font-medium text-foreground">
              Reasoning Model
            </strong>{" "}
            (OpenAI, Google Gemini, Anthropic Claude, or Custom endpoint) and
            the{" "}
            <strong className="font-medium text-foreground">
              Coding Agent
            </strong>{" "}
            (the tool-using execution harness) as separate layers. The OpenHands
            Native Agent supports switching any verified model at runtime via
            LiteLLM, while external ACP harnesses manage their own CLI session
            credentials.
          </p>
        </div>

        <div className="flex flex-col justify-end gap-3 border-t border-dashed border-border pt-6 lg:col-span-4 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
          <span className="foundry-micro text-muted">Local Probe Summary</span>
          <div className="flex items-baseline gap-3">
            <span className="foundry-display text-4xl font-bold text-contrast">
              {supportedCount}
            </span>
            <span className="text-sm text-muted">
              of {totalSupported} supported adapters reachable
            </span>
          </div>
          <div className="flex items-center gap-2 text-xs text-muted">
            <Cpu className="h-3.5 w-3.5 text-[var(--oh-accent)]" />
            <span>
              <NavigationLink
                to="/models"
                className="text-[var(--oh-color-logo)] hover:underline"
              >
                Manage Reasoning Models
              </NavigationLink>
            </span>
          </div>
        </div>
      </section>

      {/* Live agent probes */}
      {agentsQuery.isLoading ? (
        <div className="py-12 text-sm text-muted">
          Probing local binaries, ACP launchers, and Agent Server...
        </div>
      ) : agentsQuery.isError ? (
        <div className="border-l-2 border-rose-500/70 bg-rose-500/5 px-5 py-4 text-sm text-rose-200">
          Failed to probe agents:{" "}
          {agentsQuery.error instanceof Error
            ? agentsQuery.error.message
            : "Unknown error"}
        </div>
      ) : (
        <section className="flex flex-col">
          <span className="foundry-micro mb-2 text-muted">
            Adapter Probe Ledger ({agents.length})
          </span>
          <div className="grid grid-cols-1 gap-4">
            {agents.map((agent, index) => (
              <AgentAdapterRow
                key={agent.key}
                agent={agent}
                index={index}
                isChecking={
                  checkingKey === agent.key && healthCheckMutation.isPending
                }
                onRunCheck={(key) => healthCheckMutation.mutate(key)}
              />
            ))}
          </div>
        </section>
      )}

      {/* Collapsible OpenHands Agent Profiles */}
      <section className="border-t border-dashed border-border pt-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setProfilesExpanded((prev) => !prev)}
            className="flex items-center gap-3 text-left transition hover:text-contrast"
          >
            <span className="foundry-micro text-[var(--oh-color-logo)]">
              OpenHands Agent Profiles
            </span>
            {profilesExpanded ? (
              <ChevronUp className="h-4 w-4 text-muted" />
            ) : (
              <ChevronDown className="h-4 w-4 text-muted" />
            )}
          </button>
          <NavigationLink
            to="/settings/agent"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted transition hover:text-contrast"
          >
            Open full Agent Settings
            <ArrowUpRight className="h-3.5 w-3.5" />
          </NavigationLink>
        </div>

        <p className="mt-2 max-w-2xl text-xs text-muted">
          Create and manage reusable OpenHands runtime agent profiles (tools,
          MCP servers, ACP launchers, and default LLM bindings).
        </p>

        {profilesExpanded ? (
          <div className="mt-6 border border-dashed border-border bg-surface/50 p-6">
            <AgentProfilesLocalView />
          </div>
        ) : null}
      </section>
    </FoundryPageShell>
  );
}
