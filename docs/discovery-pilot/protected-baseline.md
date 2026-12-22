# Protected baseline comparison

| File | Baseline SHA-256 | Current SHA-256 | Result |
|---|---|---|---|
| `src/integrations/supabase/auth-middleware.ts` | `ae40b141ce933b52252e00bfacd3e69fa7a8e6ef88a2c92809780bf7d1bb76cc` | `ae40b141ce933b52252e00bfacd3e69fa7a8e6ef88a2c92809780bf7d1bb76cc` | IDENTICAL |
| `src/integrations/supabase/client.server.ts` | `56ec7f9ac40ccdf96d8aba4f7fe33a586590ac63420b81e6cd5dc1e4777ee28e` | `56ec7f9ac40ccdf96d8aba4f7fe33a586590ac63420b81e6cd5dc1e4777ee28e` | IDENTICAL |
| `src/integrations/supabase/client.ts` | `b300e9491d5b8500ee77137fbaeef8e5b46b5f5e8a9463fc2dc01adc104e1807` | `b300e9491d5b8500ee77137fbaeef8e5b46b5f5e8a9463fc2dc01adc104e1807` | IDENTICAL |
| `src/integrations/supabase/types.ts` | `cb9deaf9fc54b8b11de8fb11c55b3f356570083c3a43534c47af2810aac18e23` | `a7d3be1b867dd3763772521277ebce9284d3377b437c8303fce2edde5bb36568` | GENERATED SCHEMA UPDATE |
| `src/lib/automation/phase56.integration.test.js` | `1c61c802c891812e771a07f9125631dfe9a732a1d08dd7132032683c66b8cce7` | `1c61c802c891812e771a07f9125631dfe9a732a1d08dd7132032683c66b8cce7` | IDENTICAL |
| `scripts/p56-staging/safety.js` | `415df44eac596c121be751845c9184b5a148b2c7d696f8e67554b17ba367308f` | `415df44eac596c121be751845c9184b5a148b2c7d696f8e67554b17ba367308f` | IDENTICAL |
| `scripts/p56-staging/safety.test.js` | `cb8c0c8bf5b3fc4350d9a9ec8fe7afbdec02fb648ea5b3328054342f390438f3` | `cb8c0c8bf5b3fc4350d9a9ec8fe7afbdec02fb648ea5b3328054342f390438f3` | IDENTICAL |
| `scripts/p56-staging/harness.js` | `1e12c2651a13f10934a87a317f072217caa98999145aaaddb90484f6eed87b7d` | `1e12c2651a13f10934a87a317f072217caa98999145aaaddb90484f6eed87b7d` | IDENTICAL |
| `scripts/p56-staging/rollback.js` | `7886935772b69ee1ae4b15fa14f73c930770b7e6372505540cc49df58d9962db` | `7886935772b69ee1ae4b15fa14f73c930770b7e6372505540cc49df58d9962db` | IDENTICAL |
| `drizzle/migrations/0000_p56_staging_baseline_restore_signup_trigger.sql` | `237d0574abeedf6fa472e6e3b4911f3e0c1b84b2c8497958b7b4720316df8700` | `237d0574abeedf6fa472e6e3b4911f3e0c1b84b2c8497958b7b4720316df8700` | IDENTICAL |
| `drizzle/migrations/0001_p56_candidate_runtime_staging.sql` | `1470d37db16f318d98dd29a773d5a12ea5eba9b8758c19b6e73193f192f20a3b` | `1470d37db16f318d98dd29a773d5a12ea5eba9b8758c19b6e73193f192f20a3b` | IDENTICAL |
| `drizzle/migrations/0002_p56_recovery_fail_closed.sql` | `fe8a12429760f96fb5f62b65fa460b854c9cb4048e68e0c31b6155d1e72fd809` | `fe8a12429760f96fb5f62b65fa460b854c9cb4048e68e0c31b6155d1e72fd809` | IDENTICAL |
| `drizzle/migrations/0003_p4_stale_execution_reconciliation.sql` | `29ffa3edc8281105c96b08d51067a43e7d24f04734a8683ac089139591f46db7` | `29ffa3edc8281105c96b08d51067a43e7d24f04734a8683ac089139591f46db7` | IDENTICAL |
| `drizzle/migrations/0004_p4_stale_execution_reconciliation_rollback.sql` | `76870977da7f1c38904340a79ca5babde9d7f025b0116b572952a51b00a53d2b` | `76870977da7f1c38904340a79ca5babde9d7f025b0116b572952a51b00a53d2b` | IDENTICAL |
| `drizzle/migrations/0005_p4_stale_execution_reconciliation_reapply.sql` | `29ffa3edc8281105c96b08d51067a43e7d24f04734a8683ac089139591f46db7` | `29ffa3edc8281105c96b08d51067a43e7d24f04734a8683ac089139591f46db7` | IDENTICAL |
| `drizzle/migrations/0006_p4_agent_execution_provider_usage.sql` | `457bc14a8fd34e6dae31d1319d19ed0e800fc8fa353550e260793d3912dd1227` | `457bc14a8fd34e6dae31d1319d19ed0e800fc8fa353550e260793d3912dd1227` | IDENTICAL |
