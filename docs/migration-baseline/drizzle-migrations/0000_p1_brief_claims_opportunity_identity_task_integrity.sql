CREATE OR REPLACE FUNCTION public.p1_agent_role(value text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
 SELECT CASE lower(trim(value)) WHEN 'avery' THEN 'ceo' WHEN 'chief executive' THEN 'ceo' WHEN 'rhea' THEN 'scout' WHEN 'opportunity scout' THEN 'scout' WHEN 'iris' THEN 'research' WHEN 'head of research' THEN 'research' WHEN 'nova' THEN 'social' WHEN 'head of social intelligence' THEN 'social' WHEN 'marcus' THEN 'sales' WHEN 'head of revenue' THEN 'sales' WHEN 'juno' THEN 'content' WHEN 'marketing director' THEN 'content' WHEN 'elena' THEN 'finance' WHEN 'chief financial officer' THEN 'finance' WHEN 'theo' THEN 'operations' WHEN 'chief operating officer' THEN 'operations' ELSE CASE WHEN lower(trim(value)) IN ('ceo','scout','research','social','sales','content','finance','operations') THEN lower(trim(value)) END END
$$;
CREATE OR REPLACE FUNCTION public.p1_assert_owner(p_user uuid, p_business uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF coalesce(auth.role(),'') <> 'service_role' AND auth.uid() IS DISTINCT FROM p_user THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.businesses WHERE id=p_business AND user_id=p_user) THEN RAISE EXCEPTION 'Business unavailable' USING ERRCODE='42501'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.p1_assert_owner(uuid,uuid) FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE FUNCTION public.p1_agent_enabled(p_user uuid, p_agent text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT public.p1_agent_role(p_agent) IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.agent_settings WHERE user_id=p_user AND public.p1_agent_role(agent)=public.p1_agent_role(p_agent) AND enabled=false)
$$;
REVOKE ALL ON FUNCTION public.p1_agent_enabled(uuid,text) FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE FUNCTION public.p1_canonical_url(value text) RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE raw text; base text; query_text text; query_clean text; m text[];
BEGIN
 IF value IS NULL OR length(value)>4096 THEN RETURN NULL; END IF;
 raw:=split_part(trim(value),'#',1);
 m:=regexp_match(raw,'^(https?)://([^/?#]+)([^?#]*)(?:\?(.*))?$','i');
 IF m IS NULL OR m[2] LIKE '%@%' OR m[2] ~ '[[:space:]]' THEN RETURN NULL; END IF;
 base:=lower(m[1])||'://'||regexp_replace(lower(m[2]),CASE WHEN lower(m[1])='https' THEN ':443$' ELSE ':80$' END,'')||coalesce(nullif(m[3],''),'/');
 query_text:=m[4];
 SELECT string_agg(item,'&' ORDER BY split_part(item,'=',1) COLLATE "C", ord) INTO query_clean FROM unnest(string_to_array(query_text,'&')) WITH ORDINALITY AS q(item,ord) WHERE item<>'' AND split_part(item,'=',1) !~* '^(utm_.*|fbclid|gclid|dclid|msclkid|mc_cid|mc_eid)$';
 RETURN base||CASE WHEN query_clean IS NULL THEN '' ELSE '?'||query_clean END;
END $$;
ALTER TABLE public.opportunities ADD COLUMN business_id uuid REFERENCES public.businesses(id), ADD COLUMN source_url text, ADD COLUMN source_key text, ADD COLUMN identity_active boolean NOT NULL DEFAULT true, ADD COLUMN discovered_at timestamptz NOT NULL DEFAULT now(), ADD COLUMN last_seen_at timestamptz NOT NULL DEFAULT now(), ADD COLUMN content_edited boolean NOT NULL DEFAULT false;
UPDATE public.opportunities o SET business_id=(SELECT b.id FROM public.businesses b WHERE b.user_id=o.user_id ORDER BY b.created_at DESC,b.id LIMIT 1), discovered_at=o.created_at, last_seen_at=o.created_at, source_url=public.p1_canonical_url(coalesce(o.payload->>'source_url',(regexp_match(o.summary,'Source:\s*(https?://\S+)'))[1]));
UPDATE public.opportunities SET source_key=CASE WHEN source_url IS NOT NULL THEN 'url:'||source_url ELSE 'proposal:'||coalesce(public.p1_agent_role(source_agent),'unknown')||':'||md5(lower(regexp_replace(trim(title),'\s+',' ','g'))) END;
WITH ranked AS(SELECT id,row_number() OVER(PARTITION BY business_id,source_key ORDER BY (status<>'new') DESC,created_at,id) AS n FROM public.opportunities WHERE business_id IS NOT NULL) UPDATE public.opportunities o SET identity_active=false FROM ranked r WHERE o.id=r.id AND r.n>1;
CREATE UNIQUE INDEX opportunities_business_source_unique ON public.opportunities(business_id,source_key) WHERE identity_active AND business_id IS NOT NULL AND source_key IS NOT NULL;
ALTER TABLE public.tasks ADD COLUMN generated_key text, ADD COLUMN generation_revision integer, ADD COLUMN manually_modified boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX tasks_brief_generated_key_unique ON public.tasks(brief_id,generated_key) WHERE generated_key IS NOT NULL;
ALTER TABLE public.tasks ADD CONSTRAINT tasks_supported_status CHECK(status IN ('pending','in_progress','blocked','done','archived')) NOT VALID;
ALTER TABLE public.tasks VALIDATE CONSTRAINT tasks_supported_status;
ALTER TABLE public.briefs ADD COLUMN business_id uuid REFERENCES public.businesses(id), ADD COLUMN generation_revision integer NOT NULL DEFAULT 0;
UPDATE public.briefs f SET business_id=(SELECT b.id FROM public.businesses b WHERE b.user_id=f.user_id ORDER BY b.created_at DESC,b.id LIMIT 1);
CREATE TABLE public.brief_execution_claims(user_id uuid NOT NULL,business_id uuid NOT NULL REFERENCES public.businesses(id),business_date date NOT NULL,token uuid,state text NOT NULL DEFAULT 'failed' CHECK(state IN ('running','succeeded','failed')),lease_until timestamptz,updated_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(user_id,business_date),UNIQUE(business_id,business_date));
GRANT SELECT ON public.brief_execution_claims TO authenticated;
GRANT ALL ON public.brief_execution_claims TO service_role;
ALTER TABLE public.brief_execution_claims ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owner reads brief execution" ON public.brief_execution_claims FOR SELECT TO authenticated USING(auth.uid()=user_id);
CREATE OR REPLACE FUNCTION public.p1_mark_manual_edit() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF coalesce(current_setting('app.p1_internal_write',true),'')<>'true' THEN
  IF TG_TABLE_NAME='tasks' THEN NEW.manually_modified:=true;
  ELSIF (NEW.title,NEW.summary,NEW.score) IS DISTINCT FROM (OLD.title,OLD.summary,OLD.score) THEN NEW.content_edited:=true; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER p1_task_manual_edit BEFORE UPDATE ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.p1_mark_manual_edit();
CREATE OR REPLACE FUNCTION public.p1_opportunity_identity() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF NEW.business_id IS NULL THEN SELECT id INTO NEW.business_id FROM public.businesses WHERE user_id=NEW.user_id ORDER BY created_at DESC,id LIMIT 1; END IF;
 IF NEW.business_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.businesses WHERE id=NEW.business_id AND user_id=NEW.user_id) THEN RAISE EXCEPTION 'Business ownership mismatch' USING ERRCODE='42501'; END IF;
 IF TG_OP='UPDATE' AND (NEW.business_id,NEW.user_id) IS DISTINCT FROM (OLD.business_id,OLD.user_id) THEN RAISE EXCEPTION 'Opportunity ownership cannot change'; END IF;
 IF TG_OP='INSERT' THEN
  NEW.source_url:=public.p1_canonical_url(coalesce(NEW.source_url,NEW.payload->>'source_url',(regexp_match(NEW.summary,'Source:\s*(https?://\S+)'))[1]));
  NEW.source_key:=CASE WHEN NEW.source_url IS NOT NULL THEN 'url:'||NEW.source_url ELSE 'proposal:'||coalesce(public.p1_agent_role(NEW.source_agent),'unknown')||':'||md5(lower(regexp_replace(trim(NEW.title),'\s+',' ','g'))) END;
  NEW.identity_active:=true;
 ELSE
  NEW.source_url:=OLD.source_url; NEW.source_key:=OLD.source_key; NEW.identity_active:=OLD.identity_active;
  IF coalesce(current_setting('app.p1_internal_write',true),'')<>'true' AND (NEW.title,NEW.summary,NEW.score) IS DISTINCT FROM (OLD.title,OLD.summary,OLD.score) THEN NEW.content_edited:=true; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER p1_opportunity_identity BEFORE INSERT OR UPDATE ON public.opportunities FOR EACH ROW EXECUTE FUNCTION public.p1_opportunity_identity();
CREATE OR REPLACE FUNCTION public.p1_claim_brief(p_user uuid,p_business uuid,p_date date,p_regenerate boolean DEFAULT false) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c public.brief_execution_claims; existing_id uuid; new_token uuid; current_time timestamptz:=clock_timestamp();
BEGIN
 PERFORM public.p1_assert_owner(p_user,p_business);
 IF p_date IS NULL THEN RAISE EXCEPTION 'Business date required'; END IF;
 IF NOT public.p1_agent_enabled(p_user,'ceo') THEN RAISE EXCEPTION 'Avery is paused'; END IF;
 INSERT INTO public.brief_execution_claims(user_id,business_id,business_date) VALUES(p_user,p_business,p_date) ON CONFLICT(user_id,business_date) DO NOTHING;
 SELECT * INTO c FROM public.brief_execution_claims WHERE user_id=p_user AND business_date=p_date FOR UPDATE;
 IF c.state='running' AND c.lease_until>current_time THEN RETURN jsonb_build_object('status','in_progress','retryAt',c.lease_until); END IF;
 SELECT id INTO existing_id FROM public.briefs WHERE user_id=p_user AND brief_date=p_date AND status='ready';
 IF existing_id IS NOT NULL AND NOT p_regenerate THEN RETURN jsonb_build_object('status','reused','briefId',existing_id); END IF;
 new_token:=gen_random_uuid();
 UPDATE public.brief_execution_claims SET business_id=p_business,token=new_token,state='running',lease_until=current_time+interval '15 minutes',updated_at=current_time WHERE user_id=p_user AND business_date=p_date;
 RETURN jsonb_build_object('status','claimed','token',new_token);
END $$;
REVOKE ALL ON FUNCTION public.p1_claim_brief(uuid,uuid,date,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.p1_claim_brief(uuid,uuid,date,boolean) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.p1_release_brief(p_user uuid,p_business uuid,p_date date,p_token uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM public.p1_assert_owner(p_user,p_business);
 UPDATE public.brief_execution_claims SET state='failed',lease_until=NULL,updated_at=clock_timestamp() WHERE user_id=p_user AND business_id=p_business AND business_date=p_date AND token=p_token AND state='running';
END $$;
REVOKE ALL ON FUNCTION public.p1_release_brief(uuid,uuid,date,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.p1_release_brief(uuid,uuid,date,uuid) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.p1_save_opportunities(p_user uuid,p_business uuid,p_items jsonb,p_brief uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE item jsonb; role text; canonical text; k text; inserted_count integer:=0; touched_count integer:=0; found_id uuid; affected integer;
BEGIN
 PERFORM public.p1_assert_owner(p_user,p_business);
 IF jsonb_typeof(p_items)<>'array' OR jsonb_array_length(p_items)>32 THEN RAISE EXCEPTION 'Invalid opportunities'; END IF;
 IF p_brief IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.briefs WHERE id=p_brief AND user_id=p_user AND business_id=p_business) THEN RAISE EXCEPTION 'Brief unavailable'; END IF;
 LOCK TABLE public.agent_settings IN SHARE MODE;
 PERFORM set_config('app.p1_internal_write','true',true);
 FOR item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
  role:=public.p1_agent_role(item->>'source_agent');
  IF NOT public.p1_agent_enabled(p_user,role) THEN CONTINUE; END IF;
  IF length(trim(coalesce(item->>'title','')))=0 OR length(item->>'title')>500 OR length(coalesce(item->>'summary',''))>20000 THEN RAISE EXCEPTION 'Invalid opportunity content'; END IF;
  canonical:=public.p1_canonical_url(item->>'source_url');
  k:=CASE WHEN canonical IS NOT NULL THEN 'url:'||canonical ELSE 'proposal:'||role||':'||md5(lower(regexp_replace(trim(item->>'title'),'\s+',' ','g'))) END;
  found_id:=NULL;
  INSERT INTO public.opportunities(user_id,business_id,brief_id,title,summary,source_agent,score,source_url,source_key,payload) VALUES(p_user,p_business,p_brief,item->>'title',item->>'summary',role,greatest(0,least(100,(item->>'score')::numeric)),canonical,k,jsonb_build_object('source_url',canonical,'category',item->>'category')) ON CONFLICT(business_id,source_key) WHERE identity_active AND business_id IS NOT NULL AND source_key IS NOT NULL DO NOTHING RETURNING id INTO found_id;
  IF found_id IS NOT NULL THEN inserted_count:=inserted_count+1;
  ELSE
   UPDATE public.opportunities SET last_seen_at=clock_timestamp(),title=CASE WHEN status='new' AND NOT content_edited THEN item->>'title' ELSE title END,summary=CASE WHEN status='new' AND NOT content_edited THEN item->>'summary' ELSE summary END,score=CASE WHEN status='new' AND NOT content_edited THEN greatest(0,least(100,(item->>'score')::numeric)) ELSE score END WHERE business_id=p_business AND source_key=k AND identity_active;
   GET DIAGNOSTICS affected=ROW_COUNT; touched_count:=touched_count+affected;
  END IF;
 END LOOP;
 PERFORM set_config('app.p1_internal_write','false',true);
 RETURN jsonb_build_object('inserted',inserted_count,'updated',touched_count);
END $$;
REVOKE ALL ON FUNCTION public.p1_save_opportunities(uuid,uuid,jsonb,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.p1_save_opportunities(uuid,uuid,jsonb,uuid) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.p1_commit_brief(p_user uuid,p_business uuid,p_date date,p_token uuid,p_output jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c public.brief_execution_claims; bid uuid; revision integer; item jsonb; role text; k text;
BEGIN
 PERFORM public.p1_assert_owner(p_user,p_business);
 SELECT * INTO c FROM public.brief_execution_claims WHERE user_id=p_user AND business_id=p_business AND business_date=p_date FOR UPDATE;
 IF c.token IS DISTINCT FROM p_token OR c.state<>'running' OR c.lease_until IS NULL OR c.lease_until<=clock_timestamp() THEN RAISE EXCEPTION 'Brief execution expired. Please retry.'; END IF;
 LOCK TABLE public.agent_settings IN SHARE MODE;
 IF NOT public.p1_agent_enabled(p_user,'ceo') THEN RAISE EXCEPTION 'Avery was paused. No new brief was saved.'; END IF;
 IF jsonb_typeof(p_output->'todays_three')<>'array' OR jsonb_array_length(p_output->'todays_three')>3 OR jsonb_typeof(p_output->'tasks')<>'array' OR jsonb_array_length(p_output->'tasks')>6 OR jsonb_typeof(p_output->'opportunities')<>'array' OR jsonb_array_length(p_output->'opportunities')>6 THEN RAISE EXCEPTION 'Invalid brief output'; END IF;
 IF length(coalesce(p_output->>'summary',''))>20000 THEN RAISE EXCEPTION 'Invalid brief summary'; END IF;
 PERFORM set_config('app.p1_internal_write','true',true);
 INSERT INTO public.briefs(user_id,business_id,brief_date,status,summary,top_opportunity,biggest_risk,todays_three,revenue_snapshot,generation_revision) VALUES(p_user,p_business,p_date,'ready',p_output->>'summary',p_output->>'top_opportunity',p_output->>'biggest_risk',p_output->'todays_three',p_output->'revenue_snapshot',1) ON CONFLICT(user_id,brief_date) DO UPDATE SET business_id=excluded.business_id,status='ready',summary=excluded.summary,top_opportunity=excluded.top_opportunity,biggest_risk=excluded.biggest_risk,todays_three=excluded.todays_three,revenue_snapshot=excluded.revenue_snapshot,generation_revision=public.briefs.generation_revision+1 RETURNING id,generation_revision INTO bid,revision;
 PERFORM public.p1_save_opportunities(p_user,p_business,p_output->'opportunities',bid);
 PERFORM set_config('app.p1_internal_write','true',true);
 FOR item IN SELECT value FROM jsonb_array_elements(p_output->'tasks') LOOP
  role:=public.p1_agent_role(item->>'agent'); IF NOT public.p1_agent_enabled(p_user,role) THEN CONTINUE; END IF;
  IF length(trim(coalesce(item->>'title','')))=0 OR length(item->>'title')>500 OR length(coalesce(item->>'detail',''))>20000 THEN RAISE EXCEPTION 'Invalid task content'; END IF;
  k:=role||':'||md5(lower(regexp_replace(trim(item->>'title'),'\s+',' ','g')));
  INSERT INTO public.tasks(user_id,brief_id,title,detail,agent,priority,status,generated_key,generation_revision) VALUES(p_user,bid,item->>'title',item->>'detail',role,greatest(1,least(5,(item->>'priority')::integer)),'pending',k,revision) ON CONFLICT(brief_id,generated_key) WHERE generated_key IS NOT NULL DO UPDATE SET generation_revision=excluded.generation_revision;
 END LOOP;
 UPDATE public.tasks SET status='archived' WHERE user_id=p_user AND brief_id=bid AND generated_key IS NOT NULL AND generation_revision<revision AND status='pending' AND NOT manually_modified;
 INSERT INTO public.agent_logs(user_id,brief_id,agent,action,detail) VALUES(p_user,bid,'Avery','generated_brief','Saved daily briefing and enabled-agent assignments atomically.');
 UPDATE public.brief_execution_claims SET state='succeeded',lease_until=NULL,updated_at=clock_timestamp() WHERE user_id=p_user AND business_date=p_date AND token=p_token;
 PERFORM set_config('app.p1_internal_write','false',true);
 RETURN bid;
END $$;
REVOKE ALL ON FUNCTION public.p1_commit_brief(uuid,uuid,date,uuid,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.p1_commit_brief(uuid,uuid,date,uuid,jsonb) TO authenticated,service_role;
COMMENT ON TABLE public.brief_execution_claims IS 'Atomic daily-brief leases. Not a Scout/Social rate limiter. Client writes intentionally ungranted.';
COMMENT ON COLUMN public.opportunities.identity_active IS 'Canonical row flag; legacy duplicate rows remain preserved with false.';
COMMENT ON COLUMN public.tasks.generated_key IS 'Stable identity for P1 autonomous tasks; legacy/manual tasks remain preserved.';