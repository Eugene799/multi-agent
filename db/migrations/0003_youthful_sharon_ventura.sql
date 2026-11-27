CREATE TABLE "file_claims" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"path" text NOT NULL,
	"agent_key" text NOT NULL,
	"task_key" text NOT NULL,
	"claimed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "file_patches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"path" text NOT NULL,
	"agent_key" text NOT NULL,
	"task_key" text NOT NULL,
	"status" text DEFAULT 'proposed' NOT NULL,
	"reason" text DEFAULT '' NOT NULL,
	"content" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "run_context" (
	"run_id" uuid PRIMARY KEY NOT NULL,
	"brief" text DEFAULT '' NOT NULL,
	"summary" text DEFAULT '' NOT NULL,
	"decisions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "run_tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"task_key" text NOT NULL,
	"agent_key" text NOT NULL,
	"title" text NOT NULL,
	"instructions" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"priority" integer DEFAULT 0 NOT NULL,
	"phase" text NOT NULL,
	"depends_on" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"max_attempts" integer DEFAULT 2 NOT NULL,
	"timeout_ms" integer DEFAULT 120000 NOT NULL,
	"provider" text,
	"model" text,
	"output" jsonb,
	"error" text,
	"lease_until" timestamp with time zone,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "artifacts" ADD COLUMN "agent_key" text;--> statement-breakpoint
ALTER TABLE "artifacts" ADD COLUMN "task_key" text;--> statement-breakpoint
ALTER TABLE "artifacts" ADD COLUMN "language" text;--> statement-breakpoint
ALTER TABLE "artifacts" ADD COLUMN "checksum" text;--> statement-breakpoint
ALTER TABLE "artifacts" ADD COLUMN "content" text;--> statement-breakpoint
ALTER TABLE "artifacts" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "concurrency" integer DEFAULT 4 NOT NULL;--> statement-breakpoint
ALTER TABLE "file_claims" ADD CONSTRAINT "file_claims_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "file_patches" ADD CONSTRAINT "file_patches_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "run_context" ADD CONSTRAINT "run_context_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "run_tasks" ADD CONSTRAINT "run_tasks_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "file_claims_run_path_idx" ON "file_claims" USING btree ("run_id","path");--> statement-breakpoint
CREATE INDEX "file_patches_run_status_idx" ON "file_patches" USING btree ("run_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "run_tasks_run_key_idx" ON "run_tasks" USING btree ("run_id","task_key");--> statement-breakpoint
CREATE INDEX "run_tasks_run_status_idx" ON "run_tasks" USING btree ("run_id","status");