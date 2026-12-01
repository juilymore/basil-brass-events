CREATE TABLE "audit_log" (
	"id" serial PRIMARY KEY NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"event_run" text,
	"actor" text NOT NULL,
	"action" text NOT NULL,
	"detail" jsonb
);
--> statement-breakpoint
CREATE TABLE "eval_runs" (
	"id" serial PRIMARY KEY NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"summary" jsonb NOT NULL,
	"results" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "events" (
	"id" text PRIMARY KEY NOT NULL,
	"run_code" text NOT NULL,
	"event_id" text DEFAULT 'NO-EVENT-ID' NOT NULL,
	"name" text DEFAULT 'Untitled event' NOT NULL,
	"capacity" integer,
	"host_email" text,
	"reminder_gap_min" integer,
	"window_min" integer,
	"status" text DEFAULT 'Details received' NOT NULL,
	"host_note" text,
	"uploader_email" text,
	"source_filename" text,
	"first_email_at" timestamp with time zone,
	"window_closes_at" timestamp with time zone,
	"finalized_at" timestamp with time zone,
	"archived" boolean DEFAULT false NOT NULL,
	"superseded_by" text,
	"flagged" text,
	"source" text DEFAULT 'upload' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "capacity_pos" CHECK ("events"."capacity" > 0),
	CONSTRAINT "window_gt_gap" CHECK ("events"."window_min" > "events"."reminder_gap_min")
);
--> statement-breakpoint
CREATE TABLE "final_results" (
	"event_run" text PRIMARY KEY NOT NULL,
	"lines" jsonb NOT NULL,
	"total" integer NOT NULL,
	"dietary" jsonb NOT NULL,
	"caterer_draft" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "guests" (
	"event_run" text NOT NULL,
	"guest_id" text NOT NULL,
	"position" integer NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"is_vip" boolean DEFAULT false NOT NULL,
	"state" text DEFAULT 'INVITED' NOT NULL,
	"reply_order" integer,
	"reminders_sent" integer DEFAULT 0 NOT NULL,
	"clarifications_sent" integer DEFAULT 0 NOT NULL,
	"last_reply_at" timestamp with time zone,
	"final_status" text,
	"seats" integer DEFAULT 0 NOT NULL,
	"plus_ones" integer DEFAULT 0 NOT NULL,
	"flag" text,
	"escalation_acked" boolean DEFAULT false NOT NULL,
	CONSTRAINT "guests_event_run_guest_id_pk" PRIMARY KEY("event_run","guest_id"),
	CONSTRAINT "reminders_max" CHECK ("guests"."reminders_sent" between 0 and 2),
	CONSTRAINT "clarifications_max" CHECK ("guests"."clarifications_sent" between 0 and 1)
);
--> statement-breakpoint
CREATE TABLE "inbound_messages" (
	"id" serial PRIMARY KEY NOT NULL,
	"gmail_id" text,
	"source" text DEFAULT 'gmail' NOT NULL,
	"event_run" text,
	"guest_id" text,
	"from_addr" text,
	"subject" text,
	"raw_text" text,
	"clean_text" text,
	"match_status" text DEFAULT 'matched' NOT NULL,
	"received_at" timestamp with time zone NOT NULL,
	"classification" jsonb,
	"processed" boolean DEFAULT false NOT NULL,
	"after_window" boolean DEFAULT false NOT NULL,
	"note" text,
	CONSTRAINT "inbound_messages_gmail_id_unique" UNIQUE("gmail_id")
);
--> statement-breakpoint
CREATE TABLE "outbound_emails" (
	"id" serial PRIMARY KEY NOT NULL,
	"idempotency_key" text NOT NULL,
	"event_run" text,
	"guest_id" text,
	"type" text NOT NULL,
	"to_addr" text NOT NULL,
	"reply_to" text,
	"subject" text NOT NULL,
	"body_text" text NOT NULL,
	"body_html" text,
	"status" text DEFAULT 'queued' NOT NULL,
	"provider_id" text,
	"error" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"claimed_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	CONSTRAINT "outbound_emails_idempotency_key_unique" UNIQUE("idempotency_key")
);
--> statement-breakpoint
CREATE TABLE "people" (
	"id" serial PRIMARY KEY NOT NULL,
	"event_run" text NOT NULL,
	"guest_id" text NOT NULL,
	"is_plus_one" boolean DEFAULT false NOT NULL,
	"dietary_tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"dietary_note" text
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "validation_issues" (
	"id" serial PRIMARY KEY NOT NULL,
	"event_run" text NOT NULL,
	"severity" text NOT NULL,
	"sheet" text,
	"row" integer,
	"column" text,
	"code" text NOT NULL,
	"message" text NOT NULL,
	"how_to_fix" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "guests" ADD CONSTRAINT "guests_event_run_events_id_fk" FOREIGN KEY ("event_run") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_run_idx" ON "audit_log" USING btree ("event_run");--> statement-breakpoint
CREATE INDEX "events_event_id_idx" ON "events" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "events_run_code_idx" ON "events" USING btree ("run_code");--> statement-breakpoint
CREATE INDEX "outbound_run_idx" ON "outbound_emails" USING btree ("event_run");--> statement-breakpoint
CREATE INDEX "outbound_status_idx" ON "outbound_emails" USING btree ("status");--> statement-breakpoint
CREATE INDEX "people_guest_idx" ON "people" USING btree ("event_run","guest_id");--> statement-breakpoint
CREATE INDEX "vi_run_idx" ON "validation_issues" USING btree ("event_run");