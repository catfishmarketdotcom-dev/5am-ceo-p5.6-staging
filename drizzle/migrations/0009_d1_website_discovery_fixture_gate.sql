-- Owner decision: keep live discovery blocked until separate D4 approval and fresh model verification.
ALTER TABLE public.org_discovery_runs ADD CONSTRAINT d1_discovery_fixture_only CHECK (provider_mode = 'fixture');
COMMENT ON CONSTRAINT d1_discovery_fixture_only ON public.org_discovery_runs IS 'D1-D3 are fixture-only. Removal requires explicit D4 authorisation.';