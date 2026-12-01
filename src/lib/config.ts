/** One-line-change policy constants (see docs/ASSUMPTIONS.md). */
export const ALLOCATION_RULE = "vip-first-then-reply-order-whole-parties" as const;
export const UNCLEAR_REPORTED_AS = "DECLINED" as const; // A-05
export const MAX_REMINDERS = 2;
export const MAX_CLARIFICATIONS = 1;
export const MAX_PLUS_ONES = 10;
export const FLAG_PLUS_ONES_ABOVE = 4;
export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
export const MAX_GUEST_ROWS = 500;
export const TIMEZONE = "Asia/Kolkata";

export const flags = {
  enableLateNote: () => process.env.ENABLE_LATE_NOTE !== "false",
  enableEmailIntake: () => process.env.ENABLE_EMAIL_INTAKE === "true",
};
