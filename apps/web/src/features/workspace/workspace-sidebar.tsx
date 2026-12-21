import { UnreadBadge, useUnread } from "../notifications/account-realtime";
import { accountSettingsPath } from "@probu/contracts";
import type { ReactNode } from "react";
import { Link, NavLink } from "react-router";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Icon } from "@/components/ui/icon";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  projectPath,
  workspaceModules,
  type WorkspaceModule,
  type ProjectWorkspaceData,
} from "./workspace-model";

type SidebarProps = {
  data: ProjectWorkspaceData;
  module?: WorkspaceModule;
  collapsed?: boolean;
  accountAction?: ReactNode;
  onToggle?: () => void;
  onCurrentLink?: () => void;
};

export function WorkspaceSidebar({
  data,
  module,
  collapsed = false,
  accountAction,
  onToggle,
  onCurrentLink,
}: SidebarProps) {
  const { project, projects, profile } = data;
  const unread = useUnread(project.slug);
  const accountPath = data.preview
    ? projectPath(project, "account")
    : accountSettingsPath;
  const identity = (
    <>
      <Avatar size="sm">
        <AvatarFallback tone="teal">{profile.initials}</AvatarFallback>
      </Avatar>
      <span className="workspace-sidebar-text">
        <strong>{profile.name}</strong>
      </span>
    </>
  );
  const toggle = onToggle && (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-xs"
          className="workspace-rail-toggle"
          onClick={onToggle}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!collapsed}
          aria-controls="desktop-workspace-sidebar"
        >
          <Icon
            name={collapsed ? "panel-left-open" : "panel-left-close"}
            size={16}
          />
        </Button>
      </TooltipTrigger>
      <TooltipContent side={collapsed ? "right" : "bottom"}>
        {collapsed ? "Expand sidebar" : "Collapse sidebar"}
      </TooltipContent>
    </Tooltip>
  );
  return (
    <div className="workspace-sidebar-inner" data-collapsed={collapsed}>
      <div className="workspace-spine">
        <Link
          to={projectPath(project)}
          className="workspace-brand"
          aria-label="ProBu overview"
          onClick={module?.slug === "overview" ? onCurrentLink : undefined}
        >
          <Icon name="book-open" size={24} />
          <span className="workspace-sidebar-text">ProBu</span>
        </Link>
        {toggle}
      </div>
      <div className="workspace-project">
        <div className="workspace-sidebar-heading">
          <span className="workspace-caption workspace-sidebar-text">
            Project
          </span>
        </div>
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              className="workspace-row workspace-project-trigger"
              aria-label={
                `Switch project, current project ${project.name}` +
                (unread.other
                  ? `, ${unread.other} unread in other projects`
                  : "")
              }
              title={collapsed ? project.name : undefined}
            >
              <Icon
                name={project.appearance?.icon ?? "folder"}
                data-project-color={project.appearance?.color}
                size={18}
              />
              <span className="workspace-sidebar-text">{project.name}</span>
              <UnreadBadge count={unread.other} other />
              <Icon
                name="chevron-down"
                size={14}
                className="workspace-sidebar-text"
              />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            side={collapsed ? "right" : "bottom"}
            tilt={false}
            className="looseleaf-refinement looseleaf-menu"
            edge="cut"
          >
            {projects.map((option) => (
              <DropdownMenuItem key={option.slug} asChild>
                <Link
                  to={projectPath(option, module?.slug)}
                  aria-current={
                    option.slug === project.slug ? "true" : undefined
                  }
                  onClick={
                    option.slug === project.slug && module
                      ? onCurrentLink
                      : undefined
                  }
                >
                  <Icon
                    name={option.appearance?.icon ?? "folder"}
                    data-project-color={option.appearance?.color}
                  />
                  <span className="min-w-0 flex-1 truncate">{option.name}</span>
                  <UnreadBadge count={unread.counts.get(option.slug) ?? 0} />
                  {Boolean(unread.counts.get(option.slug)) && (
                    <span className="sr-only">
                      {unread.counts.get(option.slug)} unread
                    </span>
                  )}
                  {option.slug === project.slug && <Icon name="check" />}
                </Link>
              </DropdownMenuItem>
            ))}
            {!data.preview && (
              <DropdownMenuItem asChild>
                <Link to="/onboarding/manage">
                  <Icon name="plus" />
                  Create or join a project
                </Link>
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <nav aria-label="Workspace" className="workspace-nav">
        <p className="workspace-caption workspace-sidebar-text">Workspace</p>
        <ul>
          {workspaceModules
            .filter(
              ({ slug }) => slug !== "intelligence" && slug !== "resources",
            )
            .map((item) => {
              const link = (
                <NavLink
                  to={projectPath(project, item.slug)}
                  className="workspace-row"
                  aria-label={
                    item.label +
                    (item.slug === "chat" && unread.active
                      ? `, ${unread.active} unread in this project`
                      : "")
                  }
                  onClick={
                    item.slug === module?.slug ? onCurrentLink : undefined
                  }
                >
                  <Icon name={item.icon} size={18} />
                  <span className="workspace-sidebar-text">{item.label}</span>
                  {item.slug === "chat" && (
                    <UnreadBadge count={unread.active} />
                  )}
                </NavLink>
              );

              return (
                <li
                  key={item.slug}
                  data-section-start={item.slug === "vault" ? "" : undefined}
                >
                  {collapsed ? (
                    <Tooltip>
                      <TooltipTrigger asChild>{link}</TooltipTrigger>
                      <TooltipContent side="right">{item.label}</TooltipContent>
                    </Tooltip>
                  ) : (
                    link
                  )}
                </li>
              );
            })}
        </ul>
      </nav>

      <div className="workspace-sidebar-foot">
        {data.preview && !collapsed && (
          <p className="workspace-caption workspace-sidebar-text workspace-preview-label">
            Dev preview
          </p>
        )}
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              className="workspace-profile workspace-row"
              aria-label={`Account for ${profile.name}`}
            >
              {identity}
              <Icon
                name="chevrons-up-down"
                size={14}
                className="workspace-sidebar-text"
              />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            side={collapsed ? "right" : "top"}
            align="start"
            edge="cut"
            tilt={false}
            className="looseleaf-refinement looseleaf-menu"
          >
            <DropdownMenuItem asChild>
              <Link to={accountPath}>
                <Icon name="settings" />
                Account settings
              </Link>
            </DropdownMenuItem>
            {accountAction && (
              <>
                <DropdownMenuSeparator />
                {accountAction}
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}
