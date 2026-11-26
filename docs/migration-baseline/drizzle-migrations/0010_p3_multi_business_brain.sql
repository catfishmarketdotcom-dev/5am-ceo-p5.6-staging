ALTER TABLE public.org_businesses
  ADD COLUMN IF NOT EXISTS country text, ADD COLUMN IF NOT EXISTS location text, ADD COLUMN IF NOT EXISTS operating_model text,
  ADD COLUMN IF NOT EXISTS revenue_range text, ADD COLUMN IF NOT EXISTS employee_range text, ADD COLUMN IF NOT EXISTS challenges text,
  ADD COLUMN IF NOT EXISTS products_services text, ADD COLUMN IF NOT EXISTS target_customers text, ADD COLUMN IF NOT EXISTS competitors text,
  ADD COLUMN IF NOT EXISTS marketing_strategy text, ADD COLUMN IF NOT EXISTS operating_procedures text,
  ADD COLUMN IF NOT EXISTS notification_preference text NOT NULL DEFAULT 'email', ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE public.org_businesses ADD CONSTRAINT org_businesses_notification_check CHECK (notification_preference IN ('email','in_app','none'));

ALTER TABLE public.org_monitor_keywords ADD COLUMN IF NOT EXISTS business_id uuid REFERENCES public.org_businesses(id);
ALTER TABLE public.org_agent_settings ADD COLUMN IF NOT EXISTS business_id uuid REFERENCES public.org_businesses(id);

-- Backfill unassigned business-scoped rows to the organisation's earliest business, audited.
CREATE TEMP TABLE p3_first ON COMMIT DROP AS SELECT DISTINCT ON (organization_id) organization_id, id AS business_id FROM public.org_businesses ORDER BY organization_id, created_at, id;
INSERT INTO public.organization_audit(organization_id, action, detail)
SELECT f.organization_id, 'p3_business_backfill', jsonb_build_object('table', x.t, 'record_id', x.id, 'business_id', f.business_id)
FROM (SELECT 'org_tasks' t, id, organization_id FROM public.org_tasks WHERE business_id IS NULL
      UNION ALL SELECT 'org_mentions', id, organization_id FROM public.org_mentions WHERE business_id IS NULL
      UNION ALL SELECT 'org_agent_logs', id, organization_id FROM public.org_agent_logs WHERE business_id IS NULL
      UNION ALL SELECT 'org_monitor_keywords', id, organization_id FROM public.org_monitor_keywords WHERE business_id IS NULL) x
JOIN p3_first f ON f.organization_id = x.organization_id;
ALTER TABLE public.org_tasks DISABLE TRIGGER USER;
ALTER TABLE public.org_mentions DISABLE TRIGGER USER;
ALTER TABLE public.org_agent_logs DISABLE TRIGGER USER;
ALTER TABLE public.org_monitor_keywords DISABLE TRIGGER USER;
UPDATE public.org_tasks r SET business_id = f.business_id FROM p3_first f WHERE r.business_id IS NULL AND f.organization_id = r.organization_id;
UPDATE public.org_mentions r SET business_id = f.business_id FROM p3_first f WHERE r.business_id IS NULL AND f.organization_id = r.organization_id;
UPDATE public.org_agent_logs r SET business_id = f.business_id FROM p3_first f WHERE r.business_id IS NULL AND f.organization_id = r.organization_id;
UPDATE public.org_monitor_keywords r SET business_id = f.business_id FROM p3_first f WHERE r.business_id IS NULL AND f.organization_id = r.organization_id;
ALTER TABLE public.org_tasks ENABLE TRIGGER USER;
ALTER TABLE public.org_mentions ENABLE TRIGGER USER;
ALTER TABLE public.org_agent_logs ENABLE TRIGGER USER;
ALTER TABLE public.org_monitor_keywords ENABLE TRIGGER USER;

ALTER TABLE public.org_tasks ALTER COLUMN business_id SET NOT NULL;
ALTER TABLE public.org_mentions ALTER COLUMN business_id SET NOT NULL;
ALTER TABLE public.org_agent_logs ALTER COLUMN business_id SET NOT NULL;
ALTER TABLE public.org_monitor_keywords ALTER COLUMN business_id SET NOT NULL;
ALTER TABLE public.org_opportunities ALTER COLUMN business_id SET NOT NULL;
ALTER TABLE public.org_briefs ALTER COLUMN business_id SET NOT NULL;

DROP INDEX IF EXISTS public.org_monitor_keywords_key;
CREATE UNIQUE INDEX org_monitor_keywords_business_key ON public.org_monitor_keywords(business_id, keyword);
DROP INDEX IF EXISTS public.org_agent_settings_key;
CREATE UNIQUE INDEX org_agent_settings_scope_key ON public.org_agent_settings(organization_id, coalesce(business_id, '00000000-0000-0000-0000-000000000000'::uuid), agent);

-- Business must belong to the record's organisation and must not be archived.
CREATE OR REPLACE FUNCTION public.p3_business_guard() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
DECLARE b public.org_businesses; bid uuid;
BEGIN
  bid := nullif(to_jsonb(NEW)->>'business_id','')::uuid;
  IF bid IS NULL THEN RETURN NEW; END IF;
  SELECT * INTO b FROM public.org_businesses WHERE id = bid;
  IF b.id IS NULL OR b.organization_id IS DISTINCT FROM NEW.organization_id THEN RAISE EXCEPTION 'Business does not belong to this organisation' USING ERRCODE='42501'; END IF;
  IF b.archived_at IS NOT NULL THEN RAISE EXCEPTION 'Business is archived and read-only' USING ERRCODE='42501'; END IF;
  RETURN NEW;
END $$;
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['org_tasks','org_mentions','org_agent_logs','org_monitor_keywords','org_opportunities','org_briefs','org_agent_settings'] LOOP
    EXECUTE format('CREATE TRIGGER p3_business_guard BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.p3_business_guard()', t);
  END LOOP; END $$;

-- Execution: archived businesses cannot run agents; business-scoped agent overrides apply.
CREATE OR REPLACE FUNCTION public.p2_assert_owner(p_user uuid, p_business uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$ DECLARE oid uuid; BEGIN IF coalesce(auth.role(),'')<>'service_role' AND auth.uid() IS DISTINCT FROM p_user THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF; SELECT b.organization_id INTO oid FROM public.org_businesses b JOIN public.organizations o ON o.id=b.organization_id AND o.status='active' WHERE b.id=p_business AND b.archived_at IS NULL FOR SHARE OF o; IF oid IS NULL THEN RAISE EXCEPTION 'Business unavailable' USING ERRCODE='42501'; END IF; PERFORM 1 FROM public.organization_memberships WHERE organization_id=oid AND user_id=p_user AND status='active' AND role IN ('owner','admin','manager') FOR SHARE; IF NOT FOUND THEN RAISE EXCEPTION 'Business unavailable' USING ERRCODE='42501'; END IF; PERFORM set_config('app.p2_org',oid::text,true); PERFORM set_config('app.p3_business',p_business::text,true); END $function$;

CREATE OR REPLACE FUNCTION public.p2_agent_enabled(p_user uuid, p_agent text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$ SELECT public.p1_agent_role(p_agent) IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.org_agent_settings WHERE organization_id=nullif(current_setting('app.p2_org',true),'')::uuid AND (business_id IS NULL OR business_id=nullif(current_setting('app.p3_business',true),'')::uuid) AND public.p1_agent_role(agent)=public.p1_agent_role(p_agent) AND enabled=false) $function$;

CREATE OR REPLACE FUNCTION public.p2_social_write_guard() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $function$ BEGIN IF TG_OP='INSERT' OR NEW.suggested_reply IS DISTINCT FROM OLD.suggested_reply THEN PERFORM 1 FROM public.org_agent_settings WHERE organization_id=NEW.organization_id FOR SHARE; IF EXISTS(SELECT 1 FROM public.org_agent_settings WHERE organization_id=NEW.organization_id AND (business_id IS NULL OR business_id=NEW.business_id) AND public.p1_agent_role(agent)='social' AND enabled=false) THEN RAISE EXCEPTION 'Nova is paused; no social output saved'; END IF; END IF; RETURN NEW; END $function$;

-- Knowledge sources per business.
CREATE TABLE public.org_business_knowledge (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  business_id uuid NOT NULL REFERENCES public.org_businesses(id),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  kind text NOT NULL DEFAULT 'note' CHECK (kind IN ('note','link','document')),
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 200),
  content text CHECK (content IS NULL OR length(content) <= 20000),
  url text CHECK (url IS NULL OR url ~ '^https://'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX org_business_knowledge_business_idx ON public.org_business_knowledge(business_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.org_business_knowledge TO authenticated;
GRANT ALL ON public.org_business_knowledge TO service_role;
ALTER TABLE public.org_business_knowledge ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read business knowledge" ON public.org_business_knowledge FOR SELECT TO authenticated USING (public.p2_role(organization_id) IS NOT NULL);
CREATE POLICY "Operators add business knowledge" ON public.org_business_knowledge FOR INSERT TO authenticated WITH CHECK (public.p2_role(organization_id) IN ('owner','admin','manager') AND user_id = auth.uid());
CREATE POLICY "Operators edit business knowledge" ON public.org_business_knowledge FOR UPDATE TO authenticated USING (public.p2_role(organization_id) IN ('owner','admin','manager')) WITH CHECK (public.p2_role(organization_id) IN ('owner','admin','manager'));
CREATE POLICY "Operators remove business knowledge" ON public.org_business_knowledge FOR DELETE TO authenticated USING (public.p2_role(organization_id) IN ('owner','admin','manager'));
CREATE TRIGGER p3_business_guard BEFORE INSERT OR UPDATE ON public.org_business_knowledge FOR EACH ROW EXECUTE FUNCTION public.p3_business_guard();
CREATE TRIGGER timestamp_updated BEFORE UPDATE ON public.org_business_knowledge FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();