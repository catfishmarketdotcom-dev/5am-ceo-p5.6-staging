# P5.6 hold-stage safety laboratory

**No file in this directory is an applied migration.** No scheduler, live sender or `/api/v1` handler imports these candidates.

- `p56-runtime.sql`: additive hold fields, exact business/workflow scope, 600-second leased claims, unknown-outcome holding, fenced completion, transactional inbound mutations, recovery/audit, conservative cleanup and deterministic single-action native runs.
- `p56-legacy-fence.sql`: separate approval-gated replacement of the old claim function. It is NOT installed on the project backend. It rejects disabled workflows, expired in-flight reclamation, the four historical delivery IDs and mapped outcomes that must not be resent during rollback.
- `p56-readonly-checkpoint.sql`: safe read-only rehydration of the latest independent snapshot, row comparison and SHA-256 fingerprints. It returns no credential material.
- `p56-cutover-runbook.md`: operational gates and rollback limits. Not an instruction to execute now.

## Run the tests

The tests have a **literal loopback host `127.0.0.1`, port `55456`, database role `p56lab`, SSL disabled**. They never read database connection environment variables or production credentials. They create/drop a uniquely named disposable database on that local server, load actual P5/P5.6 queue migrations plus minimal organisation/auth fixtures, and use up to 50 independent database connections. Auth fixtures use PostgreSQL roles/RLS and JWT claim settings; they are not a verification of hosted authentication or all earlier tenancy triggers.

On a non-root development machine with PostgreSQL installed:

```sh
mkdir -p /tmp/p56-lab
initdb -D /tmp/p56-lab/data -U p56lab -A trust --no-locale
pg_ctl -D /tmp/p56-lab/data -l /tmp/p56-lab/postgres.log \
  -o '-h 127.0.0.1 -p 55456 -k /tmp/p56-lab' start
bun test src/lib/automation/phase56.integration.test.js src/lib/phase56.test.js src/lib/phase5.test.js
pg_ctl -D /tmp/p56-lab/data stop
```

Root must run `initdb`/`pg_ctl` as an unprivileged OS account; the configured database superuser must still be `p56lab` (pass `-U p56lab` to initdb). Trust auth is for loopback-only disposable data, never a hosted database. Local test receivers bind `127.0.0.1` on random ports. Their keys/tokens are deliberately literal test values, not service credentials.

## Signing contract v1

Serialise once as sorted-key JSON without whitespace. Hash the exact UTF-8 body transmitted. Header names are case insensitive:

```text
X-5AM-Signature-Version: v1
X-5AM-Timestamp: <UTC unix seconds>
X-5AM-Event-Id: <event UUID>
X-5AM-Delivery-Id: <delivery UUID>
X-5AM-Key-Id: <key identifier>
X-5AM-Signature: v1=<lowercase 64-character HMAC hex>
Idempotency-Key: <same delivery UUID on every retry>

canonical = "v1\n" + timestamp + "\n" + event_id + "\n" + delivery_id + "\n" + sha256(raw_body)
signature = HMAC-SHA256(secret[key_id], UTF-8(canonical))
```

No trailing newline. The key ID selects the secret; it is not an extra canonical line (preserves approved v1). Use distinct secrets for distinct key IDs. Verification uses `crypto.subtle.verify`, rejects timestamps more than 300 seconds in either direction, rejects unknown/inherited key IDs and malformed identifiers, and verifies raw bytes before parsing.

The helper's `seen` Map is a **test/reference replay cache**, not durable production state. Receivers must persist receipt/idempotency state transactionally with their side effect, scoped by consumer and delivery ID. Keep receipt records for at least the sender's 30-day inbound guarantee and any longer retry/recovery window agreed with the receiver. A valid duplicate should return its previously recorded success rather than perform the side effect again. The 24-hour signature replay check is not an exactly-once transport guarantee.

Server-only secret names (not currently configured): `AUTOMATION_SIGNING_KEYS` and `AUTOMATION_SIGNING_ACTIVE_KEY`. Rotate: add a distinct new key, switch active key, retain old verification key for seven days, then remove it. Old attempts keep their key ID. Automated key expiration is not implemented; rotation is operational. No keys are logged, returned or stored in queue rows.

## Guarantees and limits

- One active claim per delivery under actual competing transactions. Control-row shared locks block mode updates while claims commit.
- A 600-second expiry or ambiguous network response means **held/outcome unknown**. Never automatically reclaim or resend. Late success is recorded as evidence, not accepted as a new automatic completion.
- Inbound mutation plus idempotency response is one PostgreSQL transaction, not two separately committed calls. A crash/error rolls back both. Same key/body returns stored response, changed body returns 409. Keys are scoped by credential, organisation and action, with exact business checks; guarantee lasts 30 days from first acceptance.
- Native candidate currently supports `event_type`, `payload_equals`, `business_equals` conditions and one `create_task` action. It records run and step history. Other action types, multiple actions, delays, approvals and branching are rejected rather than simulated.
- Delivery cleanup protects held/unresolved/active-run/audit-linked records. Audit is indefinite. The 180-day agent cleanup is **not activated or verified** by this candidate.
- Sender exclusion does not prove exactly-once remote effects: a receiver without durable deduplication can still repeat an effect after an HTTP failure. Live n8n/connector header forwarding and receiver persistence remain unverified.
