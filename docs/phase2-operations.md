# P2 operating notes

## Active ownership

`organizations` and active `organization_memberships` define tenant access. `org_*` records are the active business data; `user_id` records creator attribution. Personal profiles/platform roles remain separate. Never use creator identity as the organisation permission check.

Old user-owned tables are retained and deprecated, with ordinary client grants and old execution RPC grants revoked. Do not re-enable them. New organisation storage uses no managed-auth account foreign keys, so deleting an account must not cascade shared data. Account-deletion end-to-end still needs explicit testing.

## Switching and roles

Every protected request validates active membership/capability and linked business. Saved `organization_preferences` are hints, never authority. Cache keys include user/organisation/business; switching cancels queries, clears cache and remounts editors. Viewers read only; members can manage their own manual tasks and review findings; managers operate businesses and agents; owners/admins manage organisation settings. Only owners manage owner/admin roles. Last active owner cannot be removed or demoted.

Organisation cooldown durations override platform defaults only for that organisation; each business shares a slot across its members. An override resets only the selected agent. Platform privileges are not derived from organisation membership.

## Invitations

Owners/admins create seven-day copyable links; no outbound email is sent. Tokens are hashed at rest. Accept using a signed-in account with a verified matching email. Used, revoked, mismatched or expired tokens fail. Last-owner and privilege-change checks run in locked audited database operations.

## Migration verification and recovery

The migration tool applied `0004`–`0009`. `0007` checked historical column values/IDs/counts before disabling legacy access. Independent comparisons showed all 11 historical tables preserved. The service-only `p2_preservation_check` is intended for privileged maintenance; it compares original records and will show legitimate later edits as differences, not necessarily data loss.

No fresh empty-database replay was performed. The pre-P1 initial schema is not represented by the four P1 migration files; recover a verified baseline and use a separate empty backend before claiming fresh provisioning works. Never replay live migrations manually against the existing backend.

Rollback before new writes can return to intact legacy data only with an explicit authorised compatibility restoration. After new writes, copy/reconcile new organisation records before any old-app rollback. Never discard shared records or treat retained legacy copies as a second active source. Schema reversal belongs in a new reviewed additive migration, not editing journal entries.

## Verification commands

```bash
bun test ./src/lib/phase0.test.js ./src/lib/phase1.test.js ./src/lib/phase2.test.js
bun test ./src/lib/phase1.integration.test.js
bun test ./src/lib/phase2.integration.test.js
```

Integration tests require managed authenticated temporary sessions. P2 requires two distinct sessions supplied by `P2_OWNER_SESSION_PATH` / `P2_MEMBER_SESSION_PATH`; never commit or print session contents. Optional `P2_FIXTURE_PATH` stores only non-secret record IDs for browser checks. Tests create real integrity fixtures and are not provider-success evidence. Test data is additive and requires authorised cleanup; it is deliberately not deleted by creator-account cascades.

Privately authenticated cron source now enumerates active organisation businesses using organisation timezone/wake hour. Existing schedule cadence is unchanged. Hosted delivery requires publishing and observed scheduled readback; no publishing occurred in P2.