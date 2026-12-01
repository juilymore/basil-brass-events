import { NextResponse } from "next/server";
import { rateLimit } from "./util";

export const json = (body: unknown, status = 200) => NextResponse.json(body, { status });

export const errorBody = (code: string, message: string, how_to_fix = "") => ({
  ok: false,
  issues: [{ severity: "error", sheet: null, row: null, column: null, code, message, how_to_fix }],
  error: { code, message },
});

export function clientIp(req: Request): string {
  return (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
}

export function limited(req: Request, bucket: string, max: number): boolean {
  return !rateLimit(`${bucket}:${clientIp(req)}`, max);
}

/** Wrap a handler so nothing leaks as an unhandled 500 page; always JSON. */
export function safe<A extends unknown[]>(fn: (...a: A) => Promise<Response>) {
  return async (...a: A): Promise<Response> => {
    try {
      return await fn(...a);
    } catch (e) {
      const msg = (e as Error).message ?? "unexpected error";
      const infra = /DATABASE_URL|fetch failed|ECONN|timeout|neon/i.test(msg);
      return json(errorBody(infra ? "SERVICE_UNAVAILABLE" : "INTERNAL_ERROR", infra ? "A backing service is temporarily unavailable. Please retry." : "Unexpected error. Nothing was sent."), infra ? 503 : 500);
    }
  };
}
