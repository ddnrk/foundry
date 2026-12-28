import React from "react";
import {
  Activity,
  Bot,
  Brain,
  Container,
  Cpu,
  Gauge,
  FolderGit2,
  FolderKanban,
  Home,
  Keyboard,
  KeyRound,
  LayoutDashboard,
  ListTodo,
  FlaskConical,
  PanelsTopLeft,
  Plus,
  Route,
  Settings,
  ShieldCheck,
  Sparkles,
  Workflow,
  Zap,
} from "lucide-react";
import { I18nKey } from "#/i18n/declaration";
import {
  automationListPath,
  getInterfaceCopy,
  hasAutomationInterface,
} from "#/manifests/automation-interface";
import { getLockedCloudHost } from "#/api/agent-server-config";
import type { BackendKind } from "#/api/backend-registry/types";
import { LOCKED_CLOUD_SETTINGS_NAV_PATH } from "#/constants/settings-nav";
import { isApplePlatform } from "#/utils/utils";
import {
  turnIntoProjectLabel,
  type TurnIntoProjectCommand,
} from "#/hooks/mutation/use-turn-into-project";

const ICON_SIZE = 18;

export const COMMAND_MENU_ROUTE = {
  foundryDashboard: "/",
  foundryProjects: "/projects",
  foundryNewProject: "/projects/new",
  foundryModels: "/models",
  foundryAgents: "/agents",
  foundryWorkflows: "/workflows",
  foundryPermissions: "/permissions",
  foundryActivity: "/activity",
  conversations: "/conversations",
  customize: "/customize",
  automations: automationListPath(),
  settings: "/settings",
  agentSettings: "/settings/agent",
  metaLlmSettings: "/settings/meta-llm",
  condenserSettings: "/settings/condenser",
  agentContextSettings: "/settings/agent-context",
  verificationSettings: "/settings/verification",
  conversationLimitsSettings: "/settings/conversation-limits",
  runtimeSettings: "/settings/runtime",
  appSettings: "/settings/app",
  experimentalSettings: "/settings/experimental",
} as const;

export type CommandMenuGroupId = "navigation" | "settings" | "actions";
export type CommandMenuItemId =
  | "foundry-dashboard"
  | "foundry-projects"
  | "foundry-new-project"
  | "foundry-models"
  | "foundry-agents"
  | "foundry-workflows"
  | "foundry-permissions"
  | "foundry-activity"
  | "new-chat"
  | "customize"
  | "automations"
  | "settings"
  | "agent-settings"
  | "provider-connections-settings"
  | "meta-llm-settings"
  | "condenser-settings"
  | "agent-context-settings"
  | "verification-settings"
  | "conversation-limits-settings"
  | "runtime-settings"
  | "app-settings"
  | "experimental-settings"
  | "toggle-sidebar"
  | "turn-into-project";

export interface CommandMenuItemDefinition {
  id: CommandMenuItemId;
  group: CommandMenuGroupId;
  /** Absent on an item whose copy a manifest owns, which sets the literal. */
  titleKey?: I18nKey;
  descriptionKey?: I18nKey;
  keywordsKey?: I18nKey;
  /** Literal copy, for an item a manifest owns. */
  title?: string;
  description?: string;
  keywords?: string;
  icon: React.ReactElement;
  to?: string;
  perform?: () => void;
}

/**
 * An item's copy: its literal when a manifest owns the item, its translation
 * otherwise.
 */
export function commandMenuItemCopy(
  literal: string | undefined,
  key: I18nKey | undefined,
  translate: (key: I18nKey) => string,
): string {
  if (literal !== undefined) return literal;
  return key === undefined ? "" : translate(key);
}

/**
 * The open-menu shortcut as the platform spells it: ⌘K on Apple platforms,
 * Ctrl+K elsewhere. The key handler accepts either modifier everywhere.
 */
export function getCommandMenuShortcutKey(): I18nKey {
  return isApplePlatform()
    ? I18nKey.COMMAND_MENU$SHORTCUT
    : I18nKey.COMMAND_MENU$SHORTCUT_CTRL;
}

export const COMMAND_MENU_GROUP_LABELS: Record<CommandMenuGroupId, I18nKey> = {
  navigation: I18nKey.COMMAND_MENU$GROUP_NAVIGATION,
  settings: I18nKey.COMMAND_MENU$GROUP_SETTINGS,
  actions: I18nKey.COMMAND_MENU$GROUP_ACTIONS,
};

export const COMMAND_MENU_GROUP_ORDER: CommandMenuGroupId[] = [
  "navigation",
  "settings",
  "actions",
];

export const createCommandMenuItems = ({
  toggleSidebar,
  backendKind,
  includeDesktopSidebarToggle,
  turnIntoProject,
  agentProfilesAvailable,
  providerConnectionsAvailable = true,
}: {
  toggleSidebar: () => void;
  backendKind: BackendKind;
  includeDesktopSidebarToggle: boolean;
  agentProfilesAvailable: boolean;
  providerConnectionsAvailable?: boolean;
  /** The open conversation's Turn into project command, while Projects is on. */
  turnIntoProject?: TurnIntoProjectCommand;
}): CommandMenuItemDefinition[] => {
  const desktopSidebarToggleItem: CommandMenuItemDefinition = {
    id: "toggle-sidebar",
    group: "actions",
    titleKey: I18nKey.COMMAND_MENU$TOGGLE_SIDEBAR_TITLE,
    descriptionKey: I18nKey.COMMAND_MENU$TOGGLE_SIDEBAR_DESCRIPTION,
    keywordsKey: I18nKey.COMMAND_MENU$TOGGLE_SIDEBAR_KEYWORDS,
    icon: <Keyboard size={ICON_SIZE} />,
    perform: toggleSidebar,
  };

  const items: CommandMenuItemDefinition[] = [
    {
      id: "foundry-dashboard",
      group: "navigation",
      title: "Dashboard",
      description: "FOUNDRY overview, readiness telemetry, and active projects",
      keywords: "dashboard overview home foundry telemetry",
      icon: <LayoutDashboard size={ICON_SIZE} />,
      to: COMMAND_MENU_ROUTE.foundryDashboard,
    },
    {
      id: "foundry-projects",
      group: "navigation",
      title: "Projects",
      description: "Browse, filter, and inspect local FOUNDRY projects",
      keywords: "projects directory workspace builds",
      icon: <FolderGit2 size={ICON_SIZE} />,
      to: COMMAND_MENU_ROUTE.foundryProjects,
    },
    {
      id: "foundry-new-project",
      group: "navigation",
      title: "New Project",
      description: "Open Launch Studio to specify and run a new build",
      keywords: "new project create wizard launch studio",
      icon: <Plus size={ICON_SIZE} />,
      to: COMMAND_MENU_ROUTE.foundryNewProject,
    },
    {
      id: "foundry-models",
      group: "navigation",
      title: "AI Models",
      description:
        "Configure and verify OpenAI, Gemini, Anthropic, and custom providers",
      keywords: "ai models providers api key verify openai gemini anthropic",
      icon: <Cpu size={ICON_SIZE} />,
      to: COMMAND_MENU_ROUTE.foundryModels,
    },
    {
      id: "foundry-agents",
      group: "navigation",
      title: "Agents",
      description: "Inspect OpenHands Native Agent and ACP adapter readiness",
      keywords: "agents coding agent openhands acp claude gemini codex",
      icon: <Bot size={ICON_SIZE} />,
      to: COMMAND_MENU_ROUTE.foundryAgents,
    },
    {
      id: "foundry-workflows",
      group: "navigation",
      title: "Workflows",
      description:
        "Run built-in playbooks and manage reusable workflow definitions",
      keywords: "workflows playbooks automation templates",
      icon: <Workflow size={ICON_SIZE} />,
      to: COMMAND_MENU_ROUTE.foundryWorkflows,
    },
    {
      id: "foundry-permissions",
      group: "navigation",
      title: "Permissions",
      description:
        "Review approvals, 9-category matrices, and safety guardrails",
      keywords: "permissions approvals safety guardrails policy",
      icon: <ShieldCheck size={ICON_SIZE} />,
      to: COMMAND_MENU_ROUTE.foundryPermissions,
    },
    {
      id: "foundry-activity",
      group: "navigation",
      title: "Activity",
      description:
        "Inspect chronological orchestration and verification events",
      keywords: "activity audit timeline events logs",
      icon: <Activity size={ICON_SIZE} />,
      to: COMMAND_MENU_ROUTE.foundryActivity,
    },
    {
      id: "new-chat",
      group: "navigation",
      titleKey: I18nKey.COMMAND_MENU$NEW_CHAT_TITLE,
      descriptionKey: I18nKey.COMMAND_MENU$NEW_CHAT_DESCRIPTION,
      keywordsKey: I18nKey.COMMAND_MENU$NEW_CHAT_KEYWORDS,
      icon: <Home size={ICON_SIZE} />,
      to: COMMAND_MENU_ROUTE.conversations,
    },
    {
      id: "customize",
      group: "navigation",
      titleKey: I18nKey.COMMAND_MENU$CUSTOMIZE_TITLE,
      descriptionKey: I18nKey.COMMAND_MENU$CUSTOMIZE_DESCRIPTION,
      keywordsKey: I18nKey.COMMAND_MENU$CUSTOMIZE_KEYWORDS,
      icon: <Sparkles size={ICON_SIZE} />,
      to: COMMAND_MENU_ROUTE.customize,
    },
    // The automation interface owns this entry's copy, so an absent manifest
    // leaves the command menu without it rather than with host copy.
    ...(hasAutomationInterface()
      ? [
          {
            id: "automations" as const,
            group: "navigation" as const,
            title: getInterfaceCopy().commandMenuTitle,
            description: getInterfaceCopy().commandMenuDescription,
            keywords: getInterfaceCopy().commandMenuKeywords,
            icon: <Zap size={ICON_SIZE} />,
            to: COMMAND_MENU_ROUTE.automations,
          },
        ]
      : []),
    {
      id: "settings",
      group: "settings",
      titleKey: I18nKey.COMMAND_MENU$SETTINGS_TITLE,
      descriptionKey: I18nKey.COMMAND_MENU$SETTINGS_DESCRIPTION,
      keywordsKey: I18nKey.COMMAND_MENU$SETTINGS_KEYWORDS,
      icon: <Settings size={ICON_SIZE} />,
      to: COMMAND_MENU_ROUTE.settings,
    },
    {
      id: "agent-settings",
      group: "settings",
      titleKey: I18nKey.COMMAND_MENU$AGENT_SETTINGS_TITLE,
      descriptionKey: I18nKey.COMMAND_MENU$AGENT_SETTINGS_DESCRIPTION,
      keywordsKey: I18nKey.COMMAND_MENU$AGENT_SETTINGS_KEYWORDS,
      icon: <Bot size={ICON_SIZE} />,
      to: COMMAND_MENU_ROUTE.agentSettings,
    },
    // Provider connections are listed and edited on the Agent page, below
    // the agent profile list, so this entry lands where they are managed.
    {
      id: "provider-connections-settings",
      group: "settings",
      titleKey: I18nKey.COMMAND_MENU$PROVIDER_CONNECTIONS_SETTINGS_TITLE,
      descriptionKey:
        I18nKey.COMMAND_MENU$PROVIDER_CONNECTIONS_SETTINGS_DESCRIPTION,
      keywordsKey: I18nKey.COMMAND_MENU$PROVIDER_CONNECTIONS_SETTINGS_KEYWORDS,
      icon: <KeyRound size={ICON_SIZE} />,
      to: COMMAND_MENU_ROUTE.agentSettings,
    },
    {
      id: "meta-llm-settings",
      group: "settings",
      titleKey: I18nKey.SETTINGS$NAV_META_LLM,
      descriptionKey: I18nKey.SETTINGS$PAGE_META_LLM_SUBLINE,
      keywordsKey: I18nKey.COMMAND_MENU$META_LLM_SETTINGS_KEYWORDS,
      icon: <Route size={ICON_SIZE} />,
      to: COMMAND_MENU_ROUTE.metaLlmSettings,
    },
    {
      id: "condenser-settings",
      group: "settings",
      titleKey: I18nKey.COMMAND_MENU$CONDENSER_SETTINGS_TITLE,
      descriptionKey: I18nKey.COMMAND_MENU$CONDENSER_SETTINGS_DESCRIPTION,
      keywordsKey: I18nKey.COMMAND_MENU$CONDENSER_SETTINGS_KEYWORDS,
      icon: <ListTodo size={ICON_SIZE} />,
      to: COMMAND_MENU_ROUTE.condenserSettings,
    },
    {
      id: "agent-context-settings",
      group: "settings",
      titleKey: I18nKey.SETTINGS$NAV_AGENT_CONTEXT,
      descriptionKey: I18nKey.SETTINGS$PAGE_AGENT_CONTEXT_SUBLINE,
      keywordsKey: I18nKey.COMMAND_MENU$AGENT_CONTEXT_SETTINGS_KEYWORDS,
      icon: <Brain size={ICON_SIZE} />,
      to: COMMAND_MENU_ROUTE.agentContextSettings,
    },
    {
      id: "verification-settings",
      group: "settings",
      titleKey: I18nKey.COMMAND_MENU$VERIFICATION_SETTINGS_TITLE,
      descriptionKey: I18nKey.COMMAND_MENU$VERIFICATION_SETTINGS_DESCRIPTION,
      keywordsKey: I18nKey.COMMAND_MENU$VERIFICATION_SETTINGS_KEYWORDS,
      icon: <ShieldCheck size={ICON_SIZE} />,
      to: COMMAND_MENU_ROUTE.verificationSettings,
    },
    {
      id: "conversation-limits-settings",
      group: "settings",
      titleKey: I18nKey.SETTINGS$NAV_CONVERSATION_LIMITS,
      descriptionKey: I18nKey.SETTINGS$PAGE_CONVERSATION_LIMITS_SUBLINE,
      keywordsKey: I18nKey.COMMAND_MENU$CONVERSATION_LIMITS_SETTINGS_KEYWORDS,
      icon: <Gauge size={ICON_SIZE} />,
      to: COMMAND_MENU_ROUTE.conversationLimitsSettings,
    },
    {
      id: "runtime-settings",
      group: "settings",
      titleKey: I18nKey.SETTINGS$NAV_RUNTIME,
      descriptionKey: I18nKey.SETTINGS$PAGE_RUNTIME_SUBLINE,
      keywordsKey: I18nKey.COMMAND_MENU$RUNTIME_SETTINGS_KEYWORDS,
      icon: <Container size={ICON_SIZE} />,
      to: COMMAND_MENU_ROUTE.runtimeSettings,
    },
    {
      id: "app-settings",
      group: "settings",
      titleKey: I18nKey.COMMAND_MENU$APP_SETTINGS_TITLE,
      descriptionKey: I18nKey.COMMAND_MENU$APP_SETTINGS_DESCRIPTION,
      keywordsKey: I18nKey.COMMAND_MENU$APP_SETTINGS_KEYWORDS,
      icon: <PanelsTopLeft size={ICON_SIZE} />,
      to: COMMAND_MENU_ROUTE.appSettings,
    },
    {
      id: "experimental-settings",
      group: "settings",
      titleKey: I18nKey.SETTINGS$NAV_EXPERIMENTAL,
      descriptionKey: I18nKey.SETTINGS$PAGE_EXPERIMENTAL_SUBLINE,
      keywordsKey: I18nKey.COMMAND_MENU$EXPERIMENTAL_SETTINGS_KEYWORDS,
      icon: <FlaskConical size={ICON_SIZE} />,
      to: COMMAND_MENU_ROUTE.experimentalSettings,
    },
    ...(includeDesktopSidebarToggle ? [desktopSidebarToggleItem] : []),
    ...(turnIntoProject
      ? [
          {
            id: "turn-into-project",
            group: "actions",
            titleKey: turnIntoProjectLabel(turnIntoProject.action),
            descriptionKey:
              turnIntoProject.action === "open"
                ? I18nKey.COMMAND_MENU$OPEN_ITS_PROJECT_DESCRIPTION
                : I18nKey.COMMAND_MENU$TURN_INTO_PROJECT_DESCRIPTION,
            keywordsKey: I18nKey.COMMAND_MENU$TURN_INTO_PROJECT_KEYWORDS,
            icon: <FolderKanban size={ICON_SIZE} />,
            perform: turnIntoProject.run,
          } satisfies CommandMenuItemDefinition,
        ]
      : []),
  ];

  // Locked-to-Cloud (SaaS / self-hosted OHE) lists only the Application page;
  // the OHE settings shell owns the rest (OHE-3168).
  const isLockedToCloud = getLockedCloudHost() !== null;
  // Locally each agent profile has its own condenser.
  const isCloud = backendKind === "cloud";

  return items.filter(
    (item) =>
      (isCloud ||
        (item.to !== COMMAND_MENU_ROUTE.condenserSettings &&
          item.to !== COMMAND_MENU_ROUTE.metaLlmSettings)) &&
      (agentProfilesAvailable ||
        item.to !== COMMAND_MENU_ROUTE.agentSettings) &&
      (providerConnectionsAvailable ||
        item.id !== "provider-connections-settings") &&
      // Experimental features live on a local agent server.
      (!isCloud || item.to !== COMMAND_MENU_ROUTE.experimentalSettings) &&
      (!isLockedToCloud ||
        item.group !== "settings" ||
        item.to === COMMAND_MENU_ROUTE.settings ||
        item.to === LOCKED_CLOUD_SETTINGS_NAV_PATH),
  );
};
