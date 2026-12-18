CREATE TYPE "public"."chat_activity_kind" AS ENUM('channel_created', 'message_edited', 'message_deleted');--> statement-breakpoint
CREATE TYPE "public"."chat_conversation_kind" AS ENUM('shared', 'human', 'dm');--> statement-breakpoint
CREATE TABLE "chat_conversations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"kind" "chat_conversation_kind" NOT NULL,
	"name" varchar(40),
	"seed_key" varchar(40),
	"first_user" text,
	"second_user" text,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_sequence" bigint DEFAULT 0 NOT NULL,
	CONSTRAINT "chat_conversation_project_id" UNIQUE("project_id","id"),
	CONSTRAINT "chat_conversation_kind_scope" UNIQUE("project_id","id","kind"),
	CONSTRAINT "chat_channel_name" UNIQUE("project_id","name"),
	CONSTRAINT "chat_seed_key" UNIQUE("project_id","seed_key"),
	CONSTRAINT "chat_conversation_shape" CHECK ((
    "chat_conversations"."kind" = 'dm' and "chat_conversations"."first_user" is not null and "chat_conversations"."second_user" is not null
    and "chat_conversations"."first_user" COLLATE "C" < "chat_conversations"."second_user" COLLATE "C" and "chat_conversations"."name" is null and "chat_conversations"."seed_key" is null
    and "chat_conversations"."created_by" is not null and "chat_conversations"."created_by" in ("chat_conversations"."first_user", "chat_conversations"."second_user")
  ) or (
    "chat_conversations"."kind" <> 'dm' and "chat_conversations"."first_user" is null and "chat_conversations"."second_user" is null and "chat_conversations"."name" is not null
    and "chat_conversations"."name" ~ '^[a-z0-9][a-z0-9_-]{0,39}$' and (("chat_conversations"."seed_key" is null) = ("chat_conversations"."created_by" is not null))
  )),
	CONSTRAINT "chat_sequence_nonnegative" CHECK ("chat_conversations"."last_sequence" >= 0)
);
--> statement-breakpoint
CREATE TABLE "chat_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"sequence" bigint NOT NULL,
	"author_id" text NOT NULL,
	"body" text,
	"quote_id" uuid,
	"submission_id" uuid NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"edited_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"deleted_by" text,
	CONSTRAINT "chat_message_scope" UNIQUE("project_id","conversation_id","id"),
	CONSTRAINT "chat_message_sequence" UNIQUE("project_id","conversation_id","sequence"),
	CONSTRAINT "chat_message_submission" UNIQUE("conversation_id","author_id","submission_id"),
	CONSTRAINT "chat_message_state" CHECK ("chat_messages"."sequence" > 0 and "chat_messages"."version" > 0 and (
    ("chat_messages"."deleted_at" is null and "chat_messages"."deleted_by" is null and "chat_messages"."body" is not null and length("chat_messages"."body") between 1 and 16000)
    or ("chat_messages"."deleted_at" is not null and "chat_messages"."deleted_by" is not null and "chat_messages"."body" is null and "chat_messages"."quote_id" is null)
  ))
);
--> statement-breakpoint
CREATE TABLE "chat_reactions" (
	"project_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"message_id" uuid NOT NULL,
	"actor_id" text NOT NULL,
	"emoji" varchar(32) NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "chat_reactions_message_id_actor_id_pk" PRIMARY KEY("message_id","actor_id")
);
--> statement-breakpoint
CREATE TABLE "chat_read_states" (
	"project_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"sequence" bigint NOT NULL,
	CONSTRAINT "chat_read_states_conversation_id_user_id_pk" PRIMARY KEY("conversation_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "chat_shared_activity" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"conversation_kind" "chat_conversation_kind" DEFAULT 'shared' NOT NULL,
	"message_id" uuid,
	"actor_id" text NOT NULL,
	"kind" "chat_activity_kind" NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chat_activity_shape" CHECK ("chat_shared_activity"."conversation_kind" = 'shared' and (("chat_shared_activity"."kind" = 'channel_created') = ("chat_shared_activity"."message_id" is null)))
);
--> statement-breakpoint
ALTER TABLE "chat_conversations" ADD CONSTRAINT "chat_conversations_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_conversations" ADD CONSTRAINT "chat_conversations_first_user_user_id_fk" FOREIGN KEY ("first_user") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_conversations" ADD CONSTRAINT "chat_conversations_second_user_user_id_fk" FOREIGN KEY ("second_user") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_conversations" ADD CONSTRAINT "chat_conversations_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_author_id_user_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_deleted_by_user_id_fk" FOREIGN KEY ("deleted_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_message_conversation" FOREIGN KEY ("project_id","conversation_id") REFERENCES "public"."chat_conversations"("project_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_message_quote" FOREIGN KEY ("project_id","conversation_id","quote_id") REFERENCES "public"."chat_messages"("project_id","conversation_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_reactions" ADD CONSTRAINT "chat_reactions_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_reactions" ADD CONSTRAINT "chat_reaction_message" FOREIGN KEY ("project_id","conversation_id","message_id") REFERENCES "public"."chat_messages"("project_id","conversation_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_read_states" ADD CONSTRAINT "chat_read_membership" FOREIGN KEY ("project_id","user_id") REFERENCES "public"."project_memberships"("project_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_read_states" ADD CONSTRAINT "chat_read_message" FOREIGN KEY ("project_id","conversation_id","sequence") REFERENCES "public"."chat_messages"("project_id","conversation_id","sequence") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_shared_activity" ADD CONSTRAINT "chat_shared_activity_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_shared_activity" ADD CONSTRAINT "chat_activity_shared_conversation" FOREIGN KEY ("project_id","conversation_id","conversation_kind") REFERENCES "public"."chat_conversations"("project_id","id","kind") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_shared_activity" ADD CONSTRAINT "chat_activity_message" FOREIGN KEY ("project_id","conversation_id","message_id") REFERENCES "public"."chat_messages"("project_id","conversation_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "chat_dm_pair" ON "chat_conversations" USING btree ("project_id","first_user","second_user") WHERE "chat_conversations"."kind" = 'dm';--> statement-breakpoint
CREATE INDEX "chat_message_live_project_date" ON "chat_messages" USING btree ("project_id","created_at","id") WHERE "chat_messages"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "chat_read_membership_idx" ON "chat_read_states" USING btree ("project_id","user_id");--> statement-breakpoint
CREATE INDEX "chat_activity_project_date" ON "chat_shared_activity" USING btree ("project_id","at");--> statement-breakpoint
INSERT INTO "chat_conversations" ("project_id", "kind", "name", "seed_key")
SELECT "id", 'shared'::chat_conversation_kind, 'general', 'general' FROM "projects"
UNION ALL
SELECT "id", 'human'::chat_conversation_kind, 'team-private', 'team-private' FROM "projects";
