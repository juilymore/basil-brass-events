import { NextResponse } from "next/server";
import { safe } from "@/lib/http";
import { exchangeCode } from "@/services/gmail";

export const GET = safe(async (req: Request) => {
  const url = new URL(req.url);
  const base = (process.env.APP_BASE_URL || url.origin).replace(/\/$/, "");
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const cookie = (req.headers.get("cookie") ?? "").split(/;\s*/).find((c) => c.startsWith("bb_oauth_state="))?.split("=")[1];
  if (url.searchParams.get("error")) return NextResponse.redirect(`${base}/settings?gmail=denied`);
  if (!code || !state || state !== cookie) return NextResponse.redirect(`${base}/settings?gmail=badstate`);
  try {
    await exchangeCode(code);
    return NextResponse.redirect(`${base}/settings?gmail=connected`);
  } catch {
    return NextResponse.redirect(`${base}/settings?gmail=error`);
  }
});
