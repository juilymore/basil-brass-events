# PLAN: Basil & Brass Events (RSVP / Headcount Agent)

Source of truth: `CLAUDE_CODE_PROMPT_BasilBrass.md` (the brief), the case PDF, and `BasilBrass_Input_Template.xlsx` (all in this folder). Rules R1-R22 are referenced by number throughout.

## 1. What we are building

A public, no-login web app + email agent. A host uploads one `.xlsx` (sheets `Guests`, `Event`). The system validates it, emails every guest, chases non-repliers (max 2 reminders), reads free-text replies with Gemini, allocates seats deterministically, and when the RSVP window closes sends the host exactly one `Final headcount` email (plus `ESCALATION [Gxxx]` for silent VIPs). It never contacts a caterer.

Graded by script: public link, case tests end to end, exact output format, clean error handling, demo video, public repo, Vercel = repo code. So: stable HTTP API + UI, character-exact emails, no 500s, no secrets.

## 2. Architecture

```
Browser UI (Next.js App Router)        Script / grader
        |                                   |
        +---------- /api/* (JSON) ----------+
                        |
   +--------------------+---------------------------+
   | domain/ (pure TS, no IO)                       |
   |  validate.ts  allocate.ts  timeline.ts         |
   |  finalText.ts dietary.ts   stateMachine.ts     |
   +--------------------+---------------------------+
   | services/                                      |
   |  ingest (xlsx->rows)  classify (Gemini+regex)  |
   |  outbox  mailer (Resend | Gmail)  gmailPoller  |
   |  tick (advisory-lock, idempotent)  audit       |
   +--------------------+---------------------------+
                        |
              Neon Postgres (Drizzle)
```

Key decisions (from brief section 3):
- **One idempotent `POST /api/tick`** does all time-based work (invites, reminders, poll inbox, classify, clarify, close window, finalise). Triggered by cron-job.org every minute, GitHub Actions backup, dashboard polling (~15s), and after upload. Postgres advisory lock + `FOR UPDATE SKIP LOCKED`; small batches; `maxDuration` aware.
- **Injectable clock** `now()`; tests and a dev-only time-travel harness advance time. Never exposed in production UI.
- **Outbox**: every email row inserted `queued` with unique idempotency key `(event, guest|host, type, seq)`, then sent, then `sent/failed`. Retries cannot double-send. Bounces logged only.
- **Mailer boundary guard (R15)**: recipient must be in that event's roster or `host_email`, else throw + audit. Makes caterer email structurally impossible.
- **Reply matching**: `inbox+EV01-G001@` plus-tag primary; fallback sender-in-roster + `[EV-xx]` subject; sender must equal roster email else `unmatched`. Dedupe on Gmail message id. Strip quoted text. Ignore auto-replies/bounces for classification.
- **LLM scope**: Gemini sees only event name, guest_id, cleaned reply in `<guest_reply>` tags. Zod-validated JSON. Regex hard-override for opt-out. LLM cannot trigger sends or touch capacity. Seat allocation is pure code.
- **Time**: stored UTC, displayed IST.

## 3. Repo layout

```
src/app/            pages + api routes
src/domain/         pure logic (heavily unit tested)
src/services/       IO (db, mail, gmail, gemini, tick)
src/db/             drizzle schema + migrations
evals/cases/*.json  eval cases; evals/run.ts; evals/traceability.md
tests/              vitest
docs/               PLAN, ASSUMPTIONS, brief, case, template
.github/workflows/  ci.yml (v2), tick.yml (cron backup)
```

## 4. Phases and checkpoints (brief section 14)

| # | Phase | Checkpoint |
|---|-------|-----------|
| 1 | Scaffold + infra: Next.js, Neon schema/migrations, env, GitHub public repo, Vercel hello page, `/api/health` (shows commit SHA) | Public URL opens, no login |
| 2 | Core pipeline w/o email: upload -> parse -> validate -> persist -> list/detail UI; validation suite green | Template + bad files behave |
| 3 | Mail out/in: Resend or Gmail sender, outbox, templates, Gmail OAuth + poller, reply matching | You send one real invite to yourself and reply |
| 4 | Gemini classifier + backstops, state machine, reminders, clarification, tick, clock | Timeline tests green |
| 5 | Allocation, waitlist, escalations, final email, caterer draft, Final tab | Final email exact format |
| 6 | Evals (150+ cases) + guardrails; kill criteria K1-K11 green; `/evals` page | Gate green |
| 7 | Polish, README, gitleaks, prod deploy from `main`, SHA match | Definition of done v1 |
| 8 | v2 on separate branch/PR, merge only if gate green | |

## 5. Risks and mitigations

| Risk | Mitigation |
|------|-----------|
| Resend without a verified domain only sends to account owner (breaks R14) | `MAIL_PROVIDER=resend|gmail`; Gmail-API sender fallback; decide at start of Phase 1 |
| Vercel Hobby cron is daily only | External 1-min cron + dashboard polling + GH Actions backup; tick is idempotent |
| Serverless time limit | Batch work, resumable, `maxDuration` |
| Gmail OAuth in "Testing" mode: refresh token expires in 7 days | Publish app to "In production" (unverified is fine for own account) or re-connect before demo; surface token health on `/settings` |
| Gemini 429/timeouts | Backoff+jitter, leave `unprocessed`, retry next tick, per-event call budget |
| Grader re-uploads the same event_id repeatedly | See ASSUMPTIONS A-04 (run supersede rule) |
| Grader's guests use `example.com` addresses (bounce) | Bounces logged, never crash; sending to real addresses is mandatory by R14 |
| 45-minute window means real e2e takes time | Clock abstraction + time-travel in tests; live smoke test run manually |
| Secrets leak in public repo | `.env.example` only, gitleaks pre-push, redacted logs |
| No login on a public app | Documented tradeoff; rate limits, size caps, no secrets shown, emails masked |

## 6. Verification approach

Pure domain code is unit + property tested. Eval cases (fixed input, expected behaviour, binary assertion, severity, HARD/SOFT) run via `npm run eval` against a test DB with a fake mailer capturing outbound mail; kill criteria K1-K11 are asserted on every run. Final check: deployed `/api/health` SHA equals `git rev-parse HEAD` on `main`.
