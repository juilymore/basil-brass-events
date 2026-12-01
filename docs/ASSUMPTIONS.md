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
| A-31 | T0 (`first_email_at`) | The moment the invitation batch is queued (right after validation passes), not when each mail is actually delivered. Sends are throttled to about 1.7/s, so a 120-guest list finishes inviting within ~70 s; the window is measured from T0 for everyone. Supersedes the "when sent" wording in A-08. |
| A-32 | OPTED_OUT is sticky | Once someone asks us to stop, a later "yes" does not re-enrol them (safe direction, R3). DECLINED can still change to ATTENDING while the window is open. |
| A-33 | Unclear follow-up after a clear answer | A vague later message ("maybe my colleague too") never overrides an earlier clear ATTENDING or DECLINED and never triggers a clarification or any mail to a decliner. |
| A-34 | Window boundary | A reply received at or after `window_closes_at` is late (stored, not counted). A reply 1 ms before counts. |
| A-35 | Blank `vip` cell | Treated as invalid (the brief lists the accepted values), with a clear message, not silently "No". |
| A-36 | HTTP status for a bad upload | 422 with `{ok:false, issues[], error}`. Wrong content type 415, too large 413, rate limited 429, bad JSON 400. Never an HTML error page. |
| A-37 | Dry run | `POST /api/events?dry_run=1` (or form field) validates and previews without saving or sending. The UI uses it for "Check file", then posts again to confirm. A script posting without `dry_run` gets the full run immediately. |
| A-38 | Final email with no dietary requirements | The block still contains the heading, followed by the single line `None`. |
| A-39 | Offline classifier | Without `GEMINI_API_KEY` a deterministic classifier (`src/domain/heuristic.ts`) reads replies so the system still works and evals are reproducible. With a key, Gemini is primary and the same code backstops apply. If Gemini is configured but unreachable, the reply stays unprocessed and is retried on the next tick; at window close an unreadable reply counts as unclear. |
| A-40 | Reply order | Assigned when a reply is processed, in received-time order. A guest who changes from DECLINED to ATTENDING gets a new, later position; a guest who updates a yes keeps their original position. |
| A-41 | Re-matching replies | Replies are matched by the plus-tag in Reply-To (`inbox+<run>.<position>@...`), else by sender address plus `[EV-xx]` in the subject. The sender must equal the roster address; otherwise the message is stored as `unmatched` and never acted on. |
| A-42 | Ticks from the dashboard | `/api/tick` accepts unauthenticated calls (rate limited to 20/min per IP) because the dashboard polls it and a tick only performs work that is already due. Cron callers use `CRON_SECRET` and are not limited. |
| A-43 | Test mailer | `MAIL_PROVIDER=capture` marks mail as sent without delivering it. It is refused when `VERCEL_ENV=production`. Evals run with it so they can never reach a real inbox. |
