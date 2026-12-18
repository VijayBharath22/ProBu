import { accountSettingsPath } from "@probu/contracts";
import { Link, NavLink } from "react-router";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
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
  onToggle?: () => void;
  onCurrentLink?: () => void;
};

export function WorkspaceSidebar({
  data,
  module,
  collapsed = false,
  onToggle,
  onCurrentLink,
}: SidebarProps) {
  const { project, projects, profile } = data;
  const profileLink = (
    <NavLink
      to={data.preview ? projectPath(project, "account") : accountSettingsPath}
      className="workspace-profile workspace-row"
      aria-label={`Account for ${profile.name}`}
    >
      <Avatar size="sm">
        <AvatarFallback tone="teal">{profile.initials}</AvatarFallback>
      </Avatar>
      <span className="workspace-sidebar-text">
        <strong>{profile.name}</strong>
        <small>Project member</small>
      </span>
    </NavLink>
  );

  return (
    <div className="workspace-sidebar-inner" data-collapsed={collapsed}>
      <div className="workspace-project">
        <div className="workspace-sidebar-heading">
          <span className="workspace-caption workspace-sidebar-text">
            Project
          </span>
          {onToggle && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-xs"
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
          )}
        </div>
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              className="workspace-row workspace-project-trigger"
              aria-label={`Switch project, current project ${project.name}`}
              title={collapsed ? project.name : undefined}
            >
              <Icon
                name={project.appearance?.icon ?? "square"}
                data-project-color={project.appearance?.color}
                size={18}
              />
              <span className="workspace-sidebar-text">{project.name}</span>
              <Icon
                name="chevrons-up-down"
                size={14}
                className="workspace-sidebar-text"
              />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            side={collapsed ? "right" : "bottom"}
            tilt={false}
            className="min-w-48"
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
                    name={option.appearance?.icon ?? "square"}
                    data-project-color={option.appearance?.color}
                  />
                  <span className="min-w-0 flex-1 truncate">{option.name}</span>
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
          {workspaceModules.map((item) => {
            const link = (
              <NavLink
                to={projectPath(project, item.slug)}
                className="workspace-row"
                aria-label={item.label}
                onClick={item.slug === module?.slug ? onCurrentLink : undefined}
              >
                <Icon name={item.icon} size={18} />
                <span className="workspace-sidebar-text">{item.label}</span>
              </NavLink>
            );

            return (
              <li key={item.slug}>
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
        {collapsed ? (
          <Tooltip>
            <TooltipTrigger asChild>{profileLink}</TooltipTrigger>
            <TooltipContent side="right">
              {profile.name} · Account
            </TooltipContent>
          </Tooltip>
        ) : (
          profileLink
        )}
      </div>
    </div>
  );
}
