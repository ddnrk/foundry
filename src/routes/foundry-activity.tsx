import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, RefreshCw, Search } from "lucide-react";
import { FoundryApi, type ActivityEventItem } from "#/api/foundry-service";
import { FOUNDRY_CHROME_ASSETS } from "#/components/features/foundry/chrome-graphics";
import {
  FoundryPageShell,
  FoundryStatusPill,
} from "#/components/features/foundry/foundry-shell";
import { NavigationLink } from "#/components/shared/navigation-link";
import { cn } from "#/utils/utils";

const SOURCE_FILTERS = [
  "all",
  "orchestrator",
  "providers",
  "checks",
  "permissions",
  "workflows",
  "projects",
] as const;

function formatRelativeTime(unixSeconds: number): string {
  const delta = Math.max(0, Math.floor(Date.now() / 1000) - unixSeconds);
  if (delta < 60) return `${delta}s ago`;
  if (delta < 3600) return `${Math.floor(delta / 60)}m ago`;
  if (delta < 86400) return `${Math.floor(delta / 3600)}h ago`;
  return `${Math.floor(delta / 86400)}d ago`;
}

function formatAbsoluteTime(unixSeconds: number): string {
  try {
    return new Date(unixSeconds * 1000).toLocaleString();
  } catch {
    return "Unknown";
  }
}

function dotTone(status: string): string {
  switch (status) {
    case "success":
    case "passed":
    case "completed":
    case "connected":
      return "bg-emerald-400";
    case "error":
    case "failed":
    case "stopped":
      return "bg-rose-400";
    case "warning":
    case "paused":
    case "pending":
      return "bg-amber-300";
    default:
      return "bg-[var(--oh-accent)]";
  }
}

export default function FoundryActivityRoute() {
  const [sourceFilter, setSourceFilter] = useState<string>("all");
  const [search, setSearch] = useState("");

  const activityQuery = useQuery({
    queryKey: ["foundry", "activity"],
    queryFn: () => FoundryApi.listActivity(),
    refetchInterval: 5000,
  });

  const events: ActivityEventItem[] = useMemo(
    () => activityQuery.data?.events ?? [],
    [activityQuery.data],
  );

  const sourceCounts = useMemo(() => {
    const counts: Record<string, number> = { all: events.length };
    for (const evt of events) {
      counts[evt.source] = (counts[evt.source] ?? 0) + 1;
    }
    return counts;
  }, [events]);

  const filteredEvents = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return events.filter((evt) => {
      if (sourceFilter !== "all" && evt.source !== sourceFilter) return false;
      if (!needle) return true;
      return (
        evt.title.toLowerCase().includes(needle) ||
        evt.detail.toLowerCase().includes(needle) ||
        evt.event_type.toLowerCase().includes(needle) ||
        (evt.project_id ?? "").toLowerCase().includes(needle)
      );
    });
  }, [events, sourceFilter, search]);

  return (
    <FoundryPageShell
      indexCode="07 // ACTIVITY"
      eyebrow="AUDIT TIMELINE"
      title="Activity & Audit Log"
      subtitle="Live chronological feed across autonomous orchestration runs, provider verifications, build/test checks, workflow dispatches, and permission decisions."
      heroImage={FOUNDRY_CHROME_ASSETS.linksAccent}
      heroImageClassName="object-right opacity-70"
      actions={
        <>
          <span className="foundry-micro inline-flex items-center gap-2 rounded-full border border-border px-3 py-1.5 text-[10px] text-muted">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
            Live 5s
          </span>
          <button
            type="button"
            onClick={() => void activityQuery.refetch()}
            disabled={activityQuery.isFetching}
            className="inline-flex items-center gap-2 rounded-full border border-border px-4 py-2 text-xs font-medium text-foreground transition hover:border-[var(--oh-accent)]/60 disabled:opacity-50"
          >
            <RefreshCw
              className={cn(
                "h-3.5 w-3.5",
                activityQuery.isFetching && "animate-spin",
              )}
            />
            Refresh
          </button>
        </>
      }
    >
      {/* Filters & Search */}
      <section className="flex flex-col gap-4 border-b border-dashed border-border pb-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          {SOURCE_FILTERS.map((source) => {
            const count = sourceCounts[source] ?? 0;
            const active = sourceFilter === source;
            return (
              <button
                key={source}
                type="button"
                onClick={() => setSourceFilter(source)}
                className={cn(
                  "foundry-micro inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[10px] transition",
                  active
                    ? "border-[var(--oh-accent)] bg-[var(--oh-accent)]/15 text-[#DDD6FE]"
                    : "border-border text-muted hover:text-foreground",
                )}
              >
                <span>{source}</span>
                <span className="opacity-65">{count}</span>
              </button>
            );
          })}
        </div>

        <label className="relative flex items-center lg:w-72">
          <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-muted" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search events, types, project IDs..."
            className="w-full rounded-none border-b border-border bg-transparent py-1.5 pl-8 pr-2 text-sm text-foreground placeholder:text-muted/60 focus:border-[var(--oh-accent)] focus:outline-none"
          />
        </label>
      </section>

      {/* Timeline feed */}
      {activityQuery.isLoading ? (
        <div className="py-12 text-sm text-muted">
          Loading FOUNDRY audit timeline...
        </div>
      ) : activityQuery.isError ? (
        <div className="border-l-2 border-rose-500/70 bg-rose-500/5 px-5 py-4 text-sm text-rose-200">
          Failed to load activity stream:{" "}
          {activityQuery.error instanceof Error
            ? activityQuery.error.message
            : "Unknown error"}
        </div>
      ) : filteredEvents.length === 0 ? (
        <div className="border border-dashed border-border bg-surface/40 px-6 py-12 text-center">
          <p className="foundry-micro text-muted">No Matching Events</p>
          <p className="mt-2 text-sm text-muted">
            {events.length === 0
              ? "No activity has been recorded yet. Connect a provider, create a project, or run a workflow to populate the audit timeline."
              : "Adjust your source filter or search query to view additional events."}
          </p>
        </div>
      ) : (
        <ol className="relative ml-3 flex flex-col gap-4 pl-8">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute bottom-2 left-0 top-2 w-[2px] bg-gradient-to-b from-[#FF2A42] via-white/35 to-[#8B5CF6]/40"
          />
          {filteredEvents.map((event) => (
            <li
              key={event.id}
              className="foundry-chrome-card relative rounded-2xl p-5"
            >
              <span
                className={cn(
                  "absolute -left-[39px] top-6 h-3 w-3 rounded-full border-2 border-[#050507] shadow-[0_0_12px_currentColor] ring-4 ring-[#050507]",
                  dotTone(event.status),
                )}
              />

              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="max-w-3xl space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="foundry-micro text-[var(--oh-color-logo)]">
                      {event.source}
                    </span>
                    <code className="font-mono text-[11px] text-muted">
                      {event.event_type}
                    </code>
                    <FoundryStatusPill status={event.status} />
                  </div>

                  <h3 className="text-base font-semibold text-contrast">
                    {event.title}
                  </h3>

                  {event.detail ? (
                    <p className="text-xs leading-relaxed text-muted whitespace-pre-wrap">
                      {event.detail}
                    </p>
                  ) : null}

                  {event.project_id ? (
                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      {event.project_exists === false ? (
                        <span className="inline-flex items-center gap-2 font-mono text-[11px] text-muted">
                          <span className="rounded-full border border-border px-2 py-0.5 text-[10px] text-muted">
                            Archived / Deleted Project (
                            {event.project_id.slice(0, 8)})
                          </span>
                          <NavigationLink
                            to={`/projects/${event.project_id}`}
                            className="text-muted/80 underline-offset-2 hover:text-foreground hover:underline"
                          >
                            View details
                          </NavigationLink>
                        </span>
                      ) : (
                        <NavigationLink
                          to={`/projects/${event.project_id}`}
                          className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--oh-color-logo)] hover:underline"
                        >
                          Project {event.project_id}
                          <ArrowUpRight className="h-3 w-3" />
                        </NavigationLink>
                      )}
                    </div>
                  ) : null}
                </div>

                <div className="flex shrink-0 flex-col sm:items-end">
                  <span className="font-mono text-xs text-foreground">
                    {formatRelativeTime(event.created_at)}
                  </span>
                  <span className="font-mono text-[10px] text-muted">
                    {formatAbsoluteTime(event.created_at)}
                  </span>
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
    </FoundryPageShell>
  );
}
