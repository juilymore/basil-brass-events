import { describe, expect, it } from "vitest";
import { allocate } from "@/domain/allocate";
import { buildFinalText, countDietary, parseFinalText } from "@/domain/finalText";
import { cleanReply, isAutoReply, isOptOut } from "@/domain/replies";
import { heuristicUnderstand } from "@/domain/heuristic";
import { validateWorkbook } from "@/domain/validate";
import { makeWorkbook, makeGuests, defaultEvent } from "@/evals/harness";

describe("allocate", () => {
  it("never exceeds capacity and prefers VIPs", () => {
    const r = allocate(3, [
      { guestId: "N1", isVip: false, replyOrder: 1, seats: 2 },
      { guestId: "V1", isVip: true, replyOrder: 2, seats: 2 },
    ]);
    expect(r.attending.map((p) => p.guestId)).toEqual(["V1"]);
    expect(r.waitlisted.map((p) => p.guestId)).toEqual(["N1"]);
  });
  it("fits a later smaller party", () => {
    const r = allocate(5, [
      { guestId: "A", isVip: false, replyOrder: 1, seats: 4 },
      { guestId: "B", isVip: false, replyOrder: 2, seats: 3 },
      { guestId: "C", isVip: false, replyOrder: 3, seats: 1 },
    ]);
    expect(r.attending.map((p) => p.guestId)).toEqual(["A", "C"]);
  });
});

describe("final text", () => {
  it("matches the brief and round-trips", () => {
    const lines = [
      { guestId: "G001", status: "ATTENDING" as const, seats: 2 },
      { guestId: "G002", status: "NO_REPLY" as const, seats: 0 },
    ];
    const text = buildFinalText(lines, [{ label: "Vegetarian", count: 1 }]);
    expect(text).toBe("G001 | ATTENDING | 2\nG002 | NO_REPLY | 0\n\nTotal headcount (including plus-ones): 2\n\nDietary requirements:\nVegetarian: 1");
    expect(parseFinalText(text).lines).toEqual(lines);
  });
  it("counts dietary per person", () => {
    expect(countDietary([{ dietaryTags: ["vegan"], dietaryNote: null }, { dietaryTags: ["vegan"], dietaryNote: null }])).toEqual([{ label: "Vegan", count: 2 }]);
  });
});

describe("replies", () => {
  it("strips quoted text", () => {
    expect(cleanReply("Yes\n\nOn Tue, 1 Dec 2026 at 10:00, X <x@y.com> wrote:\n> Will you be joining us?")).toBe("Yes");
  });
  it("detects opt-out and auto replies", () => {
    expect(isOptOut("please stop emailing me")).toBe(true);
    expect(isOptOut("yes see you there")).toBe(false);
    expect(isAutoReply({ from: "mailer-daemon@x.com" })).toBe(true);
    expect(isAutoReply({ headers: { "Auto-Submitted": "auto-replied" } })).toBe(true);
  });
  it("understands a simple rsvp", () => {
    const u = heuristicUnderstand("Yes, plus my wife, she's vegetarian");
    expect(u.intent).toBe("attending");
    expect(u.plus_ones).toBe(1);
  });
});

describe("validateWorkbook never throws", () => {
  it("accepts a good workbook", () => {
    const r = validateWorkbook(makeWorkbook({ guests: makeGuests(3), event: defaultEvent() }), "a.xlsx");
    expect(r.ok).toBe(true);
    expect(r.guests).toHaveLength(3);
  });
  it("rejects garbage with structured issues", () => {
    const r = validateWorkbook(Buffer.from("nope"), "a.xlsx");
    expect(r.ok).toBe(false);
    expect(r.issues[0].how_to_fix).toBeTruthy();
  });
});
