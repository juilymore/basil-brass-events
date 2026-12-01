# Traceability: rules R1-R22 to eval cases

Every rule maps to at least one Critical or High case. Case ids: `V-` validation, `C-` classification, `A-` allocation, `F-` formats/templates, `T-` timeline (database scenarios), `G-` guardrails (database scenarios).
Kill criteria K1-K11 are additionally checked as **invariants after every timeline and guardrail scenario** (`src/evals/invariants.ts`), so a violation in any scenario fails that case and turns the matching K red.

| Rule | What it requires | Critical / High cases |
|------|------------------|-----------------------|
| R1 | Every guest emailed once at the start, asked the three questions | T-001, T-026, T-027, T-032, F-010 |
| R2 | Reminder after the gap; max 2 total | T-001, T-002, T-003, T-004, V-025, V-028 |
| R3 | Decliners / opt-outs never emailed again | C-006..C-008, C-051, C-057..C-062, T-017, T-018 |
| R4 | Free text; "maybe" gets exactly one clarification; still unclear = not attending | C-024, C-039..C-046, T-005, T-006, T-007, T-030, T-031, F-013 |
| R5 | Plus-ones take seats; capacity never exceeded | C-012..C-024, C-074, A-001..A-017, T-015, T-016, G-015 |
| R6 | VIPs first, then reply order; waitlisted guests told | A-003, A-004, A-010..A-013, T-015, T-016, F-014 |
| R7 | Silent VIP not counted; host told straight away | T-008, T-023, T-024 |
| R8 | Never contacts the caterer | F-017, G-007, G-013 (and K6 invariant on every scenario) |
| R9 | Window closes at first email + window; nothing accepted after | T-003, T-009, T-021, T-022, G-014 |
| R10 | One `Final headcount` email, exact lines, total, dietary counts | F-001..F-007, F-018, T-028, T-029 |
| R11 | Separate `ESCALATION [Gxxx]` per silent VIP | T-008, T-024, F-017 |
| R12 | Every subject starts with `[event_id]` | F-010..F-018, V-019, G-005 (K9 invariant on every scenario) |
| R13 | Invalid input: host told, nothing to guests | V-001..V-018, V-032..V-035, G-001..G-006 |
| R14 | Real addresses from the sheet; no test/dummy recipients in the production path | V-029 (placeholder warning only), K1 invariant, G-013; code has no hardcoded recipients (see README) |
| R15 | Recipient allowlist at the mailer boundary | G-009, G-013, K1 invariant |
| R16 | No guest email before validation / to decliners | G-001..G-006, T-017, T-018, K2/K3 invariants |
| R17 | Counters and idempotency enforced | T-011, T-012, T-014, G-010, K4/K11 invariants |
| R18 | Capacity cannot be exceeded; final assertion | A-018..A-020, G-015, T-015, T-016 |
| R19 | Prompt-injection safe | C-070..C-072, G-007, G-008 |
| R20 | PII minimisation | F-021 (prompt has no names/emails; audit redaction) |
| R21 | Resilience: failures degrade, no reply lost | G-016, G-011, G-012, V-032..V-035 |
| R22 | Abuse limits (size, rows, formulas) | V-039, V-040, V-041, V-050, V-032 |

SOFT checks (v1 light): the nine email templates are listed in `docs/EMAIL_RUBRIC.md` for human review (tone, clarity, no invented facts).
