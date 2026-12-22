-- D1: Website discovery data contract. Additive only; no existing object is altered.

CREATE TABLE public.org_discovery_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  business_id uuid NOT NULL REFERENCES public.org_businesses(id),
  user_id uuid NOT NULL,
  website_url text NOT NULL CHECK (length(website_url) BETWEEN 10 AND 500 AND website_url ~ '^https://'),
  normalized_origin text NOT NULL CHECK (normalized_origin ~ '^https://[a-z0-9.-]{4,253}$'),
  provider_mode text NOT NULL CHECK (provider_mode IN ('live','fixture')),
  status text NOT NULL DEFAULT 'running' CHECK (status IN ('running','completed','no_findings','failed')),
  stage text NOT NULL DEFAULT 'checking' CHECK (stage IN ('checking','reading','extracting','saving','done')),
  error_code text CHECK (error_code IS NULL OR error_code ~ '^[A-Z_]{3,40}$'),
  error_message text CHECK (error_message IS NULL OR length(error_message) <= 500),
  pages jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(pages) = 'array' AND jsonb_array_length(pages) <= 3),
  usage jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(usage) = 'object'),
  findings_count integer NOT NULL DEFAULT 0 CHECK (findings_count BETWEEN 0 AND 30),
  discarded_count integer NOT NULL DEFAULT 0 CHECK (discarded_count >= 0),
  lease_expires_at timestamptz NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT org_discovery_runs_finished CHECK ((status = 'running') = (finished_at IS NULL)),
  CONSTRAINT org_discovery_runs_failure CHECK ((status = 'failed') = (error_code IS NOT NULL)),
  CONSTRAINT org_discovery_runs_scope UNIQUE (id, organization_id, business_id)
);
CREATE UNIQUE INDEX org_discovery_runs_one_active ON public.org_discovery_runs (business_id) WHERE status = 'running';
CREATE INDEX org_discovery_runs_business_idx ON public.org_discovery_runs (business_id, created_at DESC);
CREATE INDEX org_discovery_runs_org_idx ON public.org_discovery_runs (organization_id, created_at DESC);
GRANT SELECT ON public.org_discovery_runs TO authenticated;
GRANT SELECT ON public.org_discovery_runs TO service_role;
ALTER TABLE public.org_discovery_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read discovery runs" ON public.org_discovery_runs FOR SELECT TO authenticated USING (public.p2_role(organization_id) IS NOT NULL);
CREATE TRIGGER timestamp_updated BEFORE UPDATE ON public.org_discovery_runs FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER zz_p3_business_guard BEFORE INSERT ON public.org_discovery_runs FOR EACH ROW EXECUTE FUNCTION public.p3_business_guard();

CREATE TABLE public.org_discovery_findings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL,
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  business_id uuid NOT NULL REFERENCES public.org_businesses(id),
  field_key text NOT NULL CHECK (field_key IN ('sector','country','location','operating_model','products_services','target_customers','competitors','marketing_strategy','voice_notes')),
  suggested_value text NOT NULL CHECK (length(btrim(suggested_value)) BETWEEN 1 AND 2000),
  evidence_snippet text NOT NULL CHECK (length(btrim(evidence_snippet)) BETWEEN 12 AND 600),
  source_url text NOT NULL CHECK (source_url ~ '^https://' AND length(source_url) <= 600),
  confidence numeric(3,2) NOT NULL CHECK (confidence BETWEEN 0 AND 1),
  validation_status text NOT NULL CHECK (validation_status IN ('verified','unverified','conflicting')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','edited','rejected','superseded')),
  applied_value text,
  previous_value text,
  replaced_existing boolean,
  decided_by uuid,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT org_discovery_findings_decided CHECK ((status = 'pending') = (decided_at IS NULL) AND (status = 'pending') = (decided_by IS NULL)),
  CONSTRAINT org_discovery_findings_run FOREIGN KEY (run_id, organization_id, business_id) REFERENCES public.org_discovery_runs (id, organization_id, business_id)
);
CREATE UNIQUE INDEX org_discovery_findings_unique ON public.org_discovery_findings (run_id, field_key, md5(lower(btrim(suggested_value))));
CREATE INDEX org_discovery_findings_business_idx ON public.org_discovery_findings (business_id, status);
CREATE INDEX org_discovery_findings_org_idx ON public.org_discovery_findings (organization_id);
GRANT SELECT ON public.org_discovery_findings TO authenticated;
GRANT SELECT ON public.org_discovery_findings TO service_role;
ALTER TABLE public.org_discovery_findings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read discovery findings" ON public.org_discovery_findings FOR SELECT TO authenticated USING (public.p2_role(organization_id) IS NOT NULL);

CREATE TABLE public.org_discovery_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  finding_id uuid NOT NULL REFERENCES public.org_discovery_findings(id),
  run_id uuid NOT NULL REFERENCES public.org_discovery_runs(id),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  business_id uuid NOT NULL REFERENCES public.org_businesses(id),
  action text NOT NULL CHECK (action IN ('accepted','edited','rejected','superseded')),
  field_key text NOT NULL,
  suggested_value text NOT NULL,
  applied_value text,
  previous_value text,
  replaced_existing boolean NOT NULL DEFAULT false,
  evidence_snippet text NOT NULL,
  source_url text NOT NULL,
  reviewer_id uuid NOT NULL,
  note text CHECK (note IS NULL OR length(note) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX org_discovery_reviews_business_idx ON public.org_discovery_reviews (business_id, created_at DESC);
CREATE INDEX org_discovery_reviews_finding_idx ON public.org_discovery_reviews (finding_id);
CREATE INDEX org_discovery_reviews_run_idx ON public.org_discovery_reviews (run_id);
CREATE INDEX org_discovery_reviews_org_idx ON public.org_discovery_reviews (organization_id);
GRANT SELECT ON public.org_discovery_reviews TO authenticated;
GRANT SELECT ON public.org_discovery_reviews TO service_role;
ALTER TABLE public.org_discovery_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read discovery reviews" ON public.org_discovery_reviews FOR SELECT TO authenticated USING (public.p2_role(organization_id) IS NOT NULL);

CREATE FUNCTION public.d1_reviews_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN RAISE EXCEPTION 'Discovery review history is immutable' USING ERRCODE = '42501'; END $$;
CREATE TRIGGER d1_reviews_immutable BEFORE UPDATE OR DELETE ON public.org_discovery_reviews FOR EACH ROW EXECUTE FUNCTION public.d1_reviews_immutable();
CREATE TRIGGER d1_reviews_no_truncate BEFORE TRUNCATE ON public.org_discovery_reviews FOR EACH STATEMENT EXECUTE FUNCTION public.d1_reviews_immutable();

CREATE FUNCTION public.d1_field_max(p_field text) RETURNS integer LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE p_field WHEN 'country' THEN 100 WHEN 'sector' THEN 200 WHEN 'location' THEN 200 WHEN 'operating_model' THEN 200
    WHEN 'products_services' THEN 20000 WHEN 'target_customers' THEN 20000 WHEN 'competitors' THEN 20000
    WHEN 'marketing_strategy' THEN 20000 WHEN 'voice_notes' THEN 20000 ELSE NULL END $$;

CREATE FUNCTION public.d1_start_discovery(p_org uuid, p_business uuid, p_url text, p_origin text, p_mode text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_role text; v_b public.org_businesses; v_run uuid; v_at timestamptz; v_count integer;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE = '42501'; END IF;
  v_role := public.p2_role(p_org);
  IF v_role IS NULL OR v_role NOT IN ('owner','admin','manager') THEN RAISE EXCEPTION 'Discovery is not permitted' USING ERRCODE = '42501'; END IF;
  IF p_mode IS NULL OR p_mode NOT IN ('live','fixture') THEN RAISE EXCEPTION 'Invalid discovery mode' USING ERRCODE = '22023'; END IF;
  -- The business row lock serialises every start for one business.
  SELECT * INTO v_b FROM public.org_businesses WHERE id = p_business AND organization_id = p_org FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Discovery is not permitted' USING ERRCODE = '42501'; END IF;
  IF v_b.archived_at IS NOT NULL THEN RAISE EXCEPTION 'Business is archived and read-only' USING ERRCODE = '42501'; END IF;
  UPDATE public.org_discovery_runs SET status = 'failed', stage = 'done', error_code = 'STALE',
    error_message = 'The discovery did not finish in time. Nothing was saved.', finished_at = now()
    WHERE business_id = p_business AND status = 'running' AND lease_expires_at < now();
  SELECT id INTO v_run FROM public.org_discovery_runs WHERE business_id = p_business AND status = 'running';
  IF FOUND THEN RETURN jsonb_build_object('status', 'in_progress', 'run_id', v_run); END IF;
  SELECT id, finished_at INTO v_run, v_at FROM public.org_discovery_runs
    WHERE business_id = p_business AND normalized_origin = p_origin AND status IN ('completed','no_findings')
      AND finished_at > now() - interval '10 minutes' ORDER BY finished_at DESC LIMIT 1;
  IF FOUND THEN RETURN jsonb_build_object('status', 'duplicate', 'run_id', v_run, 'retry_at', v_at + interval '10 minutes'); END IF;
  SELECT count(*), min(created_at) INTO v_count, v_at FROM public.org_discovery_runs WHERE business_id = p_business AND created_at > now() - interval '24 hours';
  IF v_count >= 5 THEN RETURN jsonb_build_object('status', 'limit_reached', 'scope', 'business', 'limit', 5, 'retry_at', v_at + interval '24 hours'); END IF;
  SELECT count(*), min(created_at) INTO v_count, v_at FROM public.org_discovery_runs WHERE organization_id = p_org AND created_at > now() - interval '24 hours';
  IF v_count >= 20 THEN RETURN jsonb_build_object('status', 'limit_reached', 'scope', 'organization', 'limit', 20, 'retry_at', v_at + interval '24 hours'); END IF;
  INSERT INTO public.org_discovery_runs (organization_id, business_id, user_id, website_url, normalized_origin, provider_mode, lease_expires_at)
    VALUES (p_org, p_business, auth.uid(), p_url, p_origin, p_mode, now() + interval '4 minutes') RETURNING id INTO v_run;
  RETURN jsonb_build_object('status', 'started', 'run_id', v_run);
END $$;

CREATE FUNCTION public.d1_progress_discovery(p_run uuid, p_stage text, p_pages jsonb) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_n integer;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE = '42501'; END IF;
  UPDATE public.org_discovery_runs SET stage = p_stage, pages = coalesce(p_pages, pages)
    WHERE id = p_run AND user_id = auth.uid() AND status = 'running' AND p_stage IN ('checking','reading','extracting','saving');
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n = 1;
END $$;

CREATE FUNCTION public.d1_finish_discovery(p_run uuid, p_status text, p_error_code text, p_error_message text, p_pages jsonb, p_usage jsonb, p_findings jsonb, p_discarded integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.org_discovery_runs; v_role text; v_n integer := 0;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE = '42501'; END IF;
  SELECT * INTO r FROM public.org_discovery_runs WHERE id = p_run FOR UPDATE;
  IF NOT FOUND OR r.user_id <> auth.uid() THEN RAISE EXCEPTION 'Discovery is not permitted' USING ERRCODE = '42501'; END IF;
  IF r.status <> 'running' THEN
    -- A late result never changes the stored outcome; measured usage is still preserved on a timed-out run.
    IF r.status = 'failed' AND r.error_code = 'STALE' AND r.usage = '{}'::jsonb AND jsonb_typeof(p_usage) = 'object' THEN
      UPDATE public.org_discovery_runs SET usage = p_usage WHERE id = p_run;
    END IF;
    RETURN jsonb_build_object('status', 'rejected_not_running', 'stored', r.status);
  END IF;
  IF p_status IS NULL OR p_status NOT IN ('completed','no_findings','failed') THEN RAISE EXCEPTION 'Invalid discovery outcome' USING ERRCODE = '22023'; END IF;
  IF jsonb_typeof(coalesce(p_findings, '[]'::jsonb)) <> 'array' OR jsonb_array_length(coalesce(p_findings, '[]'::jsonb)) > 30 THEN RAISE EXCEPTION 'Invalid findings' USING ERRCODE = '22023'; END IF;
  IF (p_status = 'completed') <> (jsonb_array_length(coalesce(p_findings, '[]'::jsonb)) > 0) THEN RAISE EXCEPTION 'Outcome and findings do not agree' USING ERRCODE = '22023'; END IF;
  IF p_status = 'completed' THEN
    -- Permission is re-checked immediately before findings are stored.
    v_role := public.p2_role(r.organization_id);
    IF v_role IS NULL OR v_role NOT IN ('owner','admin','manager') THEN RAISE EXCEPTION 'Discovery is not permitted' USING ERRCODE = '42501'; END IF;
    INSERT INTO public.org_discovery_findings (run_id, organization_id, business_id, field_key, suggested_value, evidence_snippet, source_url, confidence, validation_status)
      SELECT r.id, r.organization_id, r.business_id, x.field_key, btrim(x.suggested_value), btrim(x.evidence_snippet), x.source_url, x.confidence, x.validation_status
      FROM jsonb_to_recordset(p_findings) AS x(field_key text, suggested_value text, evidence_snippet text, source_url text, confidence numeric, validation_status text);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF EXISTS (SELECT 1 FROM public.org_discovery_findings f WHERE f.run_id = r.id AND length(f.suggested_value) > public.d1_field_max(f.field_key)) THEN
      RAISE EXCEPTION 'A finding is too long for its field' USING ERRCODE = '22023';
    END IF;
  END IF;
  UPDATE public.org_discovery_runs SET status = p_status, stage = 'done',
    error_code = CASE WHEN p_status = 'failed' THEN coalesce(p_error_code, 'UNKNOWN') END,
    error_message = CASE WHEN p_status = 'failed' THEN left(coalesce(p_error_message, 'Discovery failed.'), 500) END,
    pages = coalesce(p_pages, pages), usage = coalesce(p_usage, '{}'::jsonb),
    findings_count = v_n, discarded_count = greatest(coalesce(p_discarded, 0), 0), finished_at = now()
    WHERE id = p_run;
  RETURN jsonb_build_object('status', 'saved', 'findings', v_n);
END $$;

CREATE FUNCTION public.d1_decide_finding(p_finding uuid, p_action text, p_value text, p_confirm_replace boolean, p_note text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f public.org_discovery_findings; b public.org_businesses; v_role text; v text; cur text; v_replaced boolean := false; v_status text; s public.org_discovery_findings;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE = '42501'; END IF;
  IF p_action IS NULL OR p_action NOT IN ('accept','edit','reject') THEN RAISE EXCEPTION 'Invalid decision' USING ERRCODE = '22023'; END IF;
  IF p_note IS NOT NULL AND length(p_note) > 1000 THEN RAISE EXCEPTION 'Note is too long' USING ERRCODE = '22023'; END IF;
  SELECT * INTO f FROM public.org_discovery_findings WHERE id = p_finding FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Review is not permitted' USING ERRCODE = '42501'; END IF;
  v_role := public.p2_role(f.organization_id);
  IF v_role IS NULL OR v_role NOT IN ('owner','admin','manager') THEN RAISE EXCEPTION 'Review is not permitted' USING ERRCODE = '42501'; END IF;
  IF f.status <> 'pending' THEN RETURN jsonb_build_object('status', 'already_decided', 'stored', f.status); END IF;
  SELECT * INTO b FROM public.org_businesses WHERE id = f.business_id AND organization_id = f.organization_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Review is not permitted' USING ERRCODE = '42501'; END IF;
  IF b.archived_at IS NOT NULL THEN RAISE EXCEPTION 'Business is archived and read-only' USING ERRCODE = '42501'; END IF;
  cur := nullif(btrim(coalesce(to_jsonb(b) ->> f.field_key, '')), '');

  IF p_action = 'reject' THEN
    UPDATE public.org_discovery_findings SET status = 'rejected', previous_value = cur, decided_by = auth.uid(), decided_at = now() WHERE id = f.id;
    INSERT INTO public.org_discovery_reviews (finding_id, run_id, organization_id, business_id, action, field_key, suggested_value, previous_value, evidence_snippet, source_url, reviewer_id, note)
      VALUES (f.id, f.run_id, f.organization_id, f.business_id, 'rejected', f.field_key, f.suggested_value, cur, f.evidence_snippet, f.source_url, auth.uid(), p_note);
    RETURN jsonb_build_object('status', 'rejected');
  END IF;

  IF p_action = 'accept' THEN
    IF f.validation_status = 'unverified' THEN RAISE EXCEPTION 'Evidence was not verified; edit or reject this finding' USING ERRCODE = '22023'; END IF;
    v := f.suggested_value; v_status := 'accepted';
  ELSE
    v := btrim(coalesce(p_value, '')); v_status := 'edited';
  END IF;
  IF public.d1_field_max(f.field_key) IS NULL OR length(v) < 1 OR length(v) > public.d1_field_max(f.field_key) THEN
    RAISE EXCEPTION 'Value is empty or too long for this field' USING ERRCODE = '22023';
  END IF;
  IF cur IS NOT NULL AND cur IS DISTINCT FROM v THEN
    IF NOT coalesce(p_confirm_replace, false) THEN RETURN jsonb_build_object('status', 'confirmation_required', 'current_value', cur); END IF;
    v_replaced := true;
  END IF;
  -- field_key is constrained to a fixed allowlist by the table and by d1_field_max above.
  EXECUTE format('UPDATE public.org_businesses SET %I = $1 WHERE id = $2', f.field_key) USING v, b.id;
  UPDATE public.org_discovery_findings SET status = v_status, applied_value = v, previous_value = cur, replaced_existing = v_replaced, decided_by = auth.uid(), decided_at = now() WHERE id = f.id;
  INSERT INTO public.org_discovery_reviews (finding_id, run_id, organization_id, business_id, action, field_key, suggested_value, applied_value, previous_value, replaced_existing, evidence_snippet, source_url, reviewer_id, note)
    VALUES (f.id, f.run_id, f.organization_id, f.business_id, v_status, f.field_key, f.suggested_value, v, cur, v_replaced, f.evidence_snippet, f.source_url, auth.uid(), p_note);
  FOR s IN SELECT * FROM public.org_discovery_findings WHERE run_id = f.run_id AND field_key = f.field_key AND status = 'pending' AND id <> f.id ORDER BY id FOR UPDATE LOOP
    UPDATE public.org_discovery_findings SET status = 'superseded', previous_value = cur, decided_by = auth.uid(), decided_at = now() WHERE id = s.id;
    INSERT INTO public.org_discovery_reviews (finding_id, run_id, organization_id, business_id, action, field_key, suggested_value, previous_value, evidence_snippet, source_url, reviewer_id, note)
      VALUES (s.id, s.run_id, s.organization_id, s.business_id, 'superseded', s.field_key, s.suggested_value, cur, s.evidence_snippet, s.source_url, auth.uid(), 'Another finding for this field was applied.');
  END LOOP;
  RETURN jsonb_build_object('status', v_status, 'replaced_existing', v_replaced);
END $$;

REVOKE ALL ON FUNCTION public.d1_start_discovery(uuid, uuid, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.d1_progress_discovery(uuid, text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.d1_finish_discovery(uuid, text, text, text, jsonb, jsonb, jsonb, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.d1_decide_finding(uuid, text, text, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.d1_start_discovery(uuid, uuid, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.d1_progress_discovery(uuid, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.d1_finish_discovery(uuid, text, text, text, jsonb, jsonb, jsonb, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.d1_decide_finding(uuid, text, text, boolean, text) TO authenticated;
