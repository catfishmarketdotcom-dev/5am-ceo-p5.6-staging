# Fuur.ai Website Discovery — D4-B Owner Approval Package

Prepared 23 December 2026. Staging project `2d22bf86-bb54-4300-95a6-88a10c2c236a` (backend `ycfgrzuiyebmnwksnekl`). Evidence: `docs/discovery-pilot/d4b/`.

## Decision requested

**D4-B is NOT STARTED and NOT AUTHORISED by this document.** It asks the owner to approve, decline or amend one live staging run. Two items below are open and cannot be closed by engineering:

- **Fuur.ai terms: permission NOT CONFIRMED.** The indexed copy of the terms does not grant automated reading and contains wording that restricts use. See section 4.
- **Firecrawl dashboard findings now recorded from owner screenshots.** No card shown; PAYG off; displayed Default key has no limit. Monthly cap value and linkage to this project's connection remain unverified. See section 2 and the final-readiness addendum.

## What was and was not done for this package

Done (all read-only): Firecrawl published documentation read; Firecrawl account endpoints read (no credits charged); AI model catalogue listed; Lovable usage limits, auto top-up and AI usage read; a public search index queried for Fuur.ai's terms; staging invariants read by SQL.

Not done: no request to fuur.ai (including its robots.txt and terms page); no Firecrawl scrape, crawl, map or search; no AI inference; no live mode; no migration; no code change in `src/`; no setting changed at Firecrawl or Lovable; nothing published.

State at 10:50 UTC (`invariants.txt`): 0 runs in progress; 215 fixture runs, 0 live; 0 runs for a fuur.ai origin; `d1_discovery_fixture_only` unchanged; dispatch `legacy`; 0 agent executions; 0 n8n events; 0 automation deliveries.

Holds unchanged: Stage 3.2 execution HOLD, production cutover HOLD, dispatch LEGACY, P5.6 NOT ACCEPTED, B3 NOT STARTED.

---

## 1. Firecrawl remote DNS, redirect and private-network protections

Source: Firecrawl's Security overview, "Network protections" (`https://docs.firecrawl.dev/security`), retrieved 23 December 2026; excerpts in `firecrawl-docs-excerpts.md`. The app's connection is a direct key to Firecrawl Cloud, so the Cloud statements apply; the self-hosted notes do not.

| Topic | What Firecrawl documents | Status for D4-B |
|---|---|---|
| Scope | Protections "run server side on Firecrawl Cloud for every plan, including Free, on every request Firecrawl makes to fetch a URL. They are on by default, and no request option turns them off." | DOCUMENTED |
| Private and reserved addresses | The HTTP fetcher refuses private (RFC 1918, IPv6 unique local), loopback, link-local and other reserved addresses, including `169.254.169.254` and `localhost` names, "before anything is sent". Decimal, hex and IPv4-mapped IPv6 encodings are normalised first. | DOCUMENTED |
| Redirects | "The same check runs on the first request and again on each redirect, so a public URL can't redirect a fetch into a private address." | DOCUMENTED |
| DNS rebinding | Fetches and browser sessions, including the page's own sub-requests, leave through egress outside Firecrawl's internal network; a name that resolves to a private address "is resolved and connected outside our infrastructure, so it can't reach Firecrawl's internal services or cloud metadata." | DOCUMENTED — see limit 2 |
| Redirect evidence | `metadata.sourceURL` is the requested address; `metadata.url` is the address the engine reports for the response; a difference "can indicate a redirect to a different resource". | DOCUMENTED — the app already compares these and discards pages ending off `www.fuur.ai` / `fuur.ai` |
| robots.txt | Documented as read and applied for **crawl** (token `FirecrawlAgent` and `*`). For a single-page scrape it is enforced only with the `webBotAuth` option. | The app does not rely on Firecrawl for robots; it reads and applies robots.txt itself before each page |

Limits, stated plainly:

1. These are the provider's published statements. **None was tested**; testing needs a real fetch. Status remains **DOCUMENTED, NOT VERIFIED BY TEST**.
2. The DNS-rebinding statement protects **Firecrawl's** infrastructure. It does not promise that a public name can never be answered from an unintended address. For this run the practical exposure is small — the only names sent are `www.fuur.ai` and `fuur.ai`, and our network is never the one connecting — but it is not zero and is not closed.
3. The documentation does not say that redirects to a different **public** site are refused. That case is handled only by the app's final-address check, which depends on Firecrawl reporting the final address truthfully.
4. No contractual guarantee was reviewed. Firecrawl's Trust Center and penetration-test reports were not requested.

## 2. Firecrawl automatic top-up and billing settings

**Screenshot update, recorded 23 December 2026:** Owner uploads show Payment method **None**, PAYG **off**, Free **$0/month**, **No active subscription**, and Default API key **Full access / No limit / Never expires**, last used Dec 23. No numeric monthly PAYG cap is visible: inactive PAYG is not evidence of a zero cap. Dashboard billing balance is **1,025**, unlike the historical API balance below; the difference and dashboard account/key linkage to this project's connection are not independently confirmed. No settings changed. This supersedes the original dashboard-inspection request and UNKNOWN labels for the displayed card, toggle and key limit, not the other risks. Full evidence and qualified R6 status: [final-readiness screenshot record](fuur-website-discovery-d4b-final-readiness-verification.md#firecrawl-screenshot-record--23-december-2026-recorded-at-owners-1809-utc-request).

**Inspected (read-only account endpoints, `firecrawl-account.txt`):**

| Item | Value | Status |
|---|---|---|
| Remaining credits | 198,366 | VERIFIED 10:49 UTC |
| Plan allotment | 1,000 credits per month | VERIFIED — matches the documented free allotment; the plan name itself is not exposed |
| Billing period | 7 Dec 2026 – 7 Jan 2027 | VERIFIED |
| December usage | 2,590 credits | VERIFIED |
| Concurrency / queue | 2 / empty | VERIFIED |
| Activity in the last 24 h | 94 requests, all `search`, 04:00–05:47 UTC; 0 scrapes; 0 mentioning fuur | VERIFIED |

**Finding — the account is shared.** Between the D4-A read and this one the balance fell by 170 credits (198,536 → 198,366) while discovery made no provider call (0 live runs, 0 agent executions in this project). The activity list shows 94 search requests from elsewhere on the same Firecrawl account. Consequence: **a before/after balance difference cannot be attributed to one discovery run.** The activity list (one row per request, with target) is the better read-back; it carries no credit amount.

**NOT INSPECTABLE from here:** whether a card is on file; whether automatic top-up is on; the monthly pay-as-you-go limit; any spend limit on the API key; invoices and money paid. Firecrawl exposes no endpoint for these — they appear only on the dashboard's Billing tab and API keys page. The connection was created through Lovable's managed sign-in, so the dashboard belongs to whoever created that connection. **Nothing was changed.**

**What the documentation says these settings do** (`https://docs.firecrawl.dev/billing`):

- No card on file: at zero balance, requests return HTTP 402. No charge is possible.
- Card on file, pay-as-you-go, auto top-up **off**: HTTP 402 at zero; "Your card is not charged."
- Auto top-up **on**: at zero balance the card is charged in 5 USD increments (2,500 credits at pay-as-you-go; 3,000–5,000 on paid plans). On paid plans the monthly pay-as-you-go limit caps this; left blank there is **no cap**; `0` turns it off.
- API key spend limit: a per-key cap in **credits** per day, week or month, set on the API keys page. This is the only documented hard per-key cap.

**Assessment:** a top-up is triggered only when the balance reaches zero. With 198,366 credits and a run of at most 5, this run cannot plausibly trigger one. That is an inference from a verified balance and documented behaviour, not a verified setting.

**Owner check requested (two minutes, in the Firecrawl dashboard):** read and record (a) card on file yes/no, (b) auto top-up on/off, (c) monthly pay-as-you-go limit, (d) any spend limit on the key. Optional control: a key spend limit. Note the same key serves the other search activity above, so a very low limit would also stop that.

## 3. Lovable AI project-level usage limit for one Gemini 3.8 Flash extraction

Read today: no usage limits are configured in the workspace; workspace auto top-up is **disabled and has never been set up**; AI credits spendable 121.31; this project's AI usage since 20 December is **0.00 credits**.

**The limit to set** (Workspace settings → Usage limits & alerts → Projects; owner or admin, paid plan):

| Field | Value |
|---|---|
| Project | this staging project |
| Credit type | **AI** |
| Period | **Daily** (resets 00:00 UTC) |
| Amount | **1 credit** |
| Action | **Pause AI** on, notification on |
| When | Immediately before the run, after confirming the project's AI usage for that UTC day is 0 |
| Afterwards | Leave in place until the read-back is complete, then delete or keep — owner's choice |

How the figure is derived (prices are the catalogue's, in credits per token):

| Case | Input | Output | Total |
|---|---:|---:|---:|
| Expected (about 7,000 in, 2,000 out — estimate) | 0.021 | 0.030 | about 0.05 |
| At the app's ceilings (30,000 in, 4,096 out) | 0.090 | 0.061 | **0.151** |
| If the output limit were not honoured (model maximum 65,536 out) | 0.090 | 0.983 | about 1.07 |

What this limit does and does not do — per Lovable's documentation:

- It is **not a cap on the single request.** "Usage is recorded before limits are evaluated", so a limit can be slightly exceeded and cannot stop a request already in flight.
- It **does** pause further AI use in this project once reached, until the period resets or the limit is changed.
- At 1 credit it bounds repeated calls to roughly six at the app's ceilings. Exactly-one-run is enforced by the app and the database (section 7), not by this limit.
- A tighter value of **0.16** (ceiling rounded up) would be preferable. The documentation does not state whether fractional amounts or a minimum apply, so 1 is the smallest value I can state with confidence. If the form accepts 0.16, use it.
- While active it pauses **all** AI features in this project, including the existing agents. They are under hold and have recorded no executions.
- I cannot create this limit; it must be set by an owner or admin.

## 4. Fuur.ai website terms

**Result: permission for automated reading is NOT CONFIRMED.** This is a factual reading of text, not a legal opinion.

How it was read: fuur.ai was not contacted. A public search index returned a stored copy of `https://www.fuur.ai/terms-of-use` (`fuur-terms-indexed-copy.md`). The index does not say when it captured the copy, so the live page may differ.

What the stored copy says:

- Effective date 2 July 2026. It names the site as `https://www.fuurai.io` throughout, not `fuur.ai`, and gives the contact `hello@fuurai.com`. Governing law: Nigeria.
- Clause 2: "You may use the Site solely for your own personal and non-commercial use. You must not reproduce, distribute, modify, create derivative works of, publicly display, publicly perform, republish, download, store, or transmit any of the material on our Site."
- Clause 4: all content is the property of the site or its licensors.
- It contains **no** clause that mentions robots, scraping, crawling or automated access — neither permitting nor prohibiting them by name.

What follows, without legal assumption:

- Nothing in the text grants permission for an automated read.
- The run would read three pages, store short evidence quotations and suggested summaries, and send page text to two processors (Firecrawl and Google through the gateway), for a business purpose. Whether that falls within "personal and non-commercial use", or within "download, store, or transmit", is a legal question I am not answering.
- Whether terms naming a different domain apply to `fuur.ai` is also a legal question.

Not checked: the live terms page; `robots.txt` (it would be read at run time and the run stops if it disallows or cannot be read); any separate agreement between 5AM CEO and Fuur.ai.

**Recommended:** obtain written permission from Fuur.ai for this specific read (three pages, purpose, date, storage of short quotations), or the owner's recorded decision taken with legal advice. Without one of these, I recommend D4-B does not proceed.

## 5. Gemini 3.8 Flash in the gateway catalogue

**CONFIRMED LISTED AND CURRENT** — catalogue read 23 December 2026 10:48 UTC, 78 models (`gemini-catalogue.txt`). This is a listing check only; **inference remains NOT VERIFIED**.

| Field | Value |
|---|---|
| Id | `google/gemini-3.8-flash` |
| Deprecated / replaced by / expiry | no / none / none |
| Surface | chat completions |
| Context / maximum output | 1,048,576 / 65,536 tokens |
| Price | 0.000003 credits per input token; 0.000015 per output token — unchanged from D4-A |
| Retention | chat completions: **zero**. The entry's top-level value reads `provider_retained` because it also lists an `interactions` surface as retained. The run would use chat completions only. |
| Predecessors | 2.5 Flash, 3.5 Flash and 3.7 Flash are each listed as deprecated with 3.8 Flash as replacement |

Additional observation: the workspace's own billing shows `google/gemini-3.8-flash` charged in another project this period (4.79 credits). That shows the model is being served to this workspace; it does not verify this project's request shape, structured output or usage reporting.

The model is **recommended, not selected**. No adapter exists in the app.

## 6. Cost and risk register

### Costs

| # | Item | Amount | Class | Basis |
|---|---|---|---|---|
| C1 | Firecrawl price per page read | 1 credit | VERIFIED (published) | Billing documentation |
| C2 | Firecrawl pages blocked (401/403/429) or not returned | 0 credits | VERIFIED (published) | Billing documentation — corrects D4-A, which treated every error page as charged |
| C3 | Firecrawl credits for one run | expected 3, at most 5 | ESTIMATE | App limits: 3 pages, 5 attempts; robots.txt is read by the app, not Firecrawl |
| C4 | Firecrawl balance | 198,366 credits | VERIFIED | Account read 10:49 UTC |
| C5 | Money value of a Firecrawl credit | 0.002 USD list (pay-as-you-go) → at most 0.01 USD for the run | ESTIMATE | Published rate; what this account actually pays is unknown |
| C6 | Firecrawl card, auto top-up, monthly limit, key limit | No card shown; PAYG off; Default key no limit; monthly cap not shown | SCREENSHOT VERIFIED / PARTLY UNKNOWN | Section 2 update; dashboard-to-connection linkage not confirmed |
| C7 | Gemini 3.8 Flash token prices | 0.000003 in / 0.000015 out, credits | VERIFIED (catalogue) | Section 5 |
| C8 | AI cost, expected | about 0.05 credits | ESTIMATE | Token counts assumed |
| C9 | AI cost at the app's ceilings | 0.151 credits | ESTIMATE (arithmetic on verified prices) | Ceilings are checked after the response |
| C10 | AI cost if the output limit is not honoured | about 1.07 credits | ESTIMATE (worst case) | Model maximum output |
| C11 | Whether reasoning tokens are billed, and inside the output limit | — | UNKNOWN | Needs a real request |
| C12 | Whether the charged price equals the catalogue price | — | UNKNOWN until read back | AI request log after the run |
| C13 | Money value of a Lovable credit | — | UNKNOWN here | Depends on the workspace plan |
| C14 | Lovable auto top-up | disabled | VERIFIED | Read today |
| C15 | Lovable AI usage limit | none configured | VERIFIED | Read today; section 3 proposes one |
| C16 | Cost of the enabling work (adapter, migration, tests) | no provider cost | ESTIMATE | Offline and fixture tests only |

**Bottom line:** one run is estimated at 3–5 Firecrawl credits and 0.05–0.15 AI credits, with an outer bound near 1.1 AI credits. None of these is a guaranteed monetary cap.

### Risks

| # | Risk | Likelihood / impact | Control | Residual status |
|---|---|---|---|---|
| R1 | Site terms do not permit the read | Unknown / high | Written permission before the run | **OPEN — owner** |
| R2 | robots.txt disallows or is unreadable | Unknown / low | App stops the run | Mitigated in code; live fetch NOT VERIFIED |
| R3 | Remote fetch reaches an unintended address | Low / medium | Firecrawl documented protections; fixed host list; final-address check | DOCUMENTED, NOT VERIFIED |
| R4 | Redirect to another public site | Low / low | Page discarded | Depends on provider-reported address; NOT VERIFIED |
| R5 | Firecrawl response differs from the documented shape | Medium / low | Strict parsing; run fails closed with usage kept | NOT VERIFIED |
| R6 | Unexpected Firecrawl charge or top-up | Low / low | Screenshots show no card and PAYG off; no settings changed | PARTIALLY RESOLVED — dashboard account/key linkage and numeric monthly cap unverified; key uncapped |
| R7 | Run cost cannot be isolated on the shared Firecrawl account | High / low | Use the activity list, not the balance difference | Accepted limitation |
| R8 | AI request rejected, truncated or without a normal finish | Medium / low | Run fails; nothing saved as findings; no automatic repeat | NOT VERIFIED |
| R9 | Output limit not honoured | Low / low | Post-check fails the run; project limit pauses further use | Cost bounded near 1.1 credits, not prevented |
| R10 | AI usage not reported | Medium / low | Recorded as unknown, never zero; request log read-back | NOT VERIFIED |
| R11 | Extracted statements are wrong or misleading | Medium / medium | Every finding needs its quotation found in the sealed page; all stay pending for founder review | Extraction quality unknown |
| R12 | Page text contains instructions aimed at the model | Low / medium | Output is schema-checked and evidence-matched; nothing is applied automatically | Not tested live |
| R13 | Page text is sent to two processors | Certain / low for public pages | Chat surface listed zero retention; Firecrawl standard retention applies (zero-retention is an enterprise option, not used) | Owner to accept |
| R14 | A second live run happens | Low / medium | Database single-use rule and constraint; app gate; restored after | Designed, not built |
| R15 | The enabling change affects held systems | Low / high | Change touches discovery tables and one discovery module only; protected suites re-run; invariants read before and after | To be shown during D4-B |
| R16 | Outcome unclear after a timeout | Low / low | Four-minute lease; late results discarded; usage kept; no repeat without new approval | Verified with fixtures only |
| R17 | Success is read as production readiness | — / high | Recorded owner statement: a successful run proves staging discovery only; no credentials issued | Standing rule |

## 7. One-run execution and rollback procedure

Everything below is a **design awaiting approval**. Nothing in it has been built or run. Any failed step stops the procedure; there is no automatic retry.

**Before any work — owner inputs:** written approval naming the model, the terms decision (section 4), the Firecrawl dashboard values (section 2), the Lovable limit set (section 3), and the reviewer of the findings.

**A. Enabling change (reviewed, committed, no provider call)**

1. Confirm staging identity, clean tree, protected-file hashes, and the invariants in `invariants.txt`.
2. List the catalogue again; stop if `google/gemini-3.8-flash` is deprecated, repriced or no longer zero-retention on chat completions.
3. Add the extraction adapter for the approved model (streamed, one request, no automatic repeat, normal finish required, usage requested). Re-run the offline compatibility checks.
4. One migration, discovery tables only:
   - replace `d1_discovery_fixture_only` with a rule allowing `fixture`, or `live` only for origin `https://www.fuur.ai` or `https://fuur.ai`;
   - add a single-use rule: a unique index permitting at most **one** `live` run row, ever.
5. App gate: `live` is offered only on staging, only when a one-time setting is present, only for the synthetic Fuur business, only for the two approved hosts.
6. Run all suites (unit, integration, lease expiry, browser, protected B1 / C1 / baseline). Stop unless all pass.

**B. The run**

7. Record: Firecrawl balance and activity list; project AI usage for the day (must be 0); the Lovable limit is active.
8. Set the one-time live setting. Sign in as the synthetic Fuur operator. Start one discovery for `https://www.fuur.ai/`.
9. Wait for a final state or the four-minute lease. Do not start another.

**C. Read-back**

10. Database: exactly one `live` run; its status; pages with requested and final addresses, status codes and fingerprints; seal status; finish reason; token usage; findings count.
11. Firecrawl activity list: only scrape rows for the approved hosts, at most five. Balance noted, with the shared-account caveat.
12. AI request log: one request, the approved model, tokens and credits charged.
13. Any figure that cannot be read is reported as NOT VERIFIED.

**D. Rollback — performed whether the run succeeded or failed**

14. Remove the one-time live setting; confirm the app reports fixture mode only.
15. Migration restoring the block: replace the temporary rule with `provider_mode = 'fixture' OR id = <the one live run>`. The single-use index stays, so no further live row can ever be created.
16. Remove the adapter's live wiring from the app gate (the adapter code may remain, unreachable) — or revert the enabling commit entirely if the owner prefers.
17. Confirm: live runs = 1 (or 0 if it never started); dispatch `legacy`; agent, n8n and automation tables still empty; protected hashes unchanged; all suites pass.
18. Owner decides whether to keep or delete the Lovable limit.

**What rollback does not do:** it does not delete the live run, its findings or history. Review history is immutable by design, and the rows are the evidence of the run. Findings stay **pending**; nothing is written to the Business Brain without a founder decision. If the owner requires the run's rows removed, that is a separate, explicitly approved data operation.

**If the migration in step 4 fails:** nothing has changed; stop. **If step 15 fails:** the app gate (step 14) already blocks live mode and the single-use index already blocks a second live row; stop and report before any further action.

**Stop conditions during the run:** identity mismatch; robots.txt unreadable or disallowing; any page ending off the approved hosts; Firecrawl 402 or unexpected response; AI failure, truncation or missing normal finish; unreadable usage; any change in a hold.

## Approval checklist

| # | Decision | Owner response |
|---|---|---|
| 1 | Fuur.ai permission obtained in writing, or decision recorded with legal advice | |
| 2 | Firecrawl dashboard values recorded: card, auto top-up, monthly limit, key limit | |
| 3 | Lovable AI limit set: this project, Daily, 1 credit (or 0.16 if accepted), Pause AI | Set by owner 23 Dec 2026 as an all-projects default (1 credit, Daily, AI, Pause AI, email alert); wider scope chosen on purpose — see final readiness record |
| 4 | Model approved: `google/gemini-3.8-flash`, chat completions | |
| 5 | Residual risks R3–R5, R7–R13 accepted, or named for closure first | |
| 6 | Enabling change (section 7A) approved, including the two database rules | |
| 7 | Exactly one run approved; no repeat after an unclear outcome | |
| 8 | Reviewer of findings named; no credentials issued | |

## Status

| Item | Status |
|---|---|
| 1. Firecrawl network protections | DOCUMENTED from provider source; NOT VERIFIED by test |
| 2. Firecrawl balance and activity | VERIFIED |
| 2. Firecrawl auto top-up, card, limits | SCREENSHOT FINDINGS RECORDED — no card shown, PAYG off, key no limit; monthly cap and connection linkage unverified |
| 3. Lovable AI limit identified | PASS — 1 credit daily, with stated limits; not yet set |
| 4. Fuur.ai terms permit the read | **NOT CONFIRMED** |
| 5. Gemini 3.8 Flash in catalogue | PASS (listing); inference NOT VERIFIED |
| 6. Cost and risk register | DELIVERED |
| 7. Execution and rollback procedure | DELIVERED as design; not built, not run |
| Live discovery | BLOCKED — app gate and database constraint unchanged |

Awaiting explicit owner approval. No further action will be taken.
