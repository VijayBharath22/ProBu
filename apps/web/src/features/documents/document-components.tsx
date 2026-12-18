import type { ReactNode } from "react";
import { Avatar, AvatarFallback, AvatarGroup } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Icon, type IconName } from "@/components/ui/icon";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { DocumentVisibility } from "@probu/contracts";
import "./documents.css";

export type DocumentStatus =
  | "Saved"
  | "Saving…"
  | "Connecting"
  | "Offline"
  | "Couldn't save"
  | "Read-only";

export function PersistenceStatus({ state }: { state: DocumentStatus }) {
  return (
    <span
      className="documents-status"
      data-saved={state === "Saved"}
      role="status"
    >
      <Icon name={state === "Saved" ? "circle-check" : "clock"} />
      {state}
    </span>
  );
}

export function DocumentVisibilityLabel({
  visibility,
}: {
  visibility: DocumentVisibility;
}) {
  return (
    <span
      className="documents-visibility"
      data-human-only={visibility === "human_only"}
    >
      {visibility === "human_only" && <Icon name="lock" />}
      {visibility === "human_only" ? "Human-only" : "AI-enabled"}
    </span>
  );
}

export type DocumentCollaborator = {
  id: string;
  name: string;
  initials: string;
  tone: "violet" | "yellow" | "mint";
};
export function DocumentPresence({
  people,
}: {
  people: DocumentCollaborator[];
}) {
  return (
    <AvatarGroup className="documents-presence">
      {people.map((person) => (
        <Avatar
          key={person.id}
          title={person.name}
          data-tone={person.tone}
          className="documents-avatar"
        >
          <AvatarFallback>{person.initials}</AvatarFallback>
        </Avatar>
      ))}
    </AvatarGroup>
  );
}

export function DocumentTreeRow({
  kind,
  children,
  depth = 0,
  active,
  expanded,
  onClick,
}: {
  kind: "folder" | "document" | "recent";
  children: ReactNode;
  depth?: number;
  active?: boolean;
  expanded?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      className="documents-tree-row"
      style={{
        paddingInlineStart: `calc(var(--space-1) + ${depth} * 0.62rem)`,
      }}
      aria-current={active ? "page" : undefined}
      aria-expanded={kind === "folder" ? expanded : undefined}
      onClick={onClick}
    >
      {kind === "folder" && (
        <Icon
          name={expanded ? "chevron-down" : "chevron-right"}
          className="documents-tree-chevron"
        />
      )}
      <Icon
        name={
          kind === "folder"
            ? expanded
              ? "folder-open"
              : "folder"
            : kind === "recent"
              ? "clock"
              : "file-text"
        }
      />
      <span>{children}</span>
    </button>
  );
}

const toolbarGroups = [
  [
    { action: "h1", label: "Heading 1", text: "H1" },
    { action: "h2", label: "Heading 2", text: "H2" },
  ],
  [
    { action: "bold", label: "Bold", text: "B" },
    { action: "italic", label: "Italic", text: "I" },
    { action: "underline", label: "Underline", text: "U" },
    { action: "link", label: "Link", icon: "paperclip" },
  ],
  [
    { action: "list", label: "Bullet list", icon: "list" },
    { action: "checklist", label: "Checklist", icon: "clipboard" },
    { action: "code", label: "Code block", text: "{}" },
    { action: "table", label: "Table", icon: "layout-grid" },
    { action: "image", label: "Insert image", icon: "image" },
  ],
] as const satisfies readonly (readonly {
  action: string;
  label: string;
  text?: string;
  icon?: IconName;
}[])[];
const advancedActions = [
  ["paragraph", "Paragraph"],
  ["h3", "Heading 3"],
  ["strike", "Strikethrough"],
  ["ordered", "Numbered list"],
  ["quote", "Blockquote"],
  ["divider", "Divider"],
  ["file", "Attach file"],
  ["undo", "Undo"],
  ["redo", "Redo"],
] as const;
export type ToolbarAction =
  | (typeof toolbarGroups)[number][number]["action"]
  | (typeof advancedActions)[number][0];

export const slashDocumentActions: { action: ToolbarAction; label: string }[] =
  [
    { action: "paragraph", label: "Paragraph" },
    { action: "h1", label: "Heading 1" },
    { action: "h2", label: "Heading 2" },
    { action: "h3", label: "Heading 3" },
    { action: "list", label: "Bullet list" },
    { action: "ordered", label: "Numbered list" },
    { action: "checklist", label: "Checklist" },
    { action: "quote", label: "Blockquote" },
    { action: "code", label: "Code block" },
    { action: "table", label: "Table" },
    { action: "divider", label: "Divider" },
    { action: "image", label: "Image" },
    { action: "file", label: "Attach file" },
  ];

export function DocumentToolbar({
  onAction,
  isActive,
  disabled,
  advanced,
}: {
  onAction?: (action: ToolbarAction) => void;
  isActive?: (action: ToolbarAction) => boolean;
  disabled?: boolean;
  advanced?: boolean;
}) {
  return (
    <div
      className="documents-toolbar"
      role="group"
      aria-label="Document formatting"
    >
      {toolbarGroups.map((group) => (
        <div className="documents-toolbar-group" key={group[0].action}>
          {group.map((item) => (
            <Tooltip key={item.action}>
              <TooltipTrigger asChild>
                <Button
                  aria-label={item.label}
                  aria-pressed={isActive?.(item.action) ?? false}
                  variant="ghost"
                  size="icon-sm"
                  disabled={disabled}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => onAction?.(item.action)}
                >
                  {"icon" in item ? (
                    <Icon name={item.icon} />
                  ) : (
                    <span data-format={item.action}>{item.text}</span>
                  )}
                </Button>
              </TooltipTrigger>
              <TooltipContent>{item.label}</TooltipContent>
            </Tooltip>
          ))}
        </div>
      ))}
      {advanced && (
        <div className="documents-toolbar-group">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="More formatting"
                disabled={disabled}
              >
                <Icon name="ellipsis" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {advancedActions.map(([action, label]) => (
                <DropdownMenuItem
                  key={action}
                  onSelect={() => onAction?.(action)}
                >
                  {label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}
    </div>
  );
}

export function DocumentSlashMenu({
  onAction,
}: {
  onAction: (action: ToolbarAction) => void;
}) {
  return (
    <div
      className="documents-slash-menu"
      role="group"
      aria-label="Insert a block"
    >
      {toolbarGroups
        .flat()
        .filter(({ action }) =>
          ["h1", "list", "checklist", "code", "table", "image"].includes(
            action,
          ),
        )
        .map(({ action, label }) => (
          <Button
            key={action}
            size="sm"
            variant="ghost"
            onClick={() => onAction(action)}
          >
            {label}
          </Button>
        ))}
    </div>
  );
}
