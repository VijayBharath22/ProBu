import type { AgentActor } from "../agents/guard.js";
import { and, eq, exists, ne, or, sql, type SQL } from "drizzle-orm";
import {
  chatConversations as conversations,
  projectMemberships as members,
} from "../db/schema/index.js";
import { ProjectError, type HumanActor } from "../projects/service.js";
import type { Database, Transaction } from "../tasks/provision.js";

type Reader = Database | Transaction;
export type ChatActor = HumanActor | AgentActor;
export const chatUnavailable = () => new ProjectError(404, "CHAT_UNAVAILABLE");

export function chatMembership(
  db: Reader,
  actor: HumanActor,
  projectId: string | typeof conversations.projectId,
) {
  return db
    .select({ joinedAt: members.joinedAt })
    .from(members)
    .where(and(eq(members.projectId, projectId), eq(members.userId, actor.id)));
}

export function chatScope(
  db: Reader,
  actor: ChatActor,
  projectId: string | typeof conversations.projectId,
): SQL {
  if (actor.kind === "agent")
    return actor.projectId === projectId
      ? and(
          eq(conversations.projectId, projectId),
          eq(conversations.kind, "shared"),
        )!
      : sql`false`;
  const participantCurrent = (
    column: typeof conversations.firstUser | typeof conversations.secondUser,
  ) =>
    exists(
      db
        .select({ id: members.userId })
        .from(members)
        .where(
          and(
            eq(members.projectId, conversations.projectId),
            eq(members.userId, column),
          ),
        ),
    );
  return and(
    eq(conversations.projectId, projectId),
    exists(chatMembership(db, actor, projectId)),
    or(
      ne(conversations.kind, "dm"),
      and(
        or(
          eq(conversations.firstUser, actor.id),
          eq(conversations.secondUser, actor.id),
        ),
        participantCurrent(conversations.firstUser),
        participantCurrent(conversations.secondUser),
      ),
    ),
  )!;
}

export async function visibleConversation(
  db: Reader,
  actor: ChatActor,
  projectId: string,
  id: string,
) {
  const [conversation] = await db
    .select()
    .from(conversations)
    .where(and(chatScope(db, actor, projectId), eq(conversations.id, id)));
  return conversation;
}
