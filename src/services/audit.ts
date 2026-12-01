import { getDb } from "@/db/client";
import { auditLog } from "@/db/schema";
import { redactEmails } from "@/lib/util";

/** Append-only audit trail. Emails in details are masked (R20). */
export async function audit(eventRun: string | null, actor: string, action: string, detail?: unknown) {
  try {
    const safe = detail === undefined ? null : JSON.parse(redactEmails(JSON.stringify(detail)));
    await getDb().insert(auditLog).values({ eventRun, actor, action, detail: safe });
  } catch {
    // auditing must never break the pipeline
  }
}
