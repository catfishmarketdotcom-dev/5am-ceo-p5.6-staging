CREATE TABLE public.automation_control (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  dispatch_mode text NOT NULL DEFAULT 'legacy' CHECK (dispatch_mode IN ('legacy','cutover','canonical')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_reason text
);
INSERT INTO public.automation_control(id, updated_reason) VALUES (true, 'P5.6 initial: legacy dispatcher remains authoritative');
GRANT SELECT ON public.automation_control TO authenticated;
GRANT ALL ON public.automation_control TO service_role;
ALTER TABLE public.automation_control ENABLE ROW LEVEL SECURITY;
CREATE POLICY platform_admin_reads_control ON public.automation_control FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));

CREATE TABLE public.automation_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type text NOT NULL,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  business_id uuid NOT NULL,
  initiating_user_id uuid,
  source text NOT NULL CHECK (source IN ('record_trigger','agent_execution','api','replay','legacy_p4','legacy_p5')),
  record_type text,
  record_id uuid,
  execution_id uuid REFERENCES public.agent_executions(id) ON DELETE SET NULL,
  payload jsonb NOT NULL DEFAULT '{}',
  idempotency_key text NOT NULL UNIQUE,
  legacy_table text,
  legacy_id uuid,
  routed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (business_id, organization_id) REFERENCES public.org_businesses(id, organization_id) ON DELETE CASCADE,
  UNIQUE (legacy_table, legacy_id)
);
CREATE INDEX automation_events_org ON public.automation_events(organization_id, created_at DESC);
CREATE INDEX automation_events_unrouted ON public.automation_events(created_at) WHERE routed_at IS NULL;
GRANT SELECT ON public.automation_events TO authenticated;
GRANT ALL ON public.automation_events TO service_role;
ALTER TABLE public.automation_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY read_automation_events ON public.automation_events FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin') OR public.p2_role(organization_id) IN ('owner','admin'));

CREATE TABLE public.automation_workflows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_kind text NOT NULL CHECK (owner_kind IN ('platform','organisation')),
  organization_id uuid REFERENCES public.organizations(id) ON DELETE CASCADE,
  business_id uuid,
  workflow_key text NOT NULL CHECK (workflow_key ~ '^[a-z0-9_.-]{3,64}$'),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  description text,
  trigger_event text NOT NULL,
  conditions jsonb NOT NULL DEFAULT '[]',
  actions jsonb NOT NULL DEFAULT '[]',
  provider text NOT NULL DEFAULT 'native' CHECK (provider IN ('native','n8n')),
  provider_config jsonb NOT NULL DEFAULT '{}',
  enabled boolean NOT NULL DEFAULT false,
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  legacy_workflow_key text UNIQUE,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((owner_kind = 'platform') = (organization_id IS NULL)),
  CHECK (owner_kind = 'organisation' OR business_id IS NULL),
  FOREIGN KEY (business_id, organization_id) REFERENCES public.org_businesses(id, organization_id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX automation_workflows_key ON public.automation_workflows(coalesce(organization_id,'00000000-0000-0000-0000-000000000000'::uuid), workflow_key);
CREATE INDEX automation_workflows_trigger ON public.automation_workflows(trigger_event) WHERE enabled;
CREATE TRIGGER timestamp_updated BEFORE UPDATE ON public.automation_workflows FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
GRANT SELECT ON public.automation_workflows TO authenticated;
GRANT ALL ON public.automation_workflows TO service_role;
ALTER TABLE public.automation_workflows ENABLE ROW LEVEL SECURITY;
CREATE POLICY platform_admin_reads_workflows ON public.automation_workflows FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE POLICY members_read_org_workflows ON public.automation_workflows FOR SELECT TO authenticated USING (owner_kind = 'organisation' AND public.p2_role(organization_id) IS NOT NULL);

CREATE TABLE public.automation_workflow_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_id uuid NOT NULL REFERENCES public.automation_workflows(id) ON DELETE CASCADE,
  version integer NOT NULL,
  definition jsonb NOT NULL,
  changed_by uuid,
  change_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workflow_id, version)
);
GRANT SELECT ON public.automation_workflow_versions TO authenticated;
GRANT ALL ON public.automation_workflow_versions TO service_role;
ALTER TABLE public.automation_workflow_versions ENABLE ROW LEVEL SECURITY;
CREATE POLICY read_workflow_versions ON public.automation_workflow_versions FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.automation_workflows w WHERE w.id = workflow_id AND (public.has_role(auth.uid(),'admin') OR (w.owner_kind='organisation' AND public.p2_role(w.organization_id) IN ('owner','admin','manager')))));

-- Safe directory of platform workflows for organisations: name only, never configuration.
CREATE VIEW public.automation_platform_workflow_directory WITH (security_invoker = false) AS
  SELECT id, name, trigger_event, enabled FROM public.automation_workflows WHERE owner_kind = 'platform';
REVOKE ALL ON public.automation_platform_workflow_directory FROM PUBLIC, anon;
GRANT SELECT ON public.automation_platform_workflow_directory TO authenticated, service_role;

CREATE TABLE public.automation_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.automation_events(id) ON DELETE CASCADE,
  workflow_id uuid NOT NULL REFERENCES public.automation_workflows(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  business_id uuid NOT NULL,
  provider text NOT NULL CHECK (provider IN ('native','n8n')),
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','delivering','delivered','succeeded','failed','dead','cancelled','resolved')),
  delivery_generation text NOT NULL DEFAULT 'canonical' CHECK (delivery_generation IN ('legacy','canonical')),
  is_test boolean NOT NULL DEFAULT false,
  attempt_count integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 8,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  locked_until timestamptz,
  lease_token uuid,
  replay_token uuid,
  last_error text,
  last_status_code integer,
  provider_reference text,
  result jsonb,
  started_at timestamptz,
  completed_at timestamptz,
  resolved_at timestamptz,
  resolved_by uuid,
  resolution_note text,
  legacy_id uuid UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, workflow_id, provider),
  FOREIGN KEY (business_id, organization_id) REFERENCES public.org_businesses(id, organization_id) ON DELETE CASCADE
);
CREATE INDEX automation_deliveries_due ON public.automation_deliveries(status, next_attempt_at);
CREATE INDEX automation_deliveries_org ON public.automation_deliveries(organization_id, created_at DESC);
GRANT SELECT ON public.automation_deliveries TO authenticated;
GRANT ALL ON public.automation_deliveries TO service_role;
ALTER TABLE public.automation_deliveries ENABLE ROW LEVEL SECURITY;
CREATE POLICY read_automation_deliveries ON public.automation_deliveries FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin') OR public.p2_role(organization_id) IN ('owner','admin'));

CREATE TABLE public.automation_delivery_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  delivery_id uuid NOT NULL REFERENCES public.automation_deliveries(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES public.automation_events(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL,
  provider text NOT NULL,
  attempt_number integer NOT NULL CHECK (attempt_number >= 1),
  attempted_at timestamptz NOT NULL DEFAULT now(),
  destination text,
  signing_key_id text,
  http_status integer,
  response_summary text CHECK (length(response_summary) <= 500),
  failure_category text CHECK (failure_category IN ('none','provider_unavailable','timeout','rejected','auth','config','rate_limited','internal')),
  retry_decision text NOT NULL CHECK (retry_decision IN ('none','retry','dead','replay')),
  duration_ms integer,
  outcome text NOT NULL CHECK (outcome IN ('succeeded','failed')),
  initiated_by uuid,
  source text NOT NULL DEFAULT 'dispatcher' CHECK (source IN ('dispatcher','replay','legacy_backfill')),
  UNIQUE (delivery_id, attempt_number)
);
GRANT SELECT ON public.automation_delivery_attempts TO authenticated;
GRANT ALL ON public.automation_delivery_attempts TO service_role;
ALTER TABLE public.automation_delivery_attempts ENABLE ROW LEVEL SECURITY;
CREATE POLICY read_delivery_attempts ON public.automation_delivery_attempts FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin') OR public.p2_role(organization_id) IN ('owner','admin'));
CREATE OR REPLACE FUNCTION public.p56_attempts_append_only() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN RAISE EXCEPTION 'delivery attempts are append-only'; END $$;
CREATE TRIGGER attempts_append_only BEFORE UPDATE ON public.automation_delivery_attempts FOR EACH ROW EXECUTE FUNCTION public.p56_attempts_append_only();

CREATE TABLE public.automation_workflow_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_id uuid NOT NULL REFERENCES public.automation_workflows(id) ON DELETE CASCADE,
  workflow_version integer NOT NULL,
  event_id uuid NOT NULL REFERENCES public.automation_events(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL,
  business_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'running' CHECK (status IN ('running','succeeded','failed','skipped')),
  skip_reason text,
  error text,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  UNIQUE (workflow_id, workflow_version, event_id),
  FOREIGN KEY (business_id, organization_id) REFERENCES public.org_businesses(id, organization_id) ON DELETE CASCADE
);
GRANT SELECT ON public.automation_workflow_runs TO authenticated;
GRANT ALL ON public.automation_workflow_runs TO service_role;
ALTER TABLE public.automation_workflow_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY read_workflow_runs ON public.automation_workflow_runs FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin') OR public.p2_role(organization_id) IS NOT NULL);

CREATE TABLE public.automation_workflow_run_steps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL REFERENCES public.automation_workflow_runs(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL,
  step_index integer NOT NULL,
  step_kind text NOT NULL CHECK (step_kind IN ('condition','action')),
  step_type text NOT NULL,
  input_summary text CHECK (length(input_summary) <= 500),
  outcome text NOT NULL CHECK (outcome IN ('passed','not_matched','succeeded','failed','skipped')),
  error text,
  resource_ref uuid,
  duration_ms integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (run_id, step_kind, step_index)
);
GRANT SELECT ON public.automation_workflow_run_steps TO authenticated;
GRANT ALL ON public.automation_workflow_run_steps TO service_role;
ALTER TABLE public.automation_workflow_run_steps ENABLE ROW LEVEL SECURITY;
CREATE POLICY read_run_steps ON public.automation_workflow_run_steps FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin') OR public.p2_role(organization_id) IS NOT NULL);

CREATE TABLE public.automation_idempotency_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  credential_id uuid NOT NULL REFERENCES public.n8n_service_credentials(id) ON DELETE CASCADE,
  action text NOT NULL,
  idem_key text NOT NULL CHECK (length(idem_key) BETWEEN 8 AND 200),
  request_fingerprint text NOT NULL,
  status text NOT NULL DEFAULT 'processing' CHECK (status IN ('processing','completed','failed')),
  resource_type text,
  resource_id uuid,
  response_status integer,
  response_body jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '30 days',
  UNIQUE (organization_id, credential_id, action, idem_key)
);
GRANT ALL ON public.automation_idempotency_keys TO service_role;
ALTER TABLE public.automation_idempotency_keys ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.automation_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid REFERENCES public.organizations(id) ON DELETE CASCADE,
  workflow_id uuid REFERENCES public.automation_workflows(id) ON DELETE CASCADE,
  delivery_id uuid REFERENCES public.automation_deliveries(id) ON DELETE SET NULL,
  kind text NOT NULL CHECK (kind IN ('delivery_dead','repeated_failures')),
  message text NOT NULL,
  acknowledged_at timestamptz,
  acknowledged_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.automation_alerts TO authenticated;
GRANT ALL ON public.automation_alerts TO service_role;
ALTER TABLE public.automation_alerts ENABLE ROW LEVEL SECURITY;
CREATE POLICY read_alerts ON public.automation_alerts FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin') OR (organization_id IS NOT NULL AND public.p2_role(organization_id) IN ('owner','admin')));

CREATE TABLE public.automation_recovery_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  delivery_id uuid NOT NULL,
  organization_id uuid,
  action text NOT NULL CHECK (action IN ('replay_requested','replay_succeeded','replay_failed','dismissed','resolved','classified')),
  actor_id uuid,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.automation_recovery_audit TO authenticated;
GRANT ALL ON public.automation_recovery_audit TO service_role;
ALTER TABLE public.automation_recovery_audit ENABLE ROW LEVEL SECURITY;
CREATE POLICY read_recovery_audit ON public.automation_recovery_audit FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin') OR (organization_id IS NOT NULL AND public.p2_role(organization_id) IN ('owner','admin')));

CREATE TABLE public.automation_retention_policy (
  record_kind text PRIMARY KEY CHECK (record_kind IN ('delivered_events','idempotency_keys','agent_executions','resolved_dead_letters')),
  retain_days integer NOT NULL CHECK (retain_days BETWEEN 7 AND 3650),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.automation_retention_policy(record_kind, retain_days) VALUES
  ('delivered_events',90),('idempotency_keys',30),('agent_executions',180),('resolved_dead_letters',90);
GRANT SELECT ON public.automation_retention_policy TO authenticated;
GRANT ALL ON public.automation_retention_policy TO service_role;
ALTER TABLE public.automation_retention_policy ENABLE ROW LEVEL SECURITY;
CREATE POLICY admin_reads_retention ON public.automation_retention_policy FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));

CREATE TABLE public.automation_cleanup_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ran_at timestamptz NOT NULL DEFAULT now(),
  deleted jsonb NOT NULL DEFAULT '{}',
  protected jsonb NOT NULL DEFAULT '{}'
);
GRANT SELECT ON public.automation_cleanup_log TO authenticated;
GRANT ALL ON public.automation_cleanup_log TO service_role;
ALTER TABLE public.automation_cleanup_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY admin_reads_cleanup ON public.automation_cleanup_log FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));