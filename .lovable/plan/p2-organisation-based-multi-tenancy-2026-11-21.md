# P2 — Organisation-based multi-tenancy

## Review decision

Convert 5AM CEO from user-owned data to organisation-owned data, with multiple users and businesses per organisation. Preserve existing records and historical relationships. **Planning only: no database or application changes have been applied.**

The detailed migration and evidence plan is retained in `docs/phase2-migration-plan.md`. P2 is NOT ASSESSED until its implementation and acceptance checks finish. P0/P1 remain conditionally accepted with their existing gates.

## What the app will gain

- Organisation and business selectors with validated selection restored on refresh.
- Organisation profile settings, member list, invitation links, role management and member removal.
- Five membership roles: owner, admin, manager, member and read-only viewer.
- Shared business records and executive settings, with organisation access checked on every request.
- Briefs and agent cooldowns shared correctly across members, without mixing businesses or organisations.

## Proposed permissions

| Action | Owner | Admin | Manager | Member | Viewer |
|---|---|---|---|---|---|
| Read organisation business data | Yes | Yes | Yes | Yes | Yes |
| Manage business operational records; start agents | Yes | Yes | Yes | No | No |
| Create/edit own manually-created tasks; review opportunities/mentions | Yes | Yes | Yes | Yes | No |
| Delete operational records | Yes | Yes | Yes | No | No |
| Organisation profile, prompts, pauses, keywords and scoped cooldown overrides | Yes | Yes | No | No | No |
| Invite/manage manager, member and viewer | Yes | Yes | No | No | No |
| Grant/revoke owner/admin; transfer ownership | Yes | No | No | No | No |

Only active memberships grant access. Suspended organisations block operational access. Nobody can remove/demote the last active owner. Privileged membership changes are authorised and audited on the server. Organisation admins do not become platform admins.

## Implementation order

### 1. Add organisation records and access safeguards

Create organisations with the requested profile fields and validated status/timezone; memberships with unique organisation/user pairs, constrained roles/statuses and indexes; expiring one-use invitations and membership audit history. Add organisation ownership to all eight requested data tables plus brief claims, execution limits and attempts.

Personal profiles, platform roles and global execution defaults stay separate from organisation-owned data. Copy the initial owner's timezone and wake hour into organisation scheduling settings.

### 2. Migrate existing data without deletion

Create one initial organisation and owner membership per existing account. Map each business and its dependent records to that organisation. Preserve IDs, user attribution, timestamps, discovery history, manual edits and links. Stop on inconsistent ownership instead of guessing.

Recount immediately before migration and verify counts, ID sets, timestamps and relationships after copying. The review found two accounts, 13 businesses, two briefs, three opportunities, 17 tasks, seven logs, one agent setting, two keywords, 19 mentions, seven claims, 15 limits and 50 attempts; none of the 11 operational tables contained orphan user references.

### 3. Resolve legacy constraints additively

The current schema has user/date brief uniqueness, user/date claim keys, user-scoped settings/keyword/mention uniqueness and account-deletion cascades. Adding an organisation column alone would not support multiple businesses or preserve shared data when a creator account is deleted.

Use additive organisation-owned successor storage where these legacy constraints cannot safely remain. Copy historical records with their IDs, validate new relationships and retain the old tables as deprecated compatibility copies. New active storage must have plain UUID creator attribution rather than account-deletion cascades.

Brief identity becomes organisation/business/date; claims become business/date. Settings become organisation/agent; keyword and mention identities become organisation-scoped. Opportunity dedup and cooldown reservations remain business-scoped. Preserve existing claim tokens and lease state.

### 4. Switch services and access rules together

Introduce one shared organisation authorisation resolver for authenticated identity, active membership, capability and requested record/business ownership. Update queries and all mutations, brief/Scout/Social services, reply regeneration, cooldown administration and transactional persistence.

Replace legacy owner-only access with operation-specific membership policies; revoke retired RPC entry points. Block tenant/creator reassignment and cross-organisation links. Check membership and agent settings before external work and again before persistence.

Drain legacy executions and use a controlled write window for final copying/reconciliation. Failed preservation checks abort cutover; do not leave old and new storage independently writable.

Keep the private cron authenticator. Schedule active organisation businesses using organisation timezone/wake hour and one business/date lease, rather than looping over personal profiles. No new polling schedule or billing work.

### 5. Add switching and organisation management

Add organisation/business selectors to the existing dashboard. Persist only validated preferences; browser selection is never authorisation. Scope cache keys by user, organisation and business, cancel in-flight queries and clear tenant/editor state on switches and sign-out.

Add protected organisation settings and members pages with existing design controls and unique page metadata. Include organisation/business creation and profile editing. Joining an existing configured organisation must not force personal business onboarding.

Provide copyable invitation links first. Acceptance requires sign-in with a verified matching email; expired, revoked, reused or mismatched invitations fail. Outbound email delivery and logo uploads are not included; profiles can use a validated HTTPS logo URL.

## Technical safeguards

- Every new public table gets explicit grants, RLS and policies in the required order.
- Security-definer helpers have fixed search paths, qualified references and narrow execute grants; membership policies do not recursively query themselves.
- Authenticated server functions use the user's scoped client and database policies; browser IDs are validated against current membership.
- Preserve atomic persistence, leases, cooldowns, reviewed findings and manually modified tasks from P1.
- Keep legacy tables and `user_id`; no destructive schema changes or historical data deletion.
- Recover the verified pre-P1 baseline for fresh migration replay: the four existing migrations alone do not create the initial schema.

## Required verification

Use at least two organisations and multiple users, including all five roles, a dual-member user and inactive memberships.

1. Before/after counts, IDs, timestamps and relationships match; no unmapped or cross-organisation records.
2. Organisation A cannot access B through lists, record IDs, forged API parameters, direct Data API operations, RPCs, reply regeneration or agent execution.
3. Test each permission separately, including viewer write rejection, member restrictions, self-promotion, tenant reassignment and concurrent last-owner changes.
4. Revocation/suspension prevents fresh requests and post-AI saves; deleting a creator account does not delete shared records.
5. Switch organisations, reload, edit and read back real records without stale cached data or editor writes crossing contexts.
6. Two businesses generate/reserve same-day briefs independently; multiple members share each business's lease/cooldown. Regeneration preserves reviewed and manually edited work.
7. Invite a second test account, accept once, change its permitted role, remove membership and verify access disappears.
8. Run updated P0/P1 regression tests, fresh-schema replay, compilation/runtime checks and signed-in desktop/mobile management flows.

Finish with a P2 acceptance report listing changed files, applied migrations, tests run, failures, unverified checks, risks and an explicit acceptance decision. Live AI and hosted delivery are reported as unverified unless actually exercised successfully.

## Recovery and limits

Retain pre-change snapshots and legacy copies. Before new-system writes, rollback can return to legacy storage; after new writes, reconcile them explicitly first. Do not silently discard shared data.

No n8n, billing, CRM expansion or unrelated provider fixes. Approval is required before implementation begins.