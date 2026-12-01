import {
  pgTable, text, integer, real, boolean, timestamp, jsonb, serial, index, check, primaryKey,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

/** One row per upload "run". `eventId` is the display id (e.g. EV-01); `id` is the internal run id (ASSUMPTIONS A-04). */
export const events = pgTable("events", {
  id: text("id").primaryKey(),
  runCode: text("run_code").notNull(), // short code used in reply-to plus tags
  eventId: text("event_id").notNull().default("NO-EVENT-ID"),
  name: text("name").notNull().default("Untitled event"),
  capacity: integer("capacity"),
  hostEmail: text("host_email"),
  reminderGapMin: real("reminder_gap_min"),
  windowMin: real("window_min"),
  status: text("status").notNull().default("Details received"),
  hostNote: text("host_note"),
  uploaderEmail: text("uploader_email"),
  sourceFilename: text("source_filename"),
  firstEmailAt: timestamp("first_email_at", { withTimezone: true }),
  windowClosesAt: timestamp("window_closes_at", { withTimezone: true }),
  finalizedAt: timestamp("finalized_at", { withTimezone: true }),
  archived: boolean("archived").notNull().default(false),
  supersededBy: text("superseded_by"),
  flagged: text("flagged"),
  source: text("source").notNull().default("upload"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("events_event_id_idx").on(t.eventId),
  index("events_run_code_idx").on(t.runCode),
  check("capacity_pos", sql`${t.capacity} > 0`),
  check("window_gt_gap", sql`${t.windowMin} > ${t.reminderGapMin}`),
]);

export const guests = pgTable("guests", {
  eventRun: text("event_run").notNull().references(() => events.id, { onDelete: "cascade" }),
  guestId: text("guest_id").notNull(),
  position: integer("position").notNull(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  isVip: boolean("is_vip").notNull().default(false),
  state: text("state").notNull().default("INVITED"),
  replyOrder: integer("reply_order"),
  remindersSent: integer("reminders_sent").notNull().default(0),
  clarificationsSent: integer("clarifications_sent").notNull().default(0),
  lastReplyAt: timestamp("last_reply_at", { withTimezone: true }),
  finalStatus: text("final_status"),
  seats: integer("seats").notNull().default(0),
  plusOnes: integer("plus_ones").notNull().default(0),
  flag: text("flag"),
  escalationAcked: boolean("escalation_acked").notNull().default(false),
}, (t) => [
  primaryKey({ columns: [t.eventRun, t.guestId] }),
  check("reminders_max", sql`${t.remindersSent} between 0 and 2`),
  check("clarifications_max", sql`${t.clarificationsSent} between 0 and 1`),
]);

export const people = pgTable("people", {
  id: serial("id").primaryKey(),
  eventRun: text("event_run").notNull(),
  guestId: text("guest_id").notNull(),
  isPlusOne: boolean("is_plus_one").notNull().default(false),
  dietaryTags: text("dietary_tags").array().notNull().default(sql`'{}'::text[]`),
  dietaryNote: text("dietary_note"),
}, (t) => [index("people_guest_idx").on(t.eventRun, t.guestId)]);

export const inboundMessages = pgTable("inbound_messages", {
  id: serial("id").primaryKey(),
  gmailId: text("gmail_id").unique(),
  source: text("source").notNull().default("gmail"), // gmail | api
  eventRun: text("event_run"),
  guestId: text("guest_id"),
  fromAddr: text("from_addr"),
  subject: text("subject"),
  rawText: text("raw_text"),
  cleanText: text("clean_text"),
  matchStatus: text("match_status").notNull().default("matched"), // matched | unmatched | auto_reply
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull(),
  classification: jsonb("classification"),
  processed: boolean("processed").notNull().default(false),
  afterWindow: boolean("after_window").notNull().default(false),
  note: text("note"),
});

export const outboundEmails = pgTable("outbound_emails", {
  id: serial("id").primaryKey(),
  idempotencyKey: text("idempotency_key").notNull().unique(),
  eventRun: text("event_run"),
  guestId: text("guest_id"),
  type: text("type").notNull(),
  toAddr: text("to_addr").notNull(),
  replyTo: text("reply_to"),
  subject: text("subject").notNull(),
  bodyText: text("body_text").notNull(),
  bodyHtml: text("body_html"),
  status: text("status").notNull().default("queued"), // queued | sending | sent | failed | blocked | cancelled
  providerId: text("provider_id"),
  error: text("error"),
  attempts: integer("attempts").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  claimedAt: timestamp("claimed_at", { withTimezone: true }),
  sentAt: timestamp("sent_at", { withTimezone: true }),
}, (t) => [index("outbound_run_idx").on(t.eventRun), index("outbound_status_idx").on(t.status)]);

/** Append-only. */
export const auditLog = pgTable("audit_log", {
  id: serial("id").primaryKey(),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  eventRun: text("event_run"),
  actor: text("actor").notNull(),
  action: text("action").notNull(),
  detail: jsonb("detail"),
}, (t) => [index("audit_run_idx").on(t.eventRun)]);

export const validationIssues = pgTable("validation_issues", {
  id: serial("id").primaryKey(),
  eventRun: text("event_run").notNull(),
  severity: text("severity").notNull(), // error | warning
  sheet: text("sheet"),
  row: integer("row"),
  column: text("column"),
  code: text("code").notNull(),
  message: text("message").notNull(),
  howToFix: text("how_to_fix").notNull(),
}, (t) => [index("vi_run_idx").on(t.eventRun)]);

export const finalResults = pgTable("final_results", {
  eventRun: text("event_run").primaryKey(),
  lines: jsonb("lines").notNull(),
  total: integer("total").notNull(),
  dietary: jsonb("dietary").notNull(),
  catererDraft: text("caterer_draft").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const evalRuns = pgTable("eval_runs", {
  id: serial("id").primaryKey(),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  summary: jsonb("summary").notNull(),
  results: jsonb("results").notNull(),
});

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(), // encrypted for secrets
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
