# P5.6 staging — Stage 3.1 targeted runtime corrections

Date: 2026-12-12. Classification: **PARTIAL** — targeted corrections and deterministic checks pass; configured lint remains unclean and integration verification is excluded under the no-write boundary.
P5.6 remains NOT ACCEPTED. Production cutover HOLD. Business Discovery and Stage 4 deferred.

## 1. Authority and starting environment

- Owner-approved narrow Stage 3.1 corrections only; no migration, RPC, permissions, model, prompt, roster, delegation, tenant or dispatch changes.
- Expected repository: `catfishmarketdotcom-dev/5am-ceo-p5.6-staging` (owner-supplied GitHub identity). The locally configured repository is Lovable's project repository; its origin and secondary paths both identify staging project `2d22bf86-bb54-4300-95a6-88a10c2c236a`. No GitHub or production access was used to inspect repository mapping.
- Starting branch: `main`. Exact HEAD and rollback point: `624906dcd80d60f10687a5f720f8d4fddccd3f4a`. Working tree: clean, zero porcelain entries.
- Cloud project-info independently bound both session tools and client environment to staging backend `ycfgrzuiyebmnwksnekl`; `.env` contains staging identity, not production identity. Cloud operational: database, auth and auth-to-database reachable.
- Inspected Stage 1, Stage 2 and Stage 3 reports, current runtime files, structured-output validator, unchanged 0018 SQL, cooldown/persistence/policy helpers and relevant existing tests before edits. All inspected runtime target bytes matched the starting commit.
- All 16 protected file hashes matched the approved manifest before edits. Stage 2 *final* function fingerprint is used, not the pre-0018 function fingerprint printed in Stage 2 §1.

## 2. Corrections and before/after behaviour

### A — Rhea post-provider failures

Before: final policy-read and opportunity-save exceptions discarded measured usage while returning DATA_FAILED.
After: both preserve `result.usage`, including AI calls/tokens, search successes, initiated attempts and provider-reported credits. Original DATA_FAILED messages and failed outcome remain unchanged. The adjacent defensive post-provider business guard also preserves usage. No provider retry.

A1 tests the fourth policy read (after provider work), A2 tests rejected opportunity persistence, and A3 tests the first policy-read failure (zero provider calls and no fabricated usage). Both post-provider failures retain 123 input/45 output tokens, one AI call, three attempts/three successful searches, three results and 0.75 reported search credits; final execution remains failed.

### B — Orchestrator output-contract failure

Before: converting a runtime success with invalid output into DATA_FAILED discarded its usage.
After: conversion retains the measured usage and the original validation message. Invalid data is not accepted or returned as a success; status remains failed. A deterministic runtime/provider fixture asserts one call, retained usage, usage RPC projection and failed lifecycle persistence.

### C — Usage-persistence observability

Before: usage RPC errors produced a plain message and returned no accounting outcome; thrown transport errors could escape.
After: `recordExecutionUsage` returns a safe `persisted`/`failed` diagnostic and catches both returned and thrown failures. Orchestration also reports `not_attempted` when no usage exists. The diagnostic is attached to both the orchestrated envelope and `ExecutionResult.diagnostics.usagePersistence`, so existing standalone wrappers retain it without UI changes. Business outcome and original error remain independent.

Structured server diagnostics use only event name, execution ID, fixed accounting status/code, attempt count and successful-response count. No raw provider errors, private payloads, prompts, credentials or secrets are logged. C1/C2/C3 verify successful accounting, failed accounting on successful execution, and combined business/accounting failure. Additional tests cover thrown transports and no attempted write.

Direct callers such as Avery's brief flow receive the accounting return value and structured logs through the same helper. The existing brief response does not expose a usage-persistence field; it is not changed in this narrow task. Diagnostics are not persisted in a new database column.

### D — Search attempts versus successful responses

Before: `search.requests` counted only received responses and failed requests were invisible.
After: additive optional in-memory `search.attempts` counts each initiated Firecrawl client request once. `search.requests` preserves the existing successful-response metric; `search.results` preserves the result-item count. Both Rhea and Nova increment attempts immediately before calling search, and account responses only after validating the returned envelope. Failed/timeout/malformed/explicitly unsuccessful responses do not become empty successful searches. Empty valid arrays are successful responses with zero result items.

Compatibility boundary: installed 0018 rejects unknown search keys and rebuilds the persisted JSON from its allowlist. `persistedProviderUsage` projects the unchanged AI/search payload and removes only the additive in-memory attempt field before the RPC. Therefore persisted `requests` still means successful responses, **not attempts**. Attempt totals are available in returned usage and structured execution-ID-correlated logs; they are **not stored in provider_usage**. Do not label legacy stored requests as attempts. Persisting both metrics would require separate approval for an additive RPC contract change; no such change was made.

Unknown costs remain null/unknown. No retry is introduced; accumulation stays per execution and the database's replacement semantics are untouched. SDK-internal HTTP retries, if any, are not measured separately: the metric counts explicit application client invocations, not hidden transport calls.

## 3. Changed-file manifest (SHA-256)

The report itself is also added. No changes to briefs.server.ts, structured-output.ts, agent-registry, models, prompts, staging adapters, generated types, protected assets or platform-managed previewAuthStorage.ts.

| File | Starting SHA-256 | Final SHA-256 |
|---|---|---|
| `src/lib/scout.server.ts` | `f49bd480bcd7206267230e865605537d6656e38556a47025f95801c2c4525656` | `d81d13d80ec5e3d58f6f986a9ae8276793e5201ae6d7fb12845195b3e12b2a3f` |
| `src/lib/social.server.ts` | `3c6d788ef81ffaaba139467a3e2bb4758830e68f1938cb501d5dd68043e68a5f` | `c8976d46f9dd672607e8d92a01dfcdcbb1149a3662d1db53bddf38f791056cda` |
| `src/lib/orchestrator.server.ts` | `0d9bd328dab45521639611d85b671a92598e06b45f01787920a20529f0d558dc` | `1aadbb2a38d5d0ed03c7d4806b10bf5cc3db00745caf9b6f4b488ef327416620` |
| `src/lib/provider-usage.ts` | `46579f0ed1a7d5a178218c700833096dd935453a88c7acefddff40c99ee76caa` | `293e9b96a596168cfe7ed4977280d940b0a3f5402d3769f720ef6eb08c207c95` |
| `src/lib/execution.ts` | `e6a93a58aba5bf65b01beef816343b67c3522b7f94fb7e5e6b20f261835f81d6` | `0450351489b80f9963f7fae4c31cadf03ef2e87d01cbfd0d39b539deb8b71336` |
| `src/lib/phase-rhea-output.test.js` | `9348939da4d06f8ca399f16fa07fa3d58a57c6fd3577ec3fd7f5c1f6c26a6ca9` | `40484bedcd1fedd935e327c2937583482a9451c8e512d2c942edfac819091d28` |
| `src/lib/phase-usage-corrections.test.js` | `NEW` | `0ed450ba970c81105829cec9471e8975f0daa9d99ac81bdf8d4ccf980714985a` |
| `AGENTS.md` | `2426ae4e4f32315f81c4acd0aeb416b2b63ea098eaf6eab15ed1a5f98ea50a73` | `27c598a4613447c51740d390a61fc10b352d0281285194af88deee8262b6e8c7` |
| `roadmap.md` | `a164bfd6feb39af7529da55cd4954e7b0b1fb6bbc6f4f2c6edf4270a99dbad3c` | `fbee81ee5d8849630874a74d0356338d29dab78e3ced5cbf8edd056589c2d063` |

AGENTS.md records the two new accounting architecture invariants. roadmap.md tracks this request; unrelated historical tasks are not relabelled as completed. Project memory records the owner's enduring usage-integrity requirements outside the repository.

## 4. Automated regression evidence

Exact command:
```sh
bun test scripts/p56-staging/safety.test.js src/lib/phase0.test.js src/lib/phase1.test.js src/lib/phase2.test.js src/lib/phase3.test.js src/lib/phase4.test.js src/lib/phase5.test.js src/lib/phase56.test.js src/lib/phase-pilot.test.js src/lib/phase-rhea-output.test.js src/lib/phase-usage-corrections.test.js
```
Result: exit 0; **123 pass, 0 fail, 307 expect() calls, 11 files, 148 ms**. Includes all 107 Stage 3 deterministic tests and 16 new tests. No skipped tests in this invocation.

Integration files were deliberately NOT invoked: phase1–phase4 integration tests and automation/phase56.integration.test.js require database/session or local PostgreSQL setup. This task prohibits database writes and operational harness runs. Their previous results are not claimed as fresh passes. This is the full safe available deterministic suite, not a claim of executing every integration test in the repository.

Existing regressions cover organisation/business isolation helpers, unknown-role rejection, pause/assignment rules, delegation limits, cooldown/deduplication, output validation, unknown-outcome retry prohibition, signed-event/replay safety and no generated records on invalid output. Those tests passed, but they do not replace live signed-in/RPC tenant-security verification, which is not authorised here. New fake clients are in-memory and no test creates a database record or external delivery.

### Raw deterministic test output
```text
bun test v1.4.5 (a7733435c)

scripts/p56-staging/safety.test.js:
(pass) harness refuses production and requires explicit staging opt-in [0.26ms]
(pass) harness cannot contact external operational services [0.44ms]
(pass) only an explicitly allowed loopback receiver origin is reachable [0.12ms]

src/lib/phase-pilot.test.js:
(pass) runs can be closed as abandoned or unknown [0.02ms]
(pass) an unknown outcome is never retryable [0.02ms]
(pass) a running or successful run is not retryable
(pass) failed and abandoned runs may be retried manually

src/lib/phase-rhea-output.test.js:
(pass) shared AI structured-output contract > accepts valid plain JSON [1.16ms]
(pass) shared AI structured-output contract > accepts JSON enclosed in markdown fences [0.10ms]
(pass) shared AI structured-output contract > accepts JSON surrounded by explanatory text [0.16ms]
(pass) shared AI structured-output contract > narrowly repairs trailing commas without changing record content [0.11ms]
(pass) shared AI structured-output contract > missing required fields fail schema validation [0.89ms]
(pass) shared AI structured-output contract > invalid JSON and empty responses fail safely [0.11ms]
(pass) shared AI structured-output contract > unexpected response structures fail schema validation [0.16ms]
{
  event: "agent.usage.persistence",
  executionId: "00000000-0000-4000-8000-0000000000e1",
  status: "persisted",
  searchAttempts: 3,
  successfulSearchResponses: 3,
}
(pass) Stage 3.1 post-provider usage preservation and instrumentation > A1 policy reread failure preserves measured provider usage and failed outcome [2.97ms]
{
  event: "agent.usage.persistence",
  executionId: "00000000-0000-4000-8000-0000000000e1",
  status: "persisted",
  searchAttempts: 3,
  successfulSearchResponses: 3,
}
(pass) Stage 3.1 post-provider usage preservation and instrumentation > A2 opportunity save failure preserves measured provider usage and failed outcome [0.48ms]
(pass) Stage 3.1 post-provider usage preservation and instrumentation > A3 policy failure before provider work fabricates no usage [0.11ms]
(pass) Stage 3.1 post-provider usage preservation and instrumentation > D2 search timeout counts one initiated attempt and no successful response [0.19ms]
(pass) Stage 3.1 post-provider usage preservation and instrumentation > D3 partial search failure retains one success across two real attempts [0.13ms]
(pass) Stage 3.1 post-provider usage preservation and instrumentation > unsuccessful and malformed search responses never count as successful [0.12ms]
{
  event: "agent.usage.persistence",
  executionId: "00000000-0000-4000-8000-0000000000e1",
  status: "persisted",
  searchAttempts: 1,
  successfulSearchResponses: 0,
}
(pass) Stage 3.1 post-provider usage preservation and instrumentation > Nova also counts failed attempts without producing mentions or replies [1.01ms]
(pass) Rhea response normalisation and provider usage > the captured bare-array response is wrapped and categorised, then source-validated [0.25ms]
{
  event: "agent.usage.persistence",
  executionId: "00000000-0000-4000-8000-0000000000e1",
  status: "persisted",
  searchAttempts: 3,
  successfulSearchResponses: 3,
}
(pass) Rhea response normalisation and provider usage > malformed responses create no opportunity records [0.45ms]
{
  event: "agent.usage.persistence",
  executionId: "00000000-0000-4000-8000-0000000000e1",
  status: "persisted",
  searchAttempts: 3,
  successfulSearchResponses: 3,
}
(pass) Rhea response normalisation and provider usage > malformed Nova responses create no mentions or misleading drafts [0.69ms]
(pass) Rhea response normalisation and provider usage > AI Gateway errors and timeouts return structured failures [0.40ms]
(pass) Rhea response normalisation and provider usage > provider-reported search credits are summed per run [0.36ms]
(pass) Rhea response normalisation and provider usage > search cost remains unknown when the provider exposes no usage [0.28ms]

src/lib/phase0.test.js:
(pass) Phase 0 security rules > missing, malformed, incorrect, and public-key cron credentials return 401 [0.53ms]
(pass) Phase 0 security rules > valid private cron bearer passes and missing configuration fails closed [0.10ms]
(pass) Phase 0 security rules > missing and incomplete profiles require onboarding, completed profiles do not [0.03ms]
(pass) Phase 0 security rules > Nova is social and Iris is research, including paused alias resolution [0.13ms]
(pass) Phase 0 security rules > paused agents and unknown agents cannot receive generated assignments [0.04ms]
(pass) Phase 0 security rules > missing search or AI credentials produce structured errors without external work [0.07ms]
(pass) Phase 0 security rules > incomplete business and missing keywords are configuration errors [0.47ms]
(pass) Phase 0 security rules > search, AI, rate-limit, and genuine no-results remain distinct [0.38ms]
(pass) Phase 0 security rules > paused Scout, Social, replies, and CEO do not call providers or persist work [1.66ms]
{
  event: "agent.usage.persistence",
  executionId: "00000000-0000-4000-8000-0000000000e1",
  status: "persisted",
  searchAttempts: 0,
  successfulSearchResponses: 0,
}
(pass) Phase 0 security rules > brief synthesis excludes paused social reads and generated assignments [14.63ms]

src/lib/phase1.test.js:
(pass) P1 timezone business-date rules > Los Angeles uses the previous business date before local midnight [0.13ms]
(pass) P1 timezone business-date rules > Kiritimati uses the next business date east of UTC [0.14ms]
(pass) P1 timezone business-date rules > midnight is hour zero, not twenty-four [0.09ms]
(pass) P1 timezone business-date rules > spring DST skips 02:00 without changing the business date [0.10ms]
(pass) P1 timezone business-date rules > fall DST repeats the hour on the same business date [0.09ms]
(pass) P1 timezone business-date rules > invalid timezone fails instead of using UTC [0.11ms]
(pass) P1 finding identity rules > tracking and fragments do not create another source [0.12ms]
(pass) P1 finding identity rules > meaningful source identifiers and path case remain distinct [0.02ms]
(pass) P1 finding identity rules > non-web and credential-bearing sources are rejected [0.01ms]
(pass) P1 task status rules > pending is supported [0.03ms]
(pass) P1 task status rules > in_progress is supported
(pass) P1 task status rules > blocked is supported
(pass) P1 task status rules > done is supported
(pass) P1 task status rules > archived is supported
(pass) P1 task status rules > unsupported task states fail validation [0.06ms]
(pass) P1 task status rules > archived and done are excluded from open assignments [0.02ms]

src/lib/phase2.test.js:
(pass) the five approved membership roles are the only roles [0.02ms]
(pass) owner can administer organisation settings [0.02ms]
(pass) admin can administer organisation settings
(pass) manager cannot administer organisation settings
(pass) member cannot administer organisation settings
(pass) viewer cannot administer organisation settings
(pass) owner can start agents
(pass) admin can start agents
(pass) manager can start agents
(pass) member cannot start agents
(pass) viewer cannot start agents
(pass) viewers cannot review records
(pass) members can review records
(pass) unknown roles fail closed
(pass) member can edit own manual task [0.02ms]
(pass) member cannot edit another user's task
(pass) member cannot edit a generated task
(pass) member cannot edit a brief-linked task
(pass) viewer cannot edit any task
(pass) manager can edit team tasks
(pass) forged non-UUID tenant identifiers fail validation [0.12ms]
(pass) selection hints produce different cache identities for each organisation [0.07ms]

src/lib/phase3.test.js:
(pass) business prompt override wins over organisation default [0.04ms]
(pass) organisation default prompt applies when business has no override [0.01ms]
(pass) a pause at organisation level cannot be re-enabled by a business override [0.06ms]
(pass) a business-level pause pauses the agent [0.02ms]
(pass) brain context contains only the supplied business and its knowledge [0.06ms]
(pass) no company name is hardcoded into the brain context [0.06ms]

src/lib/phase4.test.js:
(pass) all eight canonical agents are registered and map to roster roles [0.06ms]
(pass) only Avery, Rhea and Nova have native runtimes [0.01ms]
(pass) only Avery may delegate [0.01ms]
(pass) delegation to self is blocked [0.02ms]
(pass) delegation back to an ancestor is blocked
(pass) delegation beyond depth 3 is blocked
(pass) delegation to a fresh agent within depth is allowed
(pass) rate-limited results map to cooling-down status [0.02ms]
(pass) Scout output without a valid source URL fails its contract [0.14ms]
(pass) unknown roles cannot be resolved to a registry key [0.05ms]

src/lib/phase5.test.js:
(pass) envelope carries required identity fields [0.10ms]
(pass) envelope drops non-allow-listed confidential fields [0.02ms]
(pass) backoff doubles per failure and caps at six hours [0.04ms]
(pass) eighth failed attempt dead-letters the delivery [0.02ms]
(pass) inbound task payload rejects an organisation_id field [0.07ms]
(pass) inbound task payload requires a business [0.11ms]
(pass) inbound task update rejects unknown statuses and empty changes [0.35ms]
(pass) workflow result accepts only succeeded or failed [0.38ms]
(pass) eight initial workflows are defined against approved event types [0.05ms]

src/lib/phase56.test.js:
(pass) canonical JSON sorts keys and removes whitespace [0.01ms]
(pass) valid signature is accepted [1.17ms]
(pass) one-byte body change is rejected [0.33ms]
(pass) unknown key id is rejected [0.17ms]
(pass) timestamp 301 seconds old is rejected, 300 accepted [0.37ms]
(pass) replayed event id is rejected [0.34ms]
(pass) rotation: old key verifies during overlap and fails after removal [0.28ms]
(pass) wrong secret under a known key id fails signature check [0.27ms]
(pass) the v1 signature matches an independent HMAC implementation over exact raw bytes [0.24ms]
(pass) the in-flight limit is ten minutes
(pass) the inbound guarantee is thirty days
(pass) held deliveries cannot be replayed without evidence or while cutover is held [0.04ms]
(pass) newline injection into the signing canonical format is rejected [0.04ms]
(pass) inherited key IDs are not accepted [0.18ms]

src/lib/phase-usage-corrections.test.js:
{
  event: "agent.usage.persistence",
  executionId: "synthetic-run",
  status: "persisted",
  searchAttempts: 1,
  successfulSearchResponses: 1,
}
(pass) B invalid structured output fails without discarding usage or retrying provider work [0.33ms]
{
  event: "agent.usage.persistence",
  executionId: "synthetic-run",
  status: "persisted",
  searchAttempts: 1,
  successfulSearchResponses: 1,
}
(pass) C1 successful usage persistence is reported separately from successful execution [0.11ms]
(pass) C2 failed usage persistence is observable without changing successful execution [0.25ms]
{
  event: "agent.usage.persistence",
  executionId: "synthetic-run",
  status: "failed",
  code: "USAGE_PERSISTENCE_FAILED",
  searchAttempts: 1,
  successfulSearchResponses: 1,
}
(pass) C3 business failure is preserved when usage persistence also fails [0.13ms]
{
  event: "agent.usage.persistence",
  executionId: "synthetic-run",
  status: "failed",
  code: "USAGE_PERSISTENCE_FAILED",
  searchAttempts: 1,
  successfulSearchResponses: 1,
}
(pass) thrown usage transport failure returns safe diagnostics without masking outcome [0.08ms]
(pass) no provider usage means no attempted usage write [0.15ms]
(pass) D1 one successful request has one attempt and one successful response [0.02ms]
(pass) D4 no request initiated means zero attempts and zero responses [0.01ms]
(pass) D5 per-execution aggregation counts retries once and preserves unrelated metrics [0.04ms]

 123 pass
 0 fail
 307 expect() calls
Ran 123 tests across 11 files. [148.00ms]
```

## 5. Compiler, build and lint evidence

Commands executed:
```sh
oj typecheck -b --noEmit
bun run build
bun run lint
bunx eslint src/lib/scout.server.ts src/lib/social.server.ts src/lib/orchestrator.server.ts src/lib/provider-usage.ts src/lib/execution.ts
bunx eslint src/lib/scout.server.ts src/lib/social.server.ts src/lib/orchestrator.server.ts src/lib/provider-usage.ts src/lib/execution.ts --rule 'prettier/prettier: off'
```
Typecheck: exit 0, no diagnostic output. Production build: exit 0. Both checks were rerun after limited correction-line formatting; final tests also passed 123/123 with 307 assertions in 148 ms.

Actual final command results:
```text
TEST_EXIT=0
123 pass
0 fail
307 expect() calls
Ran 123 tests across 11 files. [148.00ms]
TYPECHECK_EXIT=0
BUILD_EXIT=0
ℹ Generated .wrangler/deploy/config.json
ℹ Generated dist/client/_headers
ℹ Generated dist/nitro.json
[nitro] ✔ You can preview this build using npx vite preview
[nitro] ✔ You can deploy this build using npx nitro deploy --prebuilt
```
The build's preview/deployment hints are tool output only; neither preview deployment nor publishing was invoked.

Whole-repository `bun run lint` was terminated after 3m16s of CPU-bound linting, before any lint summary, to avoid unbounded unrelated work. Exit 143; **NOT passed**. Actual output:
```text
$ eslint .
error: script "lint" was terminated by signal SIGTERM (Polite quit request)
```

Bounded default changed-file lint before limited formatting: exit 1, 226 errors. After formatting only correction-related line spans: exit 1, **201 errors** (200 prettier/prettier formatting issues plus one no-useless-catch). No unrelated source was broadly reformatted. Actual final summary:
```text
✖ 201 problems (201 errors, 0 warnings)
  200 errors and 0 warnings potentially fixable with the `--fix` option.
```
The supplemental check with formatting disabled also exited 1:
```text
/dev-server/src/lib/social.server.ts
  88:5  error  Unnecessary try/catch wrapper  no-useless-catch
✖ 1 problem (1 error, 0 warnings)
```
The line number above predates limited import formatting. The identical catch-and-rethrow exists at the starting checkpoint. It was preserved, not refactored away outside the requested accounting corrections.

Baseline comparison command (read-only; did not restore/overwrite files):
```sh
for f in src/lib/scout.server.ts src/lib/social.server.ts src/lib/orchestrator.server.ts src/lib/provider-usage.ts src/lib/execution.ts; do
  git show "624906d:$f" | bunx eslint --stdin --stdin-filename "$f"
done
```
Each baseline file exited 1. Original counts: scout 46; social 124 (includes no-useless-catch); orchestrator 24; provider usage 5; execution 21 — **220 total**. Current default lint is still unclean; the lower total is not a claim that every current formatting finding is inherited. Lint is an explicit remaining limitation and the reason classification is PARTIAL, not PASS. No dependency/configuration/rule change was used to claim lint success.

## 6. Protected-file integrity

All 16 protected hashes matched preflight and final checks. The additional platform-managed previewAuthStorage.ts file is byte-identical to the starting commit. No protected file appears in the diff.

| Protected file | SHA-256 before = after |
|---|---|
| `src/integrations/supabase/auth-middleware.ts` | `ae40b141ce933b52252e00bfacd3e69fa7a8e6ef88a2c92809780bf7d1bb76cc` |
| `src/integrations/supabase/client.server.ts` | `56ec7f9ac40ccdf96d8aba4f7fe33a586590ac63420b81e6cd5dc1e4777ee28e` |
| `src/integrations/supabase/client.ts` | `b300e9491d5b8500ee77137fbaeef8e5b46b5f5e8a9463fc2dc01adc104e1807` |
| `src/integrations/supabase/types.ts` | `cb9deaf9fc54b8b11de8fb11c55b3f356570083c3a43534c47af2810aac18e23` |
| `src/lib/automation/phase56.integration.test.js` | `1c61c802c891812e771a07f9125631dfe9a732a1d08dd7132032683c66b8cce7` |
| `scripts/p56-staging/safety.js` | `415df44eac596c121be751845c9184b5a148b2c7d696f8e67554b17ba367308f` |
| `scripts/p56-staging/safety.test.js` | `cb8c0c8bf5b3fc4350d9a9ec8fe7afbdec02fb648ea5b3328054342f390438f3` |
| `scripts/p56-staging/harness.js` | `1e12c2651a13f10934a87a317f072217caa98999145aaaddb90484f6eed87b7d` |
| `scripts/p56-staging/rollback.js` | `7886935772b69ee1ae4b15fa14f73c930770b7e6372505540cc49df58d9962db` |
| `drizzle/migrations/0000_p56_staging_baseline_restore_signup_trigger.sql` | `237d0574abeedf6fa472e6e3b4911f3e0c1b84b2c8497958b7b4720316df8700` |
| `drizzle/migrations/0001_p56_candidate_runtime_staging.sql` | `1470d37db16f318d98dd29a773d5a12ea5eba9b8758c19b6e73193f192f20a3b` |
| `drizzle/migrations/0002_p56_recovery_fail_closed.sql` | `fe8a12429760f96fb5f62b65fa460b854c9cb4048e68e0c31b6155d1e72fd809` |
| `drizzle/migrations/0003_p4_stale_execution_reconciliation.sql` | `29ffa3edc8281105c96b08d51067a43e7d24f04734a8683ac089139591f46db7` |
| `drizzle/migrations/0004_p4_stale_execution_reconciliation_rollback.sql` | `76870977da7f1c38904340a79ca5babde9d7f025b0116b572952a51b00a53d2b` |
| `drizzle/migrations/0005_p4_stale_execution_reconciliation_reapply.sql` | `29ffa3edc8281105c96b08d51067a43e7d24f04734a8683ac089139591f46db7` |
| `drizzle/migrations/0006_p4_agent_execution_provider_usage.sql` | `457bc14a8fd34e6dae31d1319d19ed0e800fc8fa353550e260793d3912dd1227` |

## 7. Database immutability — read-only preflight and final queries

| Check | Before | After |
|---|---|---|
| Tables/functions/triggers/policies | 59 / 72 / 57 / 83 | 59 / 72 / 57 / 83 |
| Views | Stage 3 baseline 1 | 1 |
| Function fingerprint | e16ce03dae649544278588ba23912473 | e16ce03dae649544278588ba23912473 |
| Trigger fingerprint | 90708217176f7d819b54fe3e77dd527e | 90708217176f7d819b54fe3e77dd527e |
| Policy fingerprint | a40867bdf2b9f34c330fa2e1c6e10869 | a40867bdf2b9f34c330fa2e1c6e10869 |
| Dispatch | legacy | legacy |
| Execution / automation event / delivery / n8n outbox rows | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 |
| provider_usage | present | present, jsonb |

Final additional counts: delivery attempts 0, agent events 0, workflow executions 0, profiles 1 (preserved account). Independent final grants/settings check: usage RPC SECURITY DEFINER, search_path=public, anon EXECUTE=false, authenticated/service_role=true; workflow view security_invoker=true; p4_block_ambiguous_retry and zz_p5_event enabled (O). No synthetic rows were created; no cleanup/deletion was needed. All database tool calls were SELECT queries. No schema object, migration, RPC, permission, schedule or dispatch setting was written. Fingerprints use pg_get_functiondef ordered by proname/regprocedure; policy expressions ordered by table/policy; pg_get_triggerdef ordered by trigger/table, matching the Stage 2 final method.

## 8. Boundaries and limitations

- No live Firecrawl, Gemini or other paid/provider calls: SDK entry points are deterministic mocks. No agent runs/crawls/webhooks or queue activation. No production resource was accessed or modified; no production snapshot was opened in this task.
- No publish, deployment, merge, push or branch-history operations. Only the approved correction/report/tracking files are committed; automatic platform saving/synchronisation remains governed by prior owner permission.
- Separate search-attempt storage is unavailable under unchanged 0018 (§2D). Accounting diagnostics are returned/logged, not durable database metadata. Avery brief caller does not expose a separate accounting field (§2C).
- Existing Stage 2 risks remain: replacement/last-write-wins usage, business-scoped writers rather than initiator scope, nonnumeric cast error, rollback rehearsal only. None changed here.
- Existing Stage 1 finding (`unknown` stale execution classified as completed by the event trigger) is unchanged.
- Live provider compatibility, signed-in integration verification and hidden SDK transport-retry counting are not claimed.

## 9. Rollback

Exact rollback point: `624906dcd80d60f10687a5f720f8d4fddccd3f4a`.
Restore only the edited existing files with:
```sh
git restore --source=624906dcd80d60f10687a5f720f8d4fddccd3f4a -- src/lib/scout.server.ts src/lib/social.server.ts src/lib/orchestrator.server.ts src/lib/provider-usage.ts src/lib/execution.ts src/lib/phase-rhea-output.test.js AGENTS.md roadmap.md
```
Remove the new `src/lib/phase-usage-corrections.test.js` and this new report if rolling back the deliverable too. Restore the associated project-memory rule only if the owner asks to withdraw the requirement; memory is not database/runtime state. No database rollback is required. Do not reset, merge, switch branches or change remote history.

## 10. Acceptance and stop

**PARTIAL**. Objectives A/B/C/D have deterministic regression coverage; protected assets, database invariants, compiler and build checks pass. Default lint does not pass; integration tests were not run. Attempt counts are caller/log diagnostics only under the unchanged 0018 contract. The report does not claim durable storage of those additive fields or live provider/tenant validation.

Stop after committing this narrow deliverable and await owner review. This is not P5.6 acceptance or permission for Stage 4. Production cutover remains HOLD.
