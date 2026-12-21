import {
  Component,
  lazy,
  Suspense,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Dialog,
  DialogContent,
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
import type { Message, Person } from "./chat-model";

const Picker = lazy(() => import("emoji-picker-react"));

class PickerBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? (
      <p role="alert">The emoji picker couldn’t load.</p>
    ) : (
      this.props.children
    );
  }
}

export function EmojiPickerDialog({
  open,
  setOpen,
  onPick,
  trigger,
  restore,
}: {
  open: boolean;
  setOpen: (open: boolean) => void;
  onPick: (emoji: string) => void;
  trigger?: ReactNode;
  restore?: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent
        className="chat-emoji-dialog"
        tilt={false}
        aria-describedby={undefined}
        onCloseAutoFocus={(e) => {
          if (restore) {
            e.preventDefault();
            restore();
          }
        }}
      >
        <DialogTitle>Choose an emoji</DialogTitle>
        {open && (
          <PickerBoundary>
            <Suspense fallback={<p role="status">Loading emoji…</p>}>
              <Picker
                emojiStyle="native"
                width="100%"
                height="min(415px, 64dvh)"
                autoFocusSearch={!matchMedia("(pointer: coarse)").matches}
                previewConfig={{ showPreview: false }}
                onEmojiClick={(item) => {
                  onPick(item.emoji);
                  setOpen(false);
                }}
              />
            </Suspense>
          </PickerBoundary>
        )}
      </DialogContent>
    </Dialog>
  );
}

const quickEmojis = [
  ["👍", "Thumbs up"],
  ["❤️", "Heart"],
  ["😂", "Laughing"],
  ["😮", "Surprised"],
  ["🎉", "Celebration"],
] as const;

export function ReactToMessage({
  current,
  onReact,
  touch,
}: {
  current?: string;
  onReact: (emoji: string) => void | boolean | Promise<boolean>;
  touch?: {
    viewer: string;
    mode: "actions" | "gesture" | null;
    setMode: (mode: "actions" | "gesture" | null) => void;
    actions: { label: string; run: () => void }[];
    onFullChange: (open: boolean) => void;
  };
}) {
  const [full, setFull] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const expand = useRef(false);
  const action = useRef<(() => void) | null>(null);
  const [recent, setRecent] = useState<string[]>([]);
  const recentKey = touch
    ? "probu:chat-recent-reactions:v1:" + touch.viewer
    : null;
  function readRecent() {
    if (!recentKey) return [];
    try {
      const value: unknown = JSON.parse(
        localStorage.getItem(recentKey) ?? "[]",
      );
      return Array.isArray(value)
        ? value
            .filter(
              (item): item is string =>
                typeof item === "string" && item.length <= 32,
            )
            .slice(0, 5)
        : [];
    } catch {
      return [];
    }
  }
  function openChanged(open: boolean) {
    if (!touch) return;
    if (open) setRecent(readRecent());
    touch.setMode(open ? "actions" : null);
  }
  function pick(emoji: string) {
    const result = onReact(emoji);
    if (!recentKey || emoji === current) return;
    void Promise.resolve(result).then((saved) => {
      if (!saved) return;
      const next = [
        emoji,
        ...readRecent().filter((item) => item !== emoji),
      ].slice(0, 5);
      try {
        localStorage.setItem(recentKey, JSON.stringify(next));
      } catch {
        /* Use standard reactions when browser storage is unavailable. */
      }
    });
  }
  function fullChanged(open: boolean) {
    setFull(open);
    touch?.onFullChange(open);
  }
  const reactions: [string, string][] = quickEmojis.map(([emoji, name]) => [
    emoji,
    name,
  ]);
  if (touch) {
    const stored = touch.mode === "gesture" ? readRecent() : recent;
    const names = new Map<string, string>(quickEmojis);
    reactions.splice(
      0,
      reactions.length,
      ...[...new Set([...stored, ...names.keys()])].map(
        (emoji): [string, string] => [emoji, names.get(emoji) ?? emoji],
      ),
    );
  }
  return (
    <>
      <DropdownMenu
        modal={false}
        open={touch ? Boolean(touch.mode) : undefined}
        onOpenChange={touch ? openChanged : undefined}
      >
        <DropdownMenuTrigger asChild>
          <button
            ref={button}
            type="button"
            className={
              touch
                ? "chat-icon-action chat-touch-menu-trigger"
                : "chat-icon-action"
            }
            aria-label={touch ? "More message actions" : "React to message"}
            title={touch ? "More message actions" : "React to message"}
          >
            <Icon name={touch ? "ellipsis" : "smile"} size={18} />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          className={
            touch
              ? "chat-quick-reactions chat-touch-reactions" +
                (touch.mode === "actions" ? " chat-touch-actions" : "")
              : "chat-quick-reactions"
          }
          aria-label={
            touch?.mode === "actions"
              ? "Message actions and reactions"
              : "Quick reactions"
          }
          align="center"
          side="top"
          tilt={false}
          collisionPadding={10}
          onKeyDown={(e) => {
            if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
            const items = Array.from(
              e.currentTarget.querySelectorAll<HTMLElement>(
                '[role="menuitem"]',
              ),
            );
            const currentIndex = items.indexOf(
              document.activeElement as HTMLElement,
            );
            const next =
              e.key === "ArrowRight" ? currentIndex + 1 : currentIndex - 1;
            e.preventDefault();
            items[(next + items.length) % items.length]?.focus();
          }}
          onCloseAutoFocus={(e) => {
            const run = action.current;
            action.current = null;
            if (run) {
              e.preventDefault();
              run();
              return;
            }
            if (expand.current) {
              e.preventDefault();
              expand.current = false;
              fullChanged(true);
              return;
            }
            if (touch && !button.current?.isConnected) {
              e.preventDefault();
            }
          }}
        >
          {reactions.map(([emoji, name]) => (
            <DropdownMenuItem
              key={emoji}
              aria-label={
                current === emoji ? "Remove " + name + " reaction" : name
              }
              data-current={current === emoji}
              onSelect={() => pick(emoji)}
            >
              {emoji}
            </DropdownMenuItem>
          ))}
          <DropdownMenuItem
            aria-label="More emojis"
            onSelect={() => {
              expand.current = true;
            }}
          >
            <Icon name="plus" size={17} />
          </DropdownMenuItem>
          {touch?.mode === "actions" && (
            <div className="chat-touch-action-items">
              {touch.actions.map(({ label, run }) => (
                <DropdownMenuItem
                  key={label}
                  onSelect={() => {
                    action.current = run;
                  }}
                >
                  {label}
                </DropdownMenuItem>
              ))}
            </div>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <EmojiPickerDialog
        open={full}
        setOpen={fullChanged}
        onPick={pick}
        restore={() => button.current?.focus({ preventScroll: true })}
      />
    </>
  );
}

export function ReactionChips({
  message,
  people,
  viewer,
  onReact,
}: {
  message: Message;
  people: Person[];
  viewer: string;
  onReact: (emoji: string) => void;
}) {
  const groups = new Map<string, string[]>();
  for (const [actor, emoji] of Object.entries(message.reactions ?? {})) {
    const entries = groups.get(emoji);
    if (entries) entries.push(actor);
    else groups.set(emoji, [actor]);
  }
  const [selected, setSelected] = useState<string | null>(null);
  const reactions = selected ? groups.get(selected) : undefined;
  const trigger = useRef<HTMLButtonElement>(null);
  const row = useRef<HTMLElement | null>(null);
  return (
    <>
      {groups.size > 0 && (
        <div className="chat-reaction-chips" aria-label="Message reactions">
          {[...groups].map(([emoji, entries]) => (
            <button
              key={emoji}
              type="button"
              className="chat-reaction-chip"
              aria-label={
                emoji +
                " " +
                entries.length +
                (entries.length === 1 ? " reaction" : " reactions")
              }
              aria-haspopup="dialog"
              data-current={message.reactions?.[viewer] === emoji}
              onClick={(e) => {
                trigger.current = e.currentTarget;
                row.current = e.currentTarget.closest("article");
                setSelected(emoji);
              }}
            >
              {emoji} <span>{entries.length}</span>
            </button>
          ))}
        </div>
      )}
      <Dialog
        open={!!reactions}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      >
        <DialogContent
          tilt={false}
          className="chat-reactors"
          aria-describedby={undefined}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            const restore = trigger.current?.isConnected
              ? trigger.current
              : row.current?.querySelector<HTMLButtonElement>(
                  ".chat-actions .chat-icon-action",
                );
            restore?.focus({ preventScroll: true });
          }}
        >
          <DialogTitle>{selected} Reactions</DialogTitle>
          <ul>
            {reactions?.map((actor) => {
              const person = people.find((p) => p.id === actor);
              return (
                person && (
                  <li key={actor}>
                    {person.name}
                    {actor === viewer
                      ? " (you)"
                      : person.agent
                        ? " · AI agent"
                        : ""}
                  </li>
                )
              );
            })}
          </ul>
          {selected && message.reactions?.[viewer] === selected && (
            <button
              type="button"
              className="chat-remove-reaction"
              onClick={() => {
                setSelected(null);
                onReact(selected);
              }}
            >
              Remove my reaction
            </button>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
