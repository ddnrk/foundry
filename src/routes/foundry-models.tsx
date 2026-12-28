import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUpRight,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Zap,
} from "lucide-react";
import {
  FoundryApi,
  type ProviderCatalogEntry,
  type ProviderTestResult,
} from "#/api/foundry-service";
import { FOUNDRY_CHROME_ASSETS } from "#/components/features/foundry/chrome-graphics";
import {
  FoundryPageShell,
  FoundryStatusPill,
} from "#/components/features/foundry/foundry-shell";
import { NavigationLink } from "#/components/shared/navigation-link";
import { cn } from "#/utils/utils";

function formatContextWindow(tokens: number): string {
  if (tokens >= 1_000_000) {
    const millions = tokens / 1_000_000;
    return `${Number.isInteger(millions) ? millions : millions.toFixed(1)}M`;
  }
  if (tokens >= 1_000) {
    return `${Math.round(tokens / 1_000)}K`;
  }
  return String(tokens);
}

function formatTimestamp(unixSeconds: number | null): string {
  if (!unixSeconds) return "Never verified";
  try {
    return new Date(unixSeconds * 1000).toLocaleString();
  } catch {
    return "Unknown";
  }
}

export default function FoundryModelsRoute() {
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [baseUrlDrafts, setBaseUrlDrafts] = useState<Record<string, string>>(
    {},
  );
  const [lastResults, setLastResults] = useState<
    Record<string, ProviderTestResult>
  >({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [modelFilter, setModelFilter] = useState("");
  const [feedback, setFeedback] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);

  const catalogQuery = useQuery({
    queryKey: ["foundry", "providers", "catalog"],
    queryFn: () => FoundryApi.getProviderCatalog(),
  });

  const providers = useMemo(
    () => catalogQuery.data?.providers ?? [],
    [catalogQuery.data],
  );

  const activeProvider: ProviderCatalogEntry | null = useMemo(() => {
    if (providers.length === 0) return null;
    if (selectedId) {
      const found = providers.find((p) => p.id === selectedId);
      if (found) return found;
    }
    return providers[0];
  }, [providers, selectedId]);

  const activeBaseUrl = activeProvider
    ? (baseUrlDrafts[activeProvider.id] ??
      activeProvider.base_url ??
      activeProvider.default_base_url)
    : "";

  const testMutation = useMutation({
    mutationFn: (payload: {
      provider_id: string;
      api_key?: string;
      base_url?: string;
      save: boolean;
    }) => FoundryApi.testProvider(payload),
    onSuccess: (result) => {
      setLastResults((prev) => ({ ...prev, [result.provider_id]: result }));
      setApiKeyInput("");
      setShowKey(false);
      setFeedback({
        tone: result.connected ? "success" : "error",
        text: result.connected
          ? `${result.display_name} verified live (${result.latency_ms} ms, ${result.model_count} models discovered).`
          : (result.error ?? `${result.display_name} verification failed.`),
      });
      void queryClient.invalidateQueries({
        queryKey: ["foundry", "providers"],
      });
      void queryClient.invalidateQueries({ queryKey: ["foundry", "activity"] });
    },
    onError: (err: unknown) => {
      const message =
        err instanceof Error ? err.message : "Failed to verify provider.";
      setFeedback({ tone: "error", text: message });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (providerId: string) => FoundryApi.deleteProvider(providerId),
    onSuccess: (_data, providerId) => {
      setConfirmDeleteId(null);
      setLastResults((prev) => {
        const next = { ...prev };
        delete next[providerId];
        return next;
      });
      setFeedback({
        tone: "success",
        text: "Stored key removed and verification state cleared.",
      });
      void queryClient.invalidateQueries({
        queryKey: ["foundry", "providers"],
      });
      void queryClient.invalidateQueries({ queryKey: ["foundry", "activity"] });
    },
    onError: (err: unknown) => {
      setFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "Could not remove key.",
      });
    },
  });

  const connectedCount = providers.filter(
    (p) => p.status === "connected",
  ).length;
  const totalVerifiedModels = providers.reduce(
    (sum, p) => sum + p.verified_models.length,
    0,
  );

  const handleSelectProvider = (provider: ProviderCatalogEntry) => {
    setSelectedId(provider.id);
    setApiKeyInput("");
    setShowKey(false);
    setConfirmDeleteId(null);
    setModelFilter("");
    setFeedback(null);
  };

  const handleVerifyAndSave = (event: React.FormEvent) => {
    event.preventDefault();
    if (!activeProvider) return;
    const trimmedKey = apiKeyInput.trim();
    if (!trimmedKey && !activeProvider.key_configured) {
      setFeedback({
        tone: "error",
        text: "Enter an API key to verify and save this connection.",
      });
      return;
    }
    setFeedback(null);
    testMutation.mutate({
      provider_id: activeProvider.id,
      api_key: trimmedKey || undefined,
      base_url: activeBaseUrl.trim() || undefined,
      save: true,
    });
  };

  const handleRetestSaved = () => {
    if (!activeProvider || !activeProvider.key_configured) return;
    setFeedback(null);
    testMutation.mutate({
      provider_id: activeProvider.id,
      base_url: activeBaseUrl.trim() || undefined,
      save: true,
    });
  };

  const activeResult = activeProvider
    ? lastResults[activeProvider.id]
    : undefined;
  const filteredVerifiedModels = useMemo(() => {
    if (!activeProvider) return [];
    const needle = modelFilter.trim().toLowerCase();
    if (!needle) return activeProvider.verified_models;
    return activeProvider.verified_models.filter((m) =>
      m.toLowerCase().includes(needle),
    );
  }, [activeProvider, modelFilter]);

  return (
    <FoundryPageShell
      indexCode="03 // AI MODELS"
      eyebrow="PROVIDER ABSTRACTION"
      title="AI Model Providers"
      subtitle="Connect and live-verify official reasoning providers. Stored API keys are encrypted on the backend and never exposed in plaintext to the browser."
      heroImage={FOUNDRY_CHROME_ASSETS.linksAccent}
      heroImageClassName="object-right opacity-70"
      actions={
        <>
          <button
            type="button"
            onClick={() => void catalogQuery.refetch()}
            disabled={catalogQuery.isFetching}
            className="inline-flex items-center gap-2 rounded-full border border-border px-4 py-2 text-xs font-medium text-foreground transition hover:border-[var(--oh-accent)]/60 disabled:opacity-50"
          >
            <RefreshCw
              className={cn(
                "h-3.5 w-3.5",
                catalogQuery.isFetching && "animate-spin",
              )}
            />
            Refresh Catalog
          </button>
          <NavigationLink
            to="/settings/llm"
            className="inline-flex items-center gap-1.5 rounded-full border border-border px-4 py-2 text-xs font-medium text-foreground transition hover:border-[var(--oh-accent)]/60"
          >
            OpenHands LLM Profiles
            <ArrowUpRight className="h-3.5 w-3.5" />
          </NavigationLink>
        </>
      }
    >
      {/* Metrics strip */}
      <section className="grid grid-cols-2 gap-6 border-b border-dashed border-border pb-8 md:grid-cols-4">
        <div className="space-y-1">
          <span className="foundry-micro text-muted">Connected</span>
          <div className="foundry-display text-3xl font-bold text-contrast">
            {connectedCount}
            <span className="text-lg font-normal text-muted">
              {" "}
              / {providers.length}
            </span>
          </div>
        </div>
        <div className="space-y-1">
          <span className="foundry-micro text-muted">Discovered Models</span>
          <div className="foundry-display text-3xl font-bold text-contrast">
            {totalVerifiedModels}
          </div>
        </div>
        <div className="space-y-1">
          <span className="foundry-micro text-muted">Secret Handling</span>
          <div className="flex items-center gap-2 pt-1.5 text-sm font-medium text-foreground">
            <ShieldCheck className="h-4 w-4 text-[var(--oh-accent)]" />
            Encrypted + Masked
          </div>
        </div>
        <div className="space-y-1">
          <span className="foundry-micro text-muted">Verification Mode</span>
          <div className="flex items-center gap-2 pt-1.5 text-sm font-medium text-foreground">
            <Zap className="h-4 w-4 text-[var(--oh-color-logo)]" />
            Live Endpoint Probe
          </div>
        </div>
      </section>

      {catalogQuery.isLoading ? (
        <div className="py-12 text-sm text-muted">
          Loading provider catalog from FOUNDRY backend...
        </div>
      ) : catalogQuery.isError ? (
        <div className="border-l-2 border-rose-500/70 bg-rose-500/5 px-5 py-4 text-sm text-rose-200">
          Failed to load provider catalog:{" "}
          {catalogQuery.error instanceof Error
            ? catalogQuery.error.message
            : "Unknown error"}
        </div>
      ) : providers.length === 0 ? (
        <div className="py-12 text-sm text-muted">
          No providers returned by backend catalog.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
          {/* Left provider index rail */}
          <aside className="flex flex-col lg:col-span-4">
            <span className="foundry-micro mb-3 text-muted">
              Official Providers
            </span>
            <div className="flex flex-col divide-y divide-dashed divide-border border-y border-dashed border-border">
              {providers.map((provider, idx) => {
                const isSelected = activeProvider?.id === provider.id;
                return (
                  <button
                    key={provider.id}
                    type="button"
                    onClick={() => handleSelectProvider(provider)}
                    className={cn(
                      "group flex w-full flex-col gap-2 px-4 py-5 text-left transition",
                      isSelected
                        ? "bg-surface-raised border-l-2 border-l-[var(--oh-accent)]"
                        : "hover:bg-surface/60 border-l-2 border-l-transparent",
                    )}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="foundry-micro text-muted">
                        0{idx + 1} &#47;&#47; {provider.litellm_prefix}
                      </span>
                      <FoundryStatusPill status={provider.status} />
                    </div>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-base font-semibold text-contrast">
                        {provider.display_name}
                      </span>
                      <span className="foundry-micro text-muted">
                        {provider.curated_models.length} curated
                      </span>
                    </div>
                    <div className="font-mono text-xs text-muted">
                      {provider.key_fingerprint ?? "No key stored"}
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Right detail ledger */}
          {activeProvider ? (
            <section className="flex flex-col gap-8 lg:col-span-8">
              {/* Provider heading */}
              <div className="flex flex-col gap-4 border-b border-dashed border-border pb-6 sm:flex-row sm:items-end sm:justify-between">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="foundry-micro text-muted">
                      PROVIDER // {activeProvider.id}
                    </span>
                    <FoundryStatusPill status={activeProvider.status} />
                  </div>
                  <h2 className="foundry-display text-3xl font-bold text-contrast">
                    {activeProvider.display_name}
                  </h2>
                  <p className="max-w-xl text-sm text-muted">
                    {activeProvider.auth_hint}
                  </p>
                </div>
              </div>

              {/* Telemetry metadata row */}
              <div className="grid grid-cols-1 gap-4 border-b border-dashed border-border pb-6 sm:grid-cols-3">
                <div className="space-y-1">
                  <span className="foundry-micro text-muted">
                    Stored Fingerprint
                  </span>
                  <div className="flex items-center gap-2 font-mono text-sm text-foreground">
                    <KeyRound className="h-3.5 w-3.5 text-muted" />
                    {activeProvider.key_fingerprint ?? "Not configured"}
                  </div>
                </div>
                <div className="space-y-1">
                  <span className="foundry-micro text-muted">
                    Last Verified
                  </span>
                  <div className="font-mono text-xs text-foreground">
                    {formatTimestamp(activeProvider.verified_at)}
                  </div>
                </div>
                <div className="space-y-1">
                  <span className="foundry-micro text-muted">Live Latency</span>
                  <div className="font-mono text-sm text-foreground">
                    {activeResult
                      ? `${activeResult.latency_ms} ms`
                      : activeProvider.status === "connected"
                        ? "Verified (re-test for ms)"
                        : "—"}
                  </div>
                </div>
              </div>

              {/* Error banner if provider reported an error */}
              {activeProvider.last_error ? (
                <div className="border-l-2 border-rose-500/70 bg-rose-500/5 px-4 py-3 text-xs leading-relaxed text-rose-200">
                  <span className="foundry-micro mr-2 text-rose-300">
                    LAST ERROR
                  </span>
                  {activeProvider.last_error}
                </div>
              ) : null}

              {/* Action feedback */}
              {feedback ? (
                <div
                  className={cn(
                    "border-l-2 px-4 py-3 text-xs leading-relaxed",
                    feedback.tone === "success"
                      ? "border-emerald-400/70 bg-emerald-500/5 text-emerald-200"
                      : "border-rose-500/70 bg-rose-500/5 text-rose-200",
                  )}
                >
                  <div className="flex items-center gap-2">
                    {feedback.tone === "success" ? (
                      <Check className="h-3.5 w-3.5 shrink-0" />
                    ) : null}
                    <span>{feedback.text}</span>
                  </div>
                  {activeResult?.agent_server_sync ? (
                    <div className="mt-1 font-mono text-[11px] opacity-80">
                      Agent Server sync:{" "}
                      {activeResult.agent_server_sync.synced
                        ? `synced (${activeResult.agent_server_sync.connection_id ?? "ok"})`
                        : (activeResult.agent_server_sync.reason ?? "skipped")}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {/* Secure key form */}
              <form
                onSubmit={handleVerifyAndSave}
                className="flex flex-col gap-5 border-b border-dashed border-border pb-8"
              >
                <span className="foundry-micro text-muted">
                  Credentials &amp; Endpoint
                </span>
                <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                  <label className="flex flex-col gap-2">
                    <span className="foundry-micro text-muted">
                      {activeProvider.key_configured
                        ? "Replace API Key (leave blank to keep saved)"
                        : "API Key"}
                    </span>
                    <div className="relative flex items-center">
                      <input
                        type={showKey ? "text" : "password"}
                        autoComplete="new-password"
                        value={apiKeyInput}
                        onChange={(e) => setApiKeyInput(e.target.value)}
                        placeholder={
                          activeProvider.key_configured
                            ? "•••••••••••• (saved securely)"
                            : "Paste provider API key..."
                        }
                        className="w-full rounded-none border-b border-border bg-surface px-3 py-2.5 pr-10 font-mono text-sm text-foreground placeholder:text-muted/60 focus:border-[var(--oh-accent)] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowKey((prev) => !prev)}
                        aria-label={showKey ? "Hide API key" : "Show API key"}
                        className="absolute right-2 p-1 text-muted hover:text-foreground"
                      >
                        {showKey ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </label>

                  <label className="flex flex-col gap-2">
                    <span className="foundry-micro text-muted">
                      Base URL (optional override)
                    </span>
                    <input
                      type="url"
                      value={activeBaseUrl}
                      onChange={(e) =>
                        setBaseUrlDrafts((prev) => ({
                          ...prev,
                          [activeProvider.id]: e.target.value,
                        }))
                      }
                      placeholder={
                        activeProvider.default_base_url ||
                        "https://api.example.com/v1"
                      }
                      className="w-full rounded-none border-b border-border bg-surface px-3 py-2.5 font-mono text-sm text-foreground placeholder:text-muted/60 focus:border-[var(--oh-accent)] focus:outline-none"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="submit"
                    disabled={testMutation.isPending}
                    aria-busy={testMutation.isPending}
                    data-testid="verify-save-connection-btn"
                    data-state={
                      testMutation.isPending
                        ? "loading"
                        : activeResult
                          ? activeResult.connected
                            ? "success"
                            : "error"
                          : "idle"
                    }
                    onPointerMove={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      e.currentTarget.style.setProperty(
                        "--btn-gx",
                        `${Math.round(e.clientX - rect.left)}px`,
                      );
                      e.currentTarget.style.setProperty(
                        "--btn-gy",
                        `${Math.round(e.clientY - rect.top)}px`,
                      );
                    }}
                    className="foundry-matte-btn inline-flex items-center justify-center rounded-full px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.14em] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/35"
                  >
                    <span className="relative z-10">
                      {testMutation.isPending
                        ? "Verifying..."
                        : activeResult?.connected
                          ? "Verified & Saved"
                          : "Verify & Save Connection"}
                    </span>
                  </button>

                  {activeProvider.key_configured ? (
                    <button
                      type="button"
                      disabled={testMutation.isPending}
                      onClick={handleRetestSaved}
                      className="inline-flex items-center gap-2 rounded-full border border-border px-4 py-2.5 text-xs font-medium text-foreground transition hover:border-[var(--oh-accent)]/60 disabled:opacity-50"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Re-test Saved Key
                    </button>
                  ) : null}

                  {activeProvider.key_configured ? (
                    confirmDeleteId === activeProvider.id ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={deleteMutation.isPending}
                          onClick={() =>
                            deleteMutation.mutate(activeProvider.id)
                          }
                          className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/60 bg-rose-950/40 px-4 py-2 text-xs font-medium text-rose-200 transition hover:bg-rose-900/60 disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          {deleteMutation.isPending
                            ? "Removing..."
                            : "Confirm Remove"}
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
                        onClick={() => setConfirmDeleteId(activeProvider.id)}
                        className="inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-medium text-rose-300 transition hover:bg-rose-500/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove Key
                      </button>
                    )
                  ) : null}
                </div>
              </form>

              {/* Curated Model Capabilities ledger */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="foundry-micro text-muted">
                    Curated Model Capabilities
                  </span>
                  <span className="foundry-micro text-muted">
                    {activeProvider.curated_models.length} models
                  </span>
                </div>

                {activeProvider.curated_models.length === 0 ? (
                  <p className="text-sm text-muted">
                    Custom endpoint — enter your Base URL and verify to discover
                    available models live.
                  </p>
                ) : (
                  <div className="divide-y divide-dashed divide-border border-y border-dashed border-border">
                    {activeProvider.curated_models.map((model) => (
                      <div
                        key={model.id}
                        className="flex flex-col gap-3 py-4 sm:flex-row sm:items-start sm:justify-between"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <span className="text-sm font-semibold text-contrast">
                              {model.label}
                            </span>
                            <code className="font-mono text-[11px] text-muted">
                              {model.id}
                            </code>
                          </div>
                          <p className="max-w-lg text-xs leading-relaxed text-muted">
                            {model.summary}
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                          <span className="foundry-micro rounded-full border border-border px-2.5 py-0.5 text-[10px] text-foreground">
                            {formatContextWindow(model.context_window)} ctx
                          </span>
                          {model.reasoning ? (
                            <span className="foundry-micro rounded-full border border-[var(--oh-accent)]/40 bg-[var(--oh-accent)]/10 px-2.5 py-0.5 text-[10px] text-[#DDD6FE]">
                              Reasoning
                            </span>
                          ) : null}
                          {model.coding ? (
                            <span className="foundry-micro rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] text-emerald-300">
                              Coding
                            </span>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Discovered Live Models */}
              {activeProvider.verified_models.length > 0 ? (
                <div className="space-y-4 border-t border-dashed border-border pt-6">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <span className="foundry-micro text-muted">
                      Discovered on Live Endpoint (
                      {activeProvider.verified_models.length})
                    </span>
                    <input
                      type="search"
                      value={modelFilter}
                      onChange={(e) => setModelFilter(e.target.value)}
                      placeholder="Filter discovered models..."
                      className="w-full rounded-none border-b border-border bg-transparent px-2 py-1 font-mono text-xs text-foreground placeholder:text-muted/60 focus:border-[var(--oh-accent)] focus:outline-none sm:w-56"
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {filteredVerifiedModels.map((modelId) => (
                      <span
                        key={modelId}
                        className="rounded-full border border-border bg-surface px-3 py-1 font-mono text-[11px] text-foreground"
                      >
                        {modelId}
                      </span>
                    ))}
                    {filteredVerifiedModels.length === 0 ? (
                      <span className="text-xs text-muted">
                        No discovered models match &ldquo;{modelFilter}&rdquo;.
                      </span>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {/* Link to OpenHands LLM Profiles */}
              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-dashed border-border pt-6">
                <p className="text-xs text-muted">
                  Need fine-grained temperature, token limits, or OpenHands
                  runtime LLM profiles?
                </p>
                <NavigationLink
                  to="/settings/llm"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--oh-color-logo)] transition hover:underline"
                >
                  Configure OpenHands LLM Profiles
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </NavigationLink>
              </div>
            </section>
          ) : null}
        </div>
      )}
    </FoundryPageShell>
  );
}
