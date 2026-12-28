import { NavigationLink } from "#/components/shared/navigation-link";
import { cn } from "#/utils/utils";

export interface FoundryLogoButtonProps {
  collapsed?: boolean;
  className?: string;
}

export function FoundryLogoButton({
  collapsed = false,
  className,
}: FoundryLogoButtonProps) {
  return (
    <NavigationLink
      to="/"
      aria-label="FOUNDRY Home"
      data-testid="foundry-logo-link"
      className={cn(
        "group inline-flex items-center gap-2.5 rounded-md text-contrast focus:outline-none focus-visible:ring-2 focus-visible:ring-focus",
        className,
      )}
    >
      <svg
        width="28"
        height="28"
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0 transition-transform duration-300 group-hover:scale-105"
        aria-hidden="true"
      >
        <defs>
          <linearGradient
            id="foundry-logo-chrome"
            x1="2"
            y1="2"
            x2="34"
            y2="34"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="38%" stopColor="#9DA3B0" />
            <stop offset="68%" stopColor="#262933" />
            <stop offset="100%" stopColor="#E6E9F0" />
          </linearGradient>
          <linearGradient
            id="foundry-logo-red"
            x1="4"
            y1="30"
            x2="32"
            y2="6"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#FF2A42" />
            <stop offset="55%" stopColor="#FF6B7B" />
            <stop offset="100%" stopColor="#8B5CF6" />
          </linearGradient>
        </defs>
        <rect
          x="2"
          y="2"
          width="32"
          height="32"
          rx="8"
          fill="#07070A"
          stroke="url(#foundry-logo-chrome)"
          strokeWidth="1.5"
        />
        <rect
          x="2.75"
          y="2.75"
          width="30.5"
          height="30.5"
          rx="7.25"
          stroke="url(#foundry-logo-red)"
          strokeOpacity="0.45"
          strokeWidth="0.75"
        />
        {/* Interlocking forged chrome link forming stylized F */}
        <path
          d="M10.5 11H25.5L23.2 15.2H15V17.6H21.2L19.1 21.4H15V25.5H10.5V11Z"
          fill="url(#foundry-logo-chrome)"
        />
        <circle cx="24.2" cy="23.2" r="2.6" fill="#FF2A42" />
        <circle cx="23.4" cy="22.4" r="0.8" fill="#FFD1D6" />
      </svg>
      {!collapsed ? (
        <span className="flex flex-col leading-none">
          <span className="foundry-chrome-text font-['Syne',sans-serif] text-[15px] font-extrabold tracking-[0.16em]">
            FOUNDRY
          </span>
          <span className="mt-0.5 font-['IBM_Plex_Mono',monospace] text-[9px] uppercase tracking-[0.2em] text-muted">
            <span className="text-[#FF2A42]">{"//"}</span> ORCHESTRATOR
          </span>
        </span>
      ) : null}
    </NavigationLink>
  );
}
