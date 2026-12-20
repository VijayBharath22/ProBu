import { AgentGallery } from "../agents/agent-gallery";
import { useState, type CSSProperties, type ReactNode } from "react";
import { Link } from "react-router";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Avatar, AvatarFallback, AvatarGroup } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { Paper } from "@/components/ui/paper";
import { Progress } from "@/components/ui/progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Skeleton } from "@/components/ui/skeleton";
import { StickyNote } from "@/components/ui/sticky-note";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { InkProvider } from "@/lib/ink/react";
import { notes, palette, people, sizes, task } from "./fixtures";
import { DocumentsGallery } from "../documents/document-gallery";
import { VaultGallery } from "../vault/vault-gallery";
import "./gallery.css";

function Section({
  title,
  children,
  className,
}: {
  title: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Paper
      as="section"
      tilt={false}
      className={`gallery-sheet ${className ?? ""}`}
    >
      <h3 className="gallery-label">{title}</h3>
      {children}
    </Paper>
  );
}

function Foundations() {
  return (
    <section
      id="foundations"
      aria-label="Foundations"
      className="gallery-foundations gallery-grid"
    >
      <Section title="Color palette and tokens">
        <ul className="gallery-swatches">
          {palette.map(([label, token]) => (
            <li key={token}>
              <span
                className="gallery-swatch"
                style={{ backgroundColor: `var(${token})` }}
              />
              <strong>{label}</strong>
              <code>{token}</code>
            </li>
          ))}
        </ul>
      </Section>
      <Section title="Typography">
        <div className="gallery-type">
          <span className="gallery-letter" aria-hidden="true">
            Aa
          </span>
          <div>
            <p className="gallery-type-title">Space Grotesk</p>
            <p>Section heading</p>
            <p>Body text and supporting copy</p>
            <code>HS-107 · Space Mono</code>
            <p className="gallery-hand">A note in Caveat</p>
          </div>
        </div>
        <div className="gallery-scale" aria-label="Spacing scale in pixels">
          {sizes.map((size) => (
            <span key={size}>
              <i style={{ "--sample": `${size}px` } as CSSProperties} />
              {size}
            </span>
          ))}
        </div>
      </Section>
    </section>
  );
}

function Controls() {
  const [action, setAction] = useState("");
  const [invalidName, setInvalidName] = useState("");
  const [removed, setRemoved] = useState(false);

  return (
    <section
      id="components"
      aria-label="Components"
      className="gallery-grid gallery-controls"
    >
      <Section title="Buttons">
        <div className="gallery-buttons">
          <Button onClick={() => setAction("New task action")}>
            <Icon name="plus" /> Primary
          </Button>
          <Button
            variant="secondary"
            onClick={() => setAction("Export action")}
          >
            <Icon name="download" /> Secondary
          </Button>
          <Button variant="ai" onClick={() => setAction("AI action preview")}>
            <Icon name="sparkles" /> AI action
          </Button>
          <Button variant="ghost" onClick={() => setAction("Ghost action")}>
            Ghost
          </Button>
          <Button
            variant="destructive"
            onClick={() => setAction("Destructive action preview")}
          >
            <Icon name="trash" /> Destructive
          </Button>
          <Button
            variant="highlight"
            onClick={() => setAction("Highlight action")}
          >
            Highlight
          </Button>
        </div>
        <p className="gallery-caption">Primary states</p>
        <div className="gallery-row">
          <Button size="xs">Default</Button>
          <Button size="xs" data-gallery-state="hover">
            Hover
          </Button>
          <Button size="xs" data-pressed="true">
            Pressed
          </Button>
          <Button size="xs" disabled>
            Disabled
          </Button>
        </div>
        <p role="status" className="gallery-action">
          {action}
        </p>
      </Section>
      <Section title="Fields">
        <div className="gallery-fields">
          <label htmlFor="gallery-search">Search</label>
          <div className="gallery-search">
            <Icon name="search" />
            <Input
              id="gallery-search"
              type="search"
              placeholder="Search project items"
            />
          </div>
          <label htmlFor="gallery-name">Task name</label>
          <Input
            id="gallery-name"
            value={invalidName}
            onChange={(event) => setInvalidName(event.target.value)}
            aria-invalid={!invalidName.trim()}
            aria-describedby={
              !invalidName.trim() ? "gallery-name-error" : undefined
            }
            placeholder="Add a task name"
          />
          {!invalidName.trim() && (
            <small id="gallery-name-error" className="gallery-error">
              Enter a task name.
            </small>
          )}
          <label htmlFor="gallery-details">Details</label>
          <Textarea
            id="gallery-details"
            rows={2}
            placeholder="Add context for your team"
          />
          <div className="gallery-row">
            <label className="gallery-choice">
              <Checkbox defaultChecked /> Remember
            </label>
            <RadioGroup
              defaultValue="public"
              aria-label="Visibility"
              className="gallery-row"
            >
              <label className="gallery-choice">
                <RadioGroupItem value="public" /> Public
              </label>
              <label className="gallery-choice">
                <RadioGroupItem value="private" /> Private
              </label>
            </RadioGroup>
            <label className="gallery-choice">
              <Switch defaultChecked /> Alerts
            </label>
          </div>
        </div>
      </Section>
      <Section title="Badges and people">
        <p className="gallery-caption">Status</p>
        <div className="gallery-row">
          <Badge>To do</Badge>
          <Badge tone="yellow">
            <Icon name="clock" size={13} /> In progress
          </Badge>
          <Badge tone="lilac">In review</Badge>
          <Badge tone="mint">
            <Icon name="circle-check" size={13} /> Done
          </Badge>
          <Badge tone="peach">Blocked</Badge>
        </div>
        <p className="gallery-caption">Priority and tags</p>
        <div className="gallery-row">
          <span className="gallery-priority">
            <Icon name="chevron-up" size={14} /> High
          </span>
          <Badge tone="blue">backend</Badge>
          <Badge tone="yellow">auth</Badge>
          <Badge tone="lilac">telemetry</Badge>
        </div>
        <p className="gallery-caption">Avatars</p>
        <div className="gallery-row">
          <AvatarGroup aria-label="Three people editing" role="group">
            {people.map((person) => (
              <Avatar
                key={person.initials}
                data-tone={person.color}
                role="img"
                aria-label={person.name}
                title={person.name}
              >
                <AvatarFallback>{person.initials}</AvatarFallback>
              </Avatar>
            ))}
          </AvatarGroup>
          <span>3 editing</span>
        </div>
      </Section>
      <Section title="Tabs and overlays" className="gallery-wide">
        <div className="gallery-row">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="secondary">
                Task actions <Icon name="chevron-down" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" tilt={false}>
              <DropdownMenuItem onSelect={() => setAction("Copied task link")}>
                <Icon name="link" /> Copy link
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setAction("Task pinned")}>
                <Icon name="pin" /> Pin task
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem disabled>Archive task</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="destructive" disabled={removed}>
                Remove example task
              </Button>
            </DialogTrigger>
            <DialogContent stock="slip" tilt={false}>
              <DialogHeader>
                <DialogTitle>Remove {task.id}?</DialogTitle>
                <DialogDescription>
                  This removes the task from the gallery example.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <DialogClose asChild>
                  <Button variant="secondary">Cancel</Button>
                </DialogClose>
                <DialogClose asChild>
                  <Button onClick={() => setRemoved(true)}>Remove task</Button>
                </DialogClose>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                size="icon-sm"
                variant="secondary"
                aria-label="About gallery actions"
              >
                <Icon name="info" />
              </Button>
            </TooltipTrigger>
            <TooltipContent tilt={false} sideOffset={7} arrow={false}>
              Actions use local gallery fixtures
            </TooltipContent>
          </Tooltip>
        </div>
        <Tabs defaultValue="board" className="gallery-tabs">
          <TabsList aria-label="Task view">
            <TabsTrigger value="board">Board</TabsTrigger>
            <TabsTrigger value="list">List</TabsTrigger>
          </TabsList>
          <TabsContent value="board">
            {removed ? (
              <div className="probu-empty">
                <Icon name="inbox" size={22} />
                <strong>No tasks in this example</strong>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setRemoved(false)}
                >
                  Restore example
                </Button>
              </div>
            ) : (
              <Paper stock="slip" tilt={false} className="gallery-task">
                <div className="gallery-between">
                  <code>{task.id}</code>
                  <span className="gallery-priority">
                    <Icon name="chevron-up" size={14} /> High
                  </span>
                </div>
                <strong>{task.summary}</strong>
                <small className="gallery-choice">
                  <Icon name="calendar" /> {task.date}
                </small>
              </Paper>
            )}
          </TabsContent>
          <TabsContent value="list">
            <p className="gallery-list">
              {removed ? "No tasks" : task.summary}
            </p>
          </TabsContent>
        </Tabs>
      </Section>
      <Section title="Feedback">
        <Progress value={3} max={5} size="sm" aria-label="Subtasks completed" />
        <p className="gallery-feedback-caption">3 of 5 subtasks</p>
        <div className="gallery-feedback">
          <Alert variant="destructive">
            <Icon name="circle-alert" />
            <AlertTitle>Upload failed</AlertTitle>
            <AlertDescription>Check the file and try again.</AlertDescription>
          </Alert>
          <Alert variant="warning">
            <Icon name="triangle-alert" />
            <AlertTitle>Reconnecting…</AlertTitle>
          </Alert>
          <Alert variant="info">
            <Icon name="info" />
            <AlertTitle>Dec 17 · API freeze</AlertTitle>
          </Alert>
          <div
            aria-busy="true"
            aria-label="Loading details"
            className="gallery-loading"
          >
            <Skeleton className="h-2.5 w-full" />
            <Skeleton className="h-2.5 w-2/3" />
          </div>
        </div>
      </Section>
    </section>
  );
}

function PaperPatterns() {
  return (
    <section
      id="paper"
      aria-label="Paper and patterns"
      className="gallery-grid gallery-paper"
    >
      <Section title="Paper surfaces">
        <div className="gallery-surfaces">
          <Paper stock="slip" tilt={false} className="gallery-surface">
            <strong>Plain</strong>
            <p>Panels and pages</p>
          </Paper>
          <Paper rules="ruled" tilt={false} className="gallery-surface">
            <strong>Ruled</strong>
            <p>Lists and sidebars</p>
          </Paper>
          <Paper stock="graph" tilt={false} className="gallery-surface">
            <strong>Grid</strong>
            <p>Chat and canvas</p>
          </Paper>
        </div>
      </Section>
      <Section title="Sticky notes">
        <div className="gallery-notes">
          {notes.map(({ title, description, color }, index) => (
            <StickyNote
              key={color}
              color={color}
              tilt={index % 2 ? 0.4 : -0.4}
              tape={index === 2 ? "top" : false}
              className="gallery-note"
            >
              <strong>{title}</strong>
              <p>{description}</p>
            </StickyNote>
          ))}
        </div>
      </Section>
    </section>
  );
}

export default function Gallery() {
  return (
    <InkProvider knobs={{ wobble: 0.45, misreg: 0 }}>
      <TooltipProvider delayDuration={180}>
        <main className="probu-design-gallery">
          <Paper as="header" tilt={false} className="gallery-header">
            <div className="gallery-heading">
              <span className="gallery-mark">
                <Icon name="book-open" size={27} />
              </span>
              <div>
                <h1>ProBu design system</h1>
                <p>Light theme · Development gallery</p>
              </div>
            </div>
            <nav aria-label="Gallery sections">
              <Link to="/dev/design-system/refinement">
                Looseleaf refinement
              </Link>
              <a href="#foundations">Foundations</a>
              <a href="#components">Components</a>
              <a href="#paper">Paper & patterns</a>
              <a href="#documents">Documents</a>
              <a href="#vault">Vault</a>
              <a href="#ai-agents">AI Agents</a>
            </nav>
          </Paper>
          <Foundations />
          <Controls />
          <PaperPatterns />
          <DocumentsGallery />
          <VaultGallery />
          <AgentGallery />
        </main>
      </TooltipProvider>
    </InkProvider>
  );
}
