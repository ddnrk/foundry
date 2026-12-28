import React from "react";
import { cn } from "#/utils/utils";

/**
 * Local chrome-chain artwork paths served directly from /public/foundry/.
 * Zero external image dependencies.
 */
export const FOUNDRY_CHROME_ASSETS = {
  heroChain: "/foundry/chrome-chain-hero.jpg",
  wizardSculpture: "/foundry/chrome-sculpture-wizard.jpg",
  linksAccent: "/foundry/chrome-links-accent.jpg",
} as const;

/**
 * Subtle horizontal interlocking metallic chain rail divider used across
 * FOUNDRY headers, timelines, and card sections.
 */
export function ChromeChainDivider({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "relative flex w-full items-center gap-2 overflow-hidden",
        className,
      )}
    >
      <div className="foundry-chrome-divider flex-1" />
      <svg
        width="54"
        height="14"
        viewBox="0 0 54 14"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0 opacity-85"
      >
        <defs>
          <linearGradient
            id="cd-link-grad"
            x1="0"
            y1="0"
            x2="54"
            y2="14"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="45%" stopColor="#8E94A4" />
            <stop offset="70%" stopColor="#FF2A42" />
            <stop offset="100%" stopColor="#E4E7F0" />
          </linearGradient>
        </defs>
        <rect
          x="1"
          y="2"
          width="18"
          height="10"
          rx="5"
          stroke="url(#cd-link-grad)"
          strokeWidth="2"
        />
        <rect
          x="15"
          y="4.5"
          width="24"
          height="5"
          rx="2.5"
          fill="#0A0A0E"
          stroke="#F4F5F8"
          strokeWidth="1.2"
        />
        <rect
          x="35"
          y="2"
          width="18"
          height="10"
          rx="5"
          stroke="url(#cd-link-grad)"
          strokeWidth="2"
        />
        <circle cx="27" cy="7" r="1.6" fill="#FF2A42" />
      </svg>
      <div className="h-[1px] w-14 bg-gradient-to-r from-[#FF2A42]/60 to-transparent" />
    </div>
  );
}

/**
 * Distinct metallic chrome vector emblem for each coding agent identity.
 */
export function AgentChromeEmblem({
  agentKey,
  className,
}: {
  agentKey: string;
  className?: string;
}) {
  const uid = React.useId().replace(/:/g, "");
  const metallicId = `agent-metal-${uid}`;
  const accentId = `agent-accent-${uid}`;

  const accent = (() => {
    switch (agentKey) {
      case "openhands":
        return { from: "#FF2A42", to: "#FF8A98", glow: "rgba(255,42,66,0.28)" };
      case "claude-code":
        return {
          from: "#F97316",
          to: "#FDBA74",
          glow: "rgba(249,115,22,0.22)",
        };
      case "gemini-cli":
        return {
          from: "#8B5CF6",
          to: "#C4B5FD",
          glow: "rgba(139,92,246,0.28)",
        };
      case "codex":
        return {
          from: "#10B981",
          to: "#6EE7B7",
          glow: "rgba(16,185,129,0.24)",
        };
      case "opencode":
        return {
          from: "#38BDF8",
          to: "#BAE6FD",
          glow: "rgba(56,189,248,0.22)",
        };
      case "antigravity":
        return {
          from: "#71717A",
          to: "#A1A1AA",
          glow: "rgba(113,113,122,0.16)",
        };
      default:
        return { from: "#FF2A42", to: "#A78BFA", glow: "rgba(255,42,66,0.2)" };
    }
  })();

  return (
    <div
      aria-hidden="true"
      className={cn(
        "relative flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-[#09090D]",
        className,
      )}
      style={{
        boxShadow: `inset 0 1px 0 rgba(255,255,255,0.2), 0 10px 24px -10px ${accent.glow}`,
      }}
    >
      <svg
        width="28"
        height="28"
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient
            id={metallicId}
            x1="4"
            y1="2"
            x2="28"
            y2="30"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="48%" stopColor="#949AA8" />
            <stop offset="100%" stopColor="#343844" />
          </linearGradient>
          <linearGradient
            id={accentId}
            x1="0"
            y1="0"
            x2="32"
            y2="32"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor={accent.from} />
            <stop offset="100%" stopColor={accent.to} />
          </linearGradient>
        </defs>

        {agentKey === "openhands" ? (
          <>
            <path
              d="M8 10L16 5L24 10V22L16 27L8 22V10Z"
              stroke={`url(#${metallicId})`}
              strokeWidth="2.2"
            />
            <path
              d="M12 16C12 13.79 13.79 12 16 12C18.21 12 20 13.79 20 16"
              stroke={`url(#${accentId})`}
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <circle cx="16" cy="18.5" r="2.3" fill={`url(#${accentId})`} />
          </>
        ) : agentKey === "claude-code" ? (
          <>
            <path
              d="M11 9L6 16L11 23"
              stroke={`url(#${metallicId})`}
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M21 9L26 16L21 23"
              stroke={`url(#${metallicId})`}
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M16 10V22M11 16H21"
              stroke={`url(#${accentId})`}
              strokeWidth="2"
              strokeLinecap="round"
            />
          </>
        ) : agentKey === "gemini-cli" ? (
          <>
            <path
              d="M16 4C17 11 21 15 28 16C21 17 17 21 16 28C15 21 11 17 4 16C11 15 15 11 16 4Z"
              fill="#0E0D16"
              stroke={`url(#${accentId})`}
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <circle cx="16" cy="16" r="3" fill={`url(#${metallicId})`} />
          </>
        ) : agentKey === "codex" ? (
          <>
            <rect
              x="6"
              y="6"
              width="20"
              height="20"
              rx="5"
              stroke={`url(#${metallicId})`}
              strokeWidth="2"
            />
            <path
              d="M11 12L15 16L11 20M17 20H22"
              stroke={`url(#${accentId})`}
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        ) : agentKey === "opencode" ? (
          <>
            <rect
              x="6"
              y="9"
              width="12"
              height="14"
              rx="6"
              stroke={`url(#${metallicId})`}
              strokeWidth="2.2"
            />
            <rect
              x="14"
              y="9"
              width="12"
              height="14"
              rx="6"
              stroke={`url(#${accentId})`}
              strokeWidth="2.2"
            />
          </>
        ) : (
          <>
            <circle
              cx="16"
              cy="16"
              r="10"
              stroke={`url(#${metallicId})`}
              strokeWidth="2"
              strokeDasharray="4 3"
            />
            <path
              d="M11 21L21 11"
              stroke={`url(#${accentId})`}
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </>
        )}
      </svg>
    </div>
  );
}

/**
 * Connected metallic visual task diagram for workflows.
 * Renders stage nodes linked with chrome rails and subtle red/violet signal beacons.
 */
export function WorkflowChainDiagram({
  stages,
  compact = false,
  className,
}: {
  stages: string[];
  compact?: boolean;
  className?: string;
}) {
  if (stages.length === 0) return null;

  return (
    <div
      className={cn(
        "relative flex flex-wrap items-center gap-y-2.5",
        compact ? "gap-x-1" : "gap-x-1.5",
        className,
      )}
    >
      {stages.map((stage, idx) => {
        const isFirst = idx === 0;
        const isLast = idx === stages.length - 1;
        return (
          <React.Fragment key={`${stage}-${idx}`}>
            <div
              className={cn(
                "group/node relative inline-flex items-center gap-2 rounded-lg border border-white/14 bg-gradient-to-b from-[#1A1A23] to-[#0C0C11] px-2.5 py-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] transition",
                "hover:border-[#FF2A42]/50",
                compact && "px-2 py-1",
              )}
            >
              <span
                className={cn(
                  "h-1.5 w-1.5 shrink-0 rounded-full",
                  isFirst
                    ? "bg-[#FF2A42] shadow-[0_0_8px_#FF2A42]"
                    : isLast
                      ? "bg-emerald-400 shadow-[0_0_8px_#34D399]"
                      : "bg-[#C7CAD6]",
                )}
              />
              <span className="font-mono text-[10px] text-text-subtle">
                {String(idx + 1).padStart(2, "0")}
              </span>
              <span
                className={cn(
                  "font-medium text-foreground",
                  compact ? "text-[11px]" : "text-xs",
                )}
              >
                {stage}
              </span>
            </div>

            {!isLast ? (
              <svg
                aria-hidden="true"
                width={compact ? "18" : "24"}
                height="12"
                viewBox="0 0 24 12"
                fill="none"
                className="shrink-0"
              >
                <defs>
                  <linearGradient
                    id={`wf-conn-${idx}`}
                    x1="0"
                    y1="6"
                    x2="24"
                    y2="6"
                    gradientUnits="userSpaceOnUse"
                  >
                    <stop
                      offset="0%"
                      stopColor={isFirst ? "#FF2A42" : "#A1A7B5"}
                      stopOpacity="0.8"
                    />
                    <stop
                      offset="100%"
                      stopColor="#8B5CF6"
                      stopOpacity="0.65"
                    />
                  </linearGradient>
                </defs>
                <path
                  d="M0 6H19"
                  stroke={`url(#wf-conn-${idx})`}
                  strokeWidth="1.5"
                />
                <circle
                  cx="10"
                  cy="6"
                  r="2.2"
                  fill="#09090D"
                  stroke="#D1D5E0"
                  strokeWidth="1"
                />
                <path
                  d="M17 2.5L22 6L17 9.5"
                  stroke="#D1D5E0"
                  strokeWidth="1.3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            ) : null}
          </React.Fragment>
        );
      })}
    </div>
  );
}
