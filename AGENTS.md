# Architecture rules

- Keep execution outcomes in a client-safe discriminated union; server integrations return safe errors instead of provider details.
- Enforce agent settings before external work and again before persistence; reject unknown agent identities rather than assigning a fallback agent.
- Resolve authorised organisation/business context on the dashboard parent, separate from the integration-managed sign-in gate, so joining a configured organisation does not require personal business onboarding.
- Cron authorization lives in server-only helpers and accepts only private bearer credentials; managed schedules use the integration-owned cron authenticator.
- Keep managed schedule specifications credential-free and recreate them through structured tools, not HTTP scheduling SQL, because the integration owns credential rotation.
- Capture one timezone business date per brief run and use atomic database leases plus transactional persistence, because uniqueness alone does not prevent duplicate provider work or partial saves.
- Use one business-scoped execution reservation service for every independent agent runtime, because start-based atomic cooldowns must agree across standalone and brief-triggered paths.
- Keep canonical source identities and discovery history in the database; refresh only unreviewed, unedited findings, because regeneration must preserve user decisions.
- Validate task states in shared client-safe helpers and database constraints; preserve manually modified generated tasks, because autonomous regeneration must not reset user work.
- Preserve Retry-After explicitly in shared response middleware, because the current RPC serializer does not merge handler-set headers into its response.
- Organisation-owned `org_*` storage is the active source; retained legacy tables are inaccessible compatibility copies, because user uniqueness and account-deletion cascades must not govern shared data.
- Validate active organisation membership, capability and linked business on every server request and transactional persistence; creator UUIDs are attribution, not ownership authority.
- Scope client cache identity by user, organisation and business; selection hints never grant access, and switching cancels queries and remounts editor state to prevent cross-context writes.
- Membership role changes use locked database operations, while saves hold membership locks, because revocation and last-owner changes must agree with in-flight persistence.
- Organisation invitations store hashed one-use tokens and require a verified matching email; keep platform privileges separate from organisation roles.- Every business-scoped record requires a business and is read with an exact business filter (never "or no business"), and agents receive only the active business's Business Brain via the shared builder, because unassigned rows leak across businesses.
- Agent settings without a business are organisation defaults; business rows override prompts and a pause at either level wins, so one business's override never affects another.
- Every agent run goes through the native orchestrator (`p4_start_execution`/`p4_finish_execution`); the database registry decides runtime availability, so unimplemented agents are recorded as unavailable and never simulated.
- Delegation and integration events are written only through scoped RPCs that enforce receiver pause, delegate permission and loop/depth limits; n8n may consume the outbox but must not own agent reasoning.
- n8n integration events are captured by database triggers into a durable outbox and delivered only by the leased dispatcher; inbound `/api/v1` calls take organisation scope solely from hashed service credentials, because n8n variables are never proof of identity.
- Keep hold-stage automation SQL outside migration discovery and exercise it only on loopback PostgreSQL; legacy sender fencing requires a separate approved activation because changing the live claimer would violate the cutover hold.
- Treat expired outbound leases as unknown outcomes, never automatically reclaim them; recovery requires receiver evidence because a timed-out request may have succeeded remotely.
- Commit inbound side effects and their idempotent response in one database transaction; a lease around separate HTTP writes cannot guarantee crash-safe deduplication.
- Hold-stage automation SQL may run outside loopback only in the owner-approved isolated staging backend, never production, because staging approval was explicit and production isolation is the boundary.
- Staging harnesses run only as manual scripts with exact backend checks, restricted network targets, synthetic fixture scopes and finally-block fencing; never expose them as app endpoints or invoke a sender, because test privileges must not become operational authority.

- Preserve provider usage in post-provider failure conversions; expose usage-persistence diagnostics independently of execution status, because accounting failures must not mask business outcomes.
- Count search attempts before client invocation and responses only after envelope validation; keep attempt diagnostics out of the installed usage RPC allowlist, because migration 0018 rejects additive fields.
- Report agent success only after the stored lifecycle is read back as confirmed, and check the run is still `running` immediately before committing provider output, because the finish RPC silently ignores non-running rows.

- Keep Business Brain website discovery in its own provider-injected module and new `org_discovery_*` tables; never invoke the agent orchestrator or automation outbox, so its staging review workstream cannot affect the held autonomous runtime.
- Gate discovery to staging fixture mode until D4 approval and fresh Gemini/Gateway verification; unexpected provider-mode configuration fails closed, because preparatory tests do not authorise external inference.
- Seal discovery results only through the service-role `d1_seal_discovery` with per-page fingerprints; signed-in clients may start runs and decide findings but never finish them, because operator-supplied evidence must not be stored as verified provider evidence.
- Live discovery reads only the fixed approved hosts, re-checked before each read and on the provider-reported final address, and requires a reported normal finish from the model, because remote redirects and silently truncated streams are otherwise indistinguishable from valid results.
