-- P4: native agent orchestration — registry, executions, events, delegation, integration outbox.
CREATE TABLE public.agent_registry (
  agent_key text PRIMARY KEY CHECK (agent_key IN ('avery','rhea','nova','iris','marcus','juno','elena','theo')),
  role_id text NOT NULL UNIQUE,
  agent_name text NOT NULL,
  role text NOT NULL,
  description text NOT NULL,
  runtime_type text NOT NULL CHECK (runtime_type IN ('native','unavailable')),
  enabled boolean NOT NULL DEFAULT true,
  supported_triggers text[] NOT NULL DEFAULT '{}',
  input_schema text NOT NULL,
  output_schema text NOT NULL,
  required_permissions text[] NOT NULL DEFAULT '{}',
  version integer NOT NULL DEFAULT 1
);
GRANT SELECT ON public.agent_registry TO authenticated;
GRANT ALL ON public.agent_registry TO service_role;
ALTER TABLE public.agent_registry ENABLE ROW LEVEL SECURITY;
CREATE POLICY registry_read ON public.agent_registry FOR SELECT TO authenticated USING (true);
INSERT INTO public.agent_registry(agent_key,role_id,agent_name,role,description,runtime_type,supported_triggers,input_schema,output_schema,required_permissions) VALUES
('avery','ceo','Avery','Chief Executive','Coordinates the team and synthesises the morning brief.','native','{user,schedule}','brief.input.v1','brief.output.v1','{operate,create_tasks,delegate}'),
('rhea','scout','Rhea','Opportunity Scout','Live web signals qualified into opportunities.','native','{user,schedule,agent}','scout.input.v1','scout.output.v1','{operate}'),
('nova','social','Nova','Head of Social Intelligence','Social mentions, sentiment and reply drafts.','native','{user,schedule,agent}','social.input.v1','social.output.v1','{operate}'),
('iris','research','Iris','Head of Research','Industry and competitor research.','unavailable','{agent}','research.input.v1','research.output.v1','{operate}'),
('marcus','sales','Marcus','Head of Revenue','Lead scoring and outreach.','unavailable','{agent}','sales.input.v1','sales.output.v1','{operate}'),
('juno','content','Juno','Marketing Director','Content drafting.','unavailable','{agent}','content.input.v1','content.output.v1','{operate}'),
('elena','finance','Elena','Chief Financial Officer','Revenue, burn and runway.','unavailable','{agent}','finance.input.v1','finance.output.v1','{operate}'),
('theo','operations','Theo','Chief Operating Officer','Projects, deadlines and bottlenecks.','unavailable','{agent}','operations.input.v1','operations.output.v1','{operate}');

CREATE TABLE public.agent_executions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  business_id uuid NOT NULL REFERENCES public.org_businesses(id) ON DELETE CASCADE,
  agent_key text NOT NULL REFERENCES public.agent_registry(agent_key),
  trigger_type text NOT NULL CHECK (trigger_type IN ('user','schedule','agent','retry')),
  triggered_by uuid,
  parent_execution_id uuid REFERENCES public.agent_executions(id) ON DELETE SET NULL,
  retry_of uuid REFERENCES public.agent_executions(id) ON DELETE SET NULL,
  depth integer NOT NULL DEFAULT 0,
  chain text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'running' CHECK (status IN ('running','success','no_results','paused','unavailable','rate_limited','failed','rejected')),
  input_summary text,
  output_summary text,
  error_code text,
  brief_id uuid,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  duration_ms integer,
  estimated_cost numeric(12,6) NOT NULL DEFAULT 0,
  idempotency_key text
);
CREATE UNIQUE INDEX agent_executions_idem ON public.agent_executions(business_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX agent_executions_scope ON public.agent_executions(organization_id, business_id, started_at DESC);
CREATE INDEX agent_executions_agent ON public.agent_executions(business_id, agent_key, started_at DESC);
CREATE INDEX agent_executions_parent ON public.agent_executions(parent_execution_id);
CREATE INDEX agent_executions_retention ON public.agent_executions(started_at);
GRANT SELECT ON public.agent_executions TO authenticated;
GRANT ALL ON public.agent_executions TO service_role;
ALTER TABLE public.agent_executions ENABLE ROW LEVEL SECURITY;
CREATE POLICY member_reads_executions ON public.agent_executions FOR SELECT TO authenticated USING (public.p2_role(organization_id) IS NOT NULL);

CREATE TABLE public.agent_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  business_id uuid NOT NULL REFERENCES public.org_businesses(id) ON DELETE CASCADE,
  from_execution_id uuid NOT NULL REFERENCES public.agent_executions(id) ON DELETE CASCADE,
  to_execution_id uuid REFERENCES public.agent_executions(id) ON DELETE CASCADE,
  from_agent text NOT NULL REFERENCES public.agent_registry(agent_key),
  to_agent text NOT NULL REFERENCES public.agent_registry(agent_key),
  kind text NOT NULL CHECK (kind IN ('request','result','delegation','unavailable','failure')),
  payload jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX agent_events_scope ON public.agent_events(organization_id, business_id, created_at DESC);
GRANT SELECT ON public.agent_events TO authenticated;
GRANT ALL ON public.agent_events TO service_role;
ALTER TABLE public.agent_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY member_reads_events ON public.agent_events FOR SELECT TO authenticated USING (public.p2_role(organization_id) IS NOT NULL);

CREATE TABLE public.agent_integration_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  business_id uuid NOT NULL REFERENCES public.org_businesses(id) ON DELETE CASCADE,
  execution_id uuid NOT NULL REFERENCES public.agent_executions(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','dispatched','failed','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX agent_integration_events_pending ON public.agent_integration_events(status, created_at);
GRANT SELECT ON public.agent_integration_events TO authenticated;
GRANT ALL ON public.agent_integration_events TO service_role;
ALTER TABLE public.agent_integration_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY admin_reads_integration_events ON public.agent_integration_events FOR SELECT TO authenticated USING (public.p2_role(organization_id) IN ('owner','admin'));

ALTER TABLE public.org_tasks ADD COLUMN delegated_by_agent text REFERENCES public.agent_registry(agent_key);
ALTER TABLE public.org_tasks ADD COLUMN delegated_to_agent text REFERENCES public.agent_registry(agent_key);
ALTER TABLE public.org_tasks ADD COLUMN source_execution_id uuid REFERENCES public.agent_executions(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION public.p4_assert_scope(p_org uuid, p_business uuid) RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF coalesce(auth.role(),'')<>'service_role' AND coalesce(public.p2_role(p_org),'') NOT IN ('owner','admin','manager') THEN
    RAISE EXCEPTION 'Your organisation role does not permit agent execution' USING ERRCODE='42501'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.org_businesses b JOIN public.organizations o ON o.id=b.organization_id WHERE b.id=p_business AND b.organization_id=p_org AND b.archived_at IS NULL AND o.status='active') THEN
    RAISE EXCEPTION 'Business access is unavailable' USING ERRCODE='42501'; END IF;
END $$;

CREATE OR REPLACE FUNCTION public.p4_agent_paused(p_org uuid, p_business uuid, p_agent text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT EXISTS(SELECT 1 FROM public.org_agent_settings s JOIN public.agent_registry r ON r.agent_key=p_agent
    WHERE s.organization_id=p_org AND (s.business_id IS NULL OR s.business_id=p_business) AND s.enabled=false
      AND coalesce(public.p1_agent_role(s.agent), lower(trim(s.agent))) = r.role_id)
$$;

CREATE OR REPLACE FUNCTION public.p4_start_execution(p_org uuid, p_business uuid, p_agent text, p_trigger text, p_parent uuid DEFAULT NULL, p_retry_of uuid DEFAULT NULL, p_idempotency_key text DEFAULT NULL, p_input text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE reg public.agent_registry; par public.agent_executions; prior public.agent_executions; v_chain text[] := '{}'; v_depth int := 0; v_id uuid; v_status text := 'running'; v_err text;
BEGIN
  PERFORM public.p4_assert_scope(p_org, p_business);
  SELECT * INTO reg FROM public.agent_registry WHERE agent_key=p_agent;
  IF reg.agent_key IS NULL THEN RAISE EXCEPTION 'Unknown agent' USING ERRCODE='22023'; END IF;
  IF p_trigger NOT IN ('user','schedule','agent','retry') THEN RAISE EXCEPTION 'Unknown trigger' USING ERRCODE='22023'; END IF;
  IF p_idempotency_key IS NOT NULL THEN
    SELECT * INTO prior FROM public.agent_executions WHERE business_id=p_business AND idempotency_key=p_idempotency_key;
    IF prior.id IS NOT NULL THEN RETURN jsonb_build_object('id',prior.id,'replay',true,'status',prior.status); END IF;
  END IF;
  IF p_parent IS NOT NULL THEN
    SELECT * INTO par FROM public.agent_executions WHERE id=p_parent AND business_id=p_business AND organization_id=p_org;
    IF par.id IS NULL THEN RAISE EXCEPTION 'Parent execution is outside this business' USING ERRCODE='42501'; END IF;
    v_chain := par.chain || par.agent_key; v_depth := par.depth + 1;
  END IF;
  IF p_retry_of IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.agent_executions WHERE id=p_retry_of AND business_id=p_business AND agent_key=p_agent) THEN
    RAISE EXCEPTION 'Retry target is outside this business' USING ERRCODE='42501'; END IF;
  IF p_agent = ANY(v_chain) OR v_depth > 3 THEN v_status := 'rejected'; v_err := 'DELEGATION_LOOP';
  ELSIF NOT (p_trigger = ANY(reg.supported_triggers) OR p_trigger='retry') THEN v_status := 'rejected'; v_err := 'TRIGGER_NOT_SUPPORTED';
  ELSIF NOT reg.enabled OR public.p4_agent_paused(p_org, p_business, p_agent) THEN v_status := 'paused';
  ELSIF reg.runtime_type <> 'native' THEN v_status := 'unavailable'; v_err := 'NOT_IMPLEMENTED';
  END IF;
  INSERT INTO public.agent_executions(organization_id,business_id,agent_key,trigger_type,triggered_by,parent_execution_id,retry_of,depth,chain,status,input_summary,error_code,idempotency_key,completed_at,duration_ms)
  VALUES (p_org,p_business,p_agent,p_trigger,auth.uid(),p_parent,p_retry_of,v_depth,v_chain,v_status,left(p_input,500),v_err,p_idempotency_key,
    CASE WHEN v_status<>'running' THEN now() END, CASE WHEN v_status<>'running' THEN 0 END) RETURNING id INTO v_id;
  IF par.id IS NOT NULL THEN
    INSERT INTO public.agent_events(organization_id,business_id,from_execution_id,to_execution_id,from_agent,to_agent,kind,payload)
    VALUES (p_org,p_business,par.id,v_id,par.agent_key,p_agent,'request',jsonb_build_object('input',left(p_input,500)));
    IF v_status<>'running' THEN
      INSERT INTO public.agent_events(organization_id,business_id,from_execution_id,to_execution_id,from_agent,to_agent,kind,payload)
      VALUES (p_org,p_business,v_id,par.id,p_agent,par.agent_key,CASE WHEN v_status='unavailable' THEN 'unavailable' WHEN v_status='rejected' THEN 'failure' ELSE 'result' END,
        jsonb_build_object('status',v_status,'error_code',v_err));
    END IF;
  END IF;
  RETURN jsonb_build_object('id',v_id,'replay',false,'status',v_status,'error_code',v_err);
END $$;

CREATE OR REPLACE FUNCTION public.p4_finish_execution(p_id uuid, p_status text, p_output text DEFAULT NULL, p_error text DEFAULT NULL, p_cost numeric DEFAULT 0, p_brief uuid DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e public.agent_executions;
BEGIN
  SELECT * INTO e FROM public.agent_executions WHERE id=p_id FOR UPDATE;
  IF e.id IS NULL THEN RAISE EXCEPTION 'Unknown execution' USING ERRCODE='22023'; END IF;
  PERFORM public.p4_assert_scope(e.organization_id, e.business_id);
  IF e.status<>'running' THEN RETURN; END IF;
  IF p_status NOT IN ('success','no_results','paused','unavailable','rate_limited','failed','rejected') THEN RAISE EXCEPTION 'Invalid status' USING ERRCODE='22023'; END IF;
  UPDATE public.agent_executions SET status=p_status, output_summary=left(p_output,1000), error_code=p_error, estimated_cost=greatest(coalesce(p_cost,0),0), brief_id=coalesce(p_brief,brief_id),
    completed_at=now(), duration_ms=(extract(epoch FROM now()-started_at)*1000)::int WHERE id=p_id;
  IF e.parent_execution_id IS NOT NULL THEN
    INSERT INTO public.agent_events(organization_id,business_id,from_execution_id,to_execution_id,from_agent,to_agent,kind,payload)
    SELECT e.organization_id,e.business_id,e.id,p.id,e.agent_key,p.agent_key,CASE WHEN p_status IN ('failed','rejected','rate_limited') THEN 'failure' ELSE 'result' END,
      jsonb_build_object('status',p_status,'summary',left(p_output,500),'error_code',p_error)
    FROM public.agent_executions p WHERE p.id=e.parent_execution_id;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.p4_delegate_task(p_execution uuid, p_to_agent text, p_title text, p_detail text DEFAULT NULL, p_priority int DEFAULT 3, p_task uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e public.agent_executions; src public.agent_registry; dst public.agent_registry; v_id uuid;
BEGIN
  SELECT * INTO e FROM public.agent_executions WHERE id=p_execution;
  IF e.id IS NULL THEN RAISE EXCEPTION 'Unknown execution' USING ERRCODE='22023'; END IF;
  PERFORM public.p4_assert_scope(e.organization_id, e.business_id);
  IF e.status NOT IN ('running','success') THEN RAISE EXCEPTION 'Only an active or successful run can delegate' USING ERRCODE='42501'; END IF;
  SELECT * INTO src FROM public.agent_registry WHERE agent_key=e.agent_key;
  IF NOT ('delegate' = ANY(src.required_permissions) AND 'create_tasks' = ANY(src.required_permissions)) THEN RAISE EXCEPTION 'This agent may not delegate tasks' USING ERRCODE='42501'; END IF;
  SELECT * INTO dst FROM public.agent_registry WHERE agent_key=p_to_agent;
  IF dst.agent_key IS NULL THEN RAISE EXCEPTION 'Unknown receiving agent' USING ERRCODE='22023'; END IF;
  IF p_to_agent = e.agent_key OR p_to_agent = ANY(e.chain) OR e.depth >= 3 THEN RAISE EXCEPTION 'Delegation loop blocked' USING ERRCODE='42501'; END IF;
  IF NOT dst.enabled OR public.p4_agent_paused(e.organization_id, e.business_id, p_to_agent) THEN RAISE EXCEPTION 'Receiving agent is paused' USING ERRCODE='42501'; END IF;
  IF p_task IS NOT NULL THEN
    UPDATE public.org_tasks SET delegated_by_agent=e.agent_key, delegated_to_agent=p_to_agent, source_execution_id=e.id
      WHERE id=p_task AND organization_id=e.organization_id AND business_id=e.business_id AND manually_modified=false RETURNING id INTO v_id;
    IF v_id IS NULL THEN RETURN NULL; END IF;
  ELSE
    IF e.triggered_by IS NULL THEN RAISE EXCEPTION 'System runs attribute generated tasks only' USING ERRCODE='42501'; END IF;
    INSERT INTO public.org_tasks(organization_id,business_id,user_id,title,detail,agent,priority,status,delegated_by_agent,delegated_to_agent,source_execution_id)
    VALUES (e.organization_id,e.business_id,e.triggered_by,left(p_title,200),p_detail,dst.role_id,least(greatest(coalesce(p_priority,3),1),5),'pending',e.agent_key,p_to_agent,e.id) RETURNING id INTO v_id;
  END IF;
  INSERT INTO public.agent_events(organization_id,business_id,from_execution_id,from_agent,to_agent,kind,payload)
  VALUES (e.organization_id,e.business_id,e.id,e.agent_key,p_to_agent,'delegation',jsonb_build_object('task_id',v_id,'title',left(p_title,200)));
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION public.p4_enqueue_integration(p_execution uuid, p_type text, p_payload jsonb DEFAULT '{}') RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e public.agent_executions; v_id uuid;
BEGIN
  SELECT * INTO e FROM public.agent_executions WHERE id=p_execution;
  IF e.id IS NULL OR e.status<>'success' THEN RAISE EXCEPTION 'Only successful runs dispatch integration events' USING ERRCODE='42501'; END IF;
  PERFORM public.p4_assert_scope(e.organization_id, e.business_id);
  IF p_type NOT IN ('brief.ready','opportunities.saved','mentions.saved') THEN RAISE EXCEPTION 'Integration event not approved' USING ERRCODE='22023'; END IF;
  INSERT INTO public.agent_integration_events(organization_id,business_id,execution_id,event_type,payload) VALUES (e.organization_id,e.business_id,e.id,p_type,coalesce(p_payload,'{}')) RETURNING id INTO v_id;
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION public.p4_purge_executions(p_days int DEFAULT 180) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE n int;
BEGIN
  IF coalesce(auth.role(),'')<>'service_role' THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
  DELETE FROM public.agent_executions WHERE started_at < now() - make_interval(days => greatest(p_days,30)) AND status<>'running';
  GET DIAGNOSTICS n = ROW_COUNT; RETURN n;
END $$;

REVOKE ALL ON FUNCTION public.p4_assert_scope(uuid,uuid), public.p4_agent_paused(uuid,uuid,text), public.p4_start_execution(uuid,uuid,text,text,uuid,uuid,text,text), public.p4_finish_execution(uuid,text,text,text,numeric,uuid), public.p4_delegate_task(uuid,text,text,text,int,uuid), public.p4_enqueue_integration(uuid,text,jsonb), public.p4_purge_executions(int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.p4_start_execution(uuid,uuid,text,text,uuid,uuid,text,text), public.p4_finish_execution(uuid,text,text,text,numeric,uuid), public.p4_delegate_task(uuid,text,text,text,int,uuid), public.p4_enqueue_integration(uuid,text,jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.p4_purge_executions(int), public.p4_assert_scope(uuid,uuid), public.p4_agent_paused(uuid,uuid,text) TO service_role;