CREATE TABLE public.n8n_workflows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_key text NOT NULL UNIQUE CHECK (workflow_key ~ '^[a-z0-9_.-]{3,64}$'),
  workflow_name text NOT NULL,
  description text,
  n8n_workflow_id text,
  event_type text NOT NULL CHECK (event_type IN ('brief.generated','task.created','opportunity.found','mention.received','mention.high_urgency','agent.execution.completed','agent.execution.failed')),
  agent_key text REFERENCES public.agent_registry(agent_key),
  enabled boolean NOT NULL DEFAULT false,
  configuration jsonb NOT NULL DEFAULT '{}',
  last_test_status text CHECK (last_test_status IN ('passed','failed')),
  last_tested_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.n8n_workflows TO authenticated;
GRANT ALL ON public.n8n_workflows TO service_role;
ALTER TABLE public.n8n_workflows ENABLE ROW LEVEL SECURITY;
CREATE POLICY platform_admin_reads_workflows ON public.n8n_workflows FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE TRIGGER timestamp_updated BEFORE UPDATE ON public.n8n_workflows FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.n8n_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type text NOT NULL,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  business_id uuid NOT NULL REFERENCES public.org_businesses(id) ON DELETE CASCADE,
  initiating_user_id uuid,
  record_type text NOT NULL,
  record_id uuid NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}',
  idempotency_key text NOT NULL UNIQUE,
  routed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX n8n_events_org ON public.n8n_events(organization_id, created_at DESC);
GRANT SELECT ON public.n8n_events TO authenticated;
GRANT ALL ON public.n8n_events TO service_role;
ALTER TABLE public.n8n_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY read_events ON public.n8n_events FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin') OR public.p2_role(organization_id) IN ('owner','admin'));

CREATE TABLE public.n8n_workflow_executions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  business_id uuid NOT NULL REFERENCES public.org_businesses(id) ON DELETE CASCADE,
  workflow_key text NOT NULL REFERENCES public.n8n_workflows(workflow_key) ON UPDATE CASCADE,
  event_id uuid REFERENCES public.n8n_events(id) ON DELETE CASCADE,
  n8n_execution_id text,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','delivering','delivered','succeeded','failed','dead','cancelled')),
  is_test boolean NOT NULL DEFAULT false,
  started_at timestamptz,
  completed_at timestamptz,
  error_message text,
  retry_count integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  locked_until timestamptz,
  result jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, workflow_key)
);
CREATE INDEX n8n_exec_due ON public.n8n_workflow_executions(status, next_attempt_at);
CREATE INDEX n8n_exec_org ON public.n8n_workflow_executions(organization_id, created_at DESC);
GRANT SELECT ON public.n8n_workflow_executions TO authenticated;
GRANT ALL ON public.n8n_workflow_executions TO service_role;
ALTER TABLE public.n8n_workflow_executions ENABLE ROW LEVEL SECURITY;
CREATE POLICY read_executions ON public.n8n_workflow_executions FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin') OR public.p2_role(organization_id) IN ('owner','admin'));

CREATE TABLE public.n8n_service_credentials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  business_id uuid REFERENCES public.org_businesses(id) ON DELETE CASCADE,
  scopes text[] NOT NULL CHECK (scopes <@ ARRAY['tasks:write','opportunities:write','workflow_results:write']::text[] AND cardinality(scopes) > 0),
  token_hash text NOT NULL UNIQUE,
  token_prefix text NOT NULL,
  rate_limit_per_minute integer NOT NULL DEFAULT 60 CHECK (rate_limit_per_minute BETWEEN 1 AND 1000),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  last_used_at timestamptz,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.n8n_service_credentials TO authenticated;
GRANT ALL ON public.n8n_service_credentials TO service_role;
ALTER TABLE public.n8n_service_credentials ENABLE ROW LEVEL SECURITY;
CREATE POLICY platform_admin_reads_credentials ON public.n8n_service_credentials FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));

CREATE TABLE public.n8n_api_rate (
  credential_id uuid NOT NULL REFERENCES public.n8n_service_credentials(id) ON DELETE CASCADE,
  window_start timestamptz NOT NULL,
  hits integer NOT NULL DEFAULT 0,
  PRIMARY KEY (credential_id, window_start)
);
GRANT ALL ON public.n8n_api_rate TO service_role;
ALTER TABLE public.n8n_api_rate ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.n8n_api_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  credential_id uuid REFERENCES public.n8n_service_credentials(id) ON DELETE SET NULL,
  organization_id uuid REFERENCES public.organizations(id) ON DELETE CASCADE,
  business_id uuid,
  operation text NOT NULL,
  outcome text NOT NULL,
  status_code integer NOT NULL,
  record_id uuid,
  detail text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX n8n_api_audit_recent ON public.n8n_api_audit(created_at DESC);
GRANT SELECT ON public.n8n_api_audit TO authenticated;
GRANT ALL ON public.n8n_api_audit TO service_role;
ALTER TABLE public.n8n_api_audit ENABLE ROW LEVEL SECURITY;
CREATE POLICY platform_admin_reads_audit ON public.n8n_api_audit FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));

-- Durable event capture + fan-out to enabled workflows (same transaction as the source write)
CREATE OR REPLACE FUNCTION public.p5_emit(p_type text, p_org uuid, p_business uuid, p_user uuid, p_record_type text, p_record uuid, p_payload jsonb, p_key text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_id uuid; n int;
BEGIN
  IF p_org IS NULL OR p_business IS NULL THEN RETURN NULL; END IF;
  INSERT INTO public.n8n_events(event_type,organization_id,business_id,initiating_user_id,record_type,record_id,payload,idempotency_key)
  VALUES (p_type,p_org,p_business,p_user,p_record_type,p_record,coalesce(p_payload,'{}'),p_key)
  ON CONFLICT (idempotency_key) DO NOTHING RETURNING id INTO v_id;
  IF v_id IS NULL THEN RETURN NULL; END IF;
  INSERT INTO public.n8n_workflow_executions(organization_id,business_id,workflow_key,event_id)
  SELECT p_org,p_business,w.workflow_key,v_id FROM public.n8n_workflows w WHERE w.enabled AND w.event_type=p_type;
  GET DIAGNOSTICS n = ROW_COUNT;
  UPDATE public.n8n_events SET routed = n > 0 WHERE id=v_id;
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.p5_emit(text,uuid,uuid,uuid,text,uuid,jsonb,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.p5_emit(text,uuid,uuid,uuid,text,uuid,jsonb,text) TO service_role;

CREATE OR REPLACE FUNCTION public.p5_capture_event() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF TG_TABLE_NAME='org_briefs' THEN
    IF NEW.status='ready' AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM 'ready' OR OLD.generation_revision IS DISTINCT FROM NEW.generation_revision) THEN
      PERFORM public.p5_emit('brief.generated',NEW.organization_id,NEW.business_id,NEW.user_id,'brief',NEW.id,
        jsonb_build_object('brief_date',NEW.brief_date,'revision',NEW.generation_revision),'brief.generated:'||NEW.id||':'||NEW.generation_revision);
    END IF;
  ELSIF TG_TABLE_NAME='org_tasks' THEN
    PERFORM public.p5_emit('task.created',NEW.organization_id,NEW.business_id,NEW.user_id,'task',NEW.id,
      jsonb_build_object('priority',NEW.priority,'status',NEW.status,'due_date',NEW.due_date,'agent',NEW.agent),'task.created:'||NEW.id);
  ELSIF TG_TABLE_NAME='org_opportunities' THEN
    PERFORM public.p5_emit('opportunity.found',NEW.organization_id,NEW.business_id,NEW.user_id,'opportunity',NEW.id,
      jsonb_build_object('score',NEW.score,'source_agent',NEW.source_agent),'opportunity.found:'||NEW.id);
  ELSIF TG_TABLE_NAME='org_mentions' THEN
    PERFORM public.p5_emit('mention.received',NEW.organization_id,NEW.business_id,NEW.user_id,'mention',NEW.id,
      jsonb_build_object('platform',NEW.platform,'urgency',NEW.urgency,'intent',NEW.intent,'sentiment',NEW.sentiment),'mention.received:'||NEW.id);
    IF coalesce(NEW.urgency,0) >= 8 THEN
      PERFORM public.p5_emit('mention.high_urgency',NEW.organization_id,NEW.business_id,NEW.user_id,'mention',NEW.id,
        jsonb_build_object('platform',NEW.platform,'urgency',NEW.urgency),'mention.high_urgency:'||NEW.id);
    END IF;
  ELSIF TG_TABLE_NAME='agent_executions' THEN
    IF OLD.status='running' AND NEW.status<>'running' THEN
      PERFORM public.p5_emit(CASE WHEN NEW.status='failed' THEN 'agent.execution.failed' ELSE 'agent.execution.completed' END,
        NEW.organization_id,NEW.business_id,NEW.triggered_by,'agent_execution',NEW.id,
        jsonb_build_object('agent_key',NEW.agent_key,'status',NEW.status,'trigger_type',NEW.trigger_type,'error_code',NEW.error_code,'duration_ms',NEW.duration_ms),
        'agent.execution:'||NEW.id);
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.p5_capture_event() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER zz_p5_event AFTER INSERT OR UPDATE OF status, generation_revision ON public.org_briefs FOR EACH ROW EXECUTE FUNCTION public.p5_capture_event();
CREATE TRIGGER zz_p5_event AFTER INSERT ON public.org_tasks FOR EACH ROW EXECUTE FUNCTION public.p5_capture_event();
CREATE TRIGGER zz_p5_event AFTER INSERT ON public.org_opportunities FOR EACH ROW EXECUTE FUNCTION public.p5_capture_event();
CREATE TRIGGER zz_p5_event AFTER INSERT ON public.org_mentions FOR EACH ROW EXECUTE FUNCTION public.p5_capture_event();
CREATE TRIGGER zz_p5_event AFTER UPDATE OF status ON public.agent_executions FOR EACH ROW EXECUTE FUNCTION public.p5_capture_event();

-- Dispatcher lease (skip-locked) and completion with exponential backoff / dead-letter
CREATE OR REPLACE FUNCTION public.p5_claim_deliveries(p_limit int DEFAULT 25)
RETURNS SETOF public.n8n_workflow_executions LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF coalesce(auth.role(),'')<>'service_role' THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
  RETURN QUERY UPDATE public.n8n_workflow_executions x SET status='delivering', locked_until=now()+interval '2 minutes', started_at=coalesce(x.started_at,now())
  WHERE x.id IN (SELECT id FROM public.n8n_workflow_executions
    WHERE (status IN ('queued','failed') AND next_attempt_at<=now()) OR (status='delivering' AND locked_until<now())
    ORDER BY next_attempt_at LIMIT greatest(1,least(p_limit,100)) FOR UPDATE SKIP LOCKED)
  RETURNING x.*;
END $$;
REVOKE ALL ON FUNCTION public.p5_claim_deliveries(int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.p5_claim_deliveries(int) TO service_role;

CREATE OR REPLACE FUNCTION public.p5_finish_delivery(p_id uuid, p_ok boolean, p_error text DEFAULT NULL, p_n8n_execution text DEFAULT NULL, p_max_retries int DEFAULT 8)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.n8n_workflow_executions; v text;
BEGIN
  IF coalesce(auth.role(),'')<>'service_role' THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
  SELECT * INTO r FROM public.n8n_workflow_executions WHERE id=p_id FOR UPDATE;
  IF r.id IS NULL OR r.status<>'delivering' THEN RETURN coalesce(r.status,'missing'); END IF;
  IF p_ok THEN
    UPDATE public.n8n_workflow_executions SET status='delivered', locked_until=NULL, error_message=NULL, n8n_execution_id=coalesce(p_n8n_execution,n8n_execution_id) WHERE id=p_id;
    RETURN 'delivered';
  END IF;
  v := CASE WHEN r.retry_count+1 >= p_max_retries THEN 'dead' ELSE 'failed' END;
  UPDATE public.n8n_workflow_executions SET status=v, locked_until=NULL, retry_count=r.retry_count+1, error_message=left(p_error,500),
    next_attempt_at=now()+least(interval '6 hours', make_interval(mins => power(2, r.retry_count)::int)),
    completed_at=CASE WHEN v='dead' THEN now() ELSE NULL END WHERE id=p_id;
  RETURN v;
END $$;
REVOKE ALL ON FUNCTION public.p5_finish_delivery(uuid,boolean,text,text,int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.p5_finish_delivery(uuid,boolean,text,text,int) TO service_role;

-- Inbound credential check: validity, scope, business scope, rate limit (fixed 1-minute window)
CREATE OR REPLACE FUNCTION public.p5_authorize_service(p_token_hash text, p_scope text, p_business uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c public.n8n_service_credentials; b public.org_businesses; o public.organizations; w timestamptz := date_trunc('minute',now()); h int;
BEGIN
  IF coalesce(auth.role(),'')<>'service_role' THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
  SELECT * INTO c FROM public.n8n_service_credentials WHERE token_hash=p_token_hash;
  IF c.id IS NULL THEN RETURN jsonb_build_object('ok',false,'status',401,'reason','invalid_credential'); END IF;
  IF c.revoked_at IS NOT NULL THEN RETURN jsonb_build_object('ok',false,'status',401,'reason','revoked','credential_id',c.id,'organization_id',c.organization_id); END IF;
  IF c.expires_at <= now() THEN RETURN jsonb_build_object('ok',false,'status',401,'reason','expired','credential_id',c.id,'organization_id',c.organization_id); END IF;
  IF NOT (p_scope = ANY(c.scopes)) THEN RETURN jsonb_build_object('ok',false,'status',403,'reason','scope_denied','credential_id',c.id,'organization_id',c.organization_id); END IF;
  SELECT * INTO o FROM public.organizations WHERE id=c.organization_id;
  IF o.status<>'active' THEN RETURN jsonb_build_object('ok',false,'status',403,'reason','organization_inactive','credential_id',c.id,'organization_id',c.organization_id); END IF;
  IF p_business IS NOT NULL THEN
    SELECT * INTO b FROM public.org_businesses WHERE id=p_business;
    IF b.id IS NULL OR b.organization_id<>c.organization_id OR (c.business_id IS NOT NULL AND c.business_id<>p_business) THEN
      RETURN jsonb_build_object('ok',false,'status',403,'reason','business_out_of_scope','credential_id',c.id,'organization_id',c.organization_id); END IF;
    IF b.archived_at IS NOT NULL THEN RETURN jsonb_build_object('ok',false,'status',409,'reason','business_archived','credential_id',c.id,'organization_id',c.organization_id); END IF;
  END IF;
  INSERT INTO public.n8n_api_rate(credential_id,window_start,hits) VALUES (c.id,w,1)
  ON CONFLICT (credential_id,window_start) DO UPDATE SET hits=n8n_api_rate.hits+1 RETURNING hits INTO h;
  DELETE FROM public.n8n_api_rate WHERE credential_id=c.id AND window_start < w - interval '10 minutes';
  IF h > c.rate_limit_per_minute THEN RETURN jsonb_build_object('ok',false,'status',429,'reason','rate_limited','retry_after',60-extract(second from now())::int,'credential_id',c.id,'organization_id',c.organization_id); END IF;
  UPDATE public.n8n_service_credentials SET last_used_at=now() WHERE id=c.id;
  RETURN jsonb_build_object('ok',true,'credential_id',c.id,'organization_id',c.organization_id,'business_id',coalesce(p_business,c.business_id),'created_by',c.created_by);
END $$;
REVOKE ALL ON FUNCTION public.p5_authorize_service(text,text,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.p5_authorize_service(text,text,uuid) TO service_role;