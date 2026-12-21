CREATE TABLE "chat_surface_reads" (
	"project_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"surface_id" uuid NOT NULL,
	"sequence" bigint NOT NULL,
	CONSTRAINT "chat_surface_reads_conversation_id_user_id_surface_id_pk" PRIMARY KEY("conversation_id","user_id","surface_id")
);
--> statement-breakpoint
ALTER TABLE "chat_surface_reads" ADD CONSTRAINT "chat_surface_read_membership" FOREIGN KEY ("project_id","user_id") REFERENCES "public"."project_memberships"("project_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_surface_reads" ADD CONSTRAINT "chat_surface_read_message" FOREIGN KEY ("project_id","conversation_id","sequence") REFERENCES "public"."chat_messages"("project_id","conversation_id","sequence") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chat_surface_read_membership_idx" ON "chat_surface_reads" USING btree ("project_id","user_id");