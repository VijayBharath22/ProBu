CREATE TYPE "public"."task_priority" AS ENUM('low', 'medium', 'high', 'urgent');--> statement-breakpoint
CREATE TABLE "task_activity" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"task_id" uuid NOT NULL,
	"actor_id" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"action" varchar(32) NOT NULL,
	"operation_id" uuid,
	"fingerprint" varchar(64),
	"details" jsonb,
	CONSTRAINT "task_activity_operation" UNIQUE("project_id","actor_id","operation_id"),
	CONSTRAINT "task_activity_operation_pair" CHECK (("task_activity"."operation_id" is null) = ("task_activity"."fingerprint" is null))
);
--> statement-breakpoint
CREATE TABLE "task_assignees" (
	"task_id" uuid PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "task_boards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"name" varchar(80) NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "task_boards_scope" UNIQUE("project_id","id"),
	CONSTRAINT "task_boards_revision_positive" CHECK ("task_boards"."revision" > 0)
);
--> statement-breakpoint
CREATE TABLE "task_columns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"board_id" uuid NOT NULL,
	"key" varchar(40) NOT NULL,
	"label" varchar(80) NOT NULL,
	"position" integer NOT NULL,
	"complete" boolean DEFAULT false NOT NULL,
	CONSTRAINT "task_columns_scope" UNIQUE("project_id","board_id","id"),
	CONSTRAINT "task_columns_board_key" UNIQUE("board_id","key"),
	CONSTRAINT "task_columns_board_position" UNIQUE("board_id","position"),
	CONSTRAINT "task_columns_position_nonnegative" CHECK ("task_columns"."position" >= 0)
);
--> statement-breakpoint
CREATE TABLE "task_comments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"task_id" uuid NOT NULL,
	"actor_id" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"body" varchar(2000) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "task_label_links" (
	"task_id" uuid NOT NULL,
	"label_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	CONSTRAINT "task_label_links_task_id_label_id_pk" PRIMARY KEY("task_id","label_id")
);
--> statement-breakpoint
CREATE TABLE "task_labels" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"name" varchar(32) NOT NULL,
	"normalized" text NOT NULL,
	CONSTRAINT "task_labels_scope" UNIQUE("project_id","id"),
	CONSTRAINT "task_labels_project_name" UNIQUE("project_id","normalized")
);
--> statement-breakpoint
CREATE TABLE "tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"board_id" uuid NOT NULL,
	"column_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"title" varchar(160) NOT NULL,
	"description" text NOT NULL,
	"priority" "task_priority" NOT NULL,
	"due" date,
	"blocked" boolean DEFAULT false NOT NULL,
	"blocker" varchar(500) NOT NULL,
	"subtasks" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"position" integer NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_by" text NOT NULL,
	"updated_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" text,
	CONSTRAINT "tasks_scope" UNIQUE("project_id","id"),
	CONSTRAINT "tasks_project_number" UNIQUE("project_id","number"),
	CONSTRAINT "tasks_positive_values" CHECK ("tasks"."number" > 0 and "tasks"."version" > 0 and "tasks"."position" >= 0),
	CONSTRAINT "tasks_valid_deletion" CHECK (("tasks"."deleted_at" is null) = ("tasks"."deleted_by" is null)),
	CONSTRAINT "tasks_valid_title" CHECK (length(trim("tasks"."title")) > 0)
);
--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "next_task_number" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "task_activity" ADD CONSTRAINT "task_activity_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_activity" ADD CONSTRAINT "task_activity_task_scope" FOREIGN KEY ("project_id","task_id") REFERENCES "public"."tasks"("project_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_assignees" ADD CONSTRAINT "task_assignees_task_scope" FOREIGN KEY ("project_id","task_id") REFERENCES "public"."tasks"("project_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_assignees" ADD CONSTRAINT "task_assignees_current_membership" FOREIGN KEY ("project_id","user_id") REFERENCES "public"."project_memberships"("project_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_boards" ADD CONSTRAINT "task_boards_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_columns" ADD CONSTRAINT "task_columns_board_scope" FOREIGN KEY ("project_id","board_id") REFERENCES "public"."task_boards"("project_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_comments" ADD CONSTRAINT "task_comments_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_comments" ADD CONSTRAINT "task_comments_task_scope" FOREIGN KEY ("project_id","task_id") REFERENCES "public"."tasks"("project_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_label_links" ADD CONSTRAINT "task_label_links_task_scope" FOREIGN KEY ("project_id","task_id") REFERENCES "public"."tasks"("project_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_label_links" ADD CONSTRAINT "task_label_links_label_scope" FOREIGN KEY ("project_id","label_id") REFERENCES "public"."task_labels"("project_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_labels" ADD CONSTRAINT "task_labels_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_deleted_by_user_id_fk" FOREIGN KEY ("deleted_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_column_scope" FOREIGN KEY ("project_id","board_id","column_id") REFERENCES "public"."task_columns"("project_id","board_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "task_activity_time" ON "task_activity" USING btree ("project_id","task_id","at");--> statement-breakpoint
CREATE INDEX "task_assignees_member" ON "task_assignees" USING btree ("project_id","user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "task_boards_one_default" ON "task_boards" USING btree ("project_id") WHERE "task_boards"."is_default";--> statement-breakpoint
CREATE INDEX "task_comments_time" ON "task_comments" USING btree ("project_id","task_id","at");--> statement-breakpoint
CREATE UNIQUE INDEX "tasks_column_active_position" ON "tasks" USING btree ("column_id","position") WHERE "tasks"."deleted_at" is null;
--> statement-breakpoint
WITH seeded_boards AS (
  INSERT INTO "task_boards" ("project_id", "name", "is_default")
  SELECT "id", 'Tasks', true FROM "projects"
  RETURNING "project_id", "id"
)
INSERT INTO "task_columns" ("project_id", "board_id", "key", "label", "position", "complete")
SELECT b."project_id", b."id", c."key", c."label", c."position", c."complete"
FROM seeded_boards b
CROSS JOIN (VALUES
  ('backlog', 'Backlog', 0, false),
  ('to do', 'To do', 1, false),
  ('in progress', 'In progress', 2, false),
  ('in review', 'In review', 3, false),
  ('done', 'Done', 4, true)
) c("key", "label", "position", "complete");
