# Phase 5.6 Staging — Stage 3.2 Corrective Phase C1 Report
## Runtime usage projection and execution lifecycle integrity

**Classification: PARTIAL** — all four corrections are implemented and pass application-level regressions under the B1 fences; D9's eligibility check is a read-then-write guard, and its atomicity against concurrent lease reconciliation is **not proven** and cannot be proven without database work (deferred to B2, see §9). P5.6 NOT ACCEPTED. Production dispatch legacy. Production cutover HOLD. C1 awaiting owner review.

## 1. Identity and checkpoints
| Item | Value |
|---|---|
| Repository | `catfishmarketdotcom-dev/5am-ceo-p5.6-staging`, branch `main` |
| Staging project / backend | `2d22bf86-bb54-4300-95a6-88a10c2c236a` / `ycfgrzuiyebmnwksnekl` (no hosted access performed) |
| Starting commit | `b81760f258f3dfd4e246071bcf368d4f1b0559d2` (B1), tree clean at start |
| Pre-correction runtime baseline | `36a30c5ee36b4b9187f5728534162c976a0515fe` |
| Final commit | the commit that adds this report (SHA reported in the chat handoff; `git log -1 -- docs/phase5.6-staging-stage3.2-c1-corrections-report.md`) |
| Production | not selected, not accessed |

Preflight: B1 commit present; tree clean; 16/16 protected hashes matched B1 report; B1 report and four FINDING tests read; contract sources read: `p4_finish_execution` (`docs/migration-baseline/drizzle-migrations/0012_p4_native_agent_orchestration.sql:153–170` — returns `void`, silently returns when `status<>'running'`), `p4_reconcile_stale_executions` (local `0005`, remote 0017 equivalent — sole path to `unknown`, `LEASE_EXPIRED`, 30-minute floor), `p4_record_execution_usage` (local `0006`, remote 0018 equivalent — strict ai/search allowlist), `member_reads_executions` SELECT policy on `agent_executions` (0012:57–60). Finish-result callers: `orchestrate` (`orchestrator.server.ts`) and `generateBriefForUser` (`briefs.server.ts`, Avery success and failure paths). No migration or SQL was executed.

## 2. Files changed and why (SHA-256 before → after)
| File | Before | After | Reason |
|---|---|---|---|
| `src/lib/provider-usage.ts` | `293e9b96a596168cfe7ed4977280d940b0a3f5402d3769f720ef6eb08c207c95` | `acb41daf17db964ed7ec68bff24fadfa4e16dbbc1429af1c07c7e2331b48dbb0` | C12 — explicit allowlisted AI projection |
| `src/lib/execution.ts` | `0450351489b80f9963f7fae4c31cadf03ef2e87d01cbfd0d39b539deb8b71336` | `460dc32b6526654873605b5e81a4494d936afed64044055299216d68836c5cde` | Client-safe `LifecyclePersistence` type and `ExecutionDiagnostics` (lifecycle, businessDataSaved, lateResultDiscarded) |
| `src/lib/orchestrator.server.ts` | `1aadbb2a38d5d0ed03c7d4806b10bf5cc3db00745caf9b6f4b488ef327416620` | `5fb9472a8fd5b1d000963e8b0a5fa88090729b8a7093fc89ea0961c774e3fb43` | D5/D6/D9 — `finishExecution` never throws and verifies stored status by read-back; `executionStillRunning` eligibility helper; `orchestrate` never reports success without confirmed lifecycle |
| `src/lib/scout.server.ts` | `d81d13d80ec5e3d58f6f986a9ae8276793e5201ae6d7fb12845195b3e12b2a3f` | `144854d0df26eb401f9d6e48311779a4b19b72898e2bfccfb7dfd0ac2c5bf3c0` | D9 — eligibility check immediately before `saveOpportunities`; D6 — saved-work disclosure flag |
| `src/lib/social.server.ts` | `f6e13325f8e09206871cb27c04e83ba92b13b8cb116441935be4d94f4e60bb51` | `814f48dc541ace4b66c5821c9277f7a227b28ab02826091ba16bf3ffef9ec9c7` | D9 — eligibility check immediately before mention insert; saved-work disclosure flag |
| `src/lib/briefs.server.ts` | `914b21e5042140ebe1e92d14b0d42abbe86be9b38cc99129caeee88ce2cb50f1` | `83f99d8750f5021ab97d79b59981de2c84b8b910b14f4d91ec95f25d81716549` | D9 — eligibility check immediately before `commitBrief`; D5 — no delegation/integration intent when Avery lifecycle unconfirmed |
| `src/lib/reliability.ts` | `2638030b50ccc11b50d60b9cc5d9a929275a70341ceccfba60219dcb4c02b9a3` | `f9045531736d77500c9260e5656269208988addb3298d90db3682e632668ad76` | Optional `lifecycle` on the `ready` brief result (additive type) |
| `src/lib/stage32-b1/fakes.js` | `59d9b097463bd5d7b0b3ef5ac2d0b8774ef152fc9d176e30fb741b6bf09921f6` | `a453564d6c9f556ff86dc7f377e221345738635e325777f4ac56e4065d47aa5c` | Fake port exposes read-only `agent_executions` view of modeled lifecycle map |
| `src/lib/phase-stage32-b1-runtime.test.js` | `b11963e791e8c4cb487974688fd362384f36594ad14c1db6507c33d68b6289b9` | `4da5211294d7a78d2e776ccd445902f95a2f0e2278419c8c9105a2233e1473a8` | Four B1 `FINDING` tests converted to assert corrected behaviour (renamed "(resolved in C1)") |
| `scripts/stage32-b1/run.py` | `981e4ab16ba262f627bdd57b6290199aced0c1de3a503a89ffe383c06d8d29e8` | `ddd5b190ddbf6db9f8821e965c1d258d4329b6cf76ceae5a1cbb1188fcb0b326` | Adds fixed `c1` mode (single fixed path, no discovery) |
| `scripts/stage32-b1/network-preload.js` | `a82332e5f838d10ebc45f24fee0fbb5805ed390278da3a6b883d4ca65465021f` | `a82332e5f838d10ebc45f24fee0fbb5805ed390278da3a6b883d4ca65465021f` | Unchanged (listed to prove fence unchanged) |
| `src/lib/phase-stage32-c1-corrections.test.js` | `(new file)` | `ce7c3e8454f842445a20938dbd696274761f6dfe6fb00068a6d7241d43a55628` | New 27-test C1 regression suite |
| `src/lib/phase0.test.js` | `e5eeb1d90855267a28382ed1b2379fc0b1b7a967eb6b1acaad04bd550dfd168e` | `8e60265fc469abb4201bda8b5ee33f25172058cc6a1e01677c5093b3eef93964` | Fixture only: models existing finish contract + distinct execution IDs for read-back; no assertion changed |
| `src/lib/phase-rhea-output.test.js` | `df0456dced774f1197bc9303eb364d561e112d3fa4a6b16a6b6772238947d712` | `04c58519cbee5ddd7d7901fd15cfe1037b06d0e120d0c5479e97addde4a0686a` | Fixture only: models existing finish contract for read-back; no assertion changed |
| `src/lib/phase-usage-corrections.test.js` | `bff76828144d7d5de9bd207e21ed26ffa06561b2903d00d774eebeb86ee83182` | `694215cf8f0ca543acec80f21a45e0b9dc658d985717302376ee0fbac203255b` | Fixture only: models existing finish contract for read-back; no assertion changed |
| `docs/phase5.6-staging-stage3.2-c1-corrections-report.md` | (new) | this file | Evidence |
| `roadmap.md`, `AGENTS.md` | — | — | One narrow C1 roadmap entry; one architecture rule (lifecycle confirmation) |

Not changed: migrations, schema, RLS, triggers, grants, models, prompts, agent registry/permissions, dispatch, n8n/queue/cron/webhook/recovery, package manifests/lockfiles, secrets, deployment config.

## 3. Protected files (16/16 byte-identical after implementation)
| File | SHA-256 | Result |
|---|---|---|
| `src/integrations/supabase/auth-middleware.ts` | `ae40b141ce933b52252e00bfacd3e69fa7a8e6ef88a2c92809780bf7d1bb76cc` | identical |
| `src/integrations/supabase/client.server.ts` | `56ec7f9ac40ccdf96d8aba4f7fe33a586590ac63420b81e6cd5dc1e4777ee28e` | identical |
| `src/integrations/supabase/client.ts` | `b300e9491d5b8500ee77137fbaeef8e5b46b5f5e8a9463fc2dc01adc104e1807` | identical |
| `src/integrations/supabase/types.ts` | `cb9deaf9fc54b8b11de8fb11c55b3f356570083c3a43534c47af2810aac18e23` | identical |
| `src/lib/automation/phase56.integration.test.js` | `1c61c802c891812e771a07f9125631dfe9a732a1d08dd7132032683c66b8cce7` | identical |
| `scripts/p56-staging/safety.js` | `415df44eac596c121be751845c9184b5a148b2c7d696f8e67554b17ba367308f` | identical |
| `scripts/p56-staging/safety.test.js` | `cb8c0c8bf5b3fc4350d9a9ec8fe7afbdec02fb648ea5b3328054342f390438f3` | identical |
| `scripts/p56-staging/harness.js` | `1e12c2651a13f10934a87a317f072217caa98999145aaaddb90484f6eed87b7d` | identical |
| `scripts/p56-staging/rollback.js` | `7886935772b69ee1ae4b15fa14f73c930770b7e6372505540cc49df58d9962db` | identical |
| `drizzle/migrations/0000_p56_staging_baseline_restore_signup_trigger.sql` | `237d0574abeedf6fa472e6e3b4911f3e0c1b84b2c8497958b7b4720316df8700` | identical |
| `drizzle/migrations/0001_p56_candidate_runtime_staging.sql` | `1470d37db16f318d98dd29a773d5a12ea5eba9b8758c19b6e73193f192f20a3b` | identical |
| `drizzle/migrations/0002_p56_recovery_fail_closed.sql` | `fe8a12429760f96fb5f62b65fa460b854c9cb4048e68e0c31b6155d1e72fd809` | identical |
| `drizzle/migrations/0003_p4_stale_execution_reconciliation.sql` | `29ffa3edc8281105c96b08d51067a43e7d24f04734a8683ac089139591f46db7` | identical |
| `drizzle/migrations/0004_p4_stale_execution_reconciliation_rollback.sql` | `76870977da7f1c38904340a79ca5babde9d7f025b0116b572952a51b00a53d2b` | identical |
| `drizzle/migrations/0005_p4_stale_execution_reconciliation_reapply.sql` | `29ffa3edc8281105c96b08d51067a43e7d24f04734a8683ac089139591f46db7` | identical |
| `drizzle/migrations/0006_p4_agent_execution_provider_usage.sql` | `457bc14a8fd34e6dae31d1319d19ed0e800fc8fa353550e260793d3912dd1227` | identical |

## 4. Corrections

### C12 — strict AI usage projection
*B1 reproduction:* `persistedProviderUsage` spread `usage.ai`; an extra field reached `p4_record_execution_usage` and the modeled 0018 allowlist rejected the whole write.
*Correction (`provider-usage.ts`):* the AI object is built from exactly `calls, input_tokens, output_tokens, cost_credits, cost_status`. Numeric fields pass only finite non-negative numbers, otherwise `null` (unknown). `cost_status` passes only the three allowed values, otherwise `unknown`. A malformed `calls` is omitted (no app-invented value; the existing DB function owns its `coalesce(...,0)` default). Unknown cost stays `null`/`unknown`. Search projection unchanged (`requests, results, credits, cost_status`; `attempts` remains in-memory only).

### D5 — returned finish errors
*B1 reproduction:* `p4_finish_execution` returned an error; it was logged, the row stayed `running`, and the caller got `success: true`.
*Correction (`orchestrator.server.ts`):* `finishExecution` now returns a `LifecyclePersistence` value and never throws. Because the RPC returns `void` and silently no-ops for non-running rows, the stored status is read back (`agent_executions.status`, existing SELECT policy):
- stored = intended → `confirmed`
- stored is another terminal status (e.g. `unknown`) → `superseded` with `stored`
- still `running`/unreadable after RPC error or throw → `failed` / `FINISH_PERSISTENCE_FAILED`
- still `running`/unreadable after an RPC that reported no error → `unconfirmed` / `FINISH_UNCONFIRMED`

`orchestrate` reports the intended status only when confirmed (otherwise the stored status, or `unknown`). A successful business result whose lifecycle is not confirmed is converted into `DATA_FAILED` with an explicit message, keeping `usage`, `usagePersistence`, `lifecycle` and `businessDataSaved` in diagnostics. No retry, rollback or replay. Avery (`briefs.server.ts`): the brief stays saved and the result is `ready` with `lifecycle`. Without a confirmed lifecycle, no task delegation or `brief.ready` integration intent is created.

### D6 — thrown finish errors misreporting saved work
*B1 reproduction:* a thrown finish error after `p2_save_opportunities` reached the outer catch: "No work was started."
*Correction:* `finishExecution` catches its own throw (above), so the outer catch in `runScoutForUser`/`runSocialSweepForUser` is now reachable only when the run could not be started. Runtimes set `diagnostics.businessDataSaved: true` after a commit. The caller-visible message then says "Results were saved, but the run outcome could not be confirmed. Do not retry; manual review is required." A failure before persistence keeps its original code and message (e.g. `SEARCH_FAILED`), with lifecycle diagnostics added.

### D9 — late provider result after unknown
*B1 reproduction:* the row became `unknown` during the AI call, the late result saved an opportunity, and the caller got success.
*Correction (at the commit decision point, not the message):* `executionStillRunning(executionId)` runs **immediately before each business write**:
- Rhea: before `saveOpportunities` (`scout.server.ts`)
- Nova: before the `org_mentions` insert (`social.server.ts`)
- Avery: before `commitBrief` (`briefs.server.ts`)

Any stored status other than `running`, or any read failure, fails closed. The output is discarded, nothing is saved, and the result is `DATA_FAILED` with `lateResultDiscarded: true`, `businessDataSaved: false`. The following finish attempt is a DB no-op on a non-running row, so `unknown` is never overwritten. `orchestrate` reports `superseded`/`unknown` and never success. Avery's late path throws an explicit error, releases the brief claim, and creates no brief, tasks, delegation or integration intent. Retry policy unchanged (`retryAllowed('unknown') === false`); no provider replay.

## 5. Regression tests (`src/lib/phase-stage32-c1-corrections.test.js`, 27 tests)
| Test | Key assertions |
|---|---|
| C12-1 | projected AI equals exactly the five fields; persisted row equals the projection |
| C12-2 | extra AI keys absent from the actual RPC payload; write persisted |
| C12-3 | nested object, negative, string-number and invalid status become null/unknown; no nested content serialised; malformed `calls` omitted |
| C12-4 | fresh usage → tokens/cost `null`, calls 0 |
| C12-5 | unknown cost stays `null`/`unknown`; provider-reported cost preserved |
| C12-6 | search projection unchanged; `attempts` in memory only |
| D5-1 | finish ok → success, lifecycle confirmed, businessDataSaved, stored `success` |
| D5-2 | returned finish error after save → `success:false`, "Results were saved", lifecycle failed, row `running`, 1 save, AI 1 / search 3 (no retry), 1 finish call, no sensitive text |
| D5-3 | `orchestrate` status `unknown`, not success |
| D5-4 | usage failure alone keeps success + lifecycle confirmed; usage and finish failures reported separately |
| D5-5 | read-back failure → `unconfirmed` (fail closed) |
| D5-6 | Avery brief saved with failed finish → `ready` + lifecycle failed; 1 commit; 0 delegate; 0 enqueue |
| D6-1 | finish throws before persistence → original `SEARCH_FAILED`; not "No work was started"; 0 opportunities |
| D6-2 | finish throws after save → saved work disclosed; 1 opportunity; no sensitive text |
| D6-3 | thrown transport after a landed write → read-back `confirmed` |
| D6-4 | no duplicate save; AI 1 |
| D6-5 | start failure still "No work was started"; 0 provider calls |
| D6-6 | normal AI failure → `AI_FAILED`, stored `failed`, lifecycle confirmed |
| D9-1 | running at commit → normal success |
| D9-2 | Rhea late → 0 opportunities, 0 `p2_save_opportunities`, superseded/unknown, `lateResultDiscarded` |
| D9-3 | Nova late → 0 mentions, stored `unknown` |
| D9-4 | Avery late → 0 briefs/tasks, 0 commit/delegate/enqueue, claim released, stored `unknown` |
| D9-5 | late completion never changes `unknown`; orchestrate not success |
| D9-6 | eligibility read failure or missing row → false |
| D9-7 | unknown replay skips runtime and stays non-retryable; failed retry still starts |
| D9-8 | 3 concurrent late finishes all superseded; 2 concurrent late Rhea runs save nothing (**in-memory only, not a DB locking proof**) |
| C1-E | all prohibited counters zero |

## 6. Commands and results (all under kernel netns + seccomp fence, fresh credential-free env)
| Command | Exit | Result |
|---|---:|---|
| `python3 scripts/stage32-b1/run.py c1` | 0 | 27 pass / 0 fail / 139 expect() |
| `python3 scripts/stage32-b1/run.py b1` | 0 | 41 pass / 0 fail / 284 expect() |
| `python3 scripts/stage32-b1/run.py baseline` | 0 | 123 pass / 0 fail / 307 expect() |
| `python3 scripts/stage32-b1/run.py network-negative` | 1 (expected) | guard rejects swallowed violation |
| `python3 scripts/stage32-b1/run.py budget-negative` | 1 (expected) | guard rejects budget breach |
| `tsgo -b --noEmit` | 0 | no type errors |

Intermediate runs (disclosed): first C1 run 25/2 (two tests targeted the wrong call ordinal; test fixed, no source change). First baseline 117/6, then 122/1: three pre-existing fixtures had no `agent_executions` read, so the new fail-closed check correctly treated their runs as ineligible/unconfirmed. Fixtures were updated to model the existing finish contract; **no assertion was changed**.

Fence evidence every run: `B1_KERNEL_FENCE network_namespace=isolated seccomp=installed socket_probe=EPERM`. JS guard installed before provider mocks before runtime imports (G1 in B1; same header in C1).

## 7. Resource and prohibited-boundary counters
C1: `{"mock":{"ai":14,"search":37,"inputTokens":1599,"outputTokens":585,"executions":40},"actualAI":0,"actualSearch":0,"actualNetwork":0,"hostedDatabase":0,"hostedAuth":0,"prohibited":{"network":0,"database":0,"auth":0,"provider":0,"n8n":0,"dispatchDue":0,"dispatchCanonical":0,"queue":0,"recoveryReplay":0,"cron":0,"webhook":0,"email":0,"whatsapp":0,"publish":0,"delivery":0,"connectionTest":0}}`

B1: `{"mock":{"ai":25,"search":74,"inputTokens":2706,"outputTokens":990,"executions":62},"actualAI":0,"actualSearch":0,"actualNetwork":0,"hostedDatabase":0,"hostedAuth":0,"prohibited":{"network":0,"database":0,"auth":0,"provider":0,"n8n":0,"dispatchDue":0,"dispatchCanonical":0,"queue":0,"recoveryReplay":0,"cron":0,"webhook":0,"email":0,"whatsapp":0,"publish":0,"delivery":0,"connectionTest":0}}`

All within B1 ceilings (AI 100, search 200, input 30,000, output 10,000, executions 100); real AI/Firecrawl/network/database/auth = 0; ceilings unchanged.

## 8. Unchanged known defect
The Stage 1 event-classification issue (an `unknown` transition can emit `agent.execution.completed` with an `unknown` payload) is untouched and still documented as a known defect.

## 9. Not proven / not executable in C1
- **D9 atomicity (B2 required):** check and write are separate statements. If `p4_reconcile_stale_executions` marks the row `unknown` between the check and the save (theoretical window: the lease is ≥30 min, the window is milliseconds), a late write could still land. A real guarantee needs the eligibility check inside the same DB transaction as the business write (e.g. `p2_save_opportunities`/`p2_commit_brief`/mention insert checking `status='running' FOR UPDATE`). That is a function/migration change, **not implemented**, and needs separate approval.
- Read-back confirmation depends on the hosted `member_reads_executions` policy and on `supabaseAdmin` reads for scheduled briefs. Both come from migration source and were not exercised live.
- The fail-closed message names "unknown outcome" even when the stored status could not be read.
- Not proven: SQL locking, concurrency, transaction atomicity, RLS, hosted behaviour, production readiness.

## 10. Confirmations
No hosted database, auth, provider, agent, cron, dispatcher, n8n, webhook, email, WhatsApp, social or publish operation occurred. No production resource was accessed. No migration, schema, model, prompt, permission or deployment change was made. 16 protected files are byte-identical.

## 11. Rollback
Rollback point: `b81760f258f3dfd4e246071bcf368d4f1b0559d2`. Exact scope: revert the C1 commit, or `git restore --source=b81760f` the 14 modified files in §2 plus `roadmap.md` and `AGENTS.md`, and delete `src/lib/phase-stage32-c1-corrections.test.js` and this report. No data or schema rollback is needed.

## Appendix A — C1 raw case lines
```text
 0 fail
 139 expect() calls
 27 pass
(pass) C1-E all C1 paths keep prohibited operational side effects at zero [1.16ms]
(pass) C12-1 supported AI usage fields are projected and persisted exactly [1.39ms]
(pass) C12-2 unexpected top-level AI fields are excluded from the RPC payload [0.21ms]
(pass) C12-3 nested or malformed AI values cannot leak and become unknown [0.17ms]
(pass) C12-4 missing optional AI values stay null under the existing contract [0.05ms]
(pass) C12-5 unknown cost remains unknown, never zero [0.06ms]
(pass) C12-6 search accounting projection is unchanged and attempts stay in memory [0.03ms]
(pass) D5-1 finish succeeds: business result and confirmed lifecycle both reported [4.88ms]
(pass) D5-2 returned finish error after save: saved disclosed, lifecycle failed, no success, no retry, safe text [1.36ms]
(pass) D5-3 orchestrate reports unknown status, not success, when finish returns an error [0.30ms]
(pass) D5-4 usage persistence failure stays distinct from finish persistence [1.96ms]
(pass) D5-5 failed lifecycle read-back fails closed as unconfirmed [0.31ms]
(pass) D5-6 Avery brief saved with failed finish: no delegation or integration intent follows [9.62ms]
(pass) D6-1 finish throws before business persistence: original failure stage reported [0.98ms]
(pass) D6-2 finish throws after opportunity persistence: saved work disclosed [1.67ms]
(pass) D6-3 thrown finish whose write actually landed is confirmed by read-back [0.58ms]
(pass) D6-4 repeated handling creates no duplicate opportunities and no provider replay [1.45ms]
(pass) D6-5 start failure still reports no work started [0.78ms]
(pass) D6-6 normal Rhea AI failure keeps failed lifecycle [0.82ms]
(pass) D9-1 provider returns while running: normal success remains possible [0.84ms]
(pass) D9-2 Rhea late result is not committed and caller sees unknown, not success [0.73ms]
(pass) D9-3 Nova late result creates no mentions [2.13ms]
(pass) D9-4 Avery late result creates no brief, tasks, delegation or integration intent [1.95ms]
(pass) D9-5 late completion attempt never turns unknown into success [0.46ms]
(pass) D9-6 eligibility check fails closed when the lifecycle cannot be read [0.39ms]
(pass) D9-7 replayed unknown stays non-retryable; failed retry behaviour unchanged [0.64ms]
(pass) D9-8 repeated and concurrent late completion attempts stay safe in memory (not a DB locking proof) [2.09ms]
B1_KERNEL_FENCE network_namespace=isolated seccomp=installed socket_probe=EPERM
Ran 27 tests across 1 file. [186.00ms]
```
## Appendix B — B1 rerun raw lines
```text
 0 fail
 284 expect() calls
 41 pass
(pass) A1 Avery actual brief includes Rhea child Nova read-child and unavailable metadata only [16.48ms]
(pass) A2 standalone Rhea saves scoped opportunities and finishes native execution [2.89ms]
(pass) A3 standalone Nova searches classifies and stores suggestions without publishing [2.89ms]
(pass) A4 task delegation is permission modeled and Rhea-to-Nova rejected without runtime [0.39ms]
(pass) B1 foreign organization and mismatched business rejected before provider work [0.54ms]
(pass) B2 same-org other business allowed and Business Brain never reused [2.37ms]
(pass) B3 foreign-org owner uses Quartz context with no Cedar/Slate records [1.50ms]
(pass) B4 parent from A1 cannot be attached to A2 or B1 [0.39ms]
(pass) B5 organization role helper allows owner admin manager and denies member viewer unknown [0.58ms]
(pass) B6 Avery selects correct knowledge and mentions for A2 not A1 [2.47ms]
(pass) C1 AI timeout retains initiated call and prior successful searches without retry [1.25ms]
(pass) C10 usage persistence failure cannot turn invalid business output into success [0.86ms]
(pass) C11 installed projection strips search attempts and repeated writes replace totals [0.61ms]
(pass) C12 (resolved in C1) AI projection excludes unsupported AI field; modeled RPC accepts it [0.19ms]
(pass) C13 Nova timeout paths preserve attempts and prior provider usage [2.99ms]
(pass) C14 Avery AI timeout records failed lifecycle and no brief [2.69ms]
(pass) C2 failed Firecrawl timeout counts attempt not successful response [0.92ms]
(pass) C3 partial search success survives next request failure [0.31ms]
(pass) C4 invalid structured provider output retains usage and saves no opportunity [1.95ms]
(pass) C5 post-provider policy-read failure preserves usage [1.21ms]
(pass) C6 opportunity-save returned failure preserves measured usage [1.38ms]
(pass) C7 valid empty searches count responses not AI usage or fabricated costs [1.09ms]
(pass) C8 unknown provider cost remains unknown and malformed search never successful [0.84ms]
(pass) C9 usage RPC returned error is safe and independent of business outcome [1.45ms]
(pass) C9 usage RPC throw error is safe and independent of business outcome [1.13ms]
(pass) D1 orchestrator contract failure discards invalid data but retains usage [1.08ms]
(pass) D10 recovery pure guard fails closed without executing any recovery handler [0.66ms]
(pass) D2 Business Brain retrieval failure releases claim before AI and no brief saved [0.91ms]
(pass) D3 mention-save failure retains usage and no mention saved [0.99ms]
(pass) D4 invalid Nova and Avery outputs are never persisted as valid output [2.98ms]
(pass) D5 (resolved in C1) returned finish error is reported as unconfirmed, never success [2.40ms]
(pass) D6 (resolved in C1) thrown finish error after save discloses saved work [3.05ms]
(pass) D7 duplicate idempotency key skips second runtime and provider calls [0.67ms]
(pass) D8 unknown result never retries and replayed unknown skips runtime [0.51ms]
(pass) D9 (resolved in C1) late provider result after unknown is discarded and not reported as success [1.58ms]
(pass) E1 all exercised native paths have zero prohibited operational side effects [4.59ms]
(pass) G1 denial and provider mocks precede every native import [0.25ms]
(pass) G2 HTTP HTTPS redirects TCP TLS DNS UDP WebSocket and Bun clients fail immediately [1.19ms]
(pass) G3 every hard budget aborts at its ceiling and operation log is append-only [0.17ms]
(pass) G4 fake ports reject unknown RPC table and query operations [0.72ms]
(pass) G5 readonly native Bun fetch is blocked by kernel before any network connection [0.26ms]
B1_KERNEL_FENCE network_namespace=isolated seccomp=installed socket_probe=EPERM
Ran 41 tests across 1 file. [191.00ms]
```
## Appendix C — baseline rerun raw lines
```text
 0 fail
 123 pass
 307 expect() calls
(pass) B invalid structured output fails without discarding usage or retrying provider work [0.42ms]
(pass) C1 successful usage persistence is reported separately from successful execution [0.12ms]
(pass) C2 failed usage persistence is observable without changing successful execution [0.27ms]
(pass) C3 business failure is preserved when usage persistence also fails [0.16ms]
(pass) D1 one successful request has one attempt and one successful response [0.04ms]
(pass) D4 no request initiated means zero attempts and zero responses [0.02ms]
(pass) D5 per-execution aggregation counts retries once and preserves unrelated metrics [0.04ms]
(pass) P1 finding identity rules > meaningful source identifiers and path case remain distinct [0.02ms]
(pass) P1 finding identity rules > non-web and credential-bearing sources are rejected [0.01ms]
(pass) P1 finding identity rules > tracking and fragments do not create another source [0.09ms]
(pass) P1 task status rules > archived and done are excluded from open assignments [0.02ms]
(pass) P1 task status rules > archived is supported
(pass) P1 task status rules > blocked is supported
(pass) P1 task status rules > done is supported
(pass) P1 task status rules > in_progress is supported
(pass) P1 task status rules > pending is supported [0.03ms]
(pass) P1 task status rules > unsupported task states fail validation [0.06ms]
(pass) P1 timezone business-date rules > Kiritimati uses the next business date east of UTC [0.11ms]
(pass) P1 timezone business-date rules > Los Angeles uses the previous business date before local midnight [0.18ms]
(pass) P1 timezone business-date rules > fall DST repeats the hour on the same business date [0.10ms]
(pass) P1 timezone business-date rules > invalid timezone fails instead of using UTC [0.08ms]
(pass) P1 timezone business-date rules > midnight is hour zero, not twenty-four [0.07ms]
(pass) P1 timezone business-date rules > spring DST skips 02:00 without changing the business date [0.15ms]
(pass) Phase 0 security rules > Nova is social and Iris is research, including paused alias resolution [0.10ms]
(pass) Phase 0 security rules > brief synthesis excludes paused social reads and generated assignments [6.70ms]
(pass) Phase 0 security rules > incomplete business and missing keywords are configuration errors [0.55ms]
(pass) Phase 0 security rules > missing and incomplete profiles require onboarding, completed profiles do not [0.02ms]
(pass) Phase 0 security rules > missing search or AI credentials produce structured errors without external work [0.07ms]
(pass) Phase 0 security rules > missing, malformed, incorrect, and public-key cron credentials return 401 [0.48ms]
(pass) Phase 0 security rules > paused Scout, Social, replies, and CEO do not call providers or persist work [1.56ms]
(pass) Phase 0 security rules > paused agents and unknown agents cannot receive generated assignments [0.04ms]
(pass) Phase 0 security rules > search, AI, rate-limit, and genuine no-results remain distinct [0.39ms]
(pass) Phase 0 security rules > valid private cron bearer passes and missing configuration fails closed [0.09ms]
(pass) Rhea response normalisation and provider usage > AI Gateway errors and timeouts return structured failures [0.43ms]
(pass) Rhea response normalisation and provider usage > malformed Nova responses create no mentions or misleading drafts [0.64ms]
(pass) Rhea response normalisation and provider usage > malformed responses create no opportunity records [0.48ms]
(pass) Rhea response normalisation and provider usage > provider-reported search credits are summed per run [0.28ms]
(pass) Rhea response normalisation and provider usage > search cost remains unknown when the provider exposes no usage [0.30ms]
(pass) Rhea response normalisation and provider usage > the captured bare-array response is wrapped and categorised, then source-validated [0.25ms]
(pass) Scout output without a valid source URL fails its contract [0.09ms]
(pass) Stage 3.1 post-provider usage preservation and instrumentation > A1 policy reread failure preserves measured provider usage and failed outcome [3.10ms]
(pass) Stage 3.1 post-provider usage preservation and instrumentation > A2 opportunity save failure preserves measured provider usage and failed outcome [0.66ms]
(pass) Stage 3.1 post-provider usage preservation and instrumentation > A3 policy failure before provider work fabricates no usage [0.10ms]
(pass) Stage 3.1 post-provider usage preservation and instrumentation > D2 search timeout counts one initiated attempt and no successful response [0.13ms]
(pass) Stage 3.1 post-provider usage preservation and instrumentation > D3 partial search failure retains one success across two real attempts [0.06ms]
(pass) Stage 3.1 post-provider usage preservation and instrumentation > Nova also counts failed attempts without producing mentions or replies [0.97ms]
(pass) Stage 3.1 post-provider usage preservation and instrumentation > unsuccessful and malformed search responses never count as successful [0.10ms]
(pass) a business-level pause pauses the agent [0.02ms]
(pass) a pause at organisation level cannot be re-enabled by a business override [0.06ms]
(pass) a running or successful run is not retryable
(pass) admin can administer organisation settings
(pass) admin can start agents
(pass) all eight canonical agents are registered and map to roster roles [0.05ms]
(pass) an unknown outcome is never retryable [0.03ms]
(pass) backoff doubles per failure and caps at six hours [0.05ms]
(pass) brain context contains only the supplied business and its knowledge [0.06ms]
(pass) business prompt override wins over organisation default [0.04ms]
(pass) canonical JSON sorts keys and removes whitespace [0.02ms]
(pass) delegation back to an ancestor is blocked
(pass) delegation beyond depth 3 is blocked [0.01ms]
(pass) delegation to a fresh agent within depth is allowed
(pass) delegation to self is blocked [0.02ms]
(pass) eight initial workflows are defined against approved event types [0.04ms]
(pass) eighth failed attempt dead-letters the delivery [0.06ms]
(pass) envelope carries required identity fields [0.13ms]
(pass) envelope drops non-allow-listed confidential fields [0.03ms]
(pass) failed and abandoned runs may be retried manually [0.02ms]
(pass) forged non-UUID tenant identifiers fail validation [0.13ms]
(pass) harness cannot contact external operational services [0.17ms]
(pass) harness refuses production and requires explicit staging opt-in [0.09ms]
(pass) held deliveries cannot be replayed without evidence or while cutover is held [0.05ms]
(pass) inbound task payload rejects an organisation_id field [0.30ms]
(pass) inbound task payload requires a business [0.12ms]
(pass) inbound task update rejects unknown statuses and empty changes [0.45ms]
(pass) inherited key IDs are not accepted [0.26ms]
(pass) manager can edit team tasks
(pass) manager can start agents
(pass) manager cannot administer organisation settings
(pass) member can edit own manual task [0.02ms]
(pass) member cannot administer organisation settings
(pass) member cannot edit a brief-linked task
(pass) member cannot edit a generated task
(pass) member cannot edit another user's task
(pass) member cannot start agents
(pass) members can review records
(pass) newline injection into the signing canonical format is rejected [0.07ms]
(pass) no company name is hardcoded into the brain context [0.05ms]
(pass) no provider usage means no attempted usage write [0.08ms]
(pass) one-byte body change is rejected [0.68ms]
(pass) only Avery may delegate [0.01ms]
(pass) only Avery, Rhea and Nova have native runtimes [0.02ms]
(pass) only an explicitly allowed loopback receiver origin is reachable [0.07ms]
(pass) organisation default prompt applies when business has no override [0.01ms]
(pass) owner can administer organisation settings [0.02ms]
(pass) owner can start agents
(pass) rate-limited results map to cooling-down status [0.02ms]
(pass) replayed event id is rejected [0.53ms]
(pass) rotation: old key verifies during overlap and fails after removal [0.45ms]
(pass) runs can be closed as abandoned or unknown [0.02ms]
(pass) selection hints produce different cache identities for each organisation [0.08ms]
(pass) shared AI structured-output contract > accepts JSON enclosed in markdown fences [0.11ms]
(pass) shared AI structured-output contract > accepts JSON surrounded by explanatory text [0.09ms]
(pass) shared AI structured-output contract > accepts valid plain JSON [1.08ms]
(pass) shared AI structured-output contract > invalid JSON and empty responses fail safely [0.11ms]
(pass) shared AI structured-output contract > missing required fields fail schema validation [0.50ms]
(pass) shared AI structured-output contract > narrowly repairs trailing commas without changing record content [0.09ms]
(pass) shared AI structured-output contract > unexpected response structures fail schema validation [0.13ms]
(pass) the five approved membership roles are the only roles [0.02ms]
(pass) the in-flight limit is ten minutes [0.01ms]
(pass) the inbound guarantee is thirty days
(pass) the v1 signature matches an independent HMAC implementation over exact raw bytes [0.42ms]
(pass) thrown usage transport failure returns safe diagnostics without masking outcome [0.06ms]
(pass) timestamp 301 seconds old is rejected, 300 accepted [0.53ms]
(pass) unknown key id is rejected [0.29ms]
(pass) unknown roles cannot be resolved to a registry key [0.04ms]
(pass) unknown roles fail closed [0.01ms]
(pass) valid signature is accepted [1.92ms]
(pass) viewer cannot administer organisation settings
(pass) viewer cannot edit any task
(pass) viewer cannot start agents
(pass) viewers cannot review records
(pass) workflow result accepts only succeeded or failed [0.10ms]
(pass) wrong secret under a known key id fails signature check [0.35ms]
B1_KERNEL_FENCE network_namespace=isolated seccomp=installed socket_probe=EPERM
Ran 123 tests across 11 files. [160.00ms]
```
## Appendix D — negative probes
```text
 1 fail
 1 pass
 2 expect() calls
(fail) (unnamed) [0.14ms]
(pass) guard rejects swallowed violations with nonzero suite exit [0.22ms]
B1_KERNEL_FENCE network_namespace=isolated seccomp=installed socket_probe=EPERM
Ran 2 tests across 1 file. [26.00ms]
 1 expect() calls
 1 fail
 1 pass
(fail) (unnamed) [0.11ms]
(pass) guard rejects swallowed violations with nonzero suite exit [0.18ms]
B1_KERNEL_FENCE network_namespace=isolated seccomp=installed socket_probe=EPERM
Ran 2 tests across 1 file. [29.00ms]
```
