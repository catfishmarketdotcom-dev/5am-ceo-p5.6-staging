# P2 — Organisation-based multi-tenancy: acceptance report

Date: 2026-11-21 UTC.
Scope: organisation ownership, safe historical migration, five membership roles, authorisation, switching, member management and preservation of P1 integrity. No n8n or billing.
Evidence version: P2 source and migrations `0004`–`0009` in the closing repository revision; tests below run against the live Lovable Cloud backend and signed-in localhost preview.

## Explicit acceptance decision

**CONDITIONAL.** Core organisation tenancy is implemented and verified with real authenticated users, direct Data API/RPC attacks, server-function attacks and browser management flows. This is not a production-readiness claim.

Remaining gates: isolated fresh-schema replay; elapsed invitation expiry; organisation suspension and creator-account deletion end-to-end; concurrent revocation/save stress; successful live provider output and hosted organisation scheduling. Existing P0/P1 limitations remain open.

## Acceptance criteria

| Criterion | Result | Evidence | Remaining gate |
|---|---|---|---|
| Reviewed migration plan before implementation | PASS | Approved archived plan and detailed repository plan | None |
| One initial organisation/owner per existing account | PASS | Mapping and owner membership created for both baseline accounts | None |
| Preserve historical records, IDs, timestamps and relationships | PASS | Atomic cutover assertions and independent read-only before/after comparisons across all 11 tables; zero mismatches | Recheck after future schema changes |
| Active organisation membership controls reads | PASS | A/B list/by-ID Data API tests and forged server reads | None |
| Five-role write restrictions and no self-promotion | PASS | Unit permissions plus live role changes, attempted direct membership writes, viewer and member restrictions | None |
| Last owner protection | PASS | Concurrent last-owner demotion attempts rejected; owner promotion tested | Full transfer/removal stress not run |
| Organisation/business record validation | PASS | Forged IDs and cross-organisation/same-organisation different-business references rejected | None |
| Revoked or suspended memberships lose access | PASS | Real read/execute tests and browser removal/reload | Organisation suspension itself not changed |
| Revocation blocks post-work brief persistence | PASS | Claimed real lease, removed membership, attempted commit rejected | Simultaneous save/revocation stress not run |
| Shared daily briefs/cooldowns across teammates and independent businesses | PASS | Real concurrent claims, business/date persistence, teammate regeneration and scoped override | Provider generation and real expiry remain unverified |
| Organisation switching and restored selection | PASS | Browser A ↔ B switching, reload and task readback; no stale task displayed | Multi-tab switching not exercised |
| Invitations/member UI | PASS | Real verified-email acceptance, replay/mismatch/revocation rejection, browser viewer invite and removal | Seven-day elapsed expiry not waited |
| Fresh database migration replay | NOT VERIFIED | Existing four migrations do not contain pre-P1 baseline; no isolated empty backend | Supply/provision isolated baseline environment |
| Creator deletion cannot cascade shared data | NOT VERIFIED | New storage has no auth foreign keys; schema inspection passed | Actual account deletion not performed |
| Live AI and hosted scheduled delivery | NOT VERIFIED | No provider success or published cron run claimed | Publish and exercise real results |

## Historical preservation evidence

| Original data | Before | Matching copied IDs | Mismatches |
|---|---:|---:|---:|
| Businesses | 13 | 13 | 0 |
| Briefs | 2 | 2 | 0 |
| Opportunities | 3 | 3 | 0 |
| Tasks | 17 | 17 | 0 |
| Agent logs | 7 | 7 | 0 |
| Agent settings | 1 | 1 | 0 |
| Keywords | 2 | 2 | 0 |
| Mentions | 19 | 19 | 0 |
| Claims | 7 | 7 | 0 |
| Limits | 15 | 15 | 0 |
| Attempts | 50 | 50 | 0 |

Comparisons covered all original columns, not only counts. New task/activity business links were added from existing brief relationships; unlinked historical records stay organisation-level instead of guessing a business. All operational rows had valid existing user attribution before backfill. No old IDs, user attribution, timestamps or historical rows were deleted.

## Files changed

Application additions:
- `src/lib/organization-context.ts` — client-safe role predicates, selected context hints and cache identity.
- `src/lib/organizations.server.ts` — authenticated active-membership/capability/business validation.
- `src/lib/organizations.functions.ts` — context, organisation reads/mutations, management and invite functions.
- `src/lib/organization-records.ts` — explicit-context client mutation helpers.
- `src/routes/_authenticated/dashboard.organization.tsx` — organisation profile, businesses, member/invite management.
- `src/routes/organization-invite.tsx` — public sign-in affordance and authenticated verified-email acceptance.
- `src/lib/phase2.test.js` — concrete role and context unit tests.
- `src/lib/phase2.integration.test.js` — real two-user organisation-security tests.

Application modifications:
- `src/components/dashboard-shell.tsx` — selectors, cache clearing, editor remount and organisation delivery time.
- `src/components/execution-admin.tsx` — explicit organisation context for scoped administration.
- `src/lib/agent-policy.server.ts` — organisation-scoped prompts/pauses.
- `src/lib/briefs.functions.ts` — protected organisation/business input.
- `src/lib/briefs.server.ts` — organisation settings, business/date and scoped social inputs.
- `src/lib/execution-control.functions.ts` — validated scope, organisation policies and administration.
- `src/lib/execution-control.server.ts` — organisation-aware shared reservation/outcome functions.
- `src/lib/queries.ts` — authenticated organisation reads and scoped cache keys.
- `src/lib/reliability.server.ts` — organisation-aware claims, commits and opportunity saves.
- `src/lib/scout.functions.ts` — authorised tenant input.
- `src/lib/scout.server.ts` — scoped business/findings/settings and activity persistence.
- `src/lib/social.functions.ts` — authorised sweep/reply inputs.
- `src/lib/social.server.ts` — scoped keyword/mention/business reads and safe writes.
- `src/lib/phase0.test.js` — regression mocks adapted to the active organisation schema.
- `src/lib/phase1.integration.test.js` — live P1 regression adapted to organisation storage.
- `src/routes/_authenticated/dashboard.tsx` — shared context gate without personal-onboarding requirements for joined teams.
- `src/routes/_authenticated/dashboard.tasks.tsx` — role-aware actions and authorised mutations.
- `src/routes/_authenticated/dashboard.settings.tsx` — organisation business/settings/keyword mutations and role controls.
- `src/routes/_authenticated/dashboard.inbox.tsx` — scoped actions and review permissions.
- `src/routes/_authenticated/dashboard.opportunities.tsx` — scoped Scout actions and role restrictions.
- `src/routes/_authenticated/dashboard.briefing.tsx` — scoped generation and role restrictions.
- `src/routes/_authenticated/onboarding.tsx` — organisation-aware initial business creation.
- `src/routes/api/public/hooks/generate-briefs.ts` — privately authenticated organisation/business scheduling.
- `src/routes/auth.tsx` — preserve pending invitation destination.

Generated files:
- `src/integrations/supabase/types.ts` — tool-generated database types.
- `src/routeTree.gen.ts` — generated routes for organisation and invitation pages.
- `drizzle/migrations/meta/_journal.json` — migration-tool-owned journal additions.
- `drizzle/migrations/meta/0004_snapshot.json`
- `drizzle/migrations/meta/0005_snapshot.json`
- `drizzle/migrations/meta/0006_snapshot.json`
- `drizzle/migrations/meta/0007_snapshot.json`
- `drizzle/migrations/meta/0008_snapshot.json`
- `drizzle/migrations/meta/0009_snapshot.json`

Planning/reporting:
- `.lovable/plan/p2-organisation-based-multi-tenancy-2026-11-21.md` — archived approved plan; `.lovable/plan.md` archived by review tool.
- `docs/phase2-migration-plan.md` — reviewed design and updated implementation status.
- `docs/phase2-report.md` — this acceptance evidence.
- `docs/phase2-operations.md` — current data ownership, replay and rollback limitations.
- `docs/phase-acceptance.md` — explicit conditional P2 register entry.
- `roadmap.md` — implemented tasks and remaining gates.
- `AGENTS.md` — current architecture rules.
- `README.md` — current tenancy and verified status.

## Migrations added

All applied to the project's Lovable Cloud database through the migration tool; types refreshed successfully.
- `0004_p2_organisation_foundation_and_preserved_storage.sql` — organisations, memberships, invitation/audit/preferences/mapping records; additive org storage; backfill, grants/RLS, role restrictions and scoped links.
- `0005_p2_authorised_organisation_operations.sql` — authorised member operations/invites, P2 claims/persistence/execution, organisation cooldown policies.
- `0006_p2_scope_validation_and_shared_task_integrity.sql` — immutable ownership, task integrity, activity logging, selected-agent resets and preference validation.
- `0007_p2_retire_legacy_access_and_verify_preservation.sql` — atomic preservation assertions, legacy grants/RPC retirement, deprecation comments and member directory.
- `0008_p2_membership_lock_and_shared_regeneration.sql` — membership/organisation locks during saves and teammate regeneration validation.
- `0009_p2_linked_record_and_social_persistence_guards.sql` — brief/business link consistency, social pause persistence and update timestamps.

## Hosted configuration changes

No provider, secret, schedule cadence or auth-setting changes. Existing privately authenticated schedule configuration remains; its callback source now processes active organisation businesses. No publishing performed.

## Tests run

| Test/check | Procedure | Environment | Result |
|---|---|---|---|
| P0/P1/P2 unit regressions | `bun test ./src/lib/phase0.test.js ./src/lib/phase1.test.js ./src/lib/phase2.test.js` | Isolated fake providers + pure logic | PASS: 48 tests, 102 assertions |
| P1 live regression | `bun test ./src/lib/phase1.integration.test.js` | Real authenticated backend | PASS: 9 tests, 47 assertions |
| P2 security integration | `bun test ./src/lib/phase2.integration.test.js` with two session-file path variables | Two separate real test users and A/B organisations; no provider calls | PASS: 19 tests, 72 assertions |
| Historical preservation | Atomic migration check plus independent read-only column/ID comparisons | Real backend | PASS: all 11 tables, zero mismatches |
| Signed-in management | Create organisation/business, save profile/task, reload, switch A/B, viewer invite/accept, remove and reload | Playwright localhost; two real sessions | PASS; zero observed page errors |
| Forged server-function IDs | Read/mutation/selection/Scout/Social/brief/reply requests to another organisation | Real authenticated preview RPCs | PASS: all seven denied |
| Dashboard rendering | Open all nine signed-in views | Preview | PASS |
| Width/layout | 390×844 and 950×529; inspect screenshots, assert no horizontal overflow | Preview | PASS |
| Cron auth regression | HTTP POST invalid bearer | Preview | PASS: 401 |
| Compilation | Harness observability latest entries | Preview | PASS: latest build OK |

**Total final automated run: 76 tests, 221 assertions, zero failures.** Database fixtures are explicitly integrity tests, not AI-generated results or seeded customer content.

## Failed tests and resolved diagnostics

- First P2 direct-role-write test expected a permission-error code; backend returned an empty affected-row set under RLS. Readback showed the role unchanged. Updated the assertion to prove zero changed rows and the concrete unchanged manager role; final test passed.
- First `0007` migration attempt had a PL/pgSQL record-variable/SQL-alias collision. The tool rolled it back entirely; corrected migration applied and preservation checks passed.
- Intermediate compilation reported missing tenant arguments and the not-yet-created organisation route while cutover files were being added. Final compilation passed.
- Browser checks initially used an absent autofocus attribute, then the wrong number input. Added the task title's accessible label and used it. A member-list check required reloading after another user's acceptance; after reload removal passed. Page-render checks were changed to wait for the selector, not a short timer. These were verification-script issues, not counted as successful checks until rerun.
- Service-only preservation helper cannot be executed by the read-only database inspection role; independent read-only comparisons verified the same original data. The helper remains intentionally service-only.

## Unrun / blocked / unverified

- No isolated empty backend provisioned; pre-P1 initial schema is absent from the four initial repository migrations. A fresh replay is NOT proven.
- Seven-day invitation expiry not waited; expiry validation exists but elapsed-time behaviour not exercised.
- Organisation suspension and actual creator-account deletion not performed against shared data. Active storage has no managed-auth foreign keys; this is structural evidence, not a deletion test.
- Concurrent revocation/save stress and multi-tab preference switching not exercised; transactional locks and per-request revalidation are present.
- No successful live AI run or hosted scheduled brief is claimed. P0/P1 hosted/provider gates remain.

## Unresolved risks

- Live tests created explicitly named test organisations and integrity fixtures. They are not customer or generated brief evidence. Tests are additive and not auto-cleaned: account attribution is deliberately non-cascading; authorised cleanup/organisation lifecycle work remains necessary. Existing historical test-looking records were preserved, not removed.
- Invitation/member lists refresh on navigation/reload/query invalidation, not realtime pushes. Already-open pages may display old member lists until refreshed; fresh server requests and RLS still validate current access.
- Original storage and disabled legacy RPCs remain for compatibility. Do not re-enable their grants or use them for current application reads/writes.
- Migration function reuse relies on the verified P1 schema being present. Fresh baseline reconstruction and replay are mandatory before calling provisioning reproducible.
- Organisation-level historical rows without trustworthy business linkage appear across that organisation's businesses, deliberately avoiding invented attribution.

## Out of scope

n8n, billing, outbound invitation email, logo uploads, unrelated provider/schema output repair, and new CRM functionality.