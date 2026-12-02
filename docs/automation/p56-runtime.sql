-- HOLD-STAGE CANDIDATE. NOT a migration. Never execute on the project backend during HOLD.
-- Apply after 0014 only in a disposable laboratory; later submit via migration tool after approval.
ALTER TABLE public.automation_deliveries ADD COLUMN held boolean NOT NULL DEFAULT false;
ALTER TABLE public.automation_deliveries ADD COLUMN hold_reason text;
ALTER TABLE public.automation_idempotency_keys ADD COLUMN business_id uuid;
CREATE TABLE public.automation_workflow_opt_ins (
  workflow_id uuid NOT NULL REFERENCES public.automation_workflows(id),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  business_id uuid NOT NULL,
  PRIMARY KEY(workflow_id,organization_id,business_id),
  FOREIGN KEY(business_id,organization_id) REFERENCES public.org_businesses(id,organization_id)
);
GRANT SELECT ON public.automation_workflow_opt_ins TO authenticated;
GRANT ALL ON public.automation_workflow_opt_ins TO service_role;
ALTER TABLE public.automation_workflow_opt_ins ENABLE ROW LEVEL SECURITY;
CREATE POLICY opted_in_workflows ON public.automation_workflow_opt_ins FOR SELECT TO authenticated
USING (public.has_role(auth.uid(),'admin') OR public.p2_role(organization_id) IN ('owner','admin'));

CREATE FUNCTION public.p56_scope_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE e public.automation_events; w public.automation_workflows;
BEGIN
  SELECT * INTO e FROM public.automation_events WHERE id=NEW.event_id;
  SELECT * INTO w FROM public.automation_workflows WHERE id=NEW.workflow_id;
  IF e.id IS NULL OR w.id IS NULL OR e.organization_id<>NEW.organization_id OR e.business_id<>NEW.business_id
    OR (w.owner_kind='organisation' AND (w.organization_id<>e.organization_id OR (w.business_id IS NOT NULL AND w.business_id<>e.business_id)))
    OR (w.owner_kind='platform' AND NOT EXISTS(SELECT 1 FROM public.automation_workflow_opt_ins i
      WHERE i.workflow_id=w.id AND i.organization_id=e.organization_id AND i.business_id=e.business_id))
  THEN RAISE EXCEPTION 'automation scope mismatch' USING ERRCODE='42501'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER p56_delivery_scope BEFORE INSERT OR UPDATE OF event_id,workflow_id,organization_id,business_id
ON public.automation_deliveries FOR EACH ROW EXECUTE FUNCTION public.p56_scope_guard();
CREATE TRIGGER p56_run_scope BEFORE INSERT OR UPDATE OF event_id,workflow_id,organization_id,business_id
ON public.automation_workflow_runs FOR EACH ROW EXECUTE FUNCTION public.p56_scope_guard();

-- Shared control row is held FOR SHARE for the whole claiming transaction.
-- Both generations use this same predicate in the separate, approval-gated legacy-fence candidate.
CREATE FUNCTION public.p56_claim(p_generation text, p_limit integer DEFAULT 25, p_provider text DEFAULT NULL)
RETURNS SETOF public.automation_deliveries LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE mode text;
BEGIN
  IF coalesce(auth.role(),'')<>'service_role' THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
  IF p_generation NOT IN ('legacy','canonical') THEN RAISE EXCEPTION 'invalid generation'; END IF;
  IF p_provider IS NOT NULL AND p_provider NOT IN ('native','n8n') THEN RAISE EXCEPTION 'invalid provider'; END IF;
  SELECT dispatch_mode INTO mode FROM public.automation_control WHERE id=true FOR SHARE;
  IF mode<>p_generation THEN RETURN; END IF;
  RETURN QUERY
  WITH candidates AS (
    SELECT d.id FROM public.automation_deliveries d
    JOIN public.automation_events e ON e.id=d.event_id
    JOIN public.automation_workflows w ON w.id=d.workflow_id
    JOIN public.organizations o ON o.id=d.organization_id AND o.status='active'
    JOIN public.org_businesses b ON b.id=d.business_id AND b.organization_id=d.organization_id AND b.archived_at IS NULL
    WHERE d.delivery_generation=p_generation AND NOT d.held AND w.enabled AND (p_provider IS NULL OR d.provider=p_provider)
      AND d.status IN ('queued','failed') AND d.next_attempt_at<=now()
      AND NOT EXISTS(SELECT 1 FROM public.n8n_workflow_executions old
        WHERE old.id=coalesce(d.legacy_id,d.id) AND old.status IN ('delivering','delivered','succeeded','cancelled'))
      AND (d.attempt_count<d.max_attempts OR d.replay_token IS NOT NULL)
      AND e.organization_id=d.organization_id AND e.business_id=d.business_id
      AND ((w.owner_kind='organisation' AND w.organization_id=d.organization_id AND (w.business_id IS NULL OR w.business_id=d.business_id))
       OR (w.owner_kind='platform' AND EXISTS(SELECT 1 FROM public.automation_workflow_opt_ins i
        WHERE i.workflow_id=w.id AND i.organization_id=d.organization_id AND i.business_id=d.business_id)))
    ORDER BY d.next_attempt_at,d.id LIMIT greatest(1,least(p_limit,100)) FOR UPDATE OF d SKIP LOCKED
  ) UPDATE public.automation_deliveries d SET status='delivering',lease_token=gen_random_uuid(),
    locked_until=now()+interval '10 minutes',started_at=now(),attempt_count=attempt_count+1
  FROM candidates c WHERE d.id=c.id RETURNING d.*;
END $$;
REVOKE ALL ON FUNCTION public.p56_claim(text,integer,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.p56_claim(text,integer,text) TO service_role;

CREATE FUNCTION public.p56_expire() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE d public.automation_deliveries; n integer:=0;
BEGIN
  IF coalesce(auth.role(),'')<>'service_role' THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
  FOR d IN SELECT * FROM public.automation_deliveries WHERE status='delivering' AND NOT held
    AND locked_until<=now() FOR UPDATE SKIP LOCKED LOOP
    UPDATE public.automation_deliveries SET held=true,hold_reason='outcome_unknown' WHERE id=d.id;
    INSERT INTO public.automation_recovery_audit(delivery_id,organization_id,action,note)
      VALUES(d.id,d.organization_id,'classified','10-minute lease expired; receiver evidence required; no automatic resend');
    n:=n+1;
  END LOOP;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.p56_expire() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.p56_expire() TO service_role;

CREATE FUNCTION public.p56_finish(p_id uuid,p_token uuid,p_ok boolean,p_http integer DEFAULT NULL,
  p_error text DEFAULT NULL,p_reference text DEFAULT NULL,p_key_id text DEFAULT NULL)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE d public.automation_deliveries; state text; decision text;
BEGIN
  IF coalesce(auth.role(),'')<>'service_role' THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
  SELECT * INTO d FROM public.automation_deliveries WHERE id=p_id FOR UPDATE;
  IF d.id IS NULL THEN RETURN 'missing'; END IF;
  IF d.lease_token IS DISTINCT FROM p_token OR d.status<>'delivering' THEN RETURN 'stale'; END IF;
  IF d.held OR d.locked_until IS NULL OR d.locked_until<=now() THEN
    UPDATE public.automation_deliveries SET held=true,hold_reason='outcome_unknown' WHERE id=d.id;
    INSERT INTO public.automation_recovery_audit(delivery_id,organization_id,action,note)
      VALUES(d.id,d.organization_id,'classified',CASE WHEN p_ok THEN 'late success receipt; not accepted automatically' ELSE 'late failure receipt; not accepted automatically' END);
    RETURN 'outcome_unknown';
  END IF;
  state:=CASE WHEN p_ok THEN 'delivered' WHEN d.attempt_count>=d.max_attempts THEN 'dead' ELSE 'failed' END;
  decision:=CASE WHEN p_ok THEN 'none' WHEN state='dead' THEN 'dead' ELSE 'retry' END;
  INSERT INTO public.automation_delivery_attempts(delivery_id,event_id,organization_id,provider,attempt_number,
    signing_key_id,http_status,response_summary,failure_category,retry_decision,outcome,source)
  VALUES(d.id,d.event_id,d.organization_id,d.provider,d.attempt_count,p_key_id,p_http,left(p_error,500),
    CASE WHEN p_ok THEN 'none' WHEN p_http IS NULL THEN 'provider_unavailable' WHEN p_http=429 THEN 'rate_limited'
      WHEN p_http IN (401,403) THEN 'auth' ELSE 'rejected' END,decision,CASE WHEN p_ok THEN 'succeeded' ELSE 'failed' END,
    CASE WHEN d.replay_token IS NULL THEN 'dispatcher' ELSE 'replay' END);
  UPDATE public.automation_deliveries SET status=state,locked_until=NULL,lease_token=NULL,replay_token=NULL,
    last_status_code=p_http,last_error=CASE WHEN p_ok THEN NULL ELSE left(p_error,500) END,
    provider_reference=coalesce(p_reference,provider_reference),
    next_attempt_at=now()+make_interval(secs=>least(21600,(60*power(2,least(d.attempt_count-1,10)))::int)),
    completed_at=CASE WHEN state IN ('dead','delivered') THEN now() ELSE NULL END WHERE id=d.id;
  IF d.replay_token IS NOT NULL THEN
    INSERT INTO public.automation_recovery_audit(delivery_id,organization_id,action,note)
    VALUES(d.id,d.organization_id,CASE WHEN p_ok THEN 'replay_succeeded' ELSE 'replay_failed' END,'Replay completion');
  END IF;
  IF state='dead' OR (NOT p_ok AND d.attempt_count=3) THEN
    INSERT INTO public.automation_alerts(organization_id,workflow_id,delivery_id,kind,message)
    VALUES(d.organization_id,d.workflow_id,d.id,CASE WHEN state='dead' THEN 'delivery_dead' ELSE 'repeated_failures' END,'Delivery requires review');
  END IF;
  RETURN state;
END $$;
REVOKE ALL ON FUNCTION public.p56_finish(uuid,uuid,boolean,integer,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.p56_finish(uuid,uuid,boolean,integer,text,text,text) TO service_role;

-- Recovery is called through the authenticated user's client, never through an admin impersonation.
CREATE FUNCTION public.p56_recover(p_id uuid,p_org uuid,p_business uuid,p_action text,p_note text,p_evidence text DEFAULT NULL)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE d public.automation_deliveries; actor uuid:=auth.uid();
BEGIN
  IF actor IS NULL OR NOT coalesce(public.has_role(actor,'admin') OR public.p2_role(p_org) IN ('owner','admin'),false) THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
  PERFORM 1 FROM public.organization_memberships WHERE organization_id=p_org AND user_id=actor AND status='active' FOR SHARE;
  PERFORM 1 FROM public.user_roles WHERE user_id=actor AND role='admin' FOR SHARE;
  IF NOT coalesce(public.has_role(actor,'admin') OR public.p2_role(p_org) IN ('owner','admin'),false) THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
  IF length(trim(coalesce(p_note,'')))<8 THEN RAISE EXCEPTION 'recovery reason required'; END IF;
  SELECT * INTO d FROM public.automation_deliveries WHERE id=p_id AND organization_id=p_org AND business_id=p_business FOR UPDATE;
  IF d.id IS NULL THEN RAISE EXCEPTION 'delivery unavailable' USING ERRCODE='42501'; END IF;
  IF d.status IN ('delivered','succeeded','resolved','cancelled') THEN RETURN 'already_terminal'; END IF;
  IF d.status='delivering' AND NOT d.held THEN RETURN 'in_flight'; END IF;
  IF d.held AND length(trim(coalesce(p_evidence,'')))<8 THEN RAISE EXCEPTION 'receiver or disposition evidence required'; END IF;
  IF p_action='replay' THEN
    IF d.replay_token IS NOT NULL THEN RETURN 'already_requested'; END IF;
    UPDATE public.automation_deliveries SET status='queued',held=false,hold_reason=NULL,replay_token=gen_random_uuid(),
      lease_token=NULL,locked_until=NULL,next_attempt_at=now() WHERE id=d.id;
    INSERT INTO public.automation_recovery_audit(delivery_id,organization_id,action,actor_id,note)
      VALUES(d.id,d.organization_id,'replay_requested',actor,left(p_note||coalesce('; evidence: '||p_evidence,''),2000));
    RETURN 'replay_requested';
  ELSIF p_action IN ('dismiss','confirm') THEN
    IF p_action='confirm' AND length(trim(coalesce(p_evidence,'')))<8 THEN RAISE EXCEPTION 'receiver evidence required'; END IF;
    UPDATE public.automation_deliveries SET status=CASE WHEN p_action='confirm' THEN 'resolved' ELSE 'cancelled' END,
      held=true,hold_reason='admin_resolved',resolved_at=now(),resolved_by=actor,resolution_note=left(p_note,500),
      replay_token=NULL,lease_token=NULL,locked_until=NULL WHERE id=d.id;
    INSERT INTO public.automation_recovery_audit(delivery_id,organization_id,action,actor_id,note)
    VALUES(d.id,d.organization_id,CASE WHEN p_action='confirm' THEN 'resolved' ELSE 'dismissed' END,actor,
      left(p_note||coalesce('; evidence: '||p_evidence,''),2000));
    RETURN 'resolved';
  END IF;
  RAISE EXCEPTION 'unknown recovery action';
END $$;
REVOKE ALL ON FUNCTION public.p56_recover(uuid,uuid,uuid,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.p56_recover(uuid,uuid,uuid,text,text,text) TO authenticated;

-- Atomic side effect + stored response. Unique-key conflicts wait for the winning transaction.
-- No reclaimable processing lease: a crash rolls back BOTH the resource and the key.
CREATE FUNCTION public.p56_inbound(p_hash text,p_action text,p_key text,p_fingerprint text,p_body jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c public.n8n_service_credentials; k public.automation_idempotency_keys; biz uuid;
  resource uuid; response jsonb; scope text; mode text;
BEGIN
  IF coalesce(auth.role(),'')<>'service_role' THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
  SELECT dispatch_mode INTO mode FROM public.automation_control WHERE id=true FOR SHARE;
  IF mode<>'canonical' THEN RETURN jsonb_build_object('status',503,'body',jsonb_build_object('error','canonical_inactive')); END IF;
  IF length(p_key) NOT BETWEEN 8 AND 200 OR p_fingerprint !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'invalid idempotency input'; END IF;
  scope:=CASE p_action WHEN 'tasks.create' THEN 'tasks:write' WHEN 'tasks.update' THEN 'tasks:write'
    WHEN 'opportunities.create' THEN 'opportunities:write' WHEN 'workflow_results.create' THEN 'workflow_results:write' ELSE NULL END;
  IF scope IS NULL THEN RETURN jsonb_build_object('status',400,'body',jsonb_build_object('error','unknown_action')); END IF;
  SELECT * INTO c FROM public.n8n_service_credentials WHERE token_hash=p_hash FOR SHARE;
  biz:=(p_body->>'business_id')::uuid;
  PERFORM 1 FROM public.org_businesses b JOIN public.organizations o ON o.id=b.organization_id
    WHERE b.id=biz AND b.organization_id=c.organization_id FOR SHARE OF b,o;
  IF c.id IS NULL OR c.revoked_at IS NOT NULL OR c.expires_at<=now() OR NOT(scope=ANY(c.scopes))
    OR (c.business_id IS NOT NULL AND c.business_id<>biz)
    OR NOT EXISTS(SELECT 1 FROM public.org_businesses b JOIN public.organizations o ON o.id=b.organization_id
      WHERE b.id=biz AND b.organization_id=c.organization_id AND b.archived_at IS NULL AND o.status='active')
  THEN RETURN jsonb_build_object('status',403,'body',jsonb_build_object('error','scope_denied')); END IF;
  -- Serialise the same key even on expiry; keep the old response until its 30-day guarantee ends.
  PERFORM pg_advisory_xact_lock(hashtextextended(c.organization_id::text||c.id::text||p_action||p_key,0));
  SELECT * INTO k FROM public.automation_idempotency_keys WHERE organization_id=c.organization_id AND credential_id=c.id
    AND action=p_action AND idem_key=p_key FOR UPDATE;
  IF k.id IS NOT NULL AND (k.expires_at>now() OR k.status<>'completed') THEN
    IF k.request_fingerprint<>p_fingerprint OR k.business_id IS DISTINCT FROM biz THEN
      RETURN jsonb_build_object('status',409,'body',jsonb_build_object('error','idempotency_conflict')); END IF;
    IF k.status<>'completed' THEN RETURN jsonb_build_object('status',409,'body',jsonb_build_object('error','outcome_unknown')); END IF;
    RETURN jsonb_build_object('status',k.response_status,'body',k.response_body,'replayed',true);
  END IF;
  IF k.id IS NOT NULL THEN DELETE FROM public.automation_idempotency_keys WHERE id=k.id; END IF;
  INSERT INTO public.automation_idempotency_keys(organization_id,credential_id,business_id,action,idem_key,request_fingerprint)
    VALUES(c.organization_id,c.id,biz,p_action,p_key,p_fingerprint) RETURNING * INTO k;
  IF p_action='tasks.create' THEN
    IF length(trim(coalesce(p_body->>'title',''))) NOT BETWEEN 2 AND 200 THEN RAISE EXCEPTION 'invalid task title'; END IF;
    INSERT INTO public.org_tasks(organization_id,business_id,user_id,title,detail,priority,due_date,agent,status)
      VALUES(c.organization_id,biz,c.created_by,p_body->>'title',p_body->>'detail',coalesce((p_body->>'priority')::int,3),
        (p_body->>'due_date')::date,coalesce(p_body->>'agent','n8n'),'pending') RETURNING id INTO resource;
  ELSIF p_action='tasks.update' THEN
    UPDATE public.org_tasks SET title=coalesce(p_body->>'title',title),
      detail=CASE WHEN p_body?'detail' THEN p_body->>'detail' ELSE detail END,
      status=coalesce(p_body->>'status',status),priority=coalesce((p_body->>'priority')::int,priority),
      due_date=CASE WHEN p_body?'due_date' THEN (p_body->>'due_date')::date ELSE due_date END
    WHERE id=(p_body->>'task_id')::uuid AND organization_id=c.organization_id AND business_id=biz RETURNING id INTO resource;
  ELSIF p_action='opportunities.create' THEN
    IF length(trim(coalesce(p_body->>'title',''))) NOT BETWEEN 3 AND 240 THEN RAISE EXCEPTION 'invalid opportunity title'; END IF;
    INSERT INTO public.org_opportunities(organization_id,business_id,user_id,title,summary,score,source_url,source_agent)
    VALUES(c.organization_id,biz,c.created_by,p_body->>'title',p_body->>'summary',coalesce((p_body->>'score')::int,50),p_body->>'source_url','n8n') RETURNING id INTO resource;
  ELSE
    UPDATE public.automation_deliveries SET status=p_body->>'status',result=p_body->'result',completed_at=now(),
      provider_reference=coalesce(p_body->>'n8n_execution_id',provider_reference)
    WHERE id=(p_body->>'delivery_id')::uuid AND organization_id=c.organization_id AND business_id=biz
      AND status='delivered' AND NOT held RETURNING id INTO resource;
  END IF;
  response:=jsonb_build_object('id',resource);
  UPDATE public.automation_idempotency_keys SET status='completed',resource_id=resource,resource_type=p_action,
    response_status=CASE WHEN resource IS NULL THEN 404 WHEN p_action IN ('tasks.create','opportunities.create') THEN 201 ELSE 200 END,
    response_body=CASE WHEN resource IS NULL THEN jsonb_build_object('error','record_unavailable') ELSE response END,completed_at=now()
  WHERE id=k.id RETURNING * INTO k;
  RETURN jsonb_build_object('status',k.response_status,'body',k.response_body,'replayed',false);
END $$;
REVOKE ALL ON FUNCTION public.p56_inbound(text,text,text,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.p56_inbound(text,text,text,text,jsonb) TO service_role;

-- Manual only during HOLD. No schedule is introduced. Recovery audit is never deleted.
CREATE FUNCTION public.p56_cleanup() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e public.automation_events; removed integer:=0; idem integer:=0;
BEGIN
  IF coalesce(auth.role(),'')<>'service_role' THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
  FOR e IN SELECT * FROM public.automation_events x WHERE x.routed_at IS NOT NULL
    AND x.created_at<now()-make_interval(days=>(SELECT retain_days FROM public.automation_retention_policy WHERE record_kind='delivered_events'))
    FOR UPDATE SKIP LOCKED LOOP
    -- Lock child state before eligibility checks; concurrent recovery/native completion wins or we skip.
    BEGIN
      PERFORM 1 FROM public.automation_deliveries WHERE event_id=e.id FOR UPDATE NOWAIT;
      PERFORM 1 FROM public.automation_workflow_runs WHERE event_id=e.id FOR UPDATE NOWAIT;
    EXCEPTION WHEN lock_not_available THEN CONTINUE;
    END;
    IF EXISTS(SELECT 1 FROM public.automation_deliveries d WHERE d.event_id=e.id AND
      (d.held OR d.status NOT IN ('delivered','succeeded','resolved','cancelled') OR d.completed_at IS NULL
       OR d.completed_at>now()-interval '90 days'
       OR EXISTS(SELECT 1 FROM public.automation_recovery_audit a WHERE a.delivery_id=d.id)
       OR EXISTS(SELECT 1 FROM public.automation_alerts a WHERE a.delivery_id=d.id AND a.acknowledged_at IS NULL)))
      OR EXISTS(SELECT 1 FROM public.automation_workflow_runs r WHERE r.event_id=e.id AND r.status='running')
      OR EXISTS(SELECT 1 FROM public.automation_idempotency_keys k WHERE
        (k.resource_id IN(e.id,e.record_id) OR k.resource_id IN(SELECT id FROM public.automation_deliveries WHERE event_id=e.id))
        AND (k.expires_at>now() OR k.status<>'completed')) THEN CONTINUE; END IF;
    DELETE FROM public.automation_events WHERE id=e.id; removed:=removed+1;
  END LOOP;
  DELETE FROM public.automation_idempotency_keys k WHERE k.expires_at<=now() AND k.status='completed'
    AND NOT EXISTS(SELECT 1 FROM public.automation_workflow_runs r JOIN public.automation_events ev2 ON ev2.id=r.event_id
      WHERE r.status='running' AND k.resource_id IN(ev2.id,ev2.record_id))
    AND NOT EXISTS(SELECT 1 FROM public.automation_deliveries d WHERE k.resource_id IN(d.id,d.event_id)
      AND (d.held OR d.status IN ('queued','delivering','failed','dead')));
  GET DIAGNOSTICS idem=ROW_COUNT;
  INSERT INTO public.automation_cleanup_log(deleted,protected) VALUES(jsonb_build_object('events',removed,'idempotency',idem),
    jsonb_build_object('unresolved_deliveries',(SELECT count(*) FROM public.automation_deliveries WHERE held OR status IN ('queued','delivering','failed','dead'))));
  RETURN jsonb_build_object('events',removed,'idempotency',idem);
END $$;
REVOKE ALL ON FUNCTION public.p56_cleanup() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.p56_cleanup() TO service_role;

CREATE FUNCTION public.p56_hold_unknown(p_id uuid,p_token uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE d public.automation_deliveries;
BEGIN
  IF coalesce(auth.role(),'')<>'service_role' THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
  SELECT * INTO d FROM public.automation_deliveries WHERE id=p_id FOR UPDATE;
  IF d.id IS NULL OR d.status<>'delivering' OR d.lease_token IS DISTINCT FROM p_token THEN RETURN 'stale'; END IF;
  IF d.held THEN RETURN 'outcome_unknown'; END IF;
  UPDATE public.automation_deliveries SET held=true,hold_reason='outcome_unknown' WHERE id=d.id;
  INSERT INTO public.automation_recovery_audit(delivery_id,organization_id,action,note)
  VALUES(d.id,d.organization_id,'classified','Transport outcome unknown; no automatic resend');
  RETURN 'outcome_unknown';
END $$;
REVOKE ALL ON FUNCTION public.p56_hold_unknown(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.p56_hold_unknown(uuid,uuid) TO service_role;

-- Changing generation is not allowed while either queue still has unclassified in-flight work.
-- Entering cutover may stop new claims, but activation/resumption requires a successful drain.
CREATE FUNCTION public.p56_control_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF NEW.dispatch_mode=OLD.dispatch_mode OR NEW.dispatch_mode='cutover' THEN RETURN NEW; END IF;
  IF EXISTS(SELECT 1 FROM public.automation_deliveries WHERE status='delivering' AND NOT held)
    OR EXISTS(SELECT 1 FROM public.n8n_workflow_executions WHERE status='delivering') THEN
    RAISE EXCEPTION 'unclassified in-flight deliveries prevent generation switch';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER p56_control_drain BEFORE UPDATE OF dispatch_mode ON public.automation_control
FOR EACH ROW EXECUTE FUNCTION public.p56_control_guard();

-- P5.6 deterministic single-action runner; no user code, delays, branching or approvals.
CREATE FUNCTION public.p56_native(p_id uuid,p_token uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE d public.automation_deliveries; w public.automation_workflows; e public.automation_events;
  r public.automation_workflow_runs; c jsonb; a jsonb; matches boolean:=true; i integer:=0;
  resource uuid; failure boolean:=false;
BEGIN
  IF coalesce(auth.role(),'')<>'service_role' THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
  SELECT * INTO d FROM public.automation_deliveries WHERE id=p_id FOR UPDATE;
  IF d.id IS NULL OR d.lease_token IS DISTINCT FROM p_token OR d.status<>'delivering' OR d.held THEN RETURN jsonb_build_object('status','stale'); END IF;
  IF d.locked_until<=now() THEN PERFORM public.p56_hold_unknown(d.id,p_token); RETURN jsonb_build_object('status','outcome_unknown'); END IF;
  SELECT * INTO e FROM public.automation_events WHERE id=d.event_id FOR SHARE;
  SELECT * INTO w FROM public.automation_workflows WHERE id=d.workflow_id FOR SHARE;
  PERFORM 1 FROM public.org_businesses b JOIN public.organizations o ON o.id=b.organization_id
    WHERE b.id=d.business_id AND b.organization_id=d.organization_id FOR SHARE OF b,o;
  IF w.provider<>'native' OR NOT w.enabled OR w.trigger_event<>e.event_type
    OR e.organization_id<>d.organization_id OR e.business_id<>d.business_id
    OR NOT EXISTS(SELECT 1 FROM public.org_businesses b JOIN public.organizations o ON o.id=b.organization_id
      WHERE b.id=d.business_id AND b.organization_id=d.organization_id AND b.archived_at IS NULL AND o.status='active')
    OR (w.owner_kind='organisation' AND (w.organization_id<>d.organization_id OR (w.business_id IS NOT NULL AND w.business_id<>d.business_id)))
    OR (w.owner_kind='platform' AND NOT EXISTS(SELECT 1 FROM public.automation_workflow_opt_ins x
      WHERE x.workflow_id=w.id AND x.organization_id=d.organization_id AND x.business_id=d.business_id)) THEN
    PERFORM public.p56_finish(d.id,p_token,false,NULL,'scope_or_configuration_changed');
    RETURN jsonb_build_object('status','rejected');
  END IF;
  INSERT INTO public.automation_workflow_runs(workflow_id,workflow_version,event_id,organization_id,business_id)
    VALUES(w.id,w.version,e.id,e.organization_id,e.business_id) ON CONFLICT DO NOTHING RETURNING * INTO r;
  IF r.id IS NULL THEN
    SELECT * INTO r FROM public.automation_workflow_runs WHERE workflow_id=w.id AND workflow_version=w.version AND event_id=e.id;
    PERFORM public.p56_finish(d.id,p_token,r.status IN ('succeeded','skipped'),NULL,'existing_run');
    RETURN jsonb_build_object('status',r.status,'run_id',r.id,'replayed',true);
  END IF;
  BEGIN
    IF jsonb_typeof(w.conditions)<>'array' OR jsonb_typeof(w.actions)<>'array' OR jsonb_array_length(w.actions)<>1 THEN
      RAISE EXCEPTION 'unsupported workflow'; END IF;
    FOR c IN SELECT value FROM jsonb_array_elements(w.conditions) LOOP
      i:=i+1;
      IF c->>'type'='payload_equals' THEN matches:=coalesce(e.payload->(c->>'field')=c->'value',false);
      ELSIF c->>'type'='event_type' THEN matches:=e.event_type=c->>'value';
      ELSIF c->>'type'='business_equals' THEN matches:=e.business_id::text=c->>'value';
      ELSE RAISE EXCEPTION 'unsupported condition'; END IF;
      INSERT INTO public.automation_workflow_run_steps(run_id,organization_id,step_index,step_kind,step_type,outcome)
      VALUES(r.id,e.organization_id,i,'condition',c->>'type',CASE WHEN matches THEN 'passed' ELSE 'not_matched' END);
      EXIT WHEN NOT matches;
    END LOOP;
    IF matches THEN
      a:=w.actions->0;
      IF a->>'type'<>'create_task' OR length(trim(coalesce(a->>'title',''))) NOT BETWEEN 2 AND 200 THEN RAISE EXCEPTION 'unsupported action'; END IF;
      INSERT INTO public.org_tasks(organization_id,business_id,user_id,title,detail,priority,agent,status)
      VALUES(e.organization_id,e.business_id,w.created_by,a->>'title',a->>'detail',coalesce((a->>'priority')::int,3),'operations','pending') RETURNING id INTO resource;
      INSERT INTO public.automation_workflow_run_steps(run_id,organization_id,step_index,step_kind,step_type,outcome,resource_ref)
      VALUES(r.id,e.organization_id,1,'action','create_task','succeeded',resource);
    END IF;
  EXCEPTION WHEN OTHERS THEN
    failure:=true;
    INSERT INTO public.automation_workflow_run_steps(run_id,organization_id,step_index,step_kind,step_type,outcome,error)
    VALUES(r.id,e.organization_id,1,'action','validation','failed','workflow_action_failed');
  END;
  UPDATE public.automation_workflow_runs SET status=CASE WHEN failure THEN 'failed' WHEN matches THEN 'succeeded' ELSE 'skipped' END,
    error=CASE WHEN failure THEN 'workflow_action_failed' ELSE NULL END,skip_reason=CASE WHEN NOT matches THEN 'condition_not_matched' ELSE NULL END,
    completed_at=now() WHERE id=r.id;
  PERFORM public.p56_finish(d.id,p_token,NOT failure,NULL,CASE WHEN failure THEN 'workflow_action_failed' ELSE NULL END);
  RETURN jsonb_build_object('status',CASE WHEN failure THEN 'failed' WHEN matches THEN 'succeeded' ELSE 'skipped' END,'run_id',r.id,'resource_id',resource);
END $$;
REVOKE ALL ON FUNCTION public.p56_native(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.p56_native(uuid,uuid) TO service_role;
