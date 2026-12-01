# Basil & Brass Events: RSVP and headcount agent

A host uploads one Excel file. The system emails every guest, chases the silent ones (max two reminders), reads free-text replies, seats people without ever exceeding the venue, and when the RSVP window closes sends the host one `Final headcount` email. No team member chases a single guest. It never contacts the caterer.

- **Live app:** https://basil-brass-events-teal.vercel.app (no login)
- **Case rules:** R1-R22 in [docs/CLAUDE_CODE_PROMPT_BasilBrass.md](docs/CLAUDE_CODE_PROMPT_BasilBrass.md)
- **Assumptions:** every judgement call in [docs/ASSUMPTIONS.md](docs/ASSUMPTIONS.md)
- **Evals:** [evals/traceability.md](evals/traceability.md), dashboard at `/evals`

## How it works

```
Upload .xlsx -> validate (R13) -> invitations queued (outbox) -> tick sends them
                                              |
guest replies (Gmail API poll  OR  POST /api/inbound) -> match to guest -> clean quotes
        -> classify (Gemini + regex backstops) -> state machine -> clarification (once)
                                              |
tick at T0+gap, T0+2gap -> reminders (never-repliers only)
tick at window close -> allocate seats -> waitlist emails -> ESCALATION [Gxxx] -> "Final headcount" -> caterer DRAFT (stored, never sent)
```

```mermaid
flowchart LR
  UI[Next.js UI] --> API
  Script[Script / grader] --> API
  API[/api/*/] --> Domain[Pure domain: validate, allocate, final text, templates]
  API --> Services[Services: events, inbound, tick, outbox]
  Services --> DB[(Neon Postgres)]
  Services --> Gemini[Gemini: reply understanding only]
  Services --> Resend[Resend: outbound]
  Services --> Gmail[Gmail API: inbound replies]
  Cron[cron-job.org every minute] --> Tick[POST /api/tick]
  UI -->|polls ~15s| Tick
```

Key decisions:

- **One idempotent scheduler.** `POST /api/tick` does all time-based work. Vercel Hobby cron is daily only, so an external 1-minute cron, a GitHub Actions backup and the open dashboard all call it. A DB lock keeps ticks from overlapping, and correctness does not depend on the lock: reminders, clarifications and the close pipeline are claimed with atomic `UPDATE ... WHERE` statements, and every email has a unique idempotency key (checked by eval T-012, which runs ticks concurrently *without* the lock).
- **Outbox.** Every email is inserted as `queued`, then sent, then `sent/failed`. Retries cannot double-send.
- **Mailer-boundary guard (R15).** A message may only go to an address in that event's roster or its `host_email`. There is no code path or stored address for a caterer. The guard also refuses guest mail before validation passed, and mail to someone who has since declined or opted out.
- **The LLM only reads.** Gemini sees the event name, guest id and the cleaned reply inside `<guest_reply>` tags, never names or emails. Its output is schema-validated and then passed through code backstops (opt-out regex, plus-one cap, injection flag, low-confidence rule). Seat allocation is a pure function, no LLM.
- **Time.** Stored in UTC, shown in IST. All code uses an injectable clock so the evals can simulate a 45-minute window instantly.

## Using it

**UI:** `/events/new` (drop the file, "Check file", then "Send invitations"), `/` for the list, `/events/[id]` for tabs (Overview, Guests, Emails, Escalations, Final, Audit), `/evals`, `/settings`.

**API** (JSON; errors are always structured, never an HTML 500 page):

| Method + path | Purpose |
|---|---|
| `POST /api/events` | multipart: `file` (.xlsx), optional `uploader_email`, `note`, `dry_run=1`. Returns `{ok, event_id, run_id, status, issues[], message}`. 200 on success, 422 if the file is invalid (nothing sent to guests), 413/415/429 for size/type/rate. |
| `GET /api/events` | list with status, progress, attention flags |
| `GET /api/events/:id` | `:id` = run id or event id. Status, counts, guests (masked emails), issues, final result |
| `GET /api/events/:id/emails` | every outbound and inbound message with status |
| `GET /api/events/:id/audit` | append-only audit log |
| `POST /api/events/:id/ack` | host acknowledges an escalation (never changes the headcount) |
| `POST /api/inbound` | `{event_id, from, subject?, body}` runs the **same** reply pipeline as a Gmail message |
| `POST /api/tick` | run due work. `Authorization: Bearer $CRON_SECRET` for cron; the dashboard calls it unauthenticated but rate limited |
| `GET /api/health` | `{ok, commit, db, mailProvider}`; `commit` equals the deployed git SHA |
| `GET /api/status` | environment health for `/settings` (no secrets) |
| `GET /api/template` | the input template |

Issue shape: `{severity, sheet, row, column, code, message, how_to_fix}`.

```powershell
curl.exe -F "file=@BasilBrass_Input_Template.xlsx" https://basil-brass-events-teal.vercel.app/api/events
curl.exe -X POST https://basil-brass-events-teal.vercel.app/api/inbound -H "content-type: application/json" -d "{\"event_id\":\"EV-01\",\"from\":\"neha.joshi@example.com\",\"body\":\"Yes, plus my wife, she is vegetarian\"}"
```

## Run it locally

```powershell
npm install
copy .env.example .env.local      # fill in the values
npm run db:migrate                # applies drizzle/ to DATABASE_URL
npm run dev
```

If the folder path contains `&` (as this one does), npm scripts break on Windows cmd. Run npm from a junction without the ampersand: `New-Item -ItemType Junction -Path D:\Claude\basil-brass-link -Target "D:\Claude\Basil&Brass Events"`.

Environment variables are listed in `.env.example`. Secrets live only in `.env.local` and the Vercel project; a secret scan (gitleaks) runs in CI.

### Going live

1. **Resend:** verify your domain, set `RESEND_API_KEY` and `MAIL_FROM` (an address on that domain). Without a verified domain Resend only delivers to your own address, which would break the "real addresses in the sheet" rule. A Gmail-API sender exists as a fallback (`MAIL_PROVIDER=gmail`).
2. **Gmail (replies):** create a Google OAuth client, add the redirect URIs for localhost and the Vercel domain, set `GOOGLE_CLIENT_ID/SECRET/REDIRECT_URI` and `GMAIL_INBOX_ADDRESS`, then press **Connect Gmail** on `/settings`. The refresh token is stored AES-GCM encrypted. Publish the OAuth app to "In production" or the refresh token expires after 7 days in Testing mode.
3. **Gemini:** set `GEMINI_API_KEY`. Without it a deterministic fallback classifier is used.
4. **Scheduler:** create a cron-job.org job calling `POST https://<app>/api/tick` every minute with header `Authorization: Bearer <CRON_SECRET>`. The GitHub Actions `tick.yml` is a 5-minute backup (set repo secret `CRON_SECRET`, variable `APP_BASE_URL`).

## Evals

```powershell
npm run eval:pure     # 190+ instant cases: validation, replies, allocation, email formats
npm run eval          # everything, incl. timeline + guardrail scenarios on the Neon *test* branch (capture mailer, never a real inbox)
npm run eval:gate     # exits non-zero if any Critical fails or High pass rate < 95%
```

Each case is a fixed input, stated expected behaviour, binary assertion and severity (Critical = kill criterion, High = counts, Low = logged). Kill criteria K1-K11 are also asserted after every scenario. Set `PUBLISH_DATABASE_URL` to publish results to `/evals`. Set `EVAL_USE_GEMINI=1` to run the reply cases against Gemini instead of the deterministic classifier.

## Tradeoffs and known limits

- **No login.** The grading script needs open access, so anyone with the link can upload and view events. Emails are masked in the UI, inputs are size/row/rate limited, and no secrets are exposed, but this is not suitable for private data without adding auth.
- **Scheduling depends on a pinger.** If nothing calls `/api/tick`, nothing time-based happens. `/settings` shows when the last tick ran.
- **Rate limiter is per serverless instance** (in memory): abuse protection, not a quota.
- **Not built yet (v2):** "close window now", host decision log, confirmation emails, waitlist promotion, Playwright e2e, load/resilience tests, Resend failure injection.
