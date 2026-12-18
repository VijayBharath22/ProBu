CREATE TYPE "public"."project_color" AS ENUM('teal', 'yellow', 'orange', 'purple');--> statement-breakpoint
CREATE TYPE "public"."project_event_type" AS ENUM('created', 'updated', 'invitation_created', 'invitation_revoked', 'joined', 'left');--> statement-breakpoint
CREATE TYPE "public"."project_icon" AS ENUM('square', 'book-open', 'folder', 'sparkles');--> statement-breakpoint
CREATE TABLE "human_project_preferences" (
	"user_id" text PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "project_invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"digest" varchar(64) NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_by" text,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "project_invitations_digest_unique" UNIQUE("digest"),
	CONSTRAINT "project_invitations_project_id_key" UNIQUE("project_id","id"),
	CONSTRAINT "project_invitations_expiry" CHECK ("project_invitations"."expires_at" > "project_invitations"."created_at"),
	CONSTRAINT "project_invitations_revocation" CHECK (("project_invitations"."revoked_by" is null) = ("project_invitations"."revoked_at" is null))
);
--> statement-breakpoint
CREATE TABLE "project_lifecycle_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"actor_id" text NOT NULL,
	"type" "project_event_type" NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"invitation_id" uuid
);
--> statement-breakpoint
CREATE TABLE "project_memberships" (
	"project_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	"invitation_id" uuid,
	CONSTRAINT "project_memberships_project_id_user_id_pk" PRIMARY KEY("project_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(80) NOT NULL,
	"description" varchar(500) NOT NULL,
	"icon" "project_icon" NOT NULL,
	"color" "project_color" NOT NULL,
	"created_by" text NOT NULL,
	"updated_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"creation_key" uuid NOT NULL,
	"creation_fingerprint" varchar(64) NOT NULL,
	CONSTRAINT "projects_creator_creation_key" UNIQUE("created_by","creation_key"),
	CONSTRAINT "projects_nonempty_name" CHECK (length(trim("projects"."name")) > 0),
	CONSTRAINT "projects_positive_version" CHECK ("projects"."version" > 0)
);
--> statement-breakpoint
ALTER TABLE "human_project_preferences" ADD CONSTRAINT "human_project_preferences_membership" FOREIGN KEY ("project_id","user_id") REFERENCES "public"."project_memberships"("project_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_invitations" ADD CONSTRAINT "project_invitations_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_invitations" ADD CONSTRAINT "project_invitations_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_invitations" ADD CONSTRAINT "project_invitations_revoked_by_user_id_fk" FOREIGN KEY ("revoked_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_lifecycle_events" ADD CONSTRAINT "project_lifecycle_events_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_lifecycle_events" ADD CONSTRAINT "project_lifecycle_events_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_lifecycle_events" ADD CONSTRAINT "project_lifecycle_scoped_invitation" FOREIGN KEY ("project_id","invitation_id") REFERENCES "public"."project_invitations"("project_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_memberships" ADD CONSTRAINT "project_memberships_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_memberships" ADD CONSTRAINT "project_memberships_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_memberships" ADD CONSTRAINT "project_memberships_scoped_invitation" FOREIGN KEY ("project_id","invitation_id") REFERENCES "public"."project_invitations"("project_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "project_invitations_project_created" ON "project_invitations" USING btree ("project_id","created_at");--> statement-breakpoint
CREATE INDEX "project_lifecycle_project_time" ON "project_lifecycle_events" USING btree ("project_id","at");--> statement-breakpoint
CREATE INDEX "project_lifecycle_invitation_actor" ON "project_lifecycle_events" USING btree ("invitation_id","actor_id");--> statement-breakpoint
CREATE INDEX "project_memberships_user_project" ON "project_memberships" USING btree ("user_id","project_id");