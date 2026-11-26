CREATE OR REPLACE FUNCTION public.p1_admin_execution(p_business uuid,p_agent text,p_seconds integer,p_reset boolean,p_reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE owner_id uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
 IF p_agent IS NULL OR p_agent NOT IN ('ceo','scout','research','social','sales','content','finance','operations') THEN RAISE EXCEPTION 'Unknown agent'; END IF;
 IF p_reason IS NULL OR length(trim(p_reason))<5 OR length(p_reason)>500 THEN RAISE EXCEPTION 'Override reason required'; END IF;
 SELECT user_id INTO owner_id FROM public.businesses WHERE id=p_business; IF owner_id IS NULL THEN RAISE EXCEPTION 'Business unavailable'; END IF;
 IF NOT coalesce(p_reset,false) THEN
  IF p_seconds IS NULL OR p_seconds<1 OR p_seconds>86400 THEN RAISE EXCEPTION 'Duration must be between 1 and 86400 seconds'; END IF;
  INSERT INTO public.agent_execution_policies(agent_key,cooldown_seconds) VALUES(p_agent,p_seconds) ON CONFLICT(agent_key) DO UPDATE SET cooldown_seconds=excluded.cooldown_seconds,updated_at=clock_timestamp();
  INSERT INTO public.agent_execution_attempts(user_id,business_id,agent_key,outcome,actor_id,reason) VALUES(owner_id,p_business,p_agent,'policy_changed',auth.uid(),p_reason);
 ELSE
  UPDATE public.agent_execution_limits SET next_allowed_at=clock_timestamp(),updated_at=clock_timestamp() WHERE business_id=p_business AND agent_key=p_agent;
  INSERT INTO public.agent_execution_attempts(user_id,business_id,agent_key,outcome,actor_id,reason) VALUES(owner_id,p_business,p_agent,'admin_override',auth.uid(),p_reason);
 END IF;
END $$;
CREATE OR REPLACE FUNCTION public.p1_validate_profile_clock() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF NEW.wake_hour<0 OR NEW.wake_hour>23 OR NOT EXISTS(SELECT 1 FROM pg_timezone_names WHERE name=NEW.timezone) THEN RAISE EXCEPTION 'Set a valid timezone and wake hour in Settings'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER p1_profile_clock BEFORE INSERT OR UPDATE OF timezone,wake_hour ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.p1_validate_profile_clock();
CREATE OR REPLACE FUNCTION public.p1_commit_brief(p_user uuid,p_business uuid,p_date date,p_token uuid,p_output jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c public.brief_execution_claims; bid uuid; revision integer; item jsonb; role text; k text;
BEGIN
 PERFORM public.p1_assert_owner(p_user,p_business);
 SELECT * INTO c FROM public.brief_execution_claims WHERE user_id=p_user AND business_id=p_business AND business_date=p_date FOR UPDATE;
 IF NOT FOUND OR p_token IS NULL OR c.token IS DISTINCT FROM p_token OR c.state<>'running' OR c.lease_until IS NULL OR c.lease_until<=clock_timestamp() THEN RAISE EXCEPTION 'Brief execution expired. Please retry.'; END IF;
 LOCK TABLE public.agent_settings IN SHARE MODE;
 IF NOT public.p1_agent_enabled(p_user,'ceo') THEN RAISE EXCEPTION 'Avery was paused. No new brief was saved.'; END IF;
 IF jsonb_typeof(p_output) IS DISTINCT FROM 'object' OR jsonb_typeof(p_output->'todays_three') IS DISTINCT FROM 'array' OR jsonb_typeof(p_output->'tasks') IS DISTINCT FROM 'array' OR jsonb_typeof(p_output->'opportunities') IS DISTINCT FROM 'array' OR jsonb_typeof(p_output->'revenue_snapshot') IS DISTINCT FROM 'object' OR jsonb_typeof(p_output->'summary') IS DISTINCT FROM 'string' THEN RAISE EXCEPTION 'Invalid brief output'; END IF;
 IF jsonb_array_length(p_output->'todays_three')>3 OR jsonb_array_length(p_output->'tasks')>6 OR jsonb_array_length(p_output->'opportunities')>6 OR length(p_output->>'summary')>20000 THEN RAISE EXCEPTION 'Invalid brief limits'; END IF;
 PERFORM set_config('app.p1_internal_write','true',true);
 INSERT INTO public.briefs(user_id,business_id,brief_date,status,summary,top_opportunity,biggest_risk,todays_three,revenue_snapshot,generation_revision) VALUES(p_user,p_business,p_date,'ready',p_output->>'summary',p_output->>'top_opportunity',p_output->>'biggest_risk',p_output->'todays_three',p_output->'revenue_snapshot',1) ON CONFLICT(user_id,brief_date) DO UPDATE SET business_id=excluded.business_id,status='ready',summary=excluded.summary,top_opportunity=excluded.top_opportunity,biggest_risk=excluded.biggest_risk,todays_three=excluded.todays_three,revenue_snapshot=excluded.revenue_snapshot,generation_revision=public.briefs.generation_revision+1 RETURNING id,generation_revision INTO bid,revision;
 PERFORM public.p1_save_opportunities(p_user,p_business,p_output->'opportunities',bid);
 PERFORM set_config('app.p1_internal_write','true',true);
 FOR item IN SELECT value FROM jsonb_array_elements(p_output->'tasks') LOOP
  role:=public.p1_agent_role(item->>'agent'); IF NOT public.p1_agent_enabled(p_user,role) THEN CONTINUE; END IF;
  IF length(trim(coalesce(item->>'title','')))=0 OR length(item->>'title')>500 OR length(coalesce(item->>'detail',''))>20000 OR jsonb_typeof(item->'priority') IS DISTINCT FROM 'number' THEN RAISE EXCEPTION 'Invalid task content'; END IF;
  k:=role||':'||md5(lower(regexp_replace(trim(item->>'title'),'\s+',' ','g')));
  INSERT INTO public.tasks(user_id,brief_id,title,detail,agent,priority,status,generated_key,generation_revision) VALUES(p_user,bid,item->>'title',item->>'detail',role,greatest(1,least(5,round((item->>'priority')::numeric)::integer)),'pending',k,revision) ON CONFLICT(brief_id,generated_key) WHERE generated_key IS NOT NULL DO UPDATE SET generation_revision=excluded.generation_revision;
 END LOOP;
 UPDATE public.tasks SET status='archived' WHERE user_id=p_user AND brief_id=bid AND generated_key IS NOT NULL AND generation_revision<revision AND status='pending' AND NOT manually_modified;
 INSERT INTO public.agent_logs(user_id,brief_id,agent,action,detail) VALUES(p_user,bid,'Avery','generated_brief','Saved daily briefing and enabled-agent assignments atomically.');
 UPDATE public.brief_execution_claims SET state='succeeded',lease_until=NULL,updated_at=clock_timestamp() WHERE user_id=p_user AND business_date=p_date AND token=p_token;
 PERFORM set_config('app.p1_internal_write','false',true);
 RETURN bid;
END $$;