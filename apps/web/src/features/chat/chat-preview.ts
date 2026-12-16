import type { ChatData, Channel, Message } from "./chat-model";
type Change =
  | { type: "read" }
  | { type: "send"; body: string; root?: string }
  | { type: "edit"; id: string; body: string }
  | { type: "delete"; id: string };
export function createChatPreview(seed: ChatData) {
  let data = seed;
  const listeners = new Set<() => void>();
  const drafts = new Map<string, string>();
  const positions = new Map<string, number>();
  function update(channels: Channel[]) {
    data = { ...data, channels };
    listeners.forEach((fn) => fn());
  }
  function create(raw: string, kind: "shared" | "human") {
    const name = raw.trim().toLowerCase().replace(/\s+/g, "-");
    if (
      !/^[\p{L}\p{N}][\p{L}\p{N}_-]{0,39}$/u.test(name) ||
      data.channels.some((c) => c.name === name)
    )
      return;
    const id = crypto.randomUUID();
    update([...data.channels, { id, name, kind, unread: 0, messages: [] }]);
    return id;
  }
  function commit(channel: string, change: Change) {
    const c = data.channels.find((item) => item.id === channel);
    if (!c) return;
    let messages = c.messages;
    if (change.type === "read") {
      if (!c.unread) return;
    } else if (change.type === "send") {
      if (
        !change.body.trim() ||
        (change.root && !messages.some((m) => m.id === change.root && !m.root))
      )
        return;
      messages = [
        ...messages,
        {
          id: crypto.randomUUID(),
          author: data.viewer,
          body: change.body,
          date: new Date().toISOString(),
          root: change.root,
        },
      ];
    } else {
      const target = messages.find((m) => m.id === change.id);
      if (!target || target.deleted || target.author !== data.viewer) return;
      let next: Message;
      if (change.type === "delete")
        next = { ...target, body: "", attachment: undefined, deleted: true };
      else {
        if (!change.body.trim()) return;
        next = { ...target, body: change.body, edited: true };
      }
      messages = messages.map((m) => (m === target ? next : m));
    }
    update(
      data.channels.map((item) =>
        item === c
          ? { ...c, messages, unread: change.type === "read" ? 0 : c.unread }
          : item,
      ),
    );
  }
  return {
    drafts,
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
