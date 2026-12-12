# Stage 3.2 Phase A — Controlled Runtime Integration Readiness

Date: 2026-12-12. Classification: **BLOCKED** for signed-in staging runtime integration execution. This is a completed read-only audit and proposed test plan, not an executed integration phase or acceptance. P5.6 remains **NOT ACCEPTED**. Production cutover **HOLD**. Business Discovery and Stage 4 deferred.

## 1. Executive summary

The repository checkpoint, protected files and live staging database fingerprints match the approved baseline. Native implementations exist for Avery, Rhea and Nova. However, **Avery → Rhea → Nova is not a three-agent delegation pipeline**: Avery invokes Rhea's scout runtime, then starts a Nova child that reads existing mentions. A full Nova search/classification/drafting sweep is a separate standalone runtime. Explicit task delegation does exist, but only Avery is authorised to delegate tasks; delegation does not execute the recipient's runtime.

Safe next proposal: first approve a network-denied, in-memory runtime-contract harness, then separately approve transactional database checks, then consider signed-in staging tests with synthetic accounts and mocked providers. Do not run existing broad integration suites: they create records at import/beforeAll, assume cached sessions and do not meet this phase's fixture/isolation requirements.

Critical gates remain: no approved native-runtime harness currently guarantees provider/dispatcher isolation; no synthetic signed-in role accounts have been provisioned; Firecrawl credential production independence cannot be established from names/link metadata; external/manual cron invoker inactivity cannot be established by an empty managed schedule list. These are UNKNOWN/BLOCKED, not assumed safe. No live provider test is proposed. No runtime, test, write, cleanup, deployment or provider call was performed in Phase A.

## 2. Repository and commit verification

| Check | Fresh evidence/result |
|---|---|
| Expected repository | Owner-specified `catfishmarketdotcom-dev/5am-ceo-p5.6-staging` |
| Connected project repository | Both local remote paths identify staging project `2d22bf86-bb54-4300-95a6-88a10c2c236a`; private remote addresses/credentials omitted |
| GitHub mapping | UNKNOWN independently: GitHub mapping was not inspected; local remotes are platform-owned, not the named GitHub URL |
| Active branch | `main` |
| Exact starting HEAD | `36a30c5ee36b4b9187f5728534162c976a0515fe` |
| Initial working tree | Clean, zero porcelain entries |
| Unexpected changes | None at initial audit: clean exact checkpoint |
| Stage 3.1 source | Accounting changes present; targeted lint remediation present; source hashes below |
| Protected files | 16/16 match the Stage 3.1 lint report; generated types untouched |
| Platform-managed file | `src/integrations/supabase/previewAuthStorage.ts` has no diff from the checkpoint |
| Deterministic tests | All 11 explicitly listed files remain available; tests read as text only |
| Scripts | `build: vite build`; compiler procedure `oj typecheck -b --noEmit`; `lint: eslint .`; package has no `test` or `typecheck` script |

Read in full: Stage 3 transfer report, Stage 3.1 corrections report, Stage 3.1 independent lint remediation report, relevant roadmap sections, package scripts and project governance memories. Historical evidence: 123 pass / 0 fail / 307 assertions, typecheck/build pass; 233 inherited reviewed-file formatting findings and repository-wide lint debt. **Those are prior-run results, not tests rerun in Phase A.** No broad lint or formatter was run.

Source SHA-256 at audit:

| File | SHA-256 |
|---|---|
| `src/lib/briefs.server.ts` | `914b21e5042140ebe1e92d14b0d42abbe86be9b38cc99129caeee88ce2cb50f1` |
| `src/lib/scout.server.ts` | `d81d13d80ec5e3d58f6f986a9ae8276793e5201ae6d7fb12845195b3e12b2a3f` |
| `src/lib/social.server.ts` | `f6e13325f8e09206871cb27c04e83ba92b13b8cb116441935be4d94f4e60bb51` |
| `src/lib/orchestrator.server.ts` | `1aadbb2a38d5d0ed03c7d4806b10bf5cc3db00745caf9b6f4b488ef327416620` |
| `src/lib/provider-usage.ts` | `293e9b96a596168cfe7ed4977280d940b0a3f5402d3769f720ef6eb08c207c95` |
| `src/lib/execution.ts` | `0450351489b80f9963f7fae4c31cadf03ef2e87d01cbfd0d39b539deb8b71336` |
| `src/lib/phase-rhea-output.test.js` | `df0456dced774f1197bc9303eb364d561e112d3fa4a6b16a6b6772238947d712` |
| `src/lib/phase-usage-corrections.test.js` | `bff76828144d7d5de9bd207e21ed26ffa06561b2903d00d774eebeb86ee83182` |

## 3. Staging identity and isolation

Lovable Cloud project-info independently binds session tools and client configuration to the **authorised staging backend**, distinct from the protected production reference in the approval. `.env` backend identifiers agree. Project repository ID agrees with the staging project ID above. Cloud is not paused. No production snapshot, backend or repository was opened. Backend infrastructure identifiers and secret values are deliberately not reproduced here.

| Isolation check | Result and verification method |
|---|---|
| Own database/auth | VERIFIED: current Cloud binding matches staging, not production; SELECT metadata shows its own auth schema/users |
| Auth fixtures | 1 auth user; 0 email-confirmed users; 1 profile. Preserved account not used/read for a session or changed |
| Storage | 0 staging buckets; independent backend binding verified; no file/storage operation |
| Managed schedules | VERIFIED EMPTY: `list_http_schedules` returned `[]` |
| Dispatch mode | VERIFIED `legacy` from `automation_control` |
| Enabled workflows | 0 automation workflows, 0 n8n workflows; therefore 0 enabled workflows |
| Outbound queues | 0 n8n workflow executions; 0 automation deliveries/attempts; 0 agent integration events |
| Service credentials/opt-ins | 0 n8n service credential rows; 0 workflow opt-ins |
| Candidate sender | Source checks canonical mode before claiming; current mode legacy; not imported by live n8n job. No invocation in this task |
| Legacy sender | Code remains reachable through authenticated cron endpoint and `dispatchDue`; empty managed schedules does NOT remove manual invocation capability |
| External schedulers/manual callers | UNKNOWN: not established by database/schedule metadata; no endpoint probe made |
| Secret names | CRON_SECRET, managed FIRECRAWL_API_KEY, managed LOVABLE_API_KEY, LOVABLE_CRON_SECRET present; values hidden |
| n8n/signing credentials | Not listed as configured project secrets; N8N_API_KEY and signing env names absent in current shell. Deployed-runtime state is not independently inspected |
| Firecrawl connection | One accessible linked managed direct-API connection. Workspace-level credentials may be shared; independent production billing/credential scope UNKNOWN |
| Production credential absence | UNKNOWN globally: names and staging bindings do not prove credential provenance; no production secrets read or compared |
| Configured operational webhook targets | Workflow/service tables empty; no target rows observed. Hidden deployment configuration and independent callers remain UNKNOWN |

Existing CRON_SECRET and provider credentials mean credential absence must not be used as the sole test safety barrier. The test runner must deny external network and avoid importing/invoking dispatchers, including native queue processors. No secret rotation or connector change is proposed as part of this report.

## 4. Fresh database baseline

Read-only SELECT results:

| Metric | Value |
|---|---|
| Public tables / views / functions / non-internal triggers / policies | 59 / 1 / 72 / 57 / 83 |
| Function fingerprint | `e16ce03dae649544278588ba23912473` |
| Trigger fingerprint | `90708217176f7d819b54fe3e77dd527e` |
| Policy fingerprint | `a40867bdf2b9f34c330fa2e1c6e10869` |
| Executions / automation events / deliveries / n8n events | 0 / 0 / 0 / 0 |
| Organizations / profiles | 0 / 1 |
| Agent integration events / n8n workflow executions / delivery attempts | 0 / 0 / 0 |
| Migration history | 7 entries; hashes match protected migrations 0000–0006 |

Fingerprints use the recorded Stage 2 final formula: function definitions ordered by name/regprocedure, policy table/name/expressions ordered by table/policy, trigger definitions ordered by trigger/table. The function digest is **post-0018**, not the older pre-0018 digest. Installed 0017 stale reconciliation and 0018 usage function definitions inspected; ambiguous retry and status-event triggers enabled. Usage RPC has fixed `search_path=public`, SECURITY DEFINER, anon EXECUTE=false, authenticated/service_role=true.

Audit command failure: an initial SELECT attempted nonexistent migration-history column `name` (42703). Corrected SELECT of `id,hash,created_at` returned all seven entries. This was a read-only query error, not a migration/history mismatch; no write or retry of mutating work occurred.

## 5. Native call graphs

### Avery — morning brief

```text
briefs.functions.ts generateBrief (authenticated + operate + exact business)
  → generateBriefForUser
  → scoped business/organization + policy → business timezone/date
  → p2_claim_brief (15-minute claim; ready reuse / in_progress)
  → startExecution → p4_reconcile_stale_executions → p4_start_execution(avery)
  → business knowledge → shared businessBrainContext
  → orchestrate(rhea, parent=Avery) → controlled scout → Firecrawl + AI
  → orchestrate(nova, parent=Avery) → read existing new mentions ONLY
  → start unavailable-agent contribution records (no runtime callbacks)
  → AI brief synthesis → normalizeStructuredOutput(BriefSchema)
  → final policy recheck; source/assignment filtering
  → p2_commit_brief (brief + opportunities + tasks + logs + claim in one transaction)
  → usage RPC for Avery's synthesis usage → finish Avery
  → p4_delegate_task for eligible generated tasks
  → p4_enqueue_integration(brief.ready)
```

Evidence: `briefs.functions.ts:6–15`, `briefs.server.ts:56–220`; shared orchestration `orchestrator.server.ts:12–120`. Success returns ready/briefId/executionId. Claim reuse/in-progress returns before new provider work. On caught failure, releases claim, attempts usage persistence when an AI call was initiated, finishes failed/BRIEF_FAILED and returns/throws a safe user error. Avery usage is not the sum of its children's provider usage; child accounting is separate. Its accounting return value is ignored in this response, though the helper logs a safe diagnostic.

Important transactional boundary: `p2_commit_brief` is atomic internally, but start, child runs, usage, finish, delegation and enqueue are **separate transactions**. A later failure does not necessarily mean no brief was saved; a thrown transport error after commit can reach the generic “No partial brief” catch while committed data exists. A returned finish error logs rather than throws. Tests must compare returned outcome to persisted state, not trust the message. No fix is authorised here.

### Rhea — standalone Opportunity Scout

```text
scout.functions.ts runScout (auth + operate + exact business)
  → runScoutForUser → policy
  → orchestrate(rhea, trigger=user, no parent)
  → runtime policy/business → controlledExecution
  → p2_reserve_agent → runScout
  → businessBrainContext (business fields, not knowledge table here)
  → 3–4 Firecrawl queries → validated envelopes/canonical source dedup
  → AI qualification → structured output → supplied-source allowlist
  → p2_finish_agent → policy recheck
  → p2_save_opportunities → p2_log_agent
  → provider_usage projection/write + p4_finish_execution
```

Evidence: `scout.functions.ts:5–15`, `scout.server.ts:85–299`, `execution-control.server.ts:13–29`. Brief child calls `runScoutWithControl` and supplies findings to Avery; final brief persistence saves them, rather than using the standalone save path. Cooldown reuse in brief mode reads recent saved scout opportunities without a new provider call (`scout.server.ts:189–201`). Source validation must reject invented URLs. Post-provider policy/save failures retain measured usage. Success/no_results/paused and failure/rate_limited remain distinct. Database logging errors and generic thrown exceptions require separate outcome consistency tests.

### Nova — standalone listening sweep

```text
social.functions.ts runSocialSweep (auth + operate + exact business)
  → runSocialSweepForUser → orchestrate(nova, trigger=user, no parent)
  → runtime policy + controlledExecution reservation
  → exact business + org_monitor_keywords
  → 3 Firecrawl queries per keyword → response accounting/dedup
  → existing org_mentions lookup
  → businessBrainContext → AI classification + suggested draft in ONE pass
  → structured output; require supplied URLs to be represented
  → final pause recheck → org_mentions insert → p2_log_agent
  → provider_usage projection/write + finish native execution
```

Evidence: `social.functions.ts:6–16`, `social.server.ts:85–259`. Stores `suggested_reply`; there is **no social publish call** in this path. Reply regeneration is separate (`social.server.ts:261–312`) and updates the stored suggestion only; not part of the proposed initial sequence. Missing keywords/config, duplicate-only/no-results, search/AI failures, incomplete classification, existing-mention lookup failure and insert failure are separate cases. Business knowledge table is not loaded by the standalone sweep; do not claim equal knowledge retrieval across all three agents.

All three current provider call sites name `google/gemini-2.5-flash` through the existing Gateway provider. The platform's model check identifies this slug as retired and names `google/gemini-3.8-flash` as its replacement. No authenticated catalog or live inference was called in this audit, so actual runtime routing/compatibility is unverified. Live-provider execution must not proceed on an assumed-compatible retired slug. No model/version/prompt change is authorised; mocked tests can preserve the existing source selection without invoking it.

## 6. Actual delegation and sequence matrix

| Proposed case | Expected actual behaviour | Test level |
|---|---|---|
| Avery standalone | Ready brief plus native execution and child contribution history; not an isolated synthesis-only run | Mock first, then approved database integration |
| Rhea standalone | Findings saved and execution finished with correct business | Mock + approved database integration |
| Nova standalone | Mentions/drafts stored; nothing published | Mock + approved database integration |
| Avery → Rhea child | Parent ID points to Avery, business/org unchanged, scout called subject to pause/cooldown | Mock + database |
| Avery → Nova child | Parent ID points to Avery; reads pre-existing new mentions; no sweep/search/classification | Mock + database |
| Avery task delegation to Rhea/Nova | Annotates/creates eligible task and delegation event; validates receiver, scope, pause, chain and delegate permission | Database RPC |
| Rhea → Nova task delegation | DENIED: Rhea lacks delegate/create_tasks permissions; no recipient runtime starts | Database RPC |
| Full requested sequence | NOT an implemented Rhea-to-Nova pipeline. Test separately: Nova standalone pre-populates mentions, then Avery invokes Rhea and Nova read-child; optionally run standalone Rhea/Nova independently | Owner must accept this actual sequence before execution |

`p4_delegate_task` allows active/successful source, only a registry agent with delegate AND create_tasks permissions, rejects self/ancestor/depth≥3 and paused/disabled receiver; does not itself run the receiver. `p4_start_execution` checks parent business/org and loop/depth≤3 for child history. Task delegation and starting a child are different controls. Only Avery/Rhea/Nova runtime callbacks should be tested; the five unavailable agents may appear as metadata/status records in the Avery flow, never simulated runtimes.

## 7. Authentication, tenant and role expectations

Source: `requireSupabaseAuth` validates bearer claims; `organizations.server.ts:5–16` requires active membership + active organization + linked business and rejects archived businesses for operate. Client-selected tenant is a hint, not authority. Database `p2_role`, `p2_assert_owner`, `p4_assert_scope` independently enforce scope. Read policies and grants were queried live.

| Actor | Scoped read of runs/briefs/findings | Start all three / write usage / task delegation | Recovery disposition |
|---|---|---|---|
| Active organization owner | Allow | Allow, subject to agent/runtime/receiver rules | Allow scoped delivery with required evidence |
| Active admin | Allow | Allow | Allow scoped delivery with required evidence |
| Active manager | Allow | Allow | Deny unless separately platform-admin; do not grant that privilege |
| Active member | Allow | Deny; may review findings/manual own tasks through permitted paths, not execute | Deny |
| Active viewer | Allow | Deny; review writes denied | Deny |
| Unauthenticated | Deny middleware; anon lacks runtime RPC EXECUTE | Deny | Deny |
| Owner/admin in another organization, no membership in target | Deny target reads | Deny target execution/usage/parent/task mutations | Deny unless independently platform-admin; fixtures must have no platform roles |
| Same organization, another selected business | Direct RLS reads are organization-wide, not per-business entitlement | May operate either active business with operate role, using correct scope; mismatched parent/org/business rejected | Owner/admin may recover an exactly scoped delivery in either business |
| Inactive membership / archived organization | Deny active context | Deny | Test inactive membership deny separately |
| Archived business | Read-only | Deny execution/usage writes | Recovery logic not identical to operate; do not invent an archive denial without a dedicated check |

There is no per-business user membership restriction in inspected `p4_assert_scope`/`p2_role`. Same-org users must not be expected to get a permission denial merely because another business was selected. Verify application exact filters/cache prevent mixing output or writes across selection, and that direct same-org access is correctly treated as allowed. Usage writers are authorized by execution's business/org, **not initiated-by ownership**: manager/owner/admin may update another initiator's usage within authorized scope.

Recovery: `p56_recover` uses fail-closed coalesce, active membership/platform privilege locks, exact delivery/org/business, note length and evidence checks. It can request replay; testing replay on hosted staging risks queue creation and is excluded from the initial signed-in plan. Use transaction-aborted SQL checks only after separate approval. No privilege assignment in Phase A.

## 8. Database/RPC dependency map

| Layer | Active dependencies / side effects |
|---|---|
| Identity/context | organizations, organization_memberships, org_businesses; bearer claims; p2_role/p2_assert_owner/p4_assert_scope |
| Brain/policy | org_business_knowledge (Avery), org_agent_settings, shared businessBrainContext; organisation defaults and exact-business overrides |
| Native lifecycle | agent_registry, agent_executions, agent_events; p4_start_execution/p4_finish_execution/p4_reconcile_stale_executions; ambiguous-retry trigger |
| Cooldowns | org_agent_execution_limits, org_agent_execution_attempts; p2_reserve_agent/p2_finish_agent; execution policies |
| Avery persistence | org_brief_execution_claims, org_briefs, org_tasks, org_opportunities, org_agent_logs; p2_claim_brief/p2_commit_brief/p2_release_brief |
| Rhea persistence | org_opportunities; p2_save_opportunities/p2_log_agent |
| Nova persistence | org_monitor_keywords, org_mentions; direct scoped insert plus guards; p2_log_agent |
| Accounting | agent_executions.provider_usage JSONB; p4_record_execution_usage(uuid,jsonb); no separate usage-row table |
| Task/integration | p4_delegate_task → org_tasks/agent_events; p4_enqueue_integration → agent_integration_events |
| Trigger outboxes | enabled p5_capture_event → p5_emit → n8n_events and matching enabled n8n_workflow_executions; live SELECT found NO non-internal triggers on n8n_events, agent_integration_events or automation_events |
| Operational safety | automation_control, automation_events/deliveries/attempts/recovery audit, workflow opt-ins; legacy/candidate sender code remains excluded from test execution |

Authenticated EXECUTE grants exist for scoped p2/p4 lifecycle/accounting/delegation RPCs; anon denied. `p5_claim_deliveries` service-role only. An EXECUTE grant does not override in-function tenant/role checks. Direct execution/event table policies allow authenticated member SELECT only; use RPCs for native writes, not invented direct inserts as user. No schema/RPC change is needed for the accounting test matrix.

Do not assume canonical outbox capture from legacy or agent integration rows: current trigger inspection does not establish that bridge. The three candidate migration triggers are delivery scope, workflow-run scope and dispatch-control drain, not source-event capture triggers. Native runtime tests may prove legacy n8n event creation and agent_integration_events insertion, but cannot claim automatic canonical delivery creation. No bridge installation or sender activation is proposed.

## 9. Usage accounting test matrix

All cases proposed, NOT RUN. Start with mocked application/RPC ports; database validation cases require a separately approved aborted transaction or synthetic signed-in fixture.

| Case | Required assertion |
|---|---|
| Successful AI | calls increment once before invocation; record returned tokens/credits; persist allowlisted totals |
| Successful Firecrawl | attempts=initiated calls; requests=validated successful responses; results=item count; reported credits summed |
| Multiple calls | Submit application running totals; per-child usage is separate from Avery synthesis, not one invented combined bill |
| Failed AI/timeout | Initiated call remains counted; absent measured tokens/cost remain unknown; business fails; no retry |
| Failed Firecrawl/timeout | Attempt counted before request; no successful response counted; earlier usage retained |
| Partial success then failure | Earlier AI/search measures survive policy/read/save/output-contract conversion failure |
| Returned usage RPC error | `diagnostics.usagePersistence=failed`; original successful/failed business outcome unchanged |
| Thrown usage transport error | Same safe diagnostic; no provider retry; confidential payload not logged |
| Unknown cost | Null/unknown preserved, not zero fabricated cost and not COST constants as real provider billing |
| Invalid payload | Unsupported envelope/search.attempts/status/negative values rejected; nonnumeric cast rejects (may 22P02 rather than 22023); stored value unchanged |
| Repeated persistence | Same totals twice remain same; later running totals replace previous totals; smaller totals overwrite, not accumulate; document last-write-wins |
| No provider work | No fabricated calls; no usage write if result has no usage; zero usage structure is distinct from absent usage |
| Valid empty search | One success response, zero items; no AI if no findings/mentions |

Installed 0018 accepts AI calls/input_tokens/output_tokens/cost_credits/cost_status and search requests/results/credits/cost_status only. `persistedProviderUsage` removes additive in-memory `search.attempts`; do not send attempts directly or assert its durable storage. Attempts are returned/logged, not persisted. Diagnostics are also not a durable new column. `recordExecutionUsage` catches returned/thrown failures; generic runtime throws without a returned usage object can still lose usage. Avery's ready response does not expose accounting diagnostics; test helper logs/persisted row independently.

## 10. Failure and recovery matrix

| Case | Expected assertion and limitation |
|---|---|
| AI timeout | Mock throws; failure mapping preserves prior usage; no automatic retry. Current agent call sites do not configure an explicit app-level timeout/token cap |
| Firecrawl timeout | Mock rejects; attempts retained, successful response count unchanged; hidden SDK retries not measured |
| Invalid structured output | Fail contract; retain usage; no invalid opportunity/mention/brief persistence |
| Brain retrieval failure | Avery knowledge read fails before AI; release claim/finish failure; standalone business-read failures distinct |
| Opportunity save failure | Rhea post-provider DATA_FAILED + retained usage; no invented saved rows |
| Mention save failure | Nova DATA_FAILED + retained usage; no returned publishing success |
| Usage write failure | Business outcome independent; diagnostic failed; returned success must not imply accounting success |
| Finish RPC returned/thrown error | Returned error logs; thrown transport may fail outer flow; assert durable status separately, including after brief commit |
| Stale reconciliation | Old running ≥30-minute window becomes unknown/LEASE_EXPIRED, not abandoned; newer or other-business rows unchanged |
| Unknown outcome | UI/helper disallows retry; ambiguous-retry trigger blocks linked retry; no blind provider replay |
| Duplicate execution | Same business idempotency key replay bypasses runtime; concurrency may yield uniqueness error rather than clean replay—verify no double provider work, do not promise success for all callers |
| Recovery permissions | Owner/admin allow exact scope with evidence; manager/member/viewer/foreign/anonymous deny; retain seven protected fail-closed regressions |
| Late success after native stale window | p4_finish_execution no-ops for non-running unknown row; usage RPC can still replace usage. Check returned success versus durable unknown; do not auto-retry |
| Late brief commit after claim lease | p2_commit_brief rejects expired/nonmatching claim token; no atomic brief commit |
| Late outbound acknowledgement | No automatic expired lease reclaim/replay in proposed runner; recovery requires receiver evidence; sender tests not authorised |

Open Stage 1 finding verified in live definition: `p5_capture_event` maps only `failed` to agent.execution.failed; all other transitions out of running, including `unknown`, emit agent.execution.completed while payload status stays unknown. Test/document this known failure, not an expected correct completion event; no correction authorised. Legacy `p5_claim_deliveries` source also reclaims expired delivering rows; this operational path must remain uninvoked, not regarded as safe merely because dispatch is legacy.

## 11. External side-effect controls required before execution

1. Dedicated manual runner, never app endpoint/cron; exact staging binding checks and owner opt-in; snapshot all operational tables before any authorised fixture creation.
2. Install deny-by-default network guard **before module import**, mock `ai.generateText`, Firecrawl constructor/search and any provider boundary. Use dummy in-memory credentials, never production or linked provider key values.
3. In-memory phase: deny ALL HTTP and raw network clients; fake database port only. SQL-only phase: one verified database transaction through approved Cloud tools, no HTTP/provider/dispatcher.
4. Signed-in phase: allow exact staging auth/data origin only, redirects rejected; no external origins. SDKs/imports/HTTP/socket behavior must be checked before this is called isolated. Existing safety.js demonstrates an origin guard, not a complete raw-socket/security sandbox.
5. Do not invoke n8n jobs, dispatchDue, dispatchCanonical, queue claim/native/recovery replay functions, inbound handlers, email/WhatsApp/social posting APIs or connection-test endpoints. Assert zero calls to each prohibited boundary.
6. Assert Nova writes only mentions/suggested replies, never publishes. Mock AI output contains only synthetic offline test drafts; no real business communication or target exists.
7. Monitor immutable manifest + before/after queues/attempts. Any delivered/delivering row, external request, non-fixture write or changed dispatch means stop; preserve evidence and do not erase the unexpected record.
8. Keep schedules empty, workflow registrations/opt-ins absent and dispatch legacy. **Triggers can still create outbox events**, even without workflows. Allowed event creation must be explicitly approved and accounted; “no delivery” is not “no outbox write.”

If any of these controls is unverified, hosted integration execution remains BLOCKED. Do not disable triggers/RLS/grants to force isolation.

## 12. Synthetic fixture proposal — nothing created

Use a run label `S32-<random UUID>` and predeclared UUID manifest (generated only when execution is approved). Two organizations: `S32 Offline Verification A/B`; three businesses: A1 `S32 Cedar Workshop`, A2 `S32 Slate Workshop`, B1 `S32 Quartz Workshop`. These are invented synthetic labels, not customers. Use sector `synthetic test services`, timezone UTC, facts “no customers, revenue unknown, offline verification only,” goals “evaluate supplied test evidence,” one listening keyword `S32-CEDAR-<run>`, and no operational contact channels.

Seven synthetic identities: A owner/admin/manager/member/viewer, B owner (cross-org), second A manager selecting A2 (cross-business). No platform-admin grants. Unauthenticated requests need no identity. Email proposals use reserved `.invalid` domains, not real inboxes; if real delivered sign-in/verification email is required, obtain owner-controlled addresses and separate approval. Never confirm/edit auth.users rows directly. Do not use the founder or preserved unconfirmed account. No IAM.ng/Fuur.ai fixtures.

Create synthetic Business Brain knowledge only for A1; contrasting A2/B1 facts detect context mixing. Mock search URLs `https://evidence.invalid/s32/<run>/signal-1` etc.; no DNS/fetch. AI fixtures: Rhea one valid supplied-source opportunity; Nova one valid synthetic mention/draft; Avery exactly three synthetic priorities and ≤6 tasks/opportunities. Separate malformed/partial/timeout fixtures and known token/cost responses (e.g. 123 input/45 output, reported search credits 0.25) to verify accounting, not estimate real costs.

Native execution IDs are returned from RPC; record them, parent IDs, task IDs, brief IDs, event/delivery IDs and idempotency/correlation keys in the manifest. Do not assume injected execution IDs are accepted by the start RPC. Native executions can also arise for the five unavailable contribution records; do not run their personas. No configuration/fixture currently exists for this Stage 3.2 plan.

## 13. Proposed test budget

| Tier | Provider cost / call limits | Database and execution limits |
|---|---|---|
| Phase A (this report) | AI $0, Firecrawl $0; zero calls/tokens/agent runs | Read-only metadata queries; no test writes |
| B1 in-memory contract tests | AI/Firecrawl actual $0; mocked-call ceiling 100 AI + 200 searches, 30,000 synthetic input and 10,000 output tokens (test data, not billed) | 0 live DB operations; ≤100 simulated executions; counters abort above limits |
| B2 approved transactional SQL | AI/Firecrawl $0; zero network provider calls | ≤300 statements, ≤40 execution fixture rows; one transaction aborted in full; no real auth provisioning |
| B3 signed-in staging pilot | AI/Firecrawl $0 through verified mocks; actual external provider call limit ZERO | Proposed cap 25 native executions, 7 users, 2 orgs, 3 businesses; ≤500 auth/data requests including cleanup, stop before cap; roles denied before provider calls |

One normal all-enabled Avery brief starts 8 execution records (Avery + Rhea + Nova read-child + 5 unavailable); two standalone sweeps add 2. One pilot sequence therefore needs a budget of 10 records, NOT three. Additional failures/duplicate/recovery tests should primarily remain B1/B2. Use fresh synthetic business dates/fixtures to avoid bypassing cooldowns with policy changes.

Mock call planning: Rhea 3 base searches + up to 1 goal search; Nova 3 per keyword; one AI call per nonempty Rhea sweep, one per nonempty Nova sweep, one Avery synthesis. With one goal/keyword, Nova standalone + Avery/Rhea contribution entails up to 7 search invocations and 3 AI invocations, plus 4/1 if standalone Rhea also runs. These are mock limits only. No real token-cap enforcement exists at current native provider call sites, so live provider testing is NOT safely budgeted and NOT proposed. Database/auth costs depend on existing Cloud compute/request accounting; incremental dollar/credit amount UNKNOWN, not falsely $0. Set an owner-approved Cloud spending ceiling before B2/B3. Provider billing and chat/Cloud costs are distinct.

## 14. Exact cleanup and rollback procedure proposed

Preferred B1: discard in-memory fixture state. Preferred B2: execute all fixtures/RPCs/assertions in one explicitly aborted transaction; verify persisted rows and schema fingerprints independently after abort. A series of HTTP RPC calls cannot be rolled back as one transaction, so B3 needs separately approved committed cleanup.

B3 cleanup must be implemented/reviewed before provisioning, under explicit staging-only authority. Use exact captured IDs + organization/business AND manifest membership, never broad names/time filters or global purge RPCs. Snapshot counts and IDs immediately before fixtures and before cleanup. Record every synthetic trigger-generated event; require no delivery/attempt evidence of sending. Proposed order:

1. Stop runner; verify legacy dispatch, empty schedules, no active workflow/sender, no non-fixture change. Do not change dispatch in a cleanup finally block.
2. Verify zero delivered/delivering/outcome-unknown operational fixture records. If any exists, STOP cleanup and preserve for review. Recovery/disposition is not silently authorised by fixture cleanup.
3. Delete approved fixture workflow-run steps before runs; detach/delete only approved fixture alerts/recovery records if explicitly approved. These are initially expected absent.
4. Remove only approved fixture deliveries/attempts/automation events and n8n workflow executions/n8n events using captured IDs. Attempts are update-protected append-only; cascade deletion is technically possible but **not automatically authorised**. Preserve any evidence-bearing attempt/audit rows. Never invoke global p56_cleanup or p4_purge_executions.
5. Delete fixture integration events and agent events before execution parents; delete fixture tasks and opportunities before briefs because composite brief FKs have NO ACTION (not safe to rely on cascade). Delete mentions, agent logs, claims, cooldown attempts/limits, keyword/settings/knowledge rows. Clear fixture org_tasks.source_execution_id dependencies by deleting those tasks first, not modifying other tasks.
6. Delete execution fixture rows (usage is part of these rows); remove briefs only after dependent tasks/opportunities/logs; then businesses after all org_* dependencies. Multiple org/business FKs have NO ACTION: a broad parent delete will fail or destroy evidence.
7. Remove fixture organization preferences/policies/invitations/memberships/audit dependencies and organizations only with explicit approved handling of each record. Preserve audit rows if required; retaining labelled fixtures is safer than erasing evidence without authority.
8. Delete only newly provisioned synthetic auth users via supported staging administrative auth and associated synthetic profiles after organization cleanup; never the preserved account/founder, never direct auth.users edits. Remove temporary local session/config files; no production credentials or permanent secrets should have been created.
9. Independently verify exact baseline operational counts, no synthetic IDs remaining except explicitly retained evidence, preserved account still unconfirmed, schema/protected hashes identical, dispatch legacy, schedules empty. Record residuals individually; no “cleanup passed” based on parent deletion alone.

No cleanup/rollback was executed. Candidate delivery history/recovery audit is evidence-bearing; `automation_delivery_attempts` has BEFORE UPDATE append-only trigger, not proof all deletion is forbidden. Existing p56 cleanup deliberately protects held/unresolved/history-backed rows. B3 cleanup permission/safe deletion of audit records remains a blocker. Code rollback point before any future test-code changes is exact Phase A starting checkpoint; no runtime/schema changes occurred here, and no reset/restore is needed now.

## 15. Blockers and unknowns

| Item | Impact / next approval prerequisite |
|---|---|
| Dedicated runtime harness missing | Critical: existing tests cannot guarantee proposed native integration isolation; approve bounded harness creation/review first |
| Provider credential provenance | Production independence UNKNOWN; use no real provider credentials/calls; verify dedicated credentials only if later live tests requested |
| External/manual invokers | Inactivity UNKNOWN; explicit controlled test window/isolation evidence required for committed staging fixtures |
| Synthetic role sessions absent | No owner/admin/manager/member/viewer auth integration claim; approve supported provisioning and no-email plan separately |
| Sequence differs from requested pipeline | Approve actual standalone Nova + Avery/Rhea/Nova-read sequence, not nonexistent Rhea→Nova runtime delegation |
| Post-commit/late-result consistency | Returned success/error can disagree with durable execution/brief state; must test, not conceal |
| Unknown-event classification | Existing verified defect; no correction allowed; event correctness cannot be accepted as passing |
| Usage replacement/diagnostic limitations | Business-scoped writers, last-write-wins, attempts/log diagnostics not durable; unchanged contract tests |
| Committed cleanup/audit safety | No blanket audit/cascade deletion approval; B2 transaction rollback preferred |
| Live model/token/timeout compatibility | Existing slug flagged retired by platform; actual routing unverified; unbounded native call sites; no live provider test proposed |
| Canonical source-event bridge | No capture triggers observed on n8n_events/agent_integration_events/automation_events; canonical delivery creation not established and outside this native-runtime test scope |
| GitHub mapping/runtime hidden config | Independently UNKNOWN; local staging project/backend binding verified |
| Lint and integration debt | Historical inherited findings remain; Phase A does not rerun or remediate them |

## 16. Proposed execution commands and gated procedures

**NOT RUN IN PHASE A.** No new harness/scripts are created by this report. Commands below exist where stated; absent harness work is an approval prerequisite, not a fictitious executable command.

Preflight on a later approved turn must account for this documentation commit: do not incorrectly require the old HEAD after committing this report. Require the owner-reviewed Phase A documentation HEAD, compare runtime/protected bytes to `36a30c5`, and require clean tree. No branch switch/reset/merge.

```sh
git branch --show-current
git rev-parse HEAD
git status --porcelain
git diff 36a30c5ee36b4b9187f5728534162c976a0515fe -- src scripts drizzle package.json
```

Re-run protected SHA-256 manifest and Cloud project-info; SELECT fingerprints using `docs/stage2-0018/fingerprint.sql` through the approved **read-only Cloud query tool**, not arbitrary psql. List schedules and check workflow/queue counts. Never print secrets or read production credentials. Directly invoke no mutating RPC during preflight.

After B1 approval, exact existing safe deterministic command (explicit list; integration discovery excluded):

```sh
bun test scripts/p56-staging/safety.test.js src/lib/phase0.test.js src/lib/phase1.test.js src/lib/phase2.test.js src/lib/phase3.test.js src/lib/phase4.test.js src/lib/phase5.test.js src/lib/phase56.test.js src/lib/phase-pilot.test.js src/lib/phase-rhea-output.test.js src/lib/phase-usage-corrections.test.js
```

B1 native-flow harness: first create/review a separate explicitly named test file, mock providers and deny network before importing runtime modules, fake database/RPC ports, add exact §6/§9/§10 assertions and budgets. Only after reviewing that file, approve an exact `bun test <reviewed-file>` invocation. No claim of an existing Stage 3.2 runner.

B2 SQL procedure: prepare a reviewed script with exact manifest, role/claim simulation, scope/RPC tests, known-defect assertion, and forced transaction abort; execute only through separately approved Cloud SQL capability. Stage 2 `docs/stage2-0018/test-suite.sql` is a reference, **not an authorised ready-to-run Stage 3.2 suite**. No psql write, DDL or auth provisioning.

B3 procedure: approve supported synthetic auth provisioning, per-role verified sessions, mocked providers, network restrictions, exact call-count caps, operational before/after queries and manifest cleanup. Start with one standalone Nova and one Avery brief (actual Rhea child/Nova-read chain); add standalone Rhea if cap allows. Denial tests must use real role sessions, not server-admin bypass. Test idempotency/unknown/late results in B2 where possible. Do not start B3 if isolation/cleanup remains unknown.

Compiler and production bundle checks only if future test-code edits require them:

```sh
oj typecheck -b --noEmit
bun run build
```

Build is local validation, not permission to deploy. Do not run `bun test src/lib/`, any phase*.integration.test.js, scripts/p56-staging/harness.js or rollback.js: broad suites/harnesses have disallowed fixtures, session assumptions or dispatch changes. Do not run `bun run lint` until separately approved tooling scope addresses generated-cache traversal. No warning suppression or lint configuration change is part of this plan.

## 17. Phase A outcome and acceptance evidence

Phase A deliverables: this readiness report and a narrow roadmap tracking section only. Runtime/source/migrations/protected adapters unchanged. Tests executed: **NONE**; agent/RPC execution: **NONE**; provider/external calls: **NONE**; database mutations/fixtures/cleanup: **NONE**; deployment/publish/manual push: **NONE**. Read-only platform configuration and database metadata queries are not provider calls. One corrected read-only migration-history query failure is disclosed in §4.

Final classification **BLOCKED** applies to commencing controlled signed-in runtime integration today. The report supplies a concrete provider-free route to resolve prerequisites; it does not imply implementation acceptance. Request separate approval first for B1 harness scope and actual sequence, then B2 transactional operations, then B3 fixture provisioning/writes/cleanup with verified isolation. No live Gemini/Firecrawl, n8n delivery, Business Discovery or Stage 4 operation is requested. Stop for owner review.

## 18. Protected-file verification manifest

| Protected file | Fresh SHA-256 = approved |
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
