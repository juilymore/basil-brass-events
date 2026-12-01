export type Severity = "error" | "warning";

export type Issue = {
  severity: Severity;
  sheet: string | null;
  row: number | null;
  column: string | null;
  code: string;
  message: string;
  how_to_fix: string;
};

export type ParsedGuest = { row: number; guest_id: string; name: string; email: string; vip: boolean };

export type ParsedEvent = {
  event_id: string;
  event_name: string;
  venue_capacity: number;
  host_email: string;
  reminder_gap_minutes: number;
  rsvp_window_minutes: number;
};

export type ValidationResult = {
  ok: boolean;
  issues: Issue[];
  guests: ParsedGuest[];
  event: ParsedEvent | null;
  /** event id to use in subjects; "NO-EVENT-ID" when missing */
  subjectEventId: string;
  hostEmail: string | null;
};

export const EVENT_STATUS = {
  RECEIVED: "Details received",
  MISSING: "Missing details - sent to host",
  CONFIRMED: "Details confirmed",
  EMAILS_SENT: "Guest emails sent",
  COLLECTING: "Collecting RSVPs",
  FINALISED: "Guests finalised",
  READY: "Event ready",
} as const;
export type EventStatus = (typeof EVENT_STATUS)[keyof typeof EVENT_STATUS];

export type GuestState =
  | "INVITED" | "ATTENDING" | "DECLINED" | "OPTED_OUT" | "CLARIFYING" | "UNCLEAR_FINAL";
export type FinalStatus = "ATTENDING" | "DECLINED" | "WAITLISTED" | "NO_REPLY";

export const DIETARY_TAXONOMY = [
  "vegetarian", "vegan", "jain", "gluten-free", "dairy-free", "egg-free", "nut-allergy",
  "shellfish-allergy", "halal", "kosher", "no-beef", "no-pork", "diabetic", "other",
] as const;
export type DietaryTag = (typeof DIETARY_TAXONOMY)[number];

export type PersonUnderstanding = { who: "guest" | "plus_one"; dietary_tags: DietaryTag[]; dietary_note: string | null };

export type Understanding = {
  intent: "attending" | "declined" | "opt_out" | "unclear";
  plus_ones: number | null;
  plus_ones_unclear: boolean;
  people: PersonUnderstanding[];
  confidence: number;
  what_is_unclear: string[];
  source: "gemini" | "heuristic" | "regex" | "unavailable";
  flags?: string[];
};
