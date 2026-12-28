import React from "react";
import { OctagonAlert } from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FoundryApi } from "#/api/foundry-service";
import { ChromeChainDivider } from "#/components/features/foundry/chrome-graphics";
import { cn } from "#/utils/utils";

export function FoundryPageShell({
  indexCode,
  eyebrow,
  title,
  subtitle,
  actions,
  heroImage,
  heroImageAlt = "",
  heroImageClassName,
  children,
  className,
}: {
  indexCode: string;
  eyebrow: string;
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  /** Optional local artwork URL under /foundry/ rendered behind header content. */
  heroImage?: string;
  heroImageAlt?: string;
  heroImageClassName?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <main
      className={cn(
        "relative min-h-full w-full overflow-y-auto bg-transparent text-foreground foundry-ambient-field",
        className,
      )}
    >
      <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-9 px-5 py-7 sm:px-7 md:px-10 md:py-9">
        <header
          className={cn(
            "foundry-enter relative overflow-hidden rounded-2xl border border-white/12 bg-[#060609]/88 backdrop-blur-md",
            heroImage ? "min-h-[210px] p-7 sm:p-9 lg:p-11" : "p-6 sm:p-8",
          )}
          style={{
            boxShadow:
              "inset 0 1px 0 rgba(255,255,255,0.14), 0 28px 60px -32px rgba(0,0,0,0.95)",
          }}
        >
          {/* Local chrome-chain artwork behind functional content */}
          {heroImage ? (
            <>
              <img
                src={heroImage}
                alt={heroImageAlt}
                aria-hidden="true"
                className={cn(
                  "pointer-events-none absolute inset-0 h-full w-full select-none object-cover object-right opacity-85 foundry-float-subtle",
                  heroImageClassName,
                )}
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#050507] via-[#050507]/90 to-[#050507]/35 md:via-[#050507]/86 md:to-transparent"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#050507]/90 via-transparent to-[#050507]/35"
              />
            </>
          ) : (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(650px_220px_at_88%_0%,rgba(255,42,66,0.12),transparent_70%),radial-gradient(500px_220px_at_12%_100%,rgba(139,92,246,0.08),transparent_70%)]"
            />
          )}

          {/* Top metallic red rim accent */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-[#FF2A42]/75 via-white/30 to-[#8B5CF6]/45"
          />

          <div className="relative z-10 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl space-y-3.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="foundry-micro inline-flex items-center gap-2 rounded-full border border-white/15 bg-black/55 px-3 py-1 text-foreground/90 backdrop-blur-sm">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#FF2A42] shadow-[0_0_8px_#FF2A42]" />
                  {indexCode}
                </span>
                <span className="foundry-micro text-muted">{eyebrow}</span>
              </div>
              <h1
                className={cn(
                  "foundry-display foundry-chrome-text text-[28px] font-extrabold tracking-tight sm:text-5xl",
                  title === "FOUNDRY" ? "whitespace-nowrap" : "break-words",
                )}
              >
                {title}
              </h1>
              {subtitle ? (
                <p className="max-w-xl text-sm leading-relaxed text-zinc-300 sm:text-base">
                  {subtitle}
                </p>
              ) : null}
            </div>

            {actions ? (
              <div className="relative z-10 flex shrink-0 flex-wrap items-center gap-3">
                {actions}
              </div>
            ) : null}
          </div>
        </header>

        <ChromeChainDivider className="-my-3 opacity-90" />

        <div className="flex flex-col gap-10">{children}</div>

        <footer className="mt-4 flex flex-col gap-4 pt-2 text-xs text-muted">
          <ChromeChainDivider className="opacity-65" />
          <div className="flex flex-wrap items-center justify-between gap-4 py-2">
            <span className="font-mono text-[11px] tracking-[0.08em] text-text-secondary">
              <span className="text-[#FF2A42]">&#47;&#47;</span> FOUNDRY —
              Local-First Autonomous Orchestrator
            </span>
            <span className="text-text-subtle">
              Execution Engine: OpenHands Agent Server &amp; Software Agent SDK
            </span>
          </div>
        </footer>
      </div>
    </main>
  );
}

export function FoundryStatusPill({
  status,
  label,
}: {
  status:
    | "connected"
    | "ready"
    | "running"
    | "passed"
    | "completed"
    | "paused"
    | "npx-on-demand"
    | "warning"
    | "error"
    | "failed"
    | "stopped"
    | "offline"
    | "unsupported"
    | "unconfigured"
    | string;
  label?: string;
}) {
  const tone = (() => {
    switch (status) {
      case "connected":
      case "ready":
      case "passed":
      case "completed":
      case "execution_verified":
      case "detected_locally":
      case "success":
        return "border-emerald-400/40 bg-emerald-500/12 text-emerald-200";
      case "running":
      case "in_progress":
      case "queued":
        return "border-[#FF2A42]/55 bg-[#FF2A42]/16 text-[#FFE2E6]";
      case "paused":
      case "waiting_for_approval":
      case "awaiting_review":
      case "npx-on-demand":
      case "available_for_install":
      case "authentication_required":
      case "warning":
      case "pending":
        return "border-amber-400/40 bg-amber-400/12 text-amber-100";
      case "error":
      case "failed":
      case "stopped":
      case "cancelled":
      case "unavailable":
      case "unsupported":
        return "border-[#FF2A42]/50 bg-[#3B0A13]/65 text-[#FFC4CC]";
      default:
        return "border-white/15 bg-surface text-text-secondary";
    }
  })();

  return (
    <span
      className={cn(
        "foundry-micro inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px]",
        tone,
      )}
    >
      <span
        className={cn(
          "h-1.5 w-1.5 rounded-full bg-current",
          (status === "running" ||
            status === "in_progress" ||
            status === "waiting_for_approval") &&
            "animate-pulse",
        )}
      />
      {label ?? status}
    </span>
  );
}

export function EmergencyStopButton() {
  const queryClient = useQueryClient();
  const [notice, setNotice] = React.useState<string | null>(null);
  const stopMutation = useMutation({
    mutationFn: () => FoundryApi.emergencyStop(),
    onSuccess: (res) => {
      const count = res.stopped_conversations.length;
      const projCount = res.affected_projects?.length ?? 0;
      setNotice(
        res.agent_server_reachable === false
          ? `Server offline — cancelled ${projCount} local run(s)`
          : `Halted ${count} run(s)`,
      );
      setTimeout(() => setNotice(null), 5000);
      void queryClient.invalidateQueries({ queryKey: ["foundry"] });
    },
    onError: (err: unknown) => {
      setNotice(err instanceof Error ? err.message : "Stop failed");
      setTimeout(() => setNotice(null), 5000);
    },
  });

  return (
    <div className="inline-flex flex-col items-end gap-1">
      <button
        type="button"
        data-testid="foundry-emergency-stop"
        disabled={stopMutation.isPending}
        onClick={() => stopMutation.mutate()}
        className="inline-flex items-center gap-2 rounded-full border border-[#FF2A42]/60 bg-gradient-to-b from-[#3A0C16]/90 to-[#18060A]/95 px-4 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#FFD9DF] shadow-[inset_0_1px_0_rgba(255,120,140,0.28),0_8px_24px_-12px_rgba(255,42,66,0.75)] transition hover:border-[#FF4D62] hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF2A42] disabled:opacity-50"
      >
        <OctagonAlert className="h-3.5 w-3.5 text-[#FF2A42]" />
        {stopMutation.isPending ? "Halting..." : "Emergency Stop"}
      </button>
      {notice ? (
        <span className="font-mono text-[10px] text-amber-200">{notice}</span>
      ) : null}
    </div>
  );
}
