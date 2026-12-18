import {
  type ReactNode,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  Link,
  matchPath,
  Outlet,
  useLocation,
  useMatches,
  useNavigation,
} from "react-router";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Icon } from "@/components/ui/icon";
import { Paper } from "@/components/ui/paper";
import { TooltipProvider } from "@/components/ui/tooltip";
import { projectPath, type WorkspaceModule } from "./workspace-model";
import type { ProjectWorkspaceData } from "./workspace-model";
import { deskBackground } from "@/lib/ink/textures";
import { WorkspaceSidebar } from "./workspace-sidebar";
import "./workspace.css";

const mobileQuery = "(width < 48rem)";

function subscribeToViewport(onChange: () => void) {
  const query = window.matchMedia(mobileQuery);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function isMobileViewport() {
  return window.matchMedia(mobileQuery).matches;
}

const workspaceDesk = deskBackground({ seed: "workspace" });

export function WorkspaceLayout({
  data,
  previewLoading,
  headerAction,
}: {
  data: ProjectWorkspaceData;
  headerAction?: ReactNode;
  previewLoading?: { chat: ReactNode; tasks: ReactNode };
}) {
  const { project } = data;
  const preview = import.meta.env.DEV && data.preview;
  const { pathname, key } = useLocation();
  const matches = useMatches();
  const navigation = useNavigation();
  const pendingPath = navigation.location?.pathname;
  const loadingChat =
    preview &&
    pendingPath &&
    matchPath("/dev/workspace/projects/:projectSlug/chat/*", pendingPath) &&
    !matchPath(
      "/dev/workspace/projects/" + encodeURIComponent(project.slug) + "/chat/*",
      pathname,
    );
  const loadingTasks =
    preview &&
    pendingPath &&
    pendingPath !== pathname &&
    matchPath(
      "/dev/workspace/projects/:projectSlug/tasks/:taskId?",
      pendingPath,
    ) &&
    !matchPath(
      "/dev/workspace/projects/" +
        encodeURIComponent(project.slug) +
        "/tasks/:taskId?",
      pathname,
    );
  const module = (
    matches.at(-1)?.handle as { workspaceModule?: WorkspaceModule } | undefined
  )?.workspaceModule;
  const mobile = useSyncExternalStore(subscribeToViewport, isMobileViewport);
  const [collapsed, setCollapsed] = useState(false);
  const [drawerLocation, setDrawerLocation] = useState<string | null>(null);
  const drawerOpen = mobile && drawerLocation === key;
  const mainRef = useRef<HTMLElement>(null);
  const previousPath = useRef(pathname);
  const focusAfterClose = useRef(false);
  const mobileTrigger = useRef<HTMLButtonElement>(null);
  const desktopSidebar = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!mobile) setDrawerLocation(null);
  }, [mobile]);

  useEffect(() => {
    if (drawerLocation !== null && drawerLocation !== key) {
      focusAfterClose.current = true;
      setDrawerLocation(null);
    }
  }, [drawerLocation, key]);

  useEffect(() => {
    document.title = module
      ? `${module.label} · ${project.name} · ProBu`
      : `${project.name} · ProBu`;

    if (previousPath.current !== pathname) {
      previousPath.current = pathname;
      mainRef.current?.focus();
    }
  }, [module, pathname, project.name]);

  return (
    <TooltipProvider delayDuration={250}>
      <div
        className="workspace-shell"
        data-rail={collapsed}
        style={workspaceDesk}
      >
        <a href="#workspace-content" className="workspace-skip">
          Skip to content
        </a>
        <Dialog
          open={drawerOpen}
          onOpenChange={(open) => {
            if (open) focusAfterClose.current = false;
            setDrawerLocation(open ? key : null);
          }}
        >
          <Paper
            as="header"
            edge="cut"
            tilt={false}
            className="workspace-header"
          >
            {mobile && (
              <DialogTrigger asChild>
                <Button
                  ref={mobileTrigger}
                  variant="ghost"
                  size="icon-lg"
                  aria-label="Open workspace navigation"
                >
                  <Icon name="menu" size={22} />
                </Button>
              </DialogTrigger>
            )}
            <Link className="workspace-brand" to={projectPath(project)}>
              <Icon name="book-open" size={22} />
              <span>ProBu</span>
            </Link>
            {mobile || !preview ? (
              <span className="workspace-header-project" title={project.name}>
                {project.name}
              </span>
            ) : (
              <div
                className="workspace-search"
                aria-disabled="true"
                role="search"
                aria-label="Search unavailable"
                title="Search is unavailable"
              >
                <Icon name="search" size={17} />
                <span>Search projects, tasks, people…</span>
              </div>
            )}
            <div className="workspace-header-end">
              {headerAction}
              {preview && (
                <span className="workspace-caption workspace-preview">
                  Dev preview
                </span>
              )}
              {!mobile && preview && (
                <>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Notifications unavailable"
                    disabled
                  >
                    <Icon name="bell" size={18} />
                  </Button>
                  <Button size="sm" disabled>
                    <Icon name="plus" size={16} />
                    Quick add
                  </Button>
                </>
              )}
            </div>
          </Paper>
          <DialogContent
            className="workspace-drawer"
            edge="cut"
            tilt={false}
            aria-describedby={undefined}
            onCloseAutoFocus={(event) => {
              if (!mobile || focusAfterClose.current) {
                event.preventDefault();
                if (mobile) mainRef.current?.focus();
                else desktopSidebar.current?.querySelector("button")?.focus();
              } else if (mobileTrigger.current) {
                event.preventDefault();
                mobileTrigger.current.focus();
              }
            }}
          >
            <DialogTitle className="sr-only">Workspace navigation</DialogTitle>
            <WorkspaceSidebar
              data={data}
              module={module}
              onCurrentLink={() => {
                focusAfterClose.current = true;
                setDrawerLocation(null);
              }}
            />
          </DialogContent>
        </Dialog>

        {!mobile && (
          <Paper
            as="aside"
            className="workspace-sidebar"
            edge="cut"
            tilt={false}
            tape="top"
            id="desktop-workspace-sidebar"
            ref={desktopSidebar}
          >
            <WorkspaceSidebar
              data={data}
              module={module}
              collapsed={collapsed}
              onToggle={() => setCollapsed((value) => !value)}
            />
          </Paper>
        )}

        <main
          id="workspace-content"
          className="workspace-content"
          tabIndex={-1}
          aria-busy={navigation.state === "loading" || undefined}
          ref={mainRef}
        >
          {loadingChat ? (
            previewLoading?.chat
          ) : loadingTasks ? (
            previewLoading?.tasks
          ) : (
            <Outlet context={{ ...data, navigationCollapsed: collapsed }} />
          )}
        </main>
      </div>
    </TooltipProvider>
  );
}
