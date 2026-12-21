import { z } from "zod";
import { actorKindSchema } from "./agents.js";
import { attachment, maxAttachments } from "./files.js";

const id = z.uuid();
const time = z.iso.datetime();
const humanId = z
  .string()
  .min(1)
  .max(128)
  .refine((value) => !value.includes("\u0000"));
const version = z.number().int().positive();
export const chatSequence = z
  .string()
  .regex(/^[1-9][0-9]{0,18}$/)
  .refine((value) => value.length < 19 || value <= "9223372036854775807");
export const chatKind = z.enum(["shared", "human", "dm"]);
const optionalBody = z
  .string()
  .max(16000)
  .refine((value) => !value.includes("\u0000"));
export const createChatChannel = z.object({
  name: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9][a-z0-9_-]{0,39}$/),
  kind: z.enum(["shared", "human"]),
});
export const startChatDm = z.object({ teammateId: humanId });
export const chatSend = z
  .object({
    body: optionalBody,
    attachmentIds: z.array(id).max(maxAttachments).default([]),
    quoteId: id.optional(),
    mentionIds: z.array(humanId).max(10).optional(),
    threadRootId: id.optional(),
    submissionId: id,
  })
  .refine(
    ({ body, attachmentIds, mentionIds }) =>
      (body.trim().length > 0 || attachmentIds.length > 0) &&
      new Set(attachmentIds).size === attachmentIds.length &&
      (!mentionIds || new Set(mentionIds).size === mentionIds.length),
  );
export const chatEdit = z.object({ body: optionalBody, version });
export const chatDelete = z.object({ version });
export const chatReaction = z.object({
  emoji: z
    .string()
    .max(32)
    .regex(
      /^(?:\p{Regional_Indicator}{2}|[0-9#*]\uFE0F?\u20E3|\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?(?:\u200D\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)*(?:[\u{E0020}-\u{E007E}]+\u{E007F})?)$/u,
    ),
});
export const chatRead = z.object({ sequence: chatSequence });
export const chatSurfaceRead = z.strictObject({
  sequence: chatSequence,
  threadRootId: id.optional(),
});
export const chatUnreadSummary = z.array(
  z.object({
    projectId: id,
    unread: z.number().int().nonnegative(),
  }),
);
const pageSize = z.coerce.number().int().min(1).max(100).default(40);
export const chatPage = z
  .object({
    before: chatSequence.optional(),
    after: chatSequence.optional(),
    around: id.optional(),
    view: z.literal("room").optional(),
    limit: pageSize,
  })
  .refine(
    ({ before, after, around }) =>
      [before, after, around].filter(Boolean).length <= 1,
  );
export const chatSearch = z.object({
  term: z
    .string()
    .trim()
    .min(1)
    .max(160)
    .refine((value) => !value.includes("\u0000")),
  conversationId: id.optional(),
  before: z.object({ date: time, id }).optional(),
  limit: pageSize,
});
export const chatLinksPage = z.object({
  before: chatSequence.optional(),
  limit: pageSize,
});
export const chatPerson = z.object({
  id: humanId,
  name: z.string(),
  kind: actorKindSchema.optional(),
});
export const chatReceipt = z.object({ id });
export const chatConversation = z.object({
  id,
  kind: chatKind,
  name: z.string(),
  peer: chatPerson.nullable(),
  unread: z.number().int().nonnegative(),
});
export const chatList = z.object({
  conversations: z.array(chatConversation),
  defaultId: id,
});
export const chatDetails = chatConversation.extend({
  createdAt: time,
  creator: chatPerson.nullable(),
  members: z.array(chatPerson),
});
export const chatMessage = z.object({
  id,
  sequence: chatSequence,
  author: chatPerson,
  body: z.string().nullable(),
  date: time,
  version,
  edited: z.boolean(),
  deleted: z.boolean(),
  deletedAt: time.nullable(),
  deletedBy: humanId.nullable(),
  submissionId: id.optional(),
  threadRootId: id.nullable().optional(),
  threadReplyCount: z.number().int().nonnegative().optional(),
  quote: z
    .discriminatedUnion("available", [
      z.object({ available: z.literal(false) }),
      z.object({
        available: z.literal(true),
        id,
        author: chatPerson,
        excerpt: z.string(),
      }),
    ])
    .nullable(),
  reactions: z.array(chatReaction.extend({ actor: chatPerson })),
  mentions: z.array(z.object({ id: humanId, name: z.string() })).default([]),
  attachments: z.array(attachment).default([]),
});
export const chatHistory = z.object({
  messages: z.array(chatMessage),
  older: chatSequence.nullable(),
  newer: chatSequence.nullable(),
  latestSequence: chatSequence.nullable().optional(),
});
export const chatThreadHistory = chatHistory.extend({ root: chatMessage });
const searchMatch = z.object({
  id,
  conversationId: id,
  name: z.string(),
  kind: chatKind,
  date: time,
  excerpt: z.string(),
});
export const chatSearchResults = z.object({
  matches: z.array(searchMatch),
  next: z.object({ date: time, id }).nullable(),
});
export const chatOverview = z.array(
  searchMatch.extend({ kind: z.literal("shared"), author: chatPerson }),
);
export const chatSharedLinks = z.object({
  links: z.array(
    z.object({ url: z.url(), messageId: id, author: chatPerson, date: time }),
  ),
  next: chatSequence.nullable(),
});
export const chatSubscription = z.object({ projectId: id, conversationId: id });
export const chatTyping = chatSubscription.extend({ typing: z.boolean() });
export const chatPresence = chatSubscription.extend({
  online: z.array(humanId),
  typing: z.array(humanId),
});
export type ChatSubscription = z.infer<typeof chatSubscription>;
export type ChatMessage = z.infer<typeof chatMessage>;
export type ChatConversation = z.infer<typeof chatConversation>;
