CREATE TYPE "public"."document_action" AS ENUM('document_created', 'document_renamed', 'document_moved', 'document_visibility_changed', 'document_deleted', 'document_edited', 'folder_created', 'folder_renamed', 'folder_moved', 'folder_deleted');--> statement-breakpoint
CREATE TYPE "public"."document_subject_kind" AS ENUM('document', 'folder');--> statement-breakpoint
CREATE TYPE "public"."document_visibility" AS ENUM('ai_enabled', 'human_only');--> statement-breakpoint
CREATE TABLE "document_activity" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"subject_kind" "document_subject_kind" NOT NULL,
	"subject_id" uuid NOT NULL,
	"action" "document_action" NOT NULL,
	"actor_id" text NOT NULL,
	"operation_id" uuid,
	"fingerprint" text,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "document_activity_operation" CHECK (("document_activity"."operation_id" is null) = ("document_activity"."fingerprint" is null)
      and ("document_activity"."fingerprint" is null or "document_activity"."fingerprint" ~ '^[0-9a-f]{64}$')),
	CONSTRAINT "document_activity_details" CHECK (jsonb_typeof("document_activity"."details") = 'object' and octet_length("document_activity"."details"::text) <= 1024)
);
--> statement-breakpoint
CREATE TABLE "document_file_bindings" (
	"file_id" uuid PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"referenced" boolean DEFAULT false NOT NULL,
	"unreferenced_since" timestamp with time zone,
	CONSTRAINT "document_file_reference" CHECK (not "document_file_bindings"."referenced" or "document_file_bindings"."unreferenced_since" is null)
);
--> statement-breakpoint
CREATE TABLE "document_folders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"parent_id" uuid,
	"name" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "document_folder_scope" UNIQUE("project_id","id"),
	CONSTRAINT "document_folder_version" CHECK ("document_folders"."version" > 0),
	CONSTRAINT "document_folder_name" CHECK (char_length("document_folders"."name") between 1 and 80 and "document_folders"."name" = btrim("document_folders"."name")),
	CONSTRAINT "document_folder_not_own_parent" CHECK ("document_folders"."parent_id" <> "document_folders"."id")
);
--> statement-breakpoint
CREATE TABLE "document_search_content" (
	"document_id" uuid PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"source_revision" bigint NOT NULL,
	"body_text" text NOT NULL,
	"truncated" boolean DEFAULT false NOT NULL,
	"tsv" "tsvector" GENERATED ALWAYS AS (to_tsvector('simple'::regconfig, body_text)) STORED,
	"projected_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "document_search_bounds" CHECK ("document_search_content"."source_revision" >= 0 and octet_length("document_search_content"."body_text") <= 262144)
);
--> statement-breakpoint
CREATE TABLE "document_states" (
	"document_id" uuid PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"state" "bytea",
	"revision" bigint DEFAULT 0 NOT NULL,
	"schema_version" integer NOT NULL,
	"last_editor_id" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "document_state_size" CHECK (octet_length("document_states"."state") <= 8388608),
	CONSTRAINT "document_state_versions" CHECK ("document_states"."revision" >= 0 and "document_states"."schema_version" > 0)
);
--> statement-breakpoint
CREATE TABLE "documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"folder_id" uuid,
	"title" text,
	"visibility" "document_visibility" DEFAULT 'ai_enabled' NOT NULL,
	"visibility_epoch" integer DEFAULT 1 NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" text,
	"purge_after" timestamp with time zone,
	CONSTRAINT "document_scope" UNIQUE("project_id","id"),
	CONSTRAINT "document_positive_versions" CHECK ("documents"."version" > 0 and "documents"."visibility_epoch" > 0),
	CONSTRAINT "document_title" CHECK (("documents"."title" is not null or "documents"."deleted_at" is not null)
      and char_length("documents"."title") between 1 and 160 and "documents"."title" = btrim("documents"."title")),
	CONSTRAINT "document_deletion" CHECK (("documents"."deleted_at" is null) = ("documents"."deleted_by" is null)
      and ("documents"."deleted_at" is null and "documents"."purge_after" is null
        or "documents"."deleted_at" is not null and "documents"."folder_id" is null
          and (("documents"."title" is null and "documents"."purge_after" is null) or
               ("documents"."title" is not null and "documents"."purge_after" is not null and "documents"."purge_after" >= "documents"."deleted_at"))))
);
--> statement-breakpoint
ALTER TABLE "document_activity" ADD CONSTRAINT "document_activity_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_activity" ADD CONSTRAINT "document_activity_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_file_bindings" ADD CONSTRAINT "document_file_scope" FOREIGN KEY ("project_id","file_id") REFERENCES "public"."stored_files"("project_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_file_bindings" ADD CONSTRAINT "document_file_document" FOREIGN KEY ("project_id","document_id") REFERENCES "public"."documents"("project_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_folders" ADD CONSTRAINT "document_folders_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_folders" ADD CONSTRAINT "document_folders_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_folders" ADD CONSTRAINT "document_folder_parent" FOREIGN KEY ("project_id","parent_id") REFERENCES "public"."document_folders"("project_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_search_content" ADD CONSTRAINT "document_search_scope" FOREIGN KEY ("project_id","document_id") REFERENCES "public"."documents"("project_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_states" ADD CONSTRAINT "document_states_last_editor_id_user_id_fk" FOREIGN KEY ("last_editor_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_states" ADD CONSTRAINT "document_state_scope" FOREIGN KEY ("project_id","document_id") REFERENCES "public"."documents"("project_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_deleted_by_user_id_fk" FOREIGN KEY ("deleted_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "document_folder" FOREIGN KEY ("project_id","folder_id") REFERENCES "public"."document_folders"("project_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "document_operation_receipt" ON "document_activity" USING btree ("project_id","actor_id","operation_id") WHERE "document_activity"."operation_id" is not null;--> statement-breakpoint
CREATE INDEX "document_activity_subject" ON "document_activity" USING btree ("project_id","subject_id","occurred_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "document_files_by_document" ON "document_file_bindings" USING btree ("document_id");--> statement-breakpoint
CREATE INDEX "document_folder_parent_idx" ON "document_folders" USING btree ("project_id","parent_id");--> statement-breakpoint
CREATE INDEX "document_search_tsv" ON "document_search_content" USING gin ("tsv");--> statement-breakpoint
CREATE INDEX "document_live_folder" ON "documents" USING btree ("project_id","folder_id") WHERE "documents"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "document_purge_due" ON "documents" USING btree ("purge_after") WHERE "documents"."deleted_at" is not null and "documents"."purge_after" is not null;