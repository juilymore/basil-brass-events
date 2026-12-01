import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { errorBody, json, safe } from "@/lib/http";
import { buildAuthUrl, oauthConfigured } from "@/services/gmail";

export const GET = safe(async () => {
  if (!oauthConfigured()) return json(errorBody("OAUTH_NOT_CONFIGURED", "GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and GOOGLE_REDIRECT_URI are not set."), 400);
  const state = randomBytes(16).toString("hex");
  const res = NextResponse.redirect(buildAuthUrl(state));
  res.cookies.set("bb_oauth_state", state, { httpOnly: true, secure: true, sameSite: "lax", maxAge: 600, path: "/" });
  return res;
});
