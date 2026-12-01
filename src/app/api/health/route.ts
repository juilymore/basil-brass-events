import { sql } from "drizzle-orm";
import { dbConfigured, getDb } from "@/db/client";
import { safe, json } from "@/lib/http";

export const GET = safe(async () => {
  let db: "ok" | "not_configured" | "error" = "not_configured";
  if (dbConfigured()) {
    try {
      await getDb().execute(sql`select 1`);
      db = "ok";
    } catch {
      db = "error";
    }
  }
  return json({
    ok: true,
    app: "basil-brass-events",
    commit: process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.COMMIT_SHA ?? "dev",
    env: process.env.VERCEL_ENV ?? process.env.NODE_ENV,
    db,
    mailProvider: process.env.MAIL_PROVIDER ?? "unset",
    time: new Date().toISOString(),
  });
});
