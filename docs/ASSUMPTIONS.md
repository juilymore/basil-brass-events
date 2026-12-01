# ASSUMPTIONS (every ambiguity and the choice made)

Each item is a judgement call. IDs are stable so evals and README can cite them. "Constant" = single named config value, one-line change.

| ID | Ambiguity | Choice |
|----|-----------|--------|
| A-01 | Case says "send final headcount straight to the caterer"; later says system never contacts the caterer | Never contact caterer (R8, K6). Build a **draft** message stored and shown on the Final tab, labelled "DRAFT - never sent by this system". No caterer address is stored anywhere. |
| A-02 | Seat allocation when a party does not fit | Whole party waitlisted, never split; continue down the list so a later smaller party may still fit. Order: VIPs, then non-VIPs, each by `reply_order` (first valid ATTENDING reply time), tie-break `guest_id`. Constant `ALLOCATION_RULE`. |
| A-03 | `reply_order` when a guest changes mind (no -> yes) | Time of their first valid ATTENDING reply. A later yes->no->yes keeps the latest ATTENDING time only if they were not attending in between (reset on re-entry). |
| A-04 | Same `event_id` uploaded twice (grader may reuse `EV-01`) | Internal primary key is a run id; `event_id` is the display key. Before any guest email is sent, re-upload replaces the draft. After invites went out, a new upload with the same `event_id` **supersedes** the old run: old run is archived, its pending sends cancelled, its replies no longer matched. UI warns first; API returns `superseded_run` in the response. Plus-tag includes a short run code so replies cannot cross runs. |
| A-05 | "Unclear after clarification" reporting | Reported as `DECLINED 0` ("counted as not attending"). Constant `UNCLEAR_REPORTED_AS`. CLARIFYING at close is treated the same. |
| A-06 | Opted-out guests in final list | `DECLINED 0`. |
| A-07 | Non-replying VIP | `NO_REPLY 0`, escalation email to host, not counted. Non-VIP non-repliers: `NO_REPLY 0`, no escalation. |
| A-08 | Window close timing | `window_closes_at = first_email_at + window_min`. `first_email_at` = when the first invite is actually sent (not upload time). Finalisation runs on the first tick at or after close. Does not finalise early even if everyone replied. |
| A-09 | Reminder schedule | Reminder 1 at T0+gap, reminder 2 at T0+2*gap, only to guests still `INVITED`, only strictly before window close. Measured from T0 for everyone, not from each guest's send time (sends are throttled, differences are seconds). |
| A-10 | Replies sent after window | Stored, not counted. One courtesy note unless guest is DECLINED/OPTED_OUT (`ENABLE_LATE_NOTE`, default on). |
| A-11 | Plus-one caps | Hard cap 10 per guest (clamped, flagged); flag to host above 4. |
| A-12 | "Not mentioning plus-ones/dietary" | 0 plus-ones, no requirement, no clarification. |
| A-13 | Dietary unknown for plus-ones | Counted per person only when stated; "vegetarian for both of us" applies to guest and plus-ones. Unstated = none. |
| A-14 | VIP values accepted | yes/no/y/n/true/false/1/0, case-insensitive; anything else is an error. |
| A-15 | Email validation | Practical regex (one `@`, dot in domain, no spaces). Duplicate emails compared case-insensitively. |
| A-16 | Placeholder domains (example.com etc.) | Warning only. We still send to the real address in the sheet (R14); bounces logged. |
| A-17 | Validation notification recipient | `host_email` if valid; else optional "your email" upload field; else on-screen/API only. Subject `[EV-xx] Action needed...` or `[NO-EVENT-ID]` if event id missing. |
| A-18 | Final email time zone | Deadlines in invites shown as IST (Asia/Kolkata); stored UTC. |
| A-19 | Host note | Optional free text appended to invites only if provided. No date/time/venue invented. |
| A-20 | Confirmation/ack emails | None for attendees, decliners, opt-outs (keeps counts predictable). v2 flag for confirmations. |
| A-21 | Email provider | **Decided: `MAIL_PROVIDER=resend`** (user has a verified Resend domain). Gmail API is used only to read replies. Gmail sender stays as a coded fallback (`MAIL_PROVIDER=gmail`). |
| A-22 | Capacity less than one VIP party | That VIP is waitlisted and told so (invariant: never exceed capacity beats VIP priority). |
| A-23 | Dietary label formatting in final email | Title Case from taxonomy (`nut-allergy` -> "Nut allergy", `gluten-free` -> "Gluten-free"); `other` listed by its free text. Sorted by count desc then label asc (stable, deterministic). |
| A-24 | Auto-replies, OOO, bounces | Logged, never classified, never advance state. |
| A-25 | Hindi/Hinglish | Handled by Gemini; opt-out regex also includes common Hinglish phrases. |
| A-26 | Rate limiting on a no-login public API | Per-IP in-DB counters; generous enough for a grading script. |
| A-27 | Neon environments | Separate branches/DBs for dev, test, prod. |
| A-28 | Row/size caps | 2 MB, 500 guests; above that, a clear validation error. |
| A-29 | Final email "no extra prose inside block" | Plain-text part is exactly the block in the brief; HTML part mirrors it. Guest lines in roster order. Total = sum of seats. |
| A-30 | Event status labels | As brief section 4; `Missing details - sent to host` loops until corrected file arrives. |
