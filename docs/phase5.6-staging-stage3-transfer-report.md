# Phase 5.6 Staging — Stage 3 Shared-Code Transfer Report

Status: **TRANSFERRED — AWAITING REVIEW (not accepted)**. P5.6 NOT ACCEPTED. Production cutover HOLD.

Authorisation: Option 1 (conditional) — any active branch, including `main`, provided HEAD = `481990f4d98b0df0af5bc35d4ec1fdb4e0365b91`, the tree is clean and all preflight checks pass. The owner accepted automatic Lovable saving and possible GitHub sync. No manual push, publish, merge or history change.

## 1. Preflight (all passed before any transfer)

| Check | Result |
|---|---|
| Staging project / backend | `2d22bf86-bb54-4300-95a6-88a10c2c236a` / `ycfgrzuiyebmnwksnekl` (env) — differs from production `zllqqspntmqamzmsxzke` |
| Active branch | `main` (permitted under Option 1) |
| HEAD / parent | `481990f4d98b0df0af5bc35d4ec1fdb4e0365b91` / `5b82667df3e5d7fedfcd1a3a99f56795002461d7` |
| Working tree | Clean (0 entries) |
| Source checkpoint | Production snapshot `dff4089ee884605972dbd69d3cfd358676287958` (read-only copy) |
| Protected files | 16/16 identical to `5b82667` and to recorded hashes |
| DB counts | 59 tables, 1 view, 72 functions, 57 triggers, 83 policies |
| DB fingerprints (Stage 2 method) | fn `e16ce03dae649544278588ba23912473`, trg `90708217176f7d819b54fe3e77dd527e`, pol `a40867bdf2b9f34c330fa2e1c6e10869` — exact match |
| Dispatch | `legacy` |
| Operational rows | agent_executions 0, automation_events 0, automation_deliveries 0, n8n_events 0, organizations 0; profiles 1 (preserved owner test account) |

Note: a first fingerprint query used a different (name-only) formula and produced different digests; it was rerun with the recorded Stage 2 formula, which matched exactly.

## 2. File manifest

| Group | File | Pre-transfer staging | Post-transfer (= source `dff4089e`) |
|---|---|---|---|
| A | src/lib/structured-output.ts | ABSENT | ad51b9304b147f01d13bfcdf3751f124c51aa923e79875be4738875c0a069317 |
| A | src/lib/provider-usage.ts | ABSENT | 46579f0ed1a7d5a178218c700833096dd935453a88c7acefddff40c99ee76caa |
| A | src/lib/execution.ts | f0903470f2fce0dd8eefbba71085e31b81f01a52055bcc4538ec6554d5acb496 | e6a93a58aba5bf65b01beef816343b67c3522b7f94fb7e5e6b20f261835f81d6 |
| B | src/lib/agent-registry.ts | 3b92b395fac1d832e9c4d98522ba1678d0f4cecff13f2dfefacede04a1e85f23 | bcbad1f62822acb191566408ed44033e723d75ffc945d8e2685ad44b69517760 |
| B | src/lib/orchestrator.server.ts | b9bb0d9ec75a966f0ae0592c95e9c147035382e614da01e67f0d99690292d97b | 0d9bd328dab45521639611d85b671a92598e06b45f01787920a20529f0d558dc |
| B | src/lib/orchestrator.functions.ts | 6615d22c60ffdac6838fdafbc4b84a94fd8d21b90a1ad9842775fa887b34420f | f0b644d7fc832a7b3b0afe45531896c4bff14e5e4701ac7f8d35d399fd45e25a |
| C | src/lib/briefs.server.ts | 1ed5f44e3d0b1714aea785686037a36c5d7abc882796410f56b5665deb0ea7c3 | 914b21e5042140ebe1e92d14b0d42abbe86be9b38cc99129caeee88ce2cb50f1 |
| C | src/lib/scout.server.ts | 448070f2905b2a6b693eb4ed4eba18a775d9c66448a682ae7d94a0cbadd3a52b | f49bd480bcd7206267230e865605537d6656e38556a47025f95801c2c4525656 |
| C | src/lib/social.server.ts | 56471f93451555ba3ac49fb6d2a311db412f7cc7bd7004996458dcd3fa0e93b0 | 3c6d788ef81ffaaba139467a3e2bb4758830e68f1938cb501d5dd68043e68a5f |
| D | src/routes/_authenticated/dashboard.conversations.tsx | f82b9fb6e78927fc689357cfd334f70a370852130ed8457994c5cef9bf2642d0 | 2047bbb15a770a17debf57c2bf7d5e9db4180279d746b4a4b594d39ce4ab73f1 |
| F1 | src/lib/phase-pilot.test.js | ABSENT | 4fb0a9b198bd9734346d7a53cbdd27d43fa2db109cd1da3bd198105e7e0fa1b2 |
| F1 | src/lib/phase-rhea-output.test.js | ABSENT | 9348939da4d06f8ca399f16fa07fa3d58a57c6fd3577ec3fd7f5c1f6c26a6ca9 |
| Mock | src/lib/phase0.test.js | a6b4d33edefa75cff039b27df95ec73f66a07340a59e8296b886469797e47606 | e5eeb1d90855267a28382ed1b2379fc0b1b7a967eb6b1acaad04bd550dfd168e |

Groups A–D and F1 were copied verbatim. The `phase0.test.js` change is a single line (the `generateText` mock now returns serialised `text` and `totalUsage`), which makes the file byte-identical to the checkpoint. No other file was changed except this report and the Stage 3 line in `roadmap.md`. `src/integrations/supabase/types.ts` and the platform-managed `previewAuthStorage.ts` change were left untouched.

## 3. Validation

- After copying A–D and F1, before the mock update: 105 pass, 2 fail (both in phase0: "search, AI, rate-limit, and genuine no-results remain distinct" and "brief synthesis excludes paused social reads and generated assignments"). This was the expected mock incompatibility.
- After the mock update: **107 pass, 0 fail, 226 expect() calls** across `safety.test.js`, phase0–phase5, phase56, phase-pilot and phase-rhea-output (the 90-test baseline plus 17 F1 tests). Integration tests were excluded.
- Typecheck (`oj typecheck -b --noEmit`): exit 0.
- Production build (`bun run build`): exit 0.
- After the transfer: protected files 16/16 unchanged; DB fingerprints, counts, `legacy` dispatch and zero operational rows unchanged.

## 4. Boundaries observed

No database writes, migrations or RPC changes. No production access beyond the earlier read-only checkpoint copy. No live Gemini, Firecrawl or other external calls (tests use mocks). No Business Discovery, no Fuur.ai crawl or agent runs, no dispatch change, no Stage 4. No manual push, publish, merge, rebase or reset.

## 5. Credits

This request recorded about 3.0 chat credits at the time of writing (not final).

## 6. Rollback

Restore all 13 target files to `481990f` with `git restore --source=481990f4d98b0df0af5bc35d4ec1fdb4e0365b91 -- <files>` and delete the four new files. No database rollback is needed.

## 7. Open risks

- Usage writes are last-write-wins, and writers are scoped to the business, not the initiator (from Stage 2).
- The 0018 rollback was only rehearsed, not committed (from Stage 2).
- The Stage 1 event-classification finding (`unknown` classified as completed) is still open.
- The transferred runtime has not been exercised against live providers, which is out of scope.
