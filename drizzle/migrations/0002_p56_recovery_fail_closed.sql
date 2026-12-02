CREATE OR REPLACE FUNCTION public.p56_recover(p_id uuid,p_org uuid,p_business uuid,p_action text,p_note text,p_evidence text DEFAULT NULL)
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