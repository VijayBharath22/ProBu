CREATE TABLE "vault_activity" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"actor_id" text NOT NULL,
	"type" text NOT NULL,
	"target_id" uuid,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "vault_environments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"name" text NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vault_environments_project_id_id_unique" UNIQUE("project_id","id"),
	CONSTRAINT "vault_environment_revision" CHECK ("vault_environments"."revision" > 0)
);
--> statement-breakpoint
CREATE TABLE "vault_key_state" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"key_id" text NOT NULL,
	CONSTRAINT "vault_key_state_key_id_unique" UNIQUE("key_id"),
	CONSTRAINT "vault_key_singleton" CHECK ("vault_key_state"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "vault_used_nonces" (
	"key_id" text NOT NULL,
	"nonce" "bytea" NOT NULL,
	CONSTRAINT "vault_used_nonces_key_id_nonce_pk" PRIMARY KEY("key_id","nonce"),
	CONSTRAINT "vault_nonce_length" CHECK (octet_length("vault_used_nonces"."nonce") = 12)
);
--> statement-breakpoint
CREATE TABLE "vault_mutation_receipts" (
	"project_id" uuid NOT NULL,
	"actor_id" text NOT NULL,
	"operation_id" uuid NOT NULL,
	"fingerprint" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vault_mutation_receipts_project_id_actor_id_operation_id_pk" PRIMARY KEY("project_id","actor_id","operation_id")
);
--> statement-breakpoint
CREATE TABLE "vault_secrets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"environment_id" uuid NOT NULL,
	"name" text NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"current_version" integer DEFAULT 1 NOT NULL,
	"created_by" text NOT NULL,
	"updated_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vault_secrets_project_id_environment_id_id_unique" UNIQUE("project_id","environment_id","id"),
	CONSTRAINT "vault_variable_shape" CHECK ("vault_secrets"."name" ~ '^[A-Za-z_][A-Za-z0-9_]{0,127}$' AND "vault_secrets"."revision" > 0 AND "vault_secrets"."current_version" > 0)
);
--> statement-breakpoint
CREATE TABLE "vault_secret_versions" (
	"project_id" uuid NOT NULL,
	"environment_id" uuid NOT NULL,
	"secret_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"actor_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"superseded_at" timestamp with time zone,
	"format" integer NOT NULL,
	"key_id" text NOT NULL,
	"nonce" "bytea" NOT NULL,
	"tag" "bytea" NOT NULL,
	"ciphertext" "bytea" NOT NULL,
	CONSTRAINT "vault_secret_versions_project_id_environment_id_secret_id_number_pk" PRIMARY KEY("project_id","environment_id","secret_id","number"),
	CONSTRAINT "vault_secret_versions_key_id_nonce_unique" UNIQUE("key_id","nonce"),
	CONSTRAINT "vault_version_envelope" CHECK ("vault_secret_versions"."number" > 0 AND "vault_secret_versions"."format" = 1 AND octet_length("vault_secret_versions"."tag") = 16 AND octet_length("vault_secret_versions"."ciphertext") <= 4096)
);
--> statement-breakpoint
ALTER TABLE "vault_activity" ADD CONSTRAINT "vault_activity_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vault_activity" ADD CONSTRAINT "vault_activity_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vault_environments" ADD CONSTRAINT "vault_environments_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vault_environments" ADD CONSTRAINT "vault_environments_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vault_used_nonces" ADD CONSTRAINT "vault_used_nonces_key_id_vault_key_state_key_id_fk" FOREIGN KEY ("key_id") REFERENCES "public"."vault_key_state"("key_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vault_mutation_receipts" ADD CONSTRAINT "vault_mutation_receipts_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vault_mutation_receipts" ADD CONSTRAINT "vault_mutation_receipts_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vault_secrets" ADD CONSTRAINT "vault_secrets_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vault_secrets" ADD CONSTRAINT "vault_secrets_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vault_secrets" ADD CONSTRAINT "vault_secrets_project_id_environment_id_vault_environments_project_id_id_fk" FOREIGN KEY ("project_id","environment_id") REFERENCES "public"."vault_environments"("project_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vault_secret_versions" ADD CONSTRAINT "vault_secret_versions_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vault_secret_versions" ADD CONSTRAINT "vault_secret_versions_project_id_environment_id_secret_id_vault_secrets_project_id_environment_id_id_fk" FOREIGN KEY ("project_id","environment_id","secret_id") REFERENCES "public"."vault_secrets"("project_id","environment_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vault_secret_versions" ADD CONSTRAINT "vault_secret_versions_key_id_nonce_vault_used_nonces_key_id_nonce_fk" FOREIGN KEY ("key_id","nonce") REFERENCES "public"."vault_used_nonces"("key_id","nonce") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "vault_activity_project_id_at_index" ON "vault_activity" USING btree ("project_id","at");--> statement-breakpoint
CREATE INDEX "vault_activity_at_index" ON "vault_activity" USING btree ("at");--> statement-breakpoint
CREATE UNIQUE INDEX "vault_environment_name" ON "vault_environments" USING btree ("project_id",lower("name"));--> statement-breakpoint
CREATE INDEX "vault_mutation_receipts_at_index" ON "vault_mutation_receipts" USING btree ("at");--> statement-breakpoint
CREATE UNIQUE INDEX "vault_variable_name" ON "vault_secrets" USING btree ("project_id","environment_id","name" COLLATE "C");--> statement-breakpoint
CREATE INDEX "vault_version_expiry" ON "vault_secret_versions" USING btree ("superseded_at");--> statement-breakpoint
ALTER TABLE "vault_secrets" ADD CONSTRAINT "vault_current_version_fk" FOREIGN KEY ("project_id", "environment_id", "id", "current_version") REFERENCES "vault_secret_versions" ("project_id", "environment_id", "secret_id", "number") DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
INSERT INTO "vault_environments" ("project_id", "name", "created_by") SELECT "id", 'Development', "created_by" FROM "projects";
