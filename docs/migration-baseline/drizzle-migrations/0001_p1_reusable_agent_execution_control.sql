CREATE TABLE public.agent_execution_policies(agent_key text PRIMARY KEY CHECK(agent_key IN ('ceo','scout','research','social','sales','content','finance','operations')),cooldown_seconds integer NOT NULL DEFAULT 900 CHECK(cooldown_seconds BETWEEN 1 AND 86400),updated_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.agent_execution_policies TO authenticated;
GRANT ALL ON public.agent_execution_policies TO service_role;
ALTER TABLE public.agent_execution_policies ENABLE ROW LEVEL SECURITY;
CREATE POLICY "signed in reads execution policies" ON public.agent_execution_policies FOR SELECT TO authenticated USING(true);
CREATE TABLE public.agent_execution_limits(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),organization_id uuid,business_id uuid NOT NULL REFERENCES public.businesses(id),user_id uuid NOT NULL,agent_key text NOT NULL CHECK(agent_key IN ('ceo','scout','research','social','sales','content','finance','operations')),last_started_at timestamptz,next_allowed_at timestamptz,execution_token uuid,updated_at timestamptz NOT NULL DEFAULT now(),UNIQUE(business_id,agent_key));
GRANT SELECT ON public.agent_execution_limits TO authenticated;
GRANT ALL ON public.agent_execution_limits TO service_role;
ALTER TABLE public.agent_execution_limits ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owner reads agent execution timing" ON public.agent_execution_limits FOR SELECT TO authenticated USING(auth.uid()=user_id AND EXISTS(SELECT 1 FROM public.businesses b WHERE b.id=business_id AND b.user_id=auth.uid()));
CREATE INDEX agent_execution_limits_user_idx ON public.agent_execution_limits(user_id,business_id);
CREATE TABLE public.agent_execution_attempts(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL,business_id uuid NOT NULL REFERENCES public.businesses(id),agent_key text NOT NULL,attempted_at timestamptz NOT NULL DEFAULT now(),outcome text NOT NULL CHECK(outcome IN ('allowed','rejected','success','no_results','failed','paused','admin_override','policy_changed')),execution_token uuid,actor_id uuid,reason text);
GRANT SELECT ON public.agent_execution_attempts TO authenticated;
GRANT ALL ON public.agent_execution_attempts TO service_role;
ALTER TABLE public.agent_execution_attempts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owner reads execution history" ON public.agent_execution_attempts FOR SELECT TO authenticated USING(auth.uid()=user_id);
CREATE INDEX agent_execution_attempts_business_time_idx ON public.agent_execution_attempts(business_id,attempted_at DESC);
CREATE OR REPLACE FUNCTION public.p1_reserve_agent(p_user uuid,p_business uuid,p_agent text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE slot public.agent_execution_limits; duration integer; v_now timestamptz; new_token uuid;
BEGIN
 PERFORM public.p1_assert_owner(p_user,p_business);
 IF p_agent NOT IN ('ceo','scout','research','social','sales','content','finance','operations') OR p_agent IS NULL THEN RAISE EXCEPTION 'Unknown agent'; END IF;
 LOCK TABLE public.agent_settings IN SHARE MODE;
 IF NOT public.p1_agent_enabled(p_user,p_agent) THEN RETURN jsonb_build_object('allowed',false,'paused',true); END IF;
 INSERT INTO public.agent_execution_limits(user_id,business_id,agent_key) VALUES(p_user,p_business,p_agent) ON CONFLICT(business_id,agent_key) DO NOTHING;
 SELECT * INTO slot FROM public.agent_execution_limits WHERE business_id=p_business AND agent_key=p_agent FOR UPDATE;
 v_now:=clock_timestamp();
 IF slot.next_allowed_at>v_now THEN
  INSERT INTO public.agent_execution_attempts(user_id,business_id,agent_key,outcome,actor_id) VALUES(p_user,p_business,p_agent,'rejected',auth.uid());
  RETURN jsonb_build_object('allowed',false,'paused',false,'nextAllowedAt',slot.next_allowed_at,'lastStartedAt',slot.last_started_at,'serverNow',v_now,'retryAfterSeconds',greatest(1,ceil(extract(epoch FROM(slot.next_allowed_at-v_now)))));
 END IF;
 SELECT cooldown_seconds INTO duration FROM public.agent_execution_policies WHERE agent_key=p_agent;
 duration:=coalesce(duration,900); new_token:=gen_random_uuid();
 UPDATE public.agent_execution_limits SET last_started_at=v_now,next_allowed_at=v_now+make_interval(secs=>duration),execution_token=new_token,updated_at=v_now WHERE business_id=p_business AND agent_key=p_agent;
 INSERT INTO public.agent_execution_attempts(user_id,business_id,agent_key,outcome,execution_token,actor_id) VALUES(p_user,p_business,p_agent,'allowed',new_token,auth.uid());
 RETURN jsonb_build_object('allowed',true,'token',new_token,'nextAllowedAt',v_now+make_interval(secs=>duration),'lastStartedAt',v_now,'serverNow',v_now);
END $$;
REVOKE ALL ON FUNCTION public.p1_reserve_agent(uuid,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.p1_reserve_agent(uuid,uuid,text) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.p1_finish_agent(p_user uuid,p_business uuid,p_agent text,p_token uuid,p_outcome text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM public.p1_assert_owner(p_user,p_business);
 IF p_outcome IS NULL OR p_outcome NOT IN ('success','no_results','failed','paused') THEN RAISE EXCEPTION 'Invalid outcome'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.agent_execution_attempts WHERE business_id=p_business AND user_id=p_user AND agent_key=p_agent AND execution_token=p_token AND outcome='allowed') THEN RAISE EXCEPTION 'Unknown execution'; END IF;
 INSERT INTO public.agent_execution_attempts(user_id,business_id,agent_key,outcome,execution_token,actor_id) VALUES(p_user,p_business,p_agent,p_outcome,p_token,auth.uid());
END $$;
REVOKE ALL ON FUNCTION public.p1_finish_agent(uuid,uuid,text,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.p1_finish_agent(uuid,uuid,text,uuid,text) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.p1_admin_execution(p_business uuid,p_agent text,p_seconds integer,p_reset boolean,p_reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE owner_id uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
 IF p_agent IS NULL OR p_agent NOT IN ('ceo','scout','research','social','sales','content','finance','operations') THEN RAISE EXCEPTION 'Unknown agent'; END IF;
 IF p_reason IS NULL OR length(trim(p_reason))<5 OR length(p_reason)>500 THEN RAISE EXCEPTION 'Override reason required'; END IF;
 SELECT user_id INTO owner_id FROM public.businesses WHERE id=p_business; IF owner_id IS NULL THEN RAISE EXCEPTION 'Business unavailable'; END IF;
 IF p_seconds IS NOT NULL THEN
  IF p_seconds<1 OR p_seconds>86400 THEN RAISE EXCEPTION 'Duration must be between 1 and 86400 seconds'; END IF;
  INSERT INTO public.agent_execution_policies(agent_key,cooldown_seconds) VALUES(p_agent,p_seconds) ON CONFLICT(agent_key) DO UPDATE SET cooldown_seconds=excluded.cooldown_seconds,updated_at=clock_timestamp();
  INSERT INTO public.agent_execution_attempts(user_id,business_id,agent_key,outcome,actor_id,reason) VALUES(owner_id,p_business,p_agent,'policy_changed',auth.uid(),p_reason);
 END IF;
 IF p_reset THEN
  UPDATE public.agent_execution_limits SET next_allowed_at=clock_timestamp(),updated_at=clock_timestamp() WHERE business_id=p_business AND agent_key=p_agent;
  INSERT INTO public.agent_execution_attempts(user_id,business_id,agent_key,outcome,actor_id,reason) VALUES(owner_id,p_business,p_agent,'admin_override',auth.uid(),p_reason);
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.p1_admin_execution(uuid,text,integer,boolean,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.p1_admin_execution(uuid,text,integer,boolean,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.p1_claim_brief(p_user uuid,p_business uuid,p_date date,p_regenerate boolean DEFAULT false) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c public.brief_execution_claims; existing_id uuid; new_token uuid; v_now timestamptz;
BEGIN
 PERFORM public.p1_assert_owner(p_user,p_business);
 IF p_date IS NULL THEN RAISE EXCEPTION 'Business date required'; END IF;
 IF NOT public.p1_agent_enabled(p_user,'ceo') THEN RAISE EXCEPTION 'Avery is paused'; END IF;
 INSERT INTO public.brief_execution_claims(user_id,business_id,business_date) VALUES(p_user,p_business,p_date) ON CONFLICT(user_id,business_date) DO NOTHING;
 SELECT * INTO c FROM public.brief_execution_claims WHERE user_id=p_user AND business_date=p_date FOR UPDATE;
 v_now:=clock_timestamp();
 IF c.state='running' AND c.lease_until>v_now THEN RETURN jsonb_build_object('status','in_progress','retryAt',c.lease_until); END IF;
 SELECT id INTO existing_id FROM public.briefs WHERE user_id=p_user AND brief_date=p_date AND status='ready';
 IF existing_id IS NOT NULL AND NOT coalesce(p_regenerate,false) THEN RETURN jsonb_build_object('status','reused','briefId',existing_id); END IF;
 new_token:=gen_random_uuid();
 UPDATE public.brief_execution_claims SET business_id=p_business,token=new_token,state='running',lease_until=v_now+interval '15 minutes',updated_at=v_now WHERE user_id=p_user AND business_date=p_date;
 RETURN jsonb_build_object('status','claimed','token',new_token);
END $$;
COMMENT ON COLUMN public.agent_execution_limits.organization_id IS 'Reserved for future verified organisation tenancy; intentionally null in P1. Business ownership is authoritative.';
COMMENT ON TABLE public.agent_execution_policies IS 'Missing agent policy uses the explicit 900-second default in p1_reserve_agent; only verified administrators can change policy.';