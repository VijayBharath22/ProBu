import {
  canAccessConversation,
  visibleChat,
  type ChatData,
  type Channel,
  type Message,
} from "./chat-model";

const emojiSequence =
  /^(?:\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier}|[\u{E0020}-\u{E007F}])*(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})*)*|\p{Regional_Indicator}{2}|[#*0-9]\uFE0F?\u20E3)$/u;
type Change =
  | { type: "read" }
  | { type: "send"; body: string; root?: string; replyToMessageId?: string }
  | { type: "edit"; id: string; body: string }
  | { type: "delete"; id: string }
  | { type: "react"; id: string; emoji: string }
  | { type: "mute"; muted: boolean };
export function createChatPreview(seed: ChatData) {
  let data = visibleChat(seed);
  const listeners = new Set<() => void>();
  const drafts = new Map<string, string>();
  const quotes = new Map<string, string>();
  const positions = new Map<string, number>();
  function update(channels: Channel[]) {
    data = { ...data, channels };
    listeners.forEach((fn) => fn());
  }
  function create(raw: string, kind: "shared" | "human") {
    const name = raw.trim().toLowerCase().replace(/\s+/g, "-");
    if (
      !data.people.some((p) => p.id === data.viewer && !p.agent) ||
      !/^[\p{L}\p{N}][\p{L}\p{N}_-]{0,39}$/u.test(name) ||
      data.channels.some((c) => c.name === name)
    )
      return;
    const id = crypto.randomUUID();
    update([
      ...data.channels,
      {
        id,
        name,
        kind,
        unread: 0,
        messages: [],
        createdAt: new Date().toISOString(),
        createdBy: data.viewer,
      },
    ]);
    return id;
  }
  function commit(channel: string, change: Change) {
    const c = data.channels.find((item) => item.id === channel);
    if (
      !c ||
      !canAccessConversation(
        c,
        data.people.find((p) => p.id === data.viewer),
      )
    )
      return false;
    let messages = c.messages;
    let muted = c.muted;
    if (change.type === "read") {
      if (!c.unread) return true;
    } else if (change.type === "mute") {
      muted = change.muted;
    } else if (change.type === "send") {
      if (
        !change.body.trim() ||
        (change.root &&
          !messages.some((m) => m.id === change.root && !m.root)) ||
        (change.replyToMessageId &&
          !messages.some((m) => m.id === change.replyToMessageId))
      )
        return false;
      messages = [
        ...messages,
        {
          id: crypto.randomUUID(),
          author: data.viewer,
          body: change.body,
          date: new Date().toISOString(),
          root: change.root,
          replyToMessageId: change.replyToMessageId,
        },
      ];
    } else {
      const target = messages.find((m) => m.id === change.id);
      if (!target || target.deleted) return false;
      let next: Message;
      if (change.type === "react") {
        if (change.emoji.length > 64 || !emojiSequence.test(change.emoji))
          return false;
        const reactions = { ...target.reactions };
        if (reactions[data.viewer] === change.emoji)
          delete reactions[data.viewer];
        else reactions[data.viewer] = change.emoji;
        next = { ...target, reactions };
      } else if (target.author !== data.viewer) return false;
      else if (change.type === "delete")
        next = {
          ...target,
          body: "",
          files: undefined,
          artifacts: undefined,
          reactions: undefined,
          replyToMessageId: undefined,
          deleted: true,
        };
      else {
        if (!change.body.trim()) return false;
        next = { ...target, body: change.body, edited: true };
      }
      messages = messages.map((m) => (m === target ? next : m));
    }
    update(
      data.channels.map((item) =>
        item === c
          ? {
              ...c,
              messages,
              muted,
              unread: change.type === "read" ? 0 : c.unread,
            }
          : item,
      ),
    );
    return true;
  }
  return {
    drafts,
    quotes,
    positions,
    create,
    commit,
    snapshot: () => data,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
  };
}
export type ChatPreview = ReturnType<typeof createChatPreview>;
