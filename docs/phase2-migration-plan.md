# P2 — Organisation-based multi-tenancy: migration plan

Date: 2026-11-21 UTC. Status: **APPROVED AND IMPLEMENTED — acceptance CONDITIONAL**. This document retains the reviewed migration design; actual results and limitations are in [the P2 report](phase2-report.md).

## Outcome and scope

One organisation owns multiple businesses and their shared records. Users gain access through active memberships with owner, admin, manager, member or viewer roles. Preserve existing data, IDs, timestamps and historical links. Add organisation/business switching and organisation profile/member management. No billing or n8n work.

The plan was reviewed before implementation. Six additive migrations were applied; no historical data or legacy tables were deleted. The original planning statements below describe intended gates, not evidence that every gate passed; consult the P2 report for explicit acceptance.

## Inspection evidence

Reviewed the live public schema, constraints, policies and function definitions; all four existing Drizzle migrations; shared queries; every database-call location; brief, Scout, Social and cooldown services/wrappers; cron; onboarding; dashboard pages and direct mutations; shared shell; existing P0/P1 tests and acceptance reports.

Live baseline at review time (recount immediately before migration):

| Data | Rows |
|---|---:|
| Auth accounts / personal profiles | 2 / 2 |
| Businesses | 13 |
| Briefs | 2 |
| Opportunities | 3 |
| Tasks | 17 |
| Agent logs / settings | 7 / 1 |
| Listening keywords / mentions | 2 / 19 |
| Brief execution claims | 7 |
| Agent execution limits / attempts | 15 / 50 |
| Global execution policies / platform roles | 0 / 0 |

All 11 user-attributed operational tables were checked: **zero orphan user references**. No accounts or rows will be discarded because they appear test-related.

Important compatibility findings:
- Current queries and service inputs select a user's latest business; cache keys contain no organisation or business identity.
- Brief uniqueness is `(user_id, brief_date)`; execution claims also have a user/date primary key. Both prevent correct multi-business generation by one user.
- Settings, keywords and mentions have user-scoped unique constraints that prevent independent organisation contexts for the same user.
- Existing opportunity identity triggers and execution functions enforce user ownership, not membership.
- Historical user foreign keys use account-deletion cascades on several organisation-owned tables. These cannot remain an active deletion path for shared organisation data.
- Existing permissive owner policies must not remain an alternative that bypasses viewer or revoked-membership restrictions.
- Profiles and platform roles remain personal/platform data; global execution defaults remain platform-level. Organisation admins must never inherit platform-admin powers.
- Initial tables predate the four repository migrations. Fresh recreation needs a verified baseline schema, not just replay of P1 files.

## Default permission matrix

These are proposed defaults for review; enforce them in the database and server, not just by hiding controls.

| Action | Owner | Admin | Manager | Member | Viewer |
|---|---|---|---|---|---|
| Read organisation business records | Yes | Yes | Yes | Yes | Yes |
| Create/edit business operational records; start agents | Yes | Yes | Yes | No | No |
| Create own tasks; edit own manually-created tasks; review opportunities/mentions | Yes | Yes | Yes | Yes | No |
| Delete operational records | Yes | Yes | Yes | No | No |
| Organisation profile, agent prompts/pauses, keywords, organisation cooldown overrides | Yes | Yes | No | No | No |
| Invite/manage manager, member and viewer memberships | Yes | Yes | No | No | No |
| Grant/revoke owner or admin; transfer ownership | Yes | No | No | No | No |

Members cannot edit generated task content unless they created the task manually; managers can manage all operational tasks. Preserve creator identity separately from agent assignment. No role may remove or demote the last active owner. Ownership transfer and privileged role changes use locked, audited database operations; no direct membership writes. Organisation suspension disables operational access. Pending, suspended and removed memberships grant no data access.

## Migration sequence

### 1. Expand without changing current access

- Add `organizations`: requested name, unique slug, logo URL, industry, country, timezone, status and timestamps. Validate timezone and allowed statuses. Add wake hour for organisation-owned scheduled brief timing; copy the existing owner's timezone/wake hour initially.
- Add `organization_memberships`: requested fields, unique organisation/user pair, constrained roles/statuses, indexes and organisation foreign key. User IDs are plain UUIDs; no new foreign keys to managed auth tables. Keep existing profiles personal.
- Add `organization_invitations` with recipient email, role, expiry, hashed one-use token, inviter and acceptance/revocation state; add append-only membership audit history. Do not expose recipient emails or invitation tokens beyond authorised membership-management surfaces.
- Add nullable organisation ownership to every requested table and to claims, limits and attempts; index it. Global policies and platform roles are not tenant-owned.
- Every new public table gets explicit grants, RLS and policies in that order. Helper functions use fixed search paths, qualified references and narrow execute grants.

### 2. Backfill and prove preservation

- Create exactly one initial organisation and active owner membership per existing auth account, including accounts with no business. Use an idempotent mapping table; derive names from business/profile context with collision-safe slugs, without changing existing business names.
- Backfill businesses from that mapping. Derive dependent organisation identity from business/brief relationships first; cross-check it against legacy attribution. Stop on conflicting ownership rather than guessing. Records without business links remain organisation-level unless a historical relationship identifies their business.
- Capture counts, primary-key sets, timestamps and relationship checks before/after. New organisation/membership counts must match the distinct account mapping; all old operational rows must have exactly one valid organisation.
- Preserve every legacy `user_id` as attribution. Do not rename/drop tables, columns or constraints in place.

### 3. Add compatible organisation-owned storage

Simply adding `organization_id` is insufficient: legacy uniqueness and account-deletion cascades would still block or delete shared records.

- Create additive successor storage where those constraints cannot safely remain: organisation briefs, settings, keywords, mentions, businesses, tasks, opportunities and logs; copy existing IDs and all historical fields byte-for-byte where applicable, with validated organisation/business relationships.
- Use organisation/business/date brief uniqueness and business/date execution claims. Copy claims to an organisation-aware successor because the existing user/date primary key cannot express the new rule; preserve tokens and lease state so migration does not enable duplicate work.
- Use organisation/agent settings, organisation/keyword and organisation/source mention identities. Copy creator attribution as plain UUIDs, without account-deletion cascades.
- Add/copy reference columns or use successor relationships to keep old brief/business IDs meaningful. Keep business-scoped opportunity dedup and cooldown uniqueness; organisation IDs must agree across every linked record, enforced by composite relationships or validation triggers.
- Mark retired legacy storage with deprecation comments only at cutover. Leave originals intact and inaccessible to ordinary clients after cutover; no deletion. A retained compatibility table is not a second active source of truth.
- For limits/attempts, retain current IDs and business scope while validating organisation identity; replace their user-owner policies and function assumptions.

Final successor names and exact SQL will be recorded in applied migrations. This additive route is larger than replacing legacy constraints in place, but preserves the old schema and avoids destructive migration permissions.

### 4. Cut over authorisation and services together

- Build one shared server resolver: authenticated identity → active organisation/membership → required capability → requested business/record in that organisation. Recheck before persistence after AI work and when switching context.
- All organisation reads/writes use scoped authenticated server functions with RLS; remove direct page mutations to legacy tables. Validate organisation and business IDs rather than trusting browser selection.
- Replace legacy owner policies on active storage with operation-specific role policies; prevent changing record organisation, creator or linked business through ordinary edits. Test direct Data API calls and SQL functions, not only app pages.
- Replace user-scoped P1 execution/persistence calls with organisation-aware functions. Revoke retired RPC entry points so they cannot bypass new access rules. Preserve atomic leases, transactional saves, dedup, manually-edited tasks and start-based cooldowns shared by every member of a business.
- Keep platform-role management separate. Organisation cooldown overrides are scoped to that organisation; platform default changes still require platform-admin authority.
- Cron remains privately authenticated. Enumerate eligible active organisations/businesses, not profiles; use organisation timezone/wake hour and one business/date claim. No caller-supplied tenant IDs are accepted by the scheduled endpoint.
- Drain or reject in-flight legacy executions before cutover. Use a controlled write window for final copy/reconciliation; do not copy once and then allow uncaptured legacy writes. Failed preservation checks abort cutover.

### 5. Organisation context and management

- Add validated organisation and business selectors in the existing dashboard shell. Persist preferences per user; they are hints, never proof of access. Validate every request and clear selection on sign-out/revocation.
- Include authenticated user, organisation and business in cache keys. Cancel in-flight queries, clear tenant data/editor state and reload authorised context on switching. Restore only validated selections on refresh.
- Add protected organisation settings and members pages with unique page metadata, using existing design controls. Include create organisation/business actions, profile editing, member list, invitations, role changes and removal.
- Invites use copyable acceptance links first; acceptance requires a signed-in account with a verified matching email. Expired, revoked, mismatched and replayed links fail. No automatic account creation or email-delivery claim. Existing sign-in providers remain unchanged.
- Joining an already-configured organisation must not force personal business onboarding. Creating a new organisation/business keeps onboarding separate from the managed sign-in gate.

## Verification and acceptance gates

Add concrete permission tests beside existing tests and live integration tests with at least two organisations and multiple users: A owner/admin/manager/member/viewer, B user, a dual-member user, and inactive memberships.

Required checks:
1. Preserve counts, IDs, timestamps, relationships and legacy attribution for every migrated table; zero unmapped/mismatched rows.
2. A users cannot list, read by ID, insert, update, delete, execute agents or regenerate replies against B, including forged organisation/business/brief/mention/task IDs and direct RPC/Data API calls.
3. Assert each role-matrix rule separately; reject self-promotion, forged membership creation, tenant reassignment and last-owner removal/demotion, including concurrent attempts.
4. Revocation/suspension immediately blocks fresh requests and prevents post-AI persistence. Account deletion cannot delete shared organisation data.
5. Switch A ↔ B as a dual member, reload, edit and read back real records; no cached A data or stale editor writes appear in B. Viewer sees no edit/execute controls and server rejects forged writes.
6. Create two businesses in one organisation; generate/reserve briefs on the same date without collisions; two members of one business share one lease/cooldown. Preserve regeneration and reviewed-record safeguards.
7. Invite a real second test account via link, accept once, change permitted role, remove membership and confirm access disappears.
8. Run P0/P1 regressions updated for tenant semantics; fresh baseline plus migration replay; preview compilation/runtime checks and desktop/mobile management flows. Provider and hosted scheduled-delivery failures remain explicit gates, not assumed passes.

Close with `docs/phase2-report.md` and update the acceptance register: changed files, migrations/application status, tests and failures, unverified checks, unresolved risks and an explicit decision. **P2 remains NOT ASSESSED until implemented and verified.** Existing P0/P1 conditional gates remain open.

## Recovery and risks

- Backfill/cutover is fail-closed; retain pre-change snapshots and legacy copies. Before any new-system writes, application rollback may return to intact legacy storage. After new writes, reconcile them explicitly before rollback; never silently discard shared data.
- Main risks: missing fresh-schema baseline, user-scoped uniqueness, legacy deletion cascades, writes during copy, in-flight executions, cross-tenant cache state and revoked-member writes. Each is a named migration/test gate above.
- No logo-upload service or outbound invitation email is added in this scope; organisation profiles can use a validated HTTPS logo URL. No billing, n8n, CRM expansion or unrelated P1 provider fixes.