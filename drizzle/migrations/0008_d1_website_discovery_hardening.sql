-- D1 corrective hardening: inherited default grants are removed, serialised daily quotas and permission locks.
REVOKE ALL ON public.org_discovery_runs, public.org_discovery_findings, public.org_discovery_reviews FROM anon, authenticated, service_role;
GRANT SELECT ON public.org_discovery_runs, public.org_discovery_findings, public.org_discovery_reviews TO authenticated, service_role;
CREATE INDEX org_discovery_findings_run_scope_idx ON public.org_discovery_findings (run_id, organization_id, business_id);
REVOKE ALL ON FUNCTION public.d1_field_max(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.d1_reviews_immutable() FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE FUNCTION public.d1_start_discovery(p_org uuid, p_business uuid, p_url text, p_origin text, p_mode text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_role text; v_b public.org_businesses; v_run uuid; v_at timestamptz; v_count integer;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE = '42501'; END IF;
  PERFORM 1 FROM public.organization_memberships WHERE organization_id = p_org AND user_id = auth.uid() AND status = 'active' FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Discovery is not permitted' USING ERRCODE = '42501'; END IF;
  PERFORM 1 FROM public.organizations WHERE id = p_org FOR UPDATE;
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

CREATE OR REPLACE FUNCTION public.d1_progress_discovery(p_run uuid, p_stage text, p_pages jsonb) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_n integer;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE = '42501'; END IF;
  UPDATE public.org_discovery_runs SET stage = p_stage, pages = coalesce(p_pages, pages)
    WHERE id = p_run AND user_id = auth.uid() AND status = 'running' AND p_stage IN ('checking','reading','extracting','saving');
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n = 1;
END $$;

CREATE OR REPLACE FUNCTION public.d1_finish_discovery(p_run uuid, p_status text, p_error_code text, p_error_message text, p_pages jsonb, p_usage jsonb, p_findings jsonb, p_discarded integer) RETURNS jsonb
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
    PERFORM 1 FROM public.organization_memberships WHERE organization_id = r.organization_id AND user_id = auth.uid() AND status = 'active' FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Discovery is not permitted' USING ERRCODE = '42501'; END IF;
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

CREATE OR REPLACE FUNCTION public.d1_decide_finding(p_finding uuid, p_action text, p_value text, p_confirm_replace boolean, p_note text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f public.org_discovery_findings; b public.org_businesses; v_role text; v text; cur text; v_replaced boolean := false; v_status text; s public.org_discovery_findings;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE = '42501'; END IF;
  IF p_action IS NULL OR p_action NOT IN ('accept','edit','reject') THEN RAISE EXCEPTION 'Invalid decision' USING ERRCODE = '22023'; END IF;
  IF p_note IS NOT NULL AND length(p_note) > 1000 THEN RAISE EXCEPTION 'Note is too long' USING ERRCODE = '22023'; END IF;
  SELECT * INTO f FROM public.org_discovery_findings WHERE id = p_finding;
  IF NOT FOUND THEN RAISE EXCEPTION 'Review is not permitted' USING ERRCODE = '42501'; END IF;
  PERFORM 1 FROM public.organization_memberships WHERE organization_id = f.organization_id AND user_id = auth.uid() AND status = 'active' FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Review is not permitted' USING ERRCODE = '42501'; END IF;
  -- Lock the business before any finding so two conflicting decisions cannot deadlock.
  SELECT * INTO b FROM public.org_businesses WHERE id = f.business_id AND organization_id = f.organization_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Review is not permitted' USING ERRCODE = '42501'; END IF;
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

