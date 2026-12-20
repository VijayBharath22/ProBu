import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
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
import {
  projectPath,
  workspaceModules,
  type WorkspaceModule,
} from "./workspace-model";
import type { ProjectWorkspaceData } from "./workspace-model";
import { deskBackground } from "@/lib/ink/textures";
import { ImmersiveNavigationContext } from "./immersive-nav";
import { WorkspaceAccount, WorkspaceSidebar } from "./workspace-sidebar";
import "./workspace.css";
import "./workspace-refinement.css";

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
  accountAction,
}: {
  data: ProjectWorkspaceData;
  accountAction?: ReactNode;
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
  const notebookTrigger = useRef<HTMLButtonElement>(null);
  const mobileTrigger = useRef<HTMLButtonElement>(null);
  const desktopSidebar = useRef<HTMLElement>(null);
  const overlay = useRef<HTMLElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  // Immersive modules (Canvas) give the page the whole viewport. The normal
  // navigation becomes a temporary overlay (desktop) or the drawer (mobile).
  const notebook = module?.slug === "overview";
  const immersive = module?.slug === "canvas" && !data.preview;
  // Chat on small screens gives the conversation the full height: the ProBu
  // bar is dropped and the chat header carries the workspace-navigation button.
  const compactMobile = mobile && module?.slug === "chat" && !data.preview;
  const [edgeOpen, setEdgeOpen] = useState(false);
  const [pinnedLocation, setPinnedLocation] = useState<string | null>(null);
  const pinned = immersive && pinnedLocation === key;
  const overlayOpen = immersive && !mobile && (edgeOpen || pinned);

  const openNavigation = useCallback(() => {
    opener.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    if (isMobileViewport()) setDrawerLocation(key);
    else setPinnedLocation(key);
  }, [key]);
  const immersiveNavigation = useMemo(
    () => ({
      available: immersive || compactMobile,
      open: openNavigation,
    }),
    [immersive, compactMobile, openNavigation],
  );

  useEffect(() => {
    if (!mobile) setDrawerLocation(null);
  }, [mobile]);

  useEffect(() => {
    // Leaving immersive mode or changing page always resets the overlay.
    setEdgeOpen(false);
  }, [immersive, key]);

  useEffect(() => {
    if (!immersive || mobile) return;
    // Reveal on the far-left edge for fine pointers only. Presses (drawing,
    // dragging, selecting) and touch input never trigger it.
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)");
    let pressed = false;
    let show: number | undefined;
    const down = () => (pressed = true);
    const up = () => (pressed = false);
    const move = (event: PointerEvent) => {
      if (!fine.matches || event.pointerType !== "mouse") return;
      const atEdge = event.clientX <= 4 && event.buttons === 0 && !pressed;
      if (atEdge && show === undefined) {
        show = window.setTimeout(() => {
          show = undefined;
          if (!pressed) setEdgeOpen(true);
        }, 140);
      } else if (!atEdge && show !== undefined) {
        window.clearTimeout(show);
        show = undefined;
      }
    };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    window.addEventListener("pointermove", move, { passive: true });
    return () => {
      window.clearTimeout(show);
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
      window.removeEventListener("pointermove", move);
    };
  }, [immersive, mobile]);

  useEffect(() => {
    if (!pinned) return;
    overlay.current?.querySelector<HTMLElement>("a, button")?.focus();
    const close = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setPinnedLocation(null);
      setEdgeOpen(false);
      opener.current?.focus();
    };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [pinned]);

  const hideTimer = useRef<number | undefined>(undefined);
  const hideOverlaySoon = () => {
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      const element = overlay.current;
      // Keep it while a menu is open or focus is inside (keyboard use).
      if (
        element?.matches(":focus-within") ||
        element?.querySelector('[aria-expanded="true"]')
      )
        return;
      setEdgeOpen(false);
    }, 260);
  };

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
      <ImmersiveNavigationContext.Provider value={immersiveNavigation}>
        <div
          className="workspace-shell looseleaf-refinement"
          data-rail={notebook || collapsed}
          data-notebook={notebook || undefined}
          data-immersive={immersive || undefined}
          data-compact={compactMobile || undefined}
          style={workspaceDesk}
        >
          <a href="#workspace-content" className="workspace-skip">
            Skip to content
          </a>
          <Dialog
            open={drawerOpen}
            onOpenChange={(open) => {
              if (open) {
                focusAfterClose.current = false;
                if (notebook) opener.current = notebookTrigger.current;
              }
              setDrawerLocation(open ? key : null);
            }}
          >
            {mobile && notebook && (
              <header className="workspace-notebook-header">
                <DialogTrigger asChild>
                  <button
                    ref={notebookTrigger}
                    type="button"
                    className="workspace-notebook-project"
                    aria-label={`Workspace navigation for ${project.name}`}
                  >
                    {project.name}
                  </button>
                </DialogTrigger>
                <WorkspaceAccount
                  data={data}
                  collapsed
                  accountAction={accountAction}
                />
              </header>
            )}
            {mobile && !notebook && !immersive && !compactMobile && (
              <header className="workspace-mobile-bar">
                <DialogTrigger asChild>
                  <Button
                    ref={mobileTrigger}
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Open workspace navigation"
                  >
                    <Icon name="menu" size={20} />
                  </Button>
                </DialogTrigger>
                <Link className="workspace-brand" to={projectPath(project)}>
                  <Icon name="book-open" size={22} />
                  <span>ProBu</span>
                </Link>
                {preview && (
                  <span className="workspace-caption workspace-preview">
                    Dev preview
                  </span>
                )}
              </header>
            )}
            <DialogContent
              className="workspace-drawer looseleaf-refinement"
              edge="cut"
              tilt={false}
              aria-describedby={undefined}
              onCloseAutoFocus={(event) => {
                if (
                  (immersive || notebook) &&
                  opener.current?.isConnected &&
                  !focusAfterClose.current
                ) {
                  event.preventDefault();
                  opener.current.focus();
                } else if (!mobile || focusAfterClose.current) {
                  event.preventDefault();
                  if (mobile) mainRef.current?.focus();
                  else desktopSidebar.current?.querySelector("button")?.focus();
                } else if (notebookTrigger.current || mobileTrigger.current) {
                  event.preventDefault();
                  (notebookTrigger.current ?? mobileTrigger.current)?.focus();
                }
              }}
            >
              <DialogTitle className="sr-only">
                Workspace navigation
              </DialogTitle>
              <WorkspaceSidebar
                data={data}
                module={module}
                accountAction={accountAction}
                onCurrentLink={() => {
                  focusAfterClose.current = true;
                  setDrawerLocation(null);
                }}
              />
            </DialogContent>
          </Dialog>

          {!mobile && immersive && (
            <>
              {pinned && (
                <div
                  className="workspace-overlay-scrim"
                  aria-hidden="true"
                  onPointerDown={() => setPinnedLocation(null)}
                />
              )}
              <Paper
                as="aside"
                className="workspace-sidebar workspace-sidebar-overlay"
                data-open={overlayOpen}
                edge="cut"
                tilt={false}
                shadow="none"
                aria-label="Workspace navigation"
                inert={!overlayOpen}
                ref={overlay}
                onPointerEnter={() => window.clearTimeout(hideTimer.current)}
                onPointerLeave={() => {
                  if (!pinned) hideOverlaySoon();
                }}
              >
                <WorkspaceSidebar
                  data={data}
                  module={module}
                  accountAction={accountAction}
                  onCurrentLink={() => {
                    setPinnedLocation(null);
                    setEdgeOpen(false);
                  }}
                />
              </Paper>
            </>
          )}

          {!mobile && !immersive && (
            <Paper
              as="aside"
              className="workspace-sidebar"
              edge="cut"
              tilt={false}
              shadow="none"
              id="desktop-workspace-sidebar"
              ref={desktopSidebar}
            >
              <WorkspaceSidebar
                data={data}
                module={module}
                accountAction={accountAction}
                collapsed={notebook || collapsed}
                onToggle={
                  notebook ? undefined : () => setCollapsed((value) => !value)
                }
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
          {mobile && notebook && (
            <nav
              className="workspace-notebook-navigation"
              aria-label="Workspace shortcuts"
            >
              {workspaceModules
                .filter(({ slug }) =>
                  ["overview", "chat", "tasks", "documents"].includes(slug),
                )
                .map((item) => (
                  <Link
                    key={item.slug}
                    to={projectPath(project, item.slug)}
                    aria-current={item.slug === "overview" ? "page" : undefined}
                  >
                    <Icon name={item.icon} size={18} />
                    {item.slug === "overview"
                      ? "Home"
                      : item.slug === "documents"
                        ? "Docs"
                        : item.label}
                  </Link>
                ))}
              <button
                type="button"
                ref={mobileTrigger}
                aria-haspopup="dialog"
                aria-expanded={drawerOpen}
                onClick={(event) => {
                  opener.current = event.currentTarget;
                  focusAfterClose.current = false;
                  setDrawerLocation(key);
                }}
              >
                <Icon name="ellipsis" size={18} /> More
              </button>
            </nav>
          )}
        </div>
      </ImmersiveNavigationContext.Provider>
    </TooltipProvider>
  );
}
