# Phase 0 — Security and data-integrity report

Date: November 21, 2026. Scope: existing app hardening only; no tenancy, n8n, or additional agent runtimes.

## Explicit acceptance decision

**P0 acceptance: CONDITIONAL.** The five scoped security/data-integrity changes passed the recorded automated and signed-in preview checks. Hosted scheduled delivery remains **NOT VERIFIED**; this is not unconditional production acceptance or a claim that the project is complete.

**Remaining acceptance gate:** Publish the hardened app, verify the managed hosted callback, and confirm a real scheduled brief is persisted and visible to its intended user. Reassess P0 acceptance after recording that evidence.

Evidence scope: the Phase 0 implementation and cloud configuration assessed on November 21, 2026. The checks below were recorded during that implementation; this reporting update does not rerun or extend those checks.

Future phases follow the [phase acceptance register and template](phase-acceptance.md).

## Results

| Check | Result | Evidence |
|---|---|---|
| Automated security suite | PASS | `bun test ./src/lib/phase0.test.js`: 10 tests, 50 assertions, zero failures |
| Invalid cron credentials | PASS | Live preview POST requests with missing, Basic, wrong bearer, malformed bearer, and public-key-only credentials all returned HTTP 401 |
| Constant-time private token validation | PASS | Unit tests for valid/invalid credentials; SHA-256 equal-size digests compared with `timingSafeEqual` |
| Dashboard onboarding coverage | PASS | Signed-in incomplete user redirected from all eight dashboard paths to `/onboarding` |
| Onboarding completion | PASS | Real three-step form submitted; dashboard became accessible |
| Saved pause settings | PASS | Settings saved Scout, Social, and CEO pauses; each corresponding signed-in server call refused execution through the UI |
| Paused reply generation | PASS | Isolated server test returned paused without provider calls or writes |
| Autonomous assignment filtering | PASS | Unit test discarded paused Social/Scout outputs while retaining an enabled CEO task; paused Social produced no mentions query |
| Visible configuration failure | PASS | Enabled Nova with no keywords displayed an actionable inline error and notification in the real signed-in inbox |
| Nova / Iris identity | PASS | Resolver tests identify Nova as Social and Iris as Research; new social prompts/logs/UI use Nova |
| Browser secret boundary | PASS, preview scope | Inspected 126 served browser modules: no `CRON_SECRET` references. No secret values were logged or compared against browser contents |
| Compilation | PASS | Latest automatic build entry: `build OK` after package compatibility adjustment |
| Schedule replacement | PASS, configuration scope | Legacy job 1 inactive; managed job 2 active at `*/15 * * * *` targeting `/api/public/hooks/generate-briefs` |
| Hosted scheduled delivery | NOT VERIFIED | Hardened app has not been published; no production callback or overnight delivery test was performed |

Tests that use fake provider responses are security isolation tests, not simulations in the application. Preview checks used a temporary real app account, actual saved settings, and authenticated server calls.

## Changes by file

### Security and execution

- `src/lib/cron-auth.server.ts`: strict private bearer verification, constant-time comparison, generic 401 responses; supports app-owned `CRON_SECRET` and managed schedule credentials.
- `src/integrations/supabase/cron-auth.ts`: integration-generated managed credential verifier restored by the credential-repair tool; not edited manually.
- `src/routes/api/public/hooks/generate-briefs.ts`: removes public-key authorization, authenticates before privileged access, avoids exposing user IDs/provider failures in the response.
- `src/lib/execution.ts`: shared safe discriminated outcomes, provider-error mapping, canonical role resolution, pause and onboarding predicates.
- `src/lib/agent-policy.server.ts`: fail-closed agent-settings read scoped to the user.
- `src/lib/scout.server.ts`: explicit config/search/AI/rate-limit/data failures; settings checks before external work and persistence; only source URLs found in search accepted.
- `src/lib/social.server.ts`: server pause checks for sweeps and replies; explicit config/search/AI/rate-limit/data failures; incomplete classification no longer saved as fabricated default scores; Nova identity.
- `src/lib/briefs.server.ts`: CEO pause enforcement, paused Scout and Social context exclusion, final pause check and generated-assignment filtering, enabled-only roster, removal of demo-fabrication instructions.

### Dashboard and metadata

- `src/routes/_authenticated/dashboard.tsx`: shared parent `beforeLoad` onboarding guard; integration-owned authentication layout left unchanged.
- `src/routes/_authenticated/dashboard.index.tsx`: removes component-level onboarding redirect; leaf metadata and optional brief narrowing.
- `src/routes/_authenticated/dashboard.briefing.tsx`: same shared-guard cleanup and brief narrowing; leaf metadata.
- `src/routes/_authenticated/dashboard.inbox.tsx`: Nova labels, structured paused/error outcomes, inline configuration errors, existing Button controls.
- `src/routes/_authenticated/dashboard.opportunities.tsx`: structured Scout outcomes, visible errors and paused notification, existing Button controls.
- `src/routes/_authenticated/dashboard.team.tsx`: leaf metadata and safe stats fallback.
- `src/routes/_authenticated/dashboard.tasks.tsx`, `dashboard.settings.tsx`, `dashboard.conversations.tsx`, `onboarding.tsx`: unique leaf metadata.
- `src/lib/page-meta.ts`: common metadata shape with unique per-page titles/descriptions, Open Graph and Twitter card fields.
- `src/routes/index.tsx`: missing Open Graph type and Twitter card.
- `src/routes/auth.tsx`: missing sharing metadata; Google callback returned to public `/auth`, not the guarded dashboard.
- `src/routes/__root.tsx`: error component uses the router's current `ErrorComponentProps` type; behavior unchanged.
- `src/routeTree.gen.ts`: automatically regenerated; not manually authored.

### Tests and documentation

- `src/lib/phase0.test.js`: security rules and provider/persistence isolation tests.
- `README.md`: Phase 0 status, private environment configuration, schedule status, verification caveats, test command.
- `AGENTS.md`: architecture rules for outcomes, pause checks, onboarding and cron boundaries.
- `roadmap.md`: task completion and remaining hosted-verification blocker.
- `docs/phase0-report.md`: this report.
- `package.json`, `bun.lock`: required targeted security package versions.

### Acceptance-report follow-up

- `docs/phase-acceptance.md`: added the phase register, acceptance labels, and required closing-report template for P0–P7.
- `docs/phase0-report.md`: added explicit conditional acceptance, migration and failed-test summaries, and the reporting-only verification boundary.
- `roadmap.md`: recorded completion of the acceptance reporting standard; hosted delivery gate remains open.

## Migrations added

**None.** P0 used the existing application schema and ownership policies. Managed schedule replacement was a hosted configuration change, not an application schema migration.

## Tests run and failed tests

- Automated: `bun test ./src/lib/phase0.test.js` — **PASS**, 10 tests, 50 assertions, zero failures during Phase 0 implementation.
- Signed-in preview checks: all eight dashboard onboarding redirects, onboarding submission, saved agent pauses, and the missing-keyword inbox error — **PASS**; procedures and observed results are listed in the Results table.
- Preview HTTP checks: invalid cron credentials — **PASS**, HTTP 401 for each recorded invalid credential class.
- Browser boundary inspection: 126 served modules inspected — **PASS** within preview scope only.
- Automatic compilation: **PASS** after the recorded package compatibility adjustment.
- **Failed tests:** No failed automated tests were reported in the recorded final run. The implementation required a package compatibility adjustment before compilation passed; the original compiler diagnostic is not retained in this report. Compilation is not counted as a test.
- **Unrun / not verified:** Hosted callback execution and real scheduled delivery. No hosted overnight test was performed. Passing isolated provider tests does not verify live provider success or production delivery.
- This documentation follow-up changes no application behavior; no additional application tests were run for it.

## Cloud configuration

- Created encrypted, server-only `CRON_SECRET`. No value is stored in source.
- Repaired managed `LOVABLE_CRON_SECRET` synchronization and generated helper.
- Paused the legacy public-key morning schedule and created a managed privately authenticated replacement (96 checks/day, preserving the original timing).
- No application database schema migration was required. Existing ownership policies remain unchanged.

## Limits and next step

Publish the hardened app, then verify the hosted managed callback and a real scheduled brief before claiming production delivery. This turn did not publish anything.

The existing brief persistence uses separate database writes, not a transaction. Settings are rechecked before persistence, but cancelling already in-flight provider requests or eliminating every concurrent-write race requires a later transactional/job-cancellation change. Existing previously generated tasks are not deleted merely because their agent is paused. Manual task editing remains available; this phase prevents new autonomous assignments to paused agents.

Historical social logs incorrectly recorded as Iris are not rewritten; all new social records use Nova. Existing scheduled date/idempotency handling, billing, external notifications, independent sales/finance/content runtimes, and unrelated README roadmap claims are outside this phase.