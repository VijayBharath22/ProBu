import { chatConversations } from "../db/schema/chat.js";
import type { Transaction } from "../tasks/provision.js";

export async function provisionChat(tx: Transaction, projectId: string) {
  await tx.insert(chatConversations).values([
    { projectId, kind: "shared", name: "general", seedKey: "general" },
    { projectId, kind: "human", name: "team-private", seedKey: "team-private" },
  ]);
}
