# D1 schema and access verification

Verified against staging on 2026-12-22 with catalog reads and authenticated Data API tests.

## Tables

| Table | RLS enabled | Authenticated | Anonymous | Service role | Purpose |
|---|---|---|---|---|---|
| org_discovery_runs | yes | SELECT only, organisation membership policy | no privileges | SELECT only | lease, stage, outcome, page statuses, usage |
| org_discovery_findings | yes | SELECT only, organisation membership policy | no privileges | SELECT only | suggested value, quote, source, confidence, validation and decision |
| org_discovery_reviews | yes | SELECT only, organisation membership policy | no privileges | SELECT only | immutable decision and prior-value history |

All policies are `FOR SELECT TO authenticated USING (p2_role(organization_id) IS NOT NULL)`. The existing helper requires active membership and an active organisation. Viewer reads are permitted; writing requires an owner/admin/manager in guarded functions. There is no anon policy. App reads additionally use an exact organisation AND business filter. Existing RLS was not weakened. Tables are owned by postgres; FORCE RLS is not set. `sandbox_exec` retains its platform-owned SELECT/INSERT grants; these were neither granted nor changed by the pilot.

## Guarded functions

| Function | Boundary |
|---|---|
| d1_start_discovery | signed-in, active operator membership held FOR SHARE; organisation then business lock; exact business belongs to organisation; not archived; stale cleanup; active-run duplicate check; 5/business and 20/organisation rolling 24h quota; four-minute lease |
| d1_progress_discovery | signed-in run initiator, running only; display state only |
| d1_finish_discovery | signed-in run initiator; run lock; operator membership checked/held before findings persistence; one transaction inserts findings and closes run; non-running output rejected; late STALE run may receive previously unrecorded usage only |
| d1_decide_finding | active operator membership held; business-first then finding lock; allowlisted field; exact scope; pending only; value length; unverified quote cannot be accepted as-is; existing-value replacement confirmation; one transaction updates Brain, decision, history and conflicting findings |

These four functions intentionally use SECURITY DEFINER (fixed `search_path=public`), so direct table write grants can be absent. Anonymous/PUBLIC execute is revoked. Authenticated execute is intentional and is flagged by the database linter. Service-role execute remains from database defaults, but the functions require auth.uid() and do not accept a caller-supplied user identity. The app uses the signed-in user's client, not an admin client.

## Constraints/indexes

- Runs: outcome/stage allowlists, finished-at/outcome consistency, failure/error consistency, three-page maximum, usage object, finding count 0–30, unique `(id, organization_id, business_id)`, and partial unique active run by business.
- The D1–D3-only constraint `d1_discovery_fixture_only` rejects any live-labelled run. Removing it requires D4 approval.
- Findings: field allowlist; value/quote/source length; https source; confidence [0,1]; validation/decision allowlists; pending/decision timestamp and actor consistency; composite FK to the run scope; duplicate value identity per run.
- All foreign keys and organisation/business list filters have covering indexes. Added the initially missing `(run_id, organization_id, business_id)` index in 0008.
- Reviews: action allowlist, immutable update/delete/truncate triggers, no update/delete grants, indexed organisation/business/run/finding references.
- No discovery trigger calls p5_emit, the agent lifecycle or n8n. Only the existing timestamp/business validation helpers are reused.

## Tested runtime evidence

17 staging integration tests / 205 assertions: cross-organisation and wrong-business rejection; Fuur isolation; signed-out denial; viewer read-only; direct writes denied; acceptance, rejection, edit, replacement cancellation and confirmation; malformed persistence atomic rollback; duplicate start, simultaneous start, simultaneous conflicting decisions; rolling quotas; live-label rejection.

One separate real four-minute lease test / 9 assertions: stale run closed, late findings discarded, usage preserved, new run can finish.

## Linter

34 findings: three pre-existing RLS-with-no-policy information notices, and 31 authenticated SECURITY DEFINER warnings (including the four guarded discovery functions). The four new functions are intentionally callable by authenticated operators; each has explicit auth/owner/scope checks. The other 27 functions and three tables were outside this mandate and unchanged. A clean linter is not claimed.
