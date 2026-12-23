# Phase acceptance register

Every phase must close with an evidence-backed report in this repository. A complete-looking UI is not proof of functional acceptance or production readiness.

## Register

| Phase | Report | Acceptance | Remaining gate |
|---|---|---|---|
| P0 — Security and data integrity | [P0 report](phase0-report.md) | CONDITIONAL — preview checks passed; hosted delivery not verified | Publish the hardened app and verify the hosted callback and a real scheduled brief |
| P1 — Reliability and data integrity | [P1 report](phase1-report.md) | CONDITIONAL — integrity tests and cooldown UI passed | Successful live AI results, fresh recreation, expiry and permitted-admin verification |
| P2 — Organisation-based multi-tenancy | [P2 report](phase2-report.md) | CONDITIONAL — data preservation, role/isolation tests and signed-in management passed | Fresh baseline replay, destructive lifecycle/elapsed expiry checks, hosted scheduling and live provider output |
| P3 | docs/phase3-report.md | CONDITIONAL | P2 two-account regression, live AI per business, archived-delete gap |
| P4 — Native agent orchestration | [P4 report](phase4-report.md) | CONDITIONAL | Live AI brief via orchestrator, lower-role live denial, retention schedule |
| P5 — Central n8n automation | [P5 report](phase5-report.md) | CONDITIONAL — inbound auth/isolation, outbox durability and backoff verified | Connect n8n; live Morning Brief delivery and n8n-originated callback |
| P6–P7 | Not yet reported | NOT ASSESSED | Each phase requires its own report and acceptance decision |
| Fuur Website Discovery D1–D3 (separate staging workstream) | [readiness report](fuur-website-discovery-readiness-report.md) | ACCEPTED — mocked staging scope, real authenticated review/RLS/persistence verified | D4 remains unauthorised; fresh Gemini/provider/safety verification required before any real crawl |
| Fuur Website Discovery D4-A preflight (separate staging workstream) | [preflight report](fuur-website-discovery-d4a-preflight-report.md) | COMPLETE WITH NOT-VERIFIED ITEMS — server-only evidence sealing and approved-host boundary verified in staging with mocked providers; live DNS/redirect/scrape/inference/cost NOT VERIFIED | D4-B not authorised: owner model choice, spend limits, enabling change and risk acceptance outstanding |
| Fuur Website Discovery D4-B approval package (separate staging workstream) | [approval package](fuur-website-discovery-d4b-approval-package.md) | PACKAGE DELIVERED, D4-B NOT AUTHORISED — read-only checks only; Fuur.ai terms permission NOT CONFIRMED; Firecrawl top-up and card settings NOT INSPECTABLE (owner dashboard check); Gemini 3.8 Flash listed, inference NOT VERIFIED; live discovery remains blocked |

| Fuur Website Discovery D4-B final readiness audit | [final readiness verification](fuur-website-discovery-d4b-final-readiness-verification.md) | NOT READY — BLOCKING ITEMS REMAIN; 23 December Firecrawl screenshot addendum recorded; AI limit (all-projects default, 1 credit daily, Pause AI) recorded: no card shown, PAYG off, Default key no limit | Permission evidence/scope, Firecrawl connection linkage (numeric monthly cap not shown), project AI limit, adapter/single-use controls and explicit owner approval; all holds preserved |

Update this register when a phase closes or its acceptance changes. Do not mark unstarted phases accepted or infer project-wide completion from one phase's results.

## Required closing report

Create `docs/phaseN-report.md` using the template below. Record actual evidence, not planned work. Enumerate changed files individually, including generated files; separate app changes from hosted configuration changes. List every migration added (filename, purpose, application status), or explicitly state none. Separate automated tests from manual/live checks, and identify mocks or isolation tests. Never include credentials or secret values.

Use these acceptance labels:
- **ACCEPTED:** All scoped acceptance criteria verified, with no outstanding acceptance gates.
- **CONDITIONAL:** Verified scope is usable, but named acceptance gates remain; not a production-readiness claim.
- **NOT ACCEPTED:** A required criterion failed.
- **NOT ASSESSED:** Required evidence is absent or work has not been assessed.

Individual checks must say **PASS**, **FAIL**, **BLOCKED**, or **NOT VERIFIED**. Do not treat skipped or unrun tests as passed. Reassess after resolving a gate, retaining earlier limitations and noting the new evidence/date.

## Report template

```markdown
# P<N> — <Phase name>: acceptance report

Date: <UTC date>
Scope: <What this phase includes and excludes>
Evidence version: <Commit or explicit source/configuration version assessed>

## Explicit acceptance decision

Result: <ACCEPTED | CONDITIONAL | NOT ACCEPTED | NOT ASSESSED>
Reason: <Evidence-based conclusion, not visual completion>
Remaining acceptance gates: <Each gate and what must happen, or none>

## Acceptance criteria

| Criterion | Result | Evidence | Remaining gate |
|---|---|---|---|
| <Concrete requirement> | <PASS/FAIL/BLOCKED/NOT VERIFIED> | <Test/check and observed result> | <Gate or none> |

## Files changed

- <Path> — <Added/modified/deleted/generated; purpose>

## Migrations added

- <Filename> — <Purpose; applied/pending/failed and environment>
- <Explicitly state none if no migrations were added>

## Hosted configuration changes

- <Change and verified environment, or none>

## Tests run

| Test or check | Command or procedure | Environment | Result | Evidence |
|---|---|---|---|---|
| <Test> | <Exact command or reproducible steps> | <Unit/preview/hosted> | <Result and counts where available> | <Observed output> |

## Failed tests

- <Test, failure, impact, and disposition; retain failures later resolved>
- <State none observed if applicable; do not imply unrun tests passed>

## Unrun, blocked, or unverified checks

- <Check, reason, and next action, or none>

## Unresolved risks

- <Risk, impact, mitigation or next action, or none>

## Out of scope

- <Capabilities not delivered or assessed by this phase>
```