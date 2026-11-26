# P3 — Multi-business workspace and Business Brain

## Current gaps found
- Active business falls back to "newest business" when no saved choice exists.
- Tasks, opportunities, mentions and logs with no business attached show up in every business of the organisation (cross-business leak).
- Keywords and agent settings are organisation-wide only; no per-business override.
- Businesses cannot be archived; Business Brain holds only name, stage, sector, goals, channels, constraints and voice.
- Onboarding lacks country, revenue range, employee count, challenges, notification preference.

## What will be built
1. **Business ownership** — every business-scoped record gets a business; unassigned historical rows are assigned to the organisation's earliest business (recorded in an audit table, nothing deleted). Business becomes required for briefs, tasks, opportunities, mentions, logs, keywords. No "newest" fallback: if no valid saved choice, the user picks explicitly.
2. **Business selector** in the header: list, switch, create (owner/admin/manager), edit, archive/restore. Archived businesses keep history, are read-only and skipped by scheduled briefs. Server validates business is active and in the organisation on every request.
3. **Business Brain page** — per-business profile: industry, country/location, stage, operating model, revenue and employee ranges, goals, challenges, constraints, products/services, target customers, competitors, marketing strategy, brand voice, operating procedures, and knowledge sources (titled text notes and links). No company names hardcoded.
4. **Agent context** — one shared builder feeds the active Business Brain to all eight agents (Avery, Rhea, Nova, Iris, Marcus, Juno, Elena, Theo). Agent settings: organisation default + optional business override (override wins; pause in either blocks).
5. **Ownership checks** — remove "or no business" filters; all reads/writes filter by organisation and business; database constraints reject records whose business belongs to another organisation or is archived.
6. **Onboarding** — adds country, revenue range, employee count, main challenges, wake-up time, notification preference; timezone auto-detected and editable.

## Verification
- Isolation tests: two businesses in one organisation — brief, task, opportunity, mention, log, keyword and agent override created in A are invisible and unwritable from B; forged business IDs rejected; archived business blocks writes.
- Browser check: switch A↔B, confirm data and Brain change.
- `docs/phase3-report.md` with files, migrations, tests, failures, risks and explicit acceptance result.

## Technical details
- Additive migrations: new nullable Brain columns + `org_business_knowledge` table, `archived_at` on `org_businesses`, `business_id` on keywords and agent settings (nullable = org default), backfill then NOT NULL on scoped tables, trigger guards for archived/cross-org business.
- Out of scope: file upload for documents, n8n, billing.
