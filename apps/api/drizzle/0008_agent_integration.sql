CREATE TYPE "public"."agent_client" AS ENUM('claude-code', 'codex', 'antigravity', 'cursor');--> statement-breakpoint
CREATE TYPE "public"."agent_preset" AS ENUM('reader', 'contributor');--> statement-breakpoint
CREATE TYPE "public"."agent_status" AS ENUM('active', 'disabled', 'revoked');--> statement-breakpoint
CREATE TABLE "agent_credentials" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agent_id" text NOT NULL,
	"project_id" uuid NOT NULL,
	"public_id" varchar(16) NOT NULL,
	"secret_hash" "bytea" NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"revoked_by" text,
	"revoke_reason" text,
	"last_used_at" timestamp with time zone,
	"last_client_name" varchar(80),
	CONSTRAINT "agent_credentials_public_id_unique" UNIQUE("public_id"),
	CONSTRAINT "agent_credentials_secret_hash_unique" UNIQUE("secret_hash"),
	CONSTRAINT "agent_credentials_hash_size" CHECK (octet_length("agent_credentials"."secret_hash") = 32)
);
--> statement-breakpoint
CREATE TABLE "agent_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"agent_id" text NOT NULL,
	"actor_id" text NOT NULL,
	"action" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agents" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"registered_by" text NOT NULL,
	"registrar_membership_user_id" text,
	"name" varchar(80) NOT NULL,
	"client" "agent_client" NOT NULL,
	"preset" "agent_preset" DEFAULT 'contributor' NOT NULL,
	"status" "agent_status" DEFAULT 'active' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"disabled_at" timestamp with time zone,
	"disabled_by" text,
	"revoked_at" timestamp with time zone,
	"revoked_by" text,
	CONSTRAINT "agents_project_scope" UNIQUE("project_id","id"),
	CONSTRAINT "agents_valid_registrar" CHECK (
    ("agents"."registrar_membership_user_id" is null and "agents"."status" = 'revoked')
    or ("agents"."registrar_membership_user_id" is not null
        and "agents"."registrar_membership_user_id" = "agents"."registered_by")
  )
);
--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "principal_kind" text DEFAULT 'human' NOT NULL;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "claimed_by" text;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "claimed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "claim_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "claim_epoch" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "claim_note" varchar(200);--> statement-breakpoint
ALTER TABLE "agent_credentials" ADD CONSTRAINT "agent_credentials_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_credentials" ADD CONSTRAINT "agent_credentials_revoked_by_user_id_fk" FOREIGN KEY ("revoked_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_credentials" ADD CONSTRAINT "agent_credentials_scope" FOREIGN KEY ("project_id","agent_id") REFERENCES "public"."agents"("project_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_events" ADD CONSTRAINT "agent_events_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_events" ADD CONSTRAINT "agent_events_scope" FOREIGN KEY ("project_id","agent_id") REFERENCES "public"."agents"("project_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agents" ADD CONSTRAINT "agents_id_user_id_fk" FOREIGN KEY ("id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agents" ADD CONSTRAINT "agents_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agents" ADD CONSTRAINT "agents_registered_by_user_id_fk" FOREIGN KEY ("registered_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agents" ADD CONSTRAINT "agents_disabled_by_user_id_fk" FOREIGN KEY ("disabled_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agents" ADD CONSTRAINT "agents_revoked_by_user_id_fk" FOREIGN KEY ("revoked_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agents" ADD CONSTRAINT "agents_live_registrar_membership" FOREIGN KEY ("project_id","registrar_membership_user_id") REFERENCES "public"."project_memberships"("project_id","user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agent_credentials_by_agent" ON "agent_credentials" USING btree ("project_id","agent_id");--> statement-breakpoint
CREATE INDEX "agent_events_by_agent" ON "agent_events" USING btree ("project_id","agent_id","at");--> statement-breakpoint
CREATE UNIQUE INDEX "agents_project_name" ON "agents" USING btree ("project_id",lower("name"));--> statement-breakpoint
CREATE INDEX "agents_registrar_membership" ON "agents" USING btree ("project_id","registrar_membership_user_id");--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_claim_agent_scope" FOREIGN KEY ("project_id","claimed_by") REFERENCES "public"."agents"("project_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tasks_claimed_by" ON "tasks" USING btree ("project_id","claimed_by") WHERE "tasks"."claimed_by" is not null;--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_principal_kind" CHECK ("user"."principal_kind" in ('human', 'agent'));--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_agent_email" CHECK (("user"."principal_kind" = 'agent') = (lower("user"."email") like '%@agents.probu.invalid'));--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_claim_state" CHECK (
      "tasks"."claim_epoch" >= 0
      and ("tasks"."claimed_by" is null) = ("tasks"."claim_expires_at" is null)
      and ("tasks"."claimed_by" is null) = ("tasks"."claimed_at" is null)
      and ("tasks"."claimed_by" is not null or "tasks"."claim_note" is null)
    );
--> statement-breakpoint
CREATE FUNCTION "probu_keep_principal_kind"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.principal_kind IS DISTINCT FROM OLD.principal_kind THEN
    RAISE EXCEPTION 'Principal kind is immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "user_principal_kind_immutable"
BEFORE UPDATE OF principal_kind ON "user"
FOR EACH ROW EXECUTE FUNCTION "probu_keep_principal_kind"();
--> statement-breakpoint
CREATE FUNCTION "probu_require_principal_kind"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  principal text;
BEGIN
  principal := to_jsonb(NEW) ->> TG_ARGV[0];
  IF NOT EXISTS (SELECT 1 FROM "user" WHERE id = principal AND principal_kind = TG_ARGV[1]) THEN
    RAISE EXCEPTION 'Ineligible principal' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "session_human_principal"
BEFORE INSERT OR UPDATE OF user_id ON "session"
FOR EACH ROW EXECUTE FUNCTION "probu_require_principal_kind"('user_id', 'human');
--> statement-breakpoint
CREATE TRIGGER "account_human_principal"
BEFORE INSERT OR UPDATE OF user_id ON "account"
FOR EACH ROW EXECUTE FUNCTION "probu_require_principal_kind"('user_id', 'human');
--> statement-breakpoint
CREATE TRIGGER "membership_human_principal"
BEFORE INSERT OR UPDATE OF user_id ON "project_memberships"
FOR EACH ROW EXECUTE FUNCTION "probu_require_principal_kind"('user_id', 'human');
--> statement-breakpoint
CREATE TRIGGER "agents_agent_principal"
BEFORE INSERT OR UPDATE OF id ON "agents"
FOR EACH ROW EXECUTE FUNCTION "probu_require_principal_kind"('id', 'agent');
--> statement-breakpoint
CREATE FUNCTION "probu_keep_agent_attribution"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.registered_by IS DISTINCT FROM OLD.registered_by OR NEW.project_id IS DISTINCT FROM OLD.project_id THEN
    RAISE EXCEPTION 'Agent attribution is immutable' USING ERRCODE = '23514';
  END IF;
  IF OLD.status = 'revoked' AND (NEW.status <> 'revoked' OR NEW.registrar_membership_user_id IS DISTINCT FROM OLD.registrar_membership_user_id AND NEW.registrar_membership_user_id IS NOT NULL) THEN
    RAISE EXCEPTION 'Revoked agent cannot be restored' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "agents_attribution_immutable"
BEFORE UPDATE ON "agents"
FOR EACH ROW EXECUTE FUNCTION "probu_keep_agent_attribution"();
