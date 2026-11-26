-- APPROVAL-GATED candidate. DO NOT apply during HOLD. Preserves legacy sender module unchanged.
-- The exact original definition is in migration 0013 and must be backed up at activation.
CREATE OR REPLACE FUNCTION public.p5_claim_deliveries(p_limit int DEFAULT 25)
RETURNS SETOF public.n8n_workflow_executions LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE mode text;
BEGIN
  IF coalesce(auth.role(),'')<>'service_role' THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
  SELECT dispatch_mode INTO mode FROM public.automation_control WHERE id=true FOR SHARE;
  IF mode<>'legacy' THEN RETURN; END IF;
  RETURN QUERY UPDATE public.n8n_workflow_executions x SET status='delivering',locked_until=now()+interval '10 minutes',started_at=coalesce(x.started_at,now())
  WHERE x.id IN (SELECT d.id FROM public.n8n_workflow_executions d JOIN public.n8n_workflows w ON w.workflow_key=d.workflow_key
    WHERE w.enabled AND d.status IN ('queued','failed') AND d.next_attempt_at<=now()
      -- Rollback suppression: never resend a mapped event with a canonical attempt or uncertain outcome.
      AND NOT EXISTS(SELECT 1 FROM public.automation_deliveries c WHERE (c.legacy_id=d.id OR c.id=d.id)
        AND (c.attempt_count>0 OR c.held OR c.status IN ('delivered','succeeded','resolved','cancelled')))
      AND d.id NOT IN ('3368d7d2-5eda-4a3d-942a-ea7361499763'::uuid,'a4279639-858a-4952-b837-d1a92b50384b'::uuid,
        'e1c865b7-d99f-440d-9824-4cba42ea0b44'::uuid,'d3306b75-2c81-41c8-a932-d6a282f3c6c0'::uuid)
    ORDER BY d.next_attempt_at LIMIT greatest(1,least(p_limit,100)) FOR UPDATE OF d SKIP LOCKED) RETURNING x.*;
END $$;
REVOKE ALL ON FUNCTION public.p5_claim_deliveries(integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.p5_claim_deliveries(integer) TO service_role;
