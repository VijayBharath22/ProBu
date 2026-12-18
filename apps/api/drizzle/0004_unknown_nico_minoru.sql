CREATE TYPE "public"."file_state" AS ENUM('reserved', 'uploading', 'ready', 'attached', 'purging', 'purged');--> statement-breakpoint
CREATE TABLE "chat_file_bindings" (
	"file_id" uuid PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"message_id" uuid,
	"position" integer,
	CONSTRAINT "chat_file_position_state" CHECK (("chat_file_bindings"."message_id" is null and "chat_file_bindings"."position" is null) or ("chat_file_bindings"."message_id" is not null and "chat_file_bindings"."position" is not null and "chat_file_bindings"."position" >= 0))
);
--> statement-breakpoint
CREATE TABLE "file_usage" (
	"project_id" uuid NOT NULL,
	"uploader_id" text NOT NULL,
	"bytes" bigint DEFAULT 0 NOT NULL,
	"drafts" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "file_usage_project_id_uploader_id_pk" PRIMARY KEY("project_id","uploader_id"),
	CONSTRAINT "file_usage_nonnegative" CHECK ("file_usage"."bytes" >= 0 and "file_usage"."drafts" >= 0)
);
--> statement-breakpoint
CREATE TABLE "stored_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"uploader_id" text NOT NULL,
	"upload_id" uuid NOT NULL,
	"filename" text,
	"media_type" text,
	"size_bytes" bigint NOT NULL,
	"charged_bytes" bigint NOT NULL,
	"checksum" text,
	"original_key" text,
	"preview_key" text,
	"preview_bytes" integer,
	"state" "file_state" DEFAULT 'reserved' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"purge_after" timestamp with time zone,
	"purge_attempts" integer DEFAULT 0 NOT NULL,
	"removed_by" text,
	"removed_at" timestamp with time zone,
	CONSTRAINT "stored_files_original_key_unique" UNIQUE("original_key"),
	CONSTRAINT "stored_files_preview_key_unique" UNIQUE("preview_key"),
	CONSTRAINT "file_scope" UNIQUE("project_id","id"),
	CONSTRAINT "file_upload_id" UNIQUE("project_id","uploader_id","upload_id"),
	CONSTRAINT "stored_file_state" CHECK ("stored_files"."size_bytes" > 0 and "stored_files"."charged_bytes" >= "stored_files"."size_bytes" and
    ("stored_files"."state" = 'purged' or ("stored_files"."original_key" is not null and "stored_files"."filename" is not null and "stored_files"."media_type" is not null)) and
    ("stored_files"."state" not in ('ready','attached') or ("stored_files"."checksum" is not null and ("stored_files"."preview_key" is null or "stored_files"."preview_bytes" > 0))))
);
--> statement-breakpoint
ALTER TABLE "chat_messages" DROP CONSTRAINT "chat_message_state";--> statement-breakpoint
ALTER TABLE "chat_messages" ADD COLUMN "attachment_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD COLUMN "attachment_fingerprint" text;--> statement-breakpoint
ALTER TABLE "chat_file_bindings" ADD CONSTRAINT "chat_file_scope" FOREIGN KEY ("project_id","file_id") REFERENCES "public"."stored_files"("project_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_file_bindings" ADD CONSTRAINT "chat_file_conversation" FOREIGN KEY ("project_id","conversation_id") REFERENCES "public"."chat_conversations"("project_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_file_bindings" ADD CONSTRAINT "chat_file_message" FOREIGN KEY ("project_id","conversation_id","message_id") REFERENCES "public"."chat_messages"("project_id","conversation_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "file_usage" ADD CONSTRAINT "file_usage_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "file_usage" ADD CONSTRAINT "file_usage_uploader_id_user_id_fk" FOREIGN KEY ("uploader_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stored_files" ADD CONSTRAINT "stored_files_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stored_files" ADD CONSTRAINT "stored_files_uploader_id_user_id_fk" FOREIGN KEY ("uploader_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stored_files" ADD CONSTRAINT "stored_files_removed_by_user_id_fk" FOREIGN KEY ("removed_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "chat_file_position" ON "chat_file_bindings" USING btree ("message_id","position");--> statement-breakpoint
CREATE INDEX "file_expiry" ON "stored_files" USING btree ("expires_at") WHERE "stored_files"."state" in ('reserved','uploading','ready');--> statement-breakpoint
CREATE INDEX "file_purge" ON "stored_files" USING btree ("purge_after") WHERE "stored_files"."state" = 'purging';--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_message_state" CHECK ("chat_messages"."sequence" > 0 and "chat_messages"."version" > 0 and (
    ("chat_messages"."deleted_at" is null and "chat_messages"."deleted_by" is null and "chat_messages"."body" is not null and length("chat_messages"."body") <= 16000 and "chat_messages"."attachment_count" between 0 and 20 and (length(btrim("chat_messages"."body")) > 0 or "chat_messages"."attachment_count" > 0))
    or ("chat_messages"."deleted_at" is not null and "chat_messages"."deleted_by" is not null and "chat_messages"."body" is null and "chat_messages"."quote_id" is null and "chat_messages"."attachment_count" = 0)
  ));