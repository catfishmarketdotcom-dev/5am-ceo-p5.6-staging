# P5.6 isolation feasibility audit (read-only)

**Date:** 26 November 2026 UTC. **Decision:** HOLD cutover. **P5.6 NOT ACCEPTED.**
Supplements `docs/phase5.6-hold-safety-report.md` and `docs/phase5.6-live-baseline-isolation-report.md`; does not authorise any action.

## 1. Current architecture findings

| Area | Finding (source evidence) |
|---|---|
| Hosting | One TanStack Start app on edge workers. Preview and published app share **one backend instance** (`.env`, `supabase/config.toml` hold a single project ref). |
| Database | One managed Postgres. P4/P5 event triggers on `agent_executions`, `org_briefs`, `org_mentions`, `org_opportunities`, `org_tasks` write to production outboxes for **any** organisation, so a test organisation in this database is not isolation. |
| Auth/storage | Shared with production in the same instance. |
| Secrets | One project secret store (n8n, signing, AI gateway, cron keys) visible to both preview and published runtimes. |
| Schedules | `p5-n8n-dispatch` (*/5) → `/api/public/jobs/n8n-dispatch`; `generate-morning-briefs-private` (*/15). Both target the app origin and use the legacy `dispatchDue` path. |
| Server functions | Legacy dispatcher in `src/lib/n8n.server.ts`; candidate `dispatchCanonical` in `src/lib/automation/dispatcher.server.ts` is not imported by live jobs and is gated on `dispatch_mode='canonical'`. |
| Inbound | `/api/v1/*` scoped by hashed service credentials. |
| n8n | Not connected (connection card previously declined); no receiver in use. |
| Existing isolation | Only loopback PostgreSQL + loopback HTTP lab used by the 113-test suite. Not hosted. |

**Conclusion:** the current project cannot host a genuinely isolated staging environment. Isolation requires a **second, separate Lovable project with its own Lovable Cloud backend**.

## 2. Proposed staging architecture

A remix/copy of this codebase as a separate project ("5AM CEO – P5.6 Staging") with its own Cloud instance, secrets, schedules and published URL. Production code is unchanged.

```text
 PRODUCTION (unchanged)                    |  STAGING (new, disposable)
 ------------------------------------------+------------------------------------------
 App: fiveamceo.lovable.app                |  App: <staging>.lovable.app
 Cloud DB ref zllqqspntmqamzmsxzke          |  Separate Cloud DB (own ref)
 Auth users / storage                       |  Separate auth users (synthetic only)
 Secrets: prod n8n, signing, cron keys      |  Staging-only keys, new values
 Schedules: legacy dispatch + briefs        |  Staging schedules (or none, manual)
 dispatch_mode = legacy (HOLD)              |  Candidate runtime SQL installed here only
 Receiver: none / prod n8n (future)         |  Dedicated test receiver (staging-owned)
            X  no shared credentials, no cross-origin calls, no shared DB  X
```

## 3. Required infrastructure and configuration

1. New project created by remix; confirm its `.env` project ref differs from `zllqqspntmqamzmsxzke` before any work.
2. Enable a fresh Cloud backend; replay migrations `0001`–`0016` from empty (also closes the outstanding clean-replay gap). Then install `docs/automation/p56-runtime.sql` in staging only.
3. Staging-only secrets generated fresh: cron key, signing keys (two key IDs for rotation), test service credentials. Never copy production values.
4. AI/Firecrawl: disabled or staging-capped keys; probes do not require them.
5. Test receiver: either a separate n8n test instance/workspace or a staging-owned receiver route with its own storage, to log signatures and simulate commit-then-lost-ack.
6. Synthetic data: seed migration in staging creating orgs A/B, businesses A1/A2/B1, platform admin, owner, member, outsider users; synthetic events only.
7. Schedules: none at first; manual invocation, then a staging schedule only targeting the staging origin.

## 4. Isolation verification tests (technical, not assumed)

| # | Test | Pass criterion |
|---|---|---|
| I1 | Project ref check in staging runtime and `.env` | ≠ production ref |
| I2 | Secret inventory diff (names only) | no staging secret value equals a production one (compare hashes offline, never print) |
| I3 | Production baseline before/after each stage | 15 records, 5 table fingerprints, trigger MD5s, legacy claimer SHA, schedules unchanged |
| I4 | Production canonical tables and `dispatch_mode` | still empty / `legacy` |
| I5 | Grep staging config/schedules for production origin/ref | zero matches |
| I6 | Staging receiver log origin | requests only from staging origin, signed with staging key IDs |
| I7 | Use a production service credential against staging `/api/v1` and vice versa | rejected 401 both ways |
| I8 | Staging auth token against production | rejected |

## 5. Destroy / reset

Staging is reset by removing its Cloud backend (Project → Database → Settings → Remove) or deleting the staging project; this cannot touch the production instance because they share nothing. Re-run I3 afterwards.

## 6. Risks and limitations

- Edge/runtime parity: staging uses the same platform, but load and timing differ; concurrency tests remain approximations.
- Remix may carry secret *names* but not values — must be confirmed per secret; any inherited value must be rotated.
- Human error: running SQL in the wrong project. Mitigation: I1 check at the start of every session; scripts assert the ref.
- n8n Cloud trial/plan limits may constrain the test receiver.
- Staging success is evidence, not authorisation; cutover stays a separate decision.
- Production final fenced snapshot and drain cannot be rehearsed exactly outside production.

## 7. Estimated costs (approximate)

| Item | Estimate |
|---|---|
| Second Cloud backend (small instance, usage-based) | low; billed from workspace Cloud balance — verify on plan before creation |
| Agent credits to set up, replay migrations, run probes | moderate, multiple sessions |
| n8n test instance | free tier/self-host or existing plan |
| AI/Firecrawl | ~0 if disabled in staging |
Current workspace credit balance was previously low; confirm before provisioning.

## 8. Recommended implementation sequence

1. Approve this audit. 2. Create staging project via remix (user action). 3. I1 + I3 baseline. 4. Enable Cloud, replay migrations, seed synthetic data. 5. Install candidate runtime in staging. 6. Staging secrets + receiver. 7. Run I2–I8. 8. Run live gates (sender exclusion, signing, ambiguous outcomes, tenancy, replay, retention, rollback). 9. Report; cutover remains HOLD.

## 9. Confirmation

Read-only: only repository files and existing reports were inspected. No migrations, DDL, records, triggers, schedules, dispatch mode, secrets, sender or receivers were changed or contacted; no deployment. Only this document was added.

| Item | Result |
|---|---|
| Isolation feasible in current project | NO |
| Isolation feasible via separate project + Cloud backend | YES (pending approval) |
| Production changes | NONE |
| P5.6 | **NOT ACCEPTED** — HOLD |
