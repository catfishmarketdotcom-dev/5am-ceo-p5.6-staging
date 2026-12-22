# Fuur.ai Website Discovery — D1–D3 Staging Readiness Report

Date: 2026-12-22

## Decision and scope

**D1–D3 mocked staging scope: ACCEPTED. D4 live crawl: NOT AUTHORISED and NOT READY TO EXECUTE.**

The staging Business Brain now has a working discovery/review workflow, exercised with real authenticated staging identities, real database persistence/RLS/transactions and mocked page/AI responses. This is not a live-web or real-model acceptance claim. The owner's follow-up explicitly deferred Gemini selection and required live discovery to stay blocked until D4.

- Stage 3.2 execution hold maintained.
- Production cutover HOLD maintained.
- Dispatch LEGACY; P5.6 NOT ACCEPTED; B3 NOT STARTED.
- No autonomous orchestration, agent lifecycle, n8n dispatch, schedule, production configuration or production tenant record was changed.
- No Fuur.ai website request, Firecrawl scrape, AI inference, production deployment or onboarding credential issuance occurred.

## 1. Repository identity and exact changes

Implementation commit: **`d485182f8431a33266fa069fc40eb1e4a9a5725c`**.

Pilot base: `c0995b8f1caaaa3d1073d1f4c9ed14d2e783171e`.

The intervening saved milestone `0bedbf7` contained the initial D1 contract/UI/engine. The implementation commit above completes permissions/concurrency hardening, the test suite, the live-call block and evidence. This readiness report and the acceptance register are saved in the subsequent documentation commit; its exact SHA is returned in the closing chat and available in `git log -1`.

Exact pilot file list, relative to the base (including this report and the acceptance register):

- `AGENTS.md`
- `docs/discovery-pilot/b1-results.txt`
- `docs/discovery-pilot/baseline-results.txt`
- `docs/discovery-pilot/browser-results.txt`
- `docs/discovery-pilot/c1-results.txt`
- `docs/discovery-pilot/expiry-results.txt`
- `docs/discovery-pilot/integration-results.txt`
- `docs/discovery-pilot/protected-baseline.md`
- `docs/discovery-pilot/schema-verification.md`
- `docs/discovery-pilot/unit-results.txt`
- `docs/fuur-website-discovery-readiness-report.md`
- `docs/phase-acceptance.md`
- `drizzle/migrations/0007_d1_website_discovery_contract.sql`
- `drizzle/migrations/0008_d1_website_discovery_hardening.sql`
- `drizzle/migrations/0009_d1_website_discovery_fixture_gate.sql`
- `drizzle/migrations/meta/0007_snapshot.json`
- `drizzle/migrations/meta/0008_snapshot.json`
- `drizzle/migrations/meta/0009_snapshot.json`
- `drizzle/migrations/meta/_journal.json`
- `roadmap.md`
- `scripts/discovery-pilot/browser_check.py`
- `scripts/discovery-pilot/common.js`
- `scripts/discovery-pilot/d1-hardening.sql`
- `scripts/discovery-pilot/expiry.test.js`
- `scripts/discovery-pilot/integration.test.js`
- `scripts/discovery-pilot/prepare-demo.js`
- `scripts/discovery-pilot/provision.js`
- `src/components/business-discovery.tsx`
- `src/integrations/supabase/types.ts`
- `src/lib/discovery-engine.test.js`
- `src/lib/discovery-providers.server.ts`
- `src/lib/discovery.functions.ts`
- `src/lib/discovery.server.ts`
- `src/lib/discovery.test.js`
- `src/lib/discovery.ts`
- `src/lib/queries.ts`
- `src/routes/_authenticated/dashboard.brain.tsx`

`package.json` and `bun.lock` are unchanged relative to the pilot base: the AI SDK was briefly installed for model discovery, then removed when the owner deferred all live model selection. No existing agent model was changed. Generated temporary Gemini declarations are absent from the final tree. Generated schema types and migration metadata are tool-produced.

### Applied migrations

| Migration | Result | Purpose |
|---|---|---|
| 0007_d1_website_discovery_contract.sql | PASS — applied to staging and catalog verified | Three new tables, read policies, indexes, immutable history, atomic run/decision operations |
| 0008_d1_website_discovery_hardening.sql | PASS — applied and runtime verified | Remove inherited write grants; organisation quota serialization; membership locks; consistent conflict lock order; composite index |
| 0009_d1_website_discovery_fixture_gate.sql | PASS — applied and direct-call verified | Database rejects live-labelled runs during D1–D3 |

## 2. Data contract, RLS and transaction verification

Detailed catalog and access evidence: [schema verification](discovery-pilot/schema-verification.md).

- `org_discovery_runs`: website address, initiator, exact organisation/business, fixture/live provenance, lease, stages, final outcome, failure reason, page read statuses, findings/discard counts and usage.
- `org_discovery_findings`: allowlisted field, suggested value, source URL, quote, confidence, evidence status and pending/accepted/edited/rejected/superseded decision.
- `org_discovery_reviews`: copied source/quote, suggestion, applied and previous values, confirmation flag, reviewer/time/note. No UPDATE/DELETE grants; UPDATE/DELETE/TRUNCATE trigger refuses changes.
- Each new table has RLS. Authenticated members can SELECT only their active organisation's records. Anonymous callers have no table or function privileges. App reads filter organisation **and** active business.
- No authenticated direct table writes are permitted. Only guarded SECURITY DEFINER functions change discovery records or apply values. They check signed-in identity, exact scope, active operator membership, business state and finding state.
- Start operations lock organisation/business to atomically enforce rolling quotas and one active run. Duplicate results are reused for ten minutes without provider work.
- Applying a finding locks business then finding, preventing two conflicting approvals from applying both or deadlocking. Brain update, finding decision, review history and competing-value supersession commit together.
- Existing nonempty values cannot be replaced unless the caller confirms; cancelling leaves both Brain and finding unchanged. History preserves the prior value.
- New tables have no agent or n8n event triggers. Existing Brain-table triggers were inspected before writes and remain unchanged.

**RLS runtime evidence:** outsider and wrong-organisation/business requests failed; signed-out reads/actions failed; a separately invited synthetic viewer could read but not run/accept/reject; the independent Fuur member saw no demo/test-suite records. Simultaneous starts and simultaneous conflicting approvals were tested against the actual staging backend, not a fake database.

**Security linter:** 34 findings, not a clean scan. Three pre-existing no-policy information findings and 27 existing authenticated-definer warnings were outside this mandate. Four new authenticated-definer warnings are intentional: these are the guarded write boundary when table write privileges are absent. Their auth, scope, role and state checks were exercised. The database owner is not subject to RLS; platform `sandbox_exec` grants were not changed.

## 3. Test results

| Check | Result | Evidence |
|---|---|---|
| Pure URL, IP, robots, page picking, extraction/evidence/duplicate rules | PASS | Discovery rule suite |
| Mocked engine: fixture-only gate, no network, unknown mock cost, failed usage save, schema failure accounting, token ceilings | PASS | Engine suite |
| Combined discovery unit suites | **41 passed, 0 failed, 104 assertions** | [unit results](discovery-pilot/unit-results.txt) |
| Authenticated staging integration | **17 passed, 0 failed, 205 assertions** | [integration results](discovery-pilot/integration-results.txt) |
| Real four-minute lease expiry, late-result rejection, usage preservation and recovery | **1 passed, 0 failed, 9 assertions** | [expiry results](discovery-pilot/expiry-results.txt) |
| Running app: synthetic demo and Fuur identities, full review workflow | **10 checks passed** | [browser results](discovery-pilot/browser-results.txt) |
| Protected B1 suite, original kernel/JS no-network fence | **41 passed, 0 failed** | [B1 results](discovery-pilot/b1-results.txt) |
| Protected C1 regressions, original fence | **27 passed, 0 failed** | [C1 results](discovery-pilot/c1-results.txt) |
| Exact original 11-file baseline, original fence | **123 passed, 0 failed** | [baseline results](discovery-pilot/baseline-results.txt) |
| Latest platform build entry after application changes | PASS — build OK | Build log read after changes |
| Diff whitespace check | PASS | `git diff --check` |

The staging tests cover: tenant isolation, viewer/signed-out/direct-write denial, invalid/private names and DNS addresses, robots refusal/skipping, malformed extraction, absent/unfound/conflicting evidence, duplicate start, simultaneous start, accept/edit/reject, existing-value confirmation, provider failure/retry, page attempt ceiling, business and organisation rolling quota, partial-write rollback, conflicting approval concurrency and live-mode rejection.

The real expiry test waited for the actual four-minute lease. A second start marked the old run STALE. Late findings were refused; previously unrecorded usage was retained; the replacement run finished normally; the Brain remained unchanged.

### Failures encountered and resolved

- First permissions test failed: database default privileges inherited direct-write grants. Fixed in 0008; effective SELECT-only grants and denied direct writes then passed.
- One rerun lost temporary synthetic passwords after the sandbox pause. The idempotent staging-only provisioner renewed synthetic `.invalid` test passwords; no operational account was altered.
- First browser locator used a nonexistent Email label. Corrected to the actual textbox name. A later locator filtered on the Edit button after that button disappeared in edit mode; corrected the locator, not the app or acceptance rule.
- First organisation-quota test supplied different URLs to its mock and engine, so valid evidence was correctly discarded. Corrected the fixture URLs; simultaneous quota test then passed without loosening the expectation.

No unresolved failed test is being hidden. Live services remain deliberately untested.

## 4. Synthetic tenant and isolation evidence

Provisioned exclusively in staging:

| Record | Identifier |
|---|---|
| Fuur.ai synthetic organisation | `4a7c077c-d7cf-494a-81d3-432bc5ec7e4d` |
| Fuur.ai business | `eebf30d9-55d8-462f-b4b7-b8cea7e28ad1` |
| Designated synthetic Fuur owner membership | `a81274c1-dccb-4c91-96df-d4acd16cd637` — active owner |

Separate demo, test-suite and viewer identities use reserved `.invalid` emails. These are test identities, not founder accounts or issued onboarding credentials. The Fuur Brain contains no inferred business facts and has **zero discovery runs**. No Fuur crawl was performed, even with a real website address in the UI. Mock demonstration ran in the separate synthetic demo business. Its findings are explicitly labelled Test data and the page warns that no website was contacted.

Retained synthetic suite organisations/businesses/runs/reviews are evidence from repeated tests. No blanket cleanup was run; immutable history is intentionally preserved. Synthetic test passwords live only in restricted `/tmp` files, are not in the repository or report, and are not delivered to the founder. Do not copy these records to production.

Final invariant query: dispatch **legacy**; agent executions **0**; n8n events **0**; n8n workflow deliveries **0**; automation deliveries **0**; live discovery runs **0**; active discovery runs **0**; Fuur discovery runs **0**.

## 5. Provider configuration and owner model decision

- Firecrawl: an existing linked, accessible **direct API** connection was verified by connection metadata. Server credential is present. The prepared website reader uses REST v2, not a gateway credential; it is not reachable from the D1–D3 action. Connection verification does **not** prove balance, account quota or live scrape success.
- Lovable AI credential: present. No inference made. Availability discovery reported the configured `google/gemini-2.5-flash` as retired, with Gemini 3.8 Flash listed as a replacement.
- The owner chose **keep live discovery blocked; defer model decision to D4**. No replacement model is selected in final code. D4 must verify the then-supported Gemini model and SDK request/response/stream compatibility anew before implementing it.
- `DISCOVERY_PROVIDER_MODE=fixture` is saved for staging. The app recognises only staging+fixture; missing, unexpected or `live` values return off. Even bypassing the UI cannot create a live run because of the database fixture-only constraint.
- No existing autonomous agent/provider code was modified.

## 6. Usage, cost and retry controls

- At most **3 pages**: Home plus one linked About and one linked Pricing page where available. No sitemap-wide crawl, search or recursive crawl.
- At most **5 scrape attempts**, with one retry per page after a thrown read failure. No AI automatic replay loop. One extraction call maximum.
- Page text bounded to **8,000 characters/page**; combined system+prompt bounded to **28,000 characters** before extraction. Input usage over **30,000 tokens** or output usage over **4,096 tokens** causes a failed run with no findings and preserved usage. The adapter receives the 4,096 output budget; D4 must map it to its selected model's supported enforced field.
- Rolling **5 runs/business** and **20 runs/organisation** in 24 hours are enforced by locked database operations. Failed runs consume slots. Successful same-site results are duplicate-protected for ten minutes. A four-minute lease permits recovery without accepting late output.
- Attempts are counted before provider invocation, successful page reads after a valid response. Usage travels with failure outcomes and is stored before schema/evidence failure is reported. If usage persistence fails, the UI reports it independently instead of claiming zero cost or replaying providers.
- Mock runs have **no provider credits consumed**; token/cost figures are unknown/null, never fabricated. Runtime tests with explicit mock token counts verify accounting and ceiling behavior, not real billing.
- Future live cost estimates must be labelled estimated and use freshly verified Gemini pricing. Firecrawl cost remains unknown unless measured/labelled appropriately. There is **no guaranteed monetary spending cap** in this D1–D3 workstream; request/token ceilings are not a billing guarantee.

## 7. Review workflow demonstration

The signed-in running app was exercised at 1280×1800:

1. Synthetic demo member opened Business Brain and saw test-mode warning.
2. Numeric/private URL left Discover disabled. Public-shaped synthetic URL ran the mock engine and saved eight findings from Home/About/Pricing.
3. Accepting a verified finding into an empty field updated the Brain.
4. Accepting Industry showed old and new values in an explicit replacement dialog. Keep current value preserved the old value and pending decision.
5. Replace value applied the suggestion and stored the prior value in history.
6. An unverified quote had Accept disabled; Reject changed no Brain field.
7. Edit applied a human-edited Brand Voice value and recorded Edited and applied.
8. Accepting one conflicting Location set its competitor aside with history.
9. Reload retained applied fields, rejection/edit/conflict decisions and immutable history. Usage panel showed no provider credits used.
10. Fresh browser signed in as the separate Fuur synthetic member: blank Fuur Brain, no demo findings or history, fixture-only discovery.

Repeatable script: `scripts/discovery-pilot/browser_check.py`. It writes screenshots under `/tmp/browser/discovery-pilot/screenshots`, not into the app or a credential-bearing report. Fixture names, locations, products, prices and competitor examples are invented test content and do **not** describe Fuur.ai.

## 8. Outstanding issues and explicit acceptance limits

| Item | Classification | Gate |
|---|---|---|
| D1 schema, scoped reads and atomic founder review | ACCEPTED | Verified staging catalog + authenticated runtime + concurrency/rollback |
| D2 engine with mocked providers | ACCEPTED | Real persistence, bounded mock adapters, failures, evidence and usage verified |
| D3 synthetic Fuur tenant and review interface | ACCEPTED | Separate authenticated browser demonstration and blank Fuur isolation |
| Real Gemini adapter/model choice | DEFERRED — owner decision | D4 authorisation, fresh availability/SDK compatibility and enforced output-budget verification |
| Live DNS/robots/Firecrawl behavior | NOT VERIFIED | D4 single-shot authorisation; prepared adapter is uncalled |
| Real provider price/balance/quota | NOT VERIFIED | D4 provider preflight; no cost inferred from a secret's presence |
| Arbitrary public websites and DNS rebinding/remote redirect safety | NOT ACCEPTED as a general production crawler | Before live: verify remote-reader private-network defenses, redirect/robots behavior and fixed Fuur host allowlist. Local preflight alone cannot prove remote DNS binding. |
| Evidence authenticity against a malicious operator bypassing the app | NOT a live provenance guarantee | The current operator-scoped persistence accepts supplied evidence labels. D4 should seal provider-only run completion before claiming trusted live provenance; founder/manual edits remain separately audited. |
| Human-edited values and semantic truth | Founder responsibility | Quote presence is verified, not factual truth or semantic entailment; confidence is model-supplied, not calibrated |
| Full fixture cleanup / restore prior Brain values | Not executed | Existing values are retained in immutable history; any bulk cleanup or explicit restore needs separately reviewed scope |
| Production deployment/onboarding | NOT AUTHORISED | This mandate grants neither |

The prepared REST reader and mock tests are not proof of live provider correctness. The functional staging demonstration satisfies the revised mocked scope only. No P5.6/B2/B3 acceptance is implied.

## 9. Proposed D4 single-shot procedure — not executed

1. Obtain separate owner approval for exactly one Fuur staging run at `https://www.fuur.ai/`, with at most Home/About/Pricing, five page-read attempts and one AI extraction. Agree the provider spend ceiling/remedy; request caps alone cannot guarantee cost.
2. Reconfirm staging identity, blank Fuur tenant, unchanged holds/dispatch and empty agent/automation queues. Preserve the pre-run Brain snapshot and run count.
3. Verify current Firecrawl direct-connection status, account balance/quotas and REST contract; freshly discover supported Gemini models through the latest Lovable AI Gateway SDK. Select a model only after compatibility checks; generate its types and verify streaming/error/usage behavior with mocks.
4. Before enabling: seal provider-only completion, verify public-host/DNS/robots/redirect behavior, reject all non-Fuur hosts, map enforced output cap, and repeat all mocked regression/RLS tests. Do not widen to a general-purpose crawler. Review the exact enabling change; the fixture-only database constraint and app gate cannot simply be bypassed by an env change.
5. Make the separately approved staging-only enabling change. Run once as the authorised synthetic Fuur operator; collect source pages, validated quotes, findings and measured usage. No automatic repeat after an ambiguous provider outcome; inspect the run/provider logs first.
6. Leave all suggestions pending. Founder review is explicit: accept, edit or reject; replacement confirmation remains mandatory. Issue no credentials.
7. Re-disable live capability, verify one expected run only, unchanged agent/n8n queues and dispatch, and report actual provider usage/cost plus any discarded/unverified/conflicting evidence. Stop if the scope, budget or safety preflight fails.

## Operational handover

Do not publish this pilot or enable live mode on the strength of this report. Synthetic provisioning is manual and idempotent (`DISCOVERY_PILOT_STAGING` must match the staging identity); browser test preparation modifies only the synthetic demo tenant. No test helper is exposed as an app endpoint.
