ALTER TABLE public.agent_executions DROP CONSTRAINT IF EXISTS agent_executions_status_check;
ALTER TABLE public.agent_executions ADD CONSTRAINT agent_executions_status_check CHECK (status = ANY (ARRAY['running','success','no_results','paused','unavailable','rate_limited','failed','rejected','abandoned','unknown']));

CREATE OR REPLACE FUNCTION public.p4_block_ambiguous_retry()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF NEW.retry_of IS NOT NULL AND EXISTS(SELECT 1 FROM public.agent_executions WHERE id=NEW.retry_of AND status='unknown') THEN
    RAISE EXCEPTION 'This run has an unknown outcome and needs manual review before any retry' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS p4_block_ambiguous_retry ON public.agent_executions;
CREATE TRIGGER p4_block_ambiguous_retry BEFORE INSERT ON public.agent_executions FOR EACH ROW EXECUTE FUNCTION public.p4_block_ambiguous_retry();

CREATE OR REPLACE FUNCTION public.p4_reconcile_stale_executions(p_org uuid, p_business uuid, p_minutes integer DEFAULT 30)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE n integer; mins integer := greatest(coalesce(p_minutes,30),30);
BEGIN
  PERFORM public.p4_assert_scope(p_org, p_business);
  WITH stale AS (
    UPDATE public.agent_executions SET status='unknown', error_code='LEASE_EXPIRED',
      output_summary=left(coalesce(output_summary||' | ','')||'Reconciled: no outcome recorded within '||mins||' minutes; outcome unknown, manual review required.',1000),
      completed_at=now(), duration_ms=(extract(epoch FROM now()-started_at)*1000)::int
    WHERE organization_id=p_org AND business_id=p_business AND status='running' AND started_at < now()-make_interval(mins=>mins)
    RETURNING id, organization_id, business_id, agent_key, parent_execution_id)
  INSERT INTO public.agent_events(organization_id,business_id,from_execution_id,to_execution_id,from_agent,to_agent,kind,payload)
  SELECT s.organization_id,s.business_id,s.id,p.id,s.agent_key,p.agent_key,'failure',jsonb_build_object('status','unknown','error_code','LEASE_EXPIRED')
  FROM stale s JOIN public.agent_executions p ON p.id=s.parent_execution_id;
  SELECT count(*) INTO n FROM public.agent_executions WHERE organization_id=p_org AND business_id=p_business AND status='unknown' AND error_code='LEASE_EXPIRED' AND completed_at >= now() - interval '1 second';
  RETURN n;
END $$;
REVOKE EXECUTE ON FUNCTION public.p4_reconcile_stale_executions(uuid,uuid,integer) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.p4_reconcile_stale_executions(uuid,uuid,integer) TO authenticated, service_role;

ALTER VIEW public.automation_platform_workflow_directory SET (security_invoker = true);