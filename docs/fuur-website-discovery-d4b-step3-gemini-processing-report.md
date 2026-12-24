# FUUR.AI D4-B — Step 3: Gemini model and data-processing verification

**Date:** 24 December 2026, ~06:10 UTC. **Mode:** read-only. No request to fuur.ai, no Firecrawl scrape/search/map, no Gemini or other AI inference, no setting, schema or app change. Only documents were written.

**Scope note:** the "Lovable instruction" block in the owner's Step 3 message arrived empty. This report follows the stated objective: what data would leave 5AM CEO, who receives it, which model processes it, and what happens to it afterwards.

**Result: STEP 3 VERIFICATION RECORDED — NOT CLEARED.** The model is still listed, but three new findings (N1–N3) change the processing picture described in earlier reports and need an owner decision.

## 1. New findings

| # | Finding | Source | Status |
|---|---|---|---|
| N1 | **Lovable keeps the full AI request and response.** "AI app context" is **on** for this project (the Pro plan default). Per Lovable docs, with it on the full request and response of each app AI call are kept for **180 days** (secrets removed) and can be opened by project editors and by Lovable. Earlier reports said "zero retention" for the Gemini path; that describes **Google only**, not Lovable. | Gateway log tool header, read 24 Dec; Lovable docs (AI features → AI app context) | VERIFIED setting; documented behaviour |
| N2 | **Training use on the Pro plan.** Lovable docs state Free and Pro customer data may be used for training and improvement unless each person turns off *Account settings → Preferences → AI model training*. Whether this covers the app's AI request bodies specifically is **NOT CONFIRMED**; the owner's toggle state is not readable from here. | Lovable docs (Training data and privacy) | Documented; applicability NOT CONFIRMED |
| N3 | **Workspace subscription is past due** (Pro, since 20 Dec 2026). Whether this can interrupt AI calls mid-run is **NOT VERIFIED**. | Plan read, 24 Dec | VERIFIED state; effect unknown |
| N4 | **A fourth recipient exists: Cloudflare DNS.** Before each page read the engine looks up the site's address at `cloudflare-dns.com`. Only the host name (`www.fuur.ai` / `fuur.ai`) is sent. | `src/lib/discovery-providers.server.ts` `resolveHost` | VERIFIED in code |
| N5 | **No Gemini adapter exists.** The engine defines what is passed to extraction (system text, prompt, output limit 4,096), but the code that would call Gemini is not written. The exact request (extra parameters, reasoning settings, any correlation id) is therefore **not yet defined** and cannot be verified. Belongs to Step 4. | Code search: only the fixture `extract()` exists | VERIFIED absence |

## 2. What would leave 5AM CEO in one run

Derived from the current code (engine `discovery-engine/2`), not from a live run.

| # | Recipient | What is sent | Upper bound | What is not sent |
|---|---|---|---|---|
| 1 | Cloudflare DNS (`cloudflare-dns.com`) | Host name only, A and AAAA lookups | Repeated before each page read and each robots hop | No page content, no account data |
| 2 | Fuur.ai's own server | One direct `GET /robots.txt` from the app's server, user agent `5amceo-discovery (robots check)`; redirects followed by hand within the two approved hosts | 3 hops | No cookies, credentials or body |
| 3 | Firecrawl (`api.firecrawl.dev/v2/scrape`) | The page address plus fixed options: markdown and links, main content only, `maxAge 0`, `storeInCache false`, basic proxy, TLS checks on, ad blocking, 30 s timeout; the project's Firecrawl key | 3 pages, 5 attempts | No organisation, business or user identifiers; no Business Brain content |
| 4 | Lovable AI Gateway | Fixed system instructions + one prompt: output rules, field list, and the page text wrapped as `<page url="…">` | 1 call; 28,000 characters total; 8,000 characters per page; 3 pages | No organisation, business or user identifiers, no Business Brain content, no founder data (verified by reading the prompt builder) |
| 5 | Google (via the gateway) | Whatever the gateway forwards of item 4, to `google/gemini-3.8-flash` on chat completions | Same as 4 | Same as 4 |

The only content in items 3–5 is **public page text from Fuur.ai's own website and its addresses**. If those pages contain personal data (team names, contact details, testimonials), that text would be included: nothing strips it.

**Stored inside 5AM CEO (staging database):** the run record, the seal (hosts, robots result, per-page address, status, fingerprint and length; prompt and response fingerprints; finish reason), the findings with a quote of under 300 characters each, review decisions and usage figures. The full page text is not written to the seal.

## 3. What happens to the data afterwards

| Recipient | Retention / use | Status |
|---|---|---|
| Firecrawl | Core storage in the **United States**; no EU residency; page fetches may exit outside the US. `storeInCache false` keeps the result out of the shared cache, but **the request and its result still appear in the account's activity logs**. Zero-data-retention is Enterprise-only and not available on this Free account. | VERIFIED in Firecrawl docs (security, scrape) |
| Firecrawl | How long activity-log content is kept | **UNKNOWN** — no period found in the published docs |
| Firecrawl | Sub-processor list (Trust Center) | **NOT READ** |
| Firecrawl | Account is shared with other traffic (94 searches on 23 Dec), so anyone with that dashboard can open the logged result | VERIFIED earlier (D4-B) |
| Lovable | Request summary always logged (status, model, cost). Full request and response kept **180 days** while AI app context is on (N1). Can be turned off per project in *Project settings → Publishing*. | VERIFIED setting; documented behaviour |
| Lovable | Training use (N2) | NOT CONFIRMED |
| Google | Catalogue lists `chat-completions: zero` retention for this model; docs say that with zero-retention models the provider does not retain prompts or outputs. The entry's top-level value reads `provider_retained` only because of a separate `interactions` surface, which this model does not list as supported and the run would not use. | VERIFIED in catalogue; behaviour documented, not testable |
| Google | Which Google service and region process the request | **NOT VERIFIED** — docs name Vertex AI (EU) only for image and embedding models under EU inference |
| Cloudflare DNS | Handling of lookup logs | NOT CHECKED (host name only) |

## 4. Model confirmation

| Item | Value | Status |
|---|---|---|
| Listed | `google/gemini-3.8-flash`, 78 models, workspace models included | VERIFIED 24 Dec |
| Deprecated / replacement / expiry | no / none / none | VERIFIED |
| Surface | chat completions only | VERIFIED |
| Price (credits per token) | input 0.000003, output 0.000015 — unchanged from D4-B | VERIFIED |
| Context / max output | 1,048,576 / 65,536 | VERIFIED |
| Selected or called | **No.** Recommendation only; owner approval still required | — |
| Structured output, usage reporting, output limit honoured, finish reason, reasoning-token billing | **NOT VERIFIED** — needs inference | — |

Evidence: `docs/discovery-pilot/d4b/step3-gemini-catalogue.txt`.

## 5. Risks carried into approval

| Ref | Risk | State after Step 3 |
|---|---|---|
| R13 | Page text sent to processors | **Widened.** Recipients are Cloudflare (host name), Firecrawl, Lovable and Google. Lovable keeps a 180-day copy unless AI app context is turned off. Fuur.ai's permission should name these. |
| R8/R9 | Model behaviour and output limit | Unchanged: unverifiable without inference. The engine refuses any answer without a normal finish. |
| New | Personal data in public pages | Not filtered. Low for Home/About/Pricing, not zero. |
| New | Past-due subscription | Effect on a run unknown. |
| New | Firecrawl log retention period | Unknown; visible to all users of the shared account. |

## 6. Owner decisions needed to close Step 3

1. **AI app context:** turn it off for this project before the run, or accept 180-day storage of the page text and answer by Lovable. (Not changed here.)
2. **Training setting:** check *Account settings → Preferences → AI model training* and state the choice.
3. **Subscription:** resolve the past-due state, or accept the unknown.
4. **Processor scope:** confirm Fuur.ai's permission covers Firecrawl, Lovable and Google, or record an explicit risk acceptance. No legal conclusion is drawn here.
5. **Firecrawl logs:** accept that the read pages stay in the shared account's activity logs for an unpublished period.
6. **Model:** approve `google/gemini-3.8-flash` on chat completions, or name another.

## 7. Holds and invariants

- Database rule `d1_discovery_fixture_only`: `CHECK (provider_mode = 'fixture')` — intact (read 24 Dec).
- Discovery runs: 215, all fixture; 0 live.
- AI Gateway requests for this project, last 7 days: 0.
- App gate: `discoveryMode()` returns only `fixture` or `off`; unchanged.
- Stage 3.2 hold, cutover HOLD, dispatch LEGACY, P5.6 NOT ACCEPTED, B3 NOT STARTED: untouched by this work. Not re-queried in this step.

| Step | Action | Status |
|---|---|---|
| 1 | Firecrawl billing controls | Complete |
| 2 | Lovable AI daily limit | Recorded (pause untested) |
| 3 | Gemini model and processing risks | Verification recorded — six owner decisions open |
| 4 | Finalise one-run safeguards | Pending (includes building the Gemini adapter) |
| 5 | Authorise one controlled live run | NOT AUTHORISED |
