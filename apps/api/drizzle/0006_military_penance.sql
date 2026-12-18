CREATE TABLE "canvas_activity" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"canvas_id" uuid NOT NULL,
	"actor_id" text NOT NULL,
	"action" text NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "canvas_file_bindings" (
	"project_id" uuid NOT NULL,
	"canvas_id" uuid NOT NULL,
	"file_id" uuid PRIMARY KEY NOT NULL,
	"referenced" boolean DEFAULT false NOT NULL,
	"unreferenced_since" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "canvas_mutations" (
	"project_id" uuid NOT NULL,
	"canvas_id" uuid NOT NULL,
	"actor_id" text NOT NULL,
	"operation_id" uuid NOT NULL,
	"fingerprint" text NOT NULL,
	"receipt" jsonb NOT NULL,
	CONSTRAINT "canvas_mutations_project_id_actor_id_operation_id_pk" PRIMARY KEY("project_id","actor_id","operation_id")
);
--> statement-breakpoint
CREATE TABLE "canvas_states" (
	"project_id" uuid NOT NULL,
	"canvas_id" uuid NOT NULL,
	"body" jsonb NOT NULL,
	"schema_version" integer NOT NULL,
	"revision" bigint NOT NULL,
	CONSTRAINT "canvas_states_project_id_canvas_id_pk" PRIMARY KEY("project_id","canvas_id"),
	CONSTRAINT "canvas_size" CHECK (octet_length("canvas_states"."body"::text)<=8388608)
);
--> statement-breakpoint
CREATE TABLE "canvases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"title" text,
	"visibility" "document_visibility" DEFAULT 'ai_enabled' NOT NULL,
	"visibility_epoch" integer DEFAULT 1 NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_by" text NOT NULL,
	"updated_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"purge_after" timestamp with time zone,
	CONSTRAINT "canvases_project_id_id_unique" UNIQUE("project_id","id"),
	CONSTRAINT "canvas_title" CHECK (("canvases"."title" is not null and length("canvases"."title") between 1 and 160) or "canvases"."deleted_at" is not null)
);
--> statement-breakpoint
ALTER TABLE "canvas_activity" ADD CONSTRAINT "canvas_activity_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "canvas_activity" ADD CONSTRAINT "canvas_activity_project_id_canvas_id_canvases_project_id_id_fk" FOREIGN KEY ("project_id","canvas_id") REFERENCES "public"."canvases"("project_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "canvas_file_bindings" ADD CONSTRAINT "canvas_file_bindings_project_id_canvas_id_canvases_project_id_id_fk" FOREIGN KEY ("project_id","canvas_id") REFERENCES "public"."canvases"("project_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "canvas_file_bindings" ADD CONSTRAINT "canvas_file_bindings_project_id_file_id_stored_files_project_id_id_fk" FOREIGN KEY ("project_id","file_id") REFERENCES "public"."stored_files"("project_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "canvas_mutations" ADD CONSTRAINT "canvas_mutations_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "canvas_mutations" ADD CONSTRAINT "canvas_mutations_project_id_canvas_id_canvases_project_id_id_fk" FOREIGN KEY ("project_id","canvas_id") REFERENCES "public"."canvases"("project_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "canvas_states" ADD CONSTRAINT "canvas_states_project_id_canvas_id_canvases_project_id_id_fk" FOREIGN KEY ("project_id","canvas_id") REFERENCES "public"."canvases"("project_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "canvases" ADD CONSTRAINT "canvases_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "canvases" ADD CONSTRAINT "canvases_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "canvases" ADD CONSTRAINT "canvases_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "canvas_activity_canvas_id_actor_id_occurred_at_index" ON "canvas_activity" USING btree ("canvas_id","actor_id","occurred_at");--> statement-breakpoint
CREATE INDEX "canvas_file_bindings_canvas_id_unreferenced_since_index" ON "canvas_file_bindings" USING btree ("canvas_id","unreferenced_since");--> statement-breakpoint
CREATE INDEX "canvases_project_id_title_id_index" ON "canvases" USING btree ("project_id","title","id") WHERE "canvases"."deleted_at" is null;