import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { Paper } from "@/components/ui/paper";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { deskBackground } from "@/lib/ink/textures";
import "../workspace/workspace-refinement.css";
import "./refinement-gallery.css";

const desk = deskBackground({ seed: "workspace" });

const tasks = [
  { id: "HS-24", title: "Review telemetry on mobile", status: "In progress" },
  { id: "HS-23", title: "Test the reconnect path", status: "To do" },
  { id: "HS-21", title: "Record the first sensor run", status: "Done" },
] as const;

type Task = (typeof tasks)[number];

export default function RefinementGallery() {
  const [tab, setTab] = useState("all");
  const [search, setSearch] = useState("");
  const [reverse, setReverse] = useState(false);
  const [state, setState] = useState<"ready" | "loading" | "error">("ready");
  const [removed, setRemoved] = useState(false);
  const timer = useRef<number>(undefined);
  const items = tasks.filter(
    ({ id, title, status }) =>
      (tab === "all" || status === "Done") &&
      (!removed || id !== "HS-21") &&
      `${id} ${title}`.toLowerCase().includes(search.trim().toLowerCase()),
  );
  if (reverse) items.reverse();

  useEffect(() => () => window.clearTimeout(timer.current), []);

  function retry() {
    setState("loading");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState("ready"), 650);
  }

  function taskList(rows: Task[]) {
    return rows.length ? (
      <ul className="refinement-task-list">
        {rows.map(({ id, title, status }) => (
          <li key={id}>
            <code>{id}</code>
            <span>{title}</span>
            <Badge
              tone={
                status === "Done"
                  ? "mint"
                  : status === "In progress"
                    ? "yellow"
                    : "neutral"
              }
            >
              {status}
            </Badge>
          </li>
        ))}
      </ul>
    ) : (
      <p className="refinement-feedback" role="status">
        No tasks match this view.
      </p>
    );
  }

  return (
    <div className="looseleaf-refinement refinement-gallery" style={desk}>
      <header className="refinement-bar">
        <Link to="/dev/design-system" className="workspace-brand">
          <Icon name="book-open" size={22} /> ProBu
        </Link>
        <nav aria-label="Development previews">
          <Link to="/dev/design-system">Gallery</Link>
          <Link to="/dev/workspace">
            Workspace <Icon name="arrow-right" size={14} />
          </Link>
        </nav>
      </header>
      <Paper
        as="main"
        edge="cut"
        tilt={false}
        shadow="none"
        className="refinement-sheet"
      >
        <header className="refinement-intro">
          <p className="refinement-caption">
            Design review · Development preview
          </p>
          <h1>Looseleaf refinements</h1>
          <p>
            Type, controls and reading rhythm for ProBu’s project workspace.
          </p>
        </header>
        <div className="refinement-examples">
          <section
            aria-labelledby="refinement-reading"
            className="refinement-reading"
          >
            <p className="refinement-caption">Project note</p>
            <h2 id="refinement-reading">Telemetry handoff</h2>
            <p className="refinement-byline">
              Maya Raman <span aria-hidden="true">·</span> Dec 20
            </p>
            <p>
              The first sensor run is ready to review. Check the mobile timeline
              and verify that readings stay in order when the connection drops.
            </p>
            <h3>Before the next run</h3>
            <ul>
              <li>Compare the live readout with the recorded sample.</li>
              <li>Confirm the last reading is restored after reconnecting.</li>
            </ul>
            <p className="refinement-agent">
              <Icon name="sparkles" size={16} />
              <span>
                <strong>Orbit</strong>{" "}
                <Badge tone="lilac">Connected agent</Badge>
                <br />
                Posted a test result on HS-23.
              </span>
            </p>
          </section>
          <section
            aria-labelledby="refinement-tasks"
            className="refinement-tasks"
          >
            <div className="refinement-section-heading">
              <h2 id="refinement-tasks">Task list</h2>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm">
                    Sort <Icon name="chevron-down" size={14} />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  edge="cut"
                  tilt={false}
                  align="end"
                  className="looseleaf-refinement looseleaf-menu"
                >
                  <DropdownMenuItem onSelect={() => setReverse(false)}>
                    Newest first
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setReverse(true)}>
                    Oldest first
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            <Input
              aria-label="Find a task"
              placeholder="Find a task…"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="refinement-search"
            />
            <Tabs value={tab} onValueChange={setTab}>
              <TabsList variant="line" aria-label="Task status">
                <TabsTrigger value="all">All tasks</TabsTrigger>
                <TabsTrigger value="done">Done</TabsTrigger>
              </TabsList>
              {["all", "done"].map((value) => (
                <TabsContent key={value} value={value}>
                  {state === "loading" ? (
                    <div className="refinement-feedback" role="status">
                      <span>Loading tasks…</span>
                      <Skeleton className="mt-2 h-2 w-2/3" />
                    </div>
                  ) : state === "error" ? (
                    <div className="refinement-feedback refinement-error">
                      <p role="alert">Tasks couldn’t be loaded.</p>
                      <Button size="sm" variant="outline" onClick={retry}>
                        Retry
                      </Button>
                    </div>
                  ) : (
                    taskList(items)
                  )}
                </TabsContent>
              ))}
            </Tabs>
            <div className="refinement-actions">
              <Dialog>
                <DialogTrigger asChild>
                  <Button variant="outline" disabled={removed}>
                    Remove test task
                  </Button>
                </DialogTrigger>
                <DialogContent
                  edge="cut"
                  tilt={false}
                  className="looseleaf-refinement refinement-dialog"
                >
                  <DialogHeader>
                    <DialogTitle>Remove this task?</DialogTitle>
                    <DialogDescription>
                      “Record the first sensor run” will be removed from this
                      preview.
                    </DialogDescription>
                  </DialogHeader>
                  <DialogFooter>
                    <DialogClose asChild>
                      <Button variant="outline">Cancel</Button>
                    </DialogClose>
                    <DialogClose asChild>
                      <Button onClick={() => setRemoved(true)}>
                        Remove task
                      </Button>
                    </DialogClose>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
              <Button
                variant="ghost"
                onClick={() => {
                  window.clearTimeout(timer.current);
                  setState("error");
                }}
              >
                Preview error
              </Button>
            </div>
            {removed && (
              <p className="refinement-caption" role="status">
                Test task removed
              </p>
            )}
          </section>
        </div>
      </Paper>
    </div>
  );
}
