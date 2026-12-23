-- D4-A: provider results are sealed only by trusted server-side execution. Additive; the fixture-only constraint is untouched.
ALTER TABLE public.org_discovery_runs
  ADD COLUMN seal_status text NOT NULL DEFAULT 'unsealed' CHECK (seal_status IN ('unsealed','sealed')),
  ADD COLUMN seal jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(seal) = 'object' AND pg_column_size(seal) <= 32768),
  ADD COLUMN sealed_at timestamptz,
  ADD CONSTRAINT org_discovery_runs_sealed CHECK ((seal_status = 'sealed') = (sealed_at IS NOT NULL));
ALTER TABLE public.org_discovery_findings
  ADD COLUMN sealed boolean NOT NULL DEFAULT false,
  ADD COLUMN page_sha256 text CHECK (page_sha256 IS NULL OR page_sha256 ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT org_discovery_findings_sealed CHECK (NOT sealed OR page_sha256 IS NOT NULL);
ALTER TABLE public.org_discovery_reviews
  ADD COLUMN evidence_origin text NOT NULL DEFAULT 'unsealed' CHECK (evidence_origin IN ('sealed_provider','founder_edit','unsealed'));
COMMENT ON COLUMN public.org_discovery_runs.seal IS 'Written only by d1_seal_discovery (service role). Page identity, extraction metadata and provider outcome.';
COMMENT ON COLUMN public.org_discovery_reviews.evidence_origin IS 'sealed_provider = server-sealed provider evidence; founder_edit = value written by a person; unsealed = pre-seal or unsealed result.';

-- Signed-in callers can no longer finish or annotate a run. The old functions are kept, unused, for history.
REVOKE ALL ON FUNCTION public.d1_finish_discovery(uuid, text, text, text, jsonb, jsonb, jsonb, integer) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.d1_progress_discovery(uuid, text, jsonb) FROM PUBLIC, anon, authenticated, service_role;
COMMENT ON FUNCTION public.d1_finish_discovery(uuid, text, text, text, jsonb, jsonb, jsonb, integer) IS 'DEPRECATED: replaced by d1_seal_discovery (service role only).';
COMMENT ON FUNCTION public.d1_progress_discovery(uuid, text, jsonb) IS 'DEPRECATED: replaced by d1_seal_progress (service role only).';

CREATE FUNCTION public.d1_seal_progress(p_run uuid, p_stage text, p_pages jsonb) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_n integer;
BEGIN
  IF auth.uid() IS NOT NULL THEN RAISE EXCEPTION 'Sealing is server-only' USING ERRCODE = '42501'; END IF;
  UPDATE public.org_discovery_runs SET stage = p_stage, pages = coalesce(p_pages, pages)
    WHERE id = p_run AND status = 'running' AND p_stage IN ('checking','reading','extracting','saving');
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n = 1;
END $$;

CREATE FUNCTION public.d1_seal_discovery(p_run uuid, p_status text, p_error_code text, p_error_message text, p_pages jsonb, p_usage jsonb, p_findings jsonb, p_discarded integer, p_seal jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.org_discovery_runs; v_role text; v_n integer := 0; v_findings jsonb := coalesce(p_findings, '[]'::jsonb);
BEGIN
  -- Only the service role holds EXECUTE. A signed-in person's token can never seal, whatever grants exist.
  IF auth.uid() IS NOT NULL THEN RAISE EXCEPTION 'Sealing is server-only' USING ERRCODE = '42501'; END IF;
  SELECT * INTO r FROM public.org_discovery_runs WHERE id = p_run FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Discovery is not permitted' USING ERRCODE = '42501'; END IF;
  IF r.status <> 'running' THEN
    -- A late result never changes the stored outcome; measured usage is still preserved on a timed-out run.
    IF r.status = 'failed' AND r.error_code = 'STALE' AND r.usage = '{}'::jsonb AND jsonb_typeof(p_usage) = 'object' THEN
      UPDATE public.org_discovery_runs SET usage = p_usage WHERE id = p_run;
    END IF;
    RETURN jsonb_build_object('status', 'rejected_not_running', 'stored', r.status);
  END IF;
  IF p_status IS NULL OR p_status NOT IN ('completed','no_findings','failed') THEN RAISE EXCEPTION 'Invalid discovery outcome' USING ERRCODE = '22023'; END IF;
  IF jsonb_typeof(v_findings) <> 'array' OR jsonb_array_length(v_findings) > 30 THEN RAISE EXCEPTION 'Invalid findings' USING ERRCODE = '22023'; END IF;
  IF (p_status = 'completed') <> (jsonb_array_length(v_findings) > 0) THEN RAISE EXCEPTION 'Outcome and findings do not agree' USING ERRCODE = '22023'; END IF;

  -- The seal must describe this run and this outcome.
  IF p_seal IS NULL OR jsonb_typeof(p_seal) <> 'object' OR p_seal ->> 'sealed_by' IS DISTINCT FROM 'server'
     OR coalesce(p_seal ->> 'engine', '') !~ '^[a-z0-9./-]{3,60}$'
     OR p_seal ->> 'mode' IS DISTINCT FROM r.provider_mode OR p_seal ->> 'origin' IS DISTINCT FROM r.normalized_origin
     OR p_seal #>> '{outcome,status}' IS DISTINCT FROM p_status
     OR jsonb_typeof(p_seal -> 'pages') IS DISTINCT FROM 'array' OR jsonb_array_length(p_seal -> 'pages') > 3 THEN
    RAISE EXCEPTION 'Seal is missing or does not match this run' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_seal -> 'pages') pg
      WHERE jsonb_typeof(pg) <> 'object' OR coalesce(pg ->> 'url', '') !~ '^https://' OR coalesce(pg ->> 'status', '') = ''
        OR (pg ->> 'status' = 'read' AND coalesce(pg ->> 'content_sha256', '') !~ '^[0-9a-f]{64}$')) THEN
    RAISE EXCEPTION 'Seal page identity is incomplete' USING ERRCODE = '22023';
  END IF;
  IF p_status IN ('completed','no_findings') THEN
    IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p_seal -> 'pages') pg WHERE pg ->> 'status' = 'read')
       OR coalesce(p_seal #>> '{extraction,model}', '') = ''
       OR coalesce(p_seal #>> '{extraction,prompt_sha256}', '') !~ '^[0-9a-f]{64}$'
       OR coalesce(p_seal #>> '{extraction,response_sha256}', '') !~ '^[0-9a-f]{64}$' THEN
      RAISE EXCEPTION 'Seal extraction metadata is incomplete' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_status = 'completed' THEN
    -- The initiating person must still be an active operator immediately before findings are stored.
    SELECT m.role INTO v_role FROM public.organization_memberships m JOIN public.organizations o ON o.id = m.organization_id
      WHERE m.organization_id = r.organization_id AND m.user_id = r.user_id AND m.status = 'active' AND o.status = 'active' FOR SHARE OF m;
    IF v_role IS NULL OR v_role NOT IN ('owner','admin','manager') THEN RAISE EXCEPTION 'Discovery is not permitted' USING ERRCODE = '42501'; END IF;
    -- Every finding must quote a page this seal records as read, with the same content fingerprint.
    IF EXISTS (SELECT 1 FROM jsonb_to_recordset(v_findings) AS x(source_url text, page_sha256 text)
        WHERE x.page_sha256 IS NULL OR x.page_sha256 !~ '^[0-9a-f]{64}$' OR NOT EXISTS (
          SELECT 1 FROM jsonb_array_elements(p_seal -> 'pages') pg
          WHERE pg ->> 'status' = 'read' AND pg ->> 'url' = x.source_url AND pg ->> 'content_sha256' = x.page_sha256)) THEN
      RAISE EXCEPTION 'A finding does not match a sealed page' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.org_discovery_findings (run_id, organization_id, business_id, field_key, suggested_value, evidence_snippet, source_url, confidence, validation_status, sealed, page_sha256)
      SELECT r.id, r.organization_id, r.business_id, x.field_key, btrim(x.suggested_value), btrim(x.evidence_snippet), x.source_url, x.confidence, x.validation_status, true, x.page_sha256
      FROM jsonb_to_recordset(v_findings) AS x(field_key text, suggested_value text, evidence_snippet text, source_url text, confidence numeric, validation_status text, page_sha256 text);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF EXISTS (SELECT 1 FROM public.org_discovery_findings f WHERE f.run_id = r.id AND length(f.suggested_value) > public.d1_field_max(f.field_key)) THEN
      RAISE EXCEPTION 'A finding is too long for its field' USING ERRCODE = '22023';
    END IF;
  END IF;
  UPDATE public.org_discovery_runs SET status = p_status, stage = 'done',
    error_code = CASE WHEN p_status = 'failed' THEN coalesce(nullif(p_error_code, ''), 'UNKNOWN') END,
    error_message = CASE WHEN p_status = 'failed' THEN left(coalesce(p_error_message, 'Discovery failed.'), 500) END,
    pages = coalesce(p_pages, pages), usage = coalesce(p_usage, '{}'::jsonb),
    findings_count = v_n, discarded_count = greatest(coalesce(p_discarded, 0), 0), finished_at = now(),
    seal_status = 'sealed', sealed_at = now(), seal = p_seal
    WHERE id = p_run;
  RETURN jsonb_build_object('status', 'saved', 'findings', v_n);
END $$;

REVOKE ALL ON FUNCTION public.d1_seal_discovery(uuid, text, text, text, jsonb, jsonb, jsonb, integer, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.d1_seal_progress(uuid, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.d1_seal_discovery(uuid, text, text, text, jsonb, jsonb, jsonb, integer, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.d1_seal_progress(uuid, text, jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.d1_decide_finding(p_finding uuid, p_action text, p_value text, p_confirm_replace boolean, p_note text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f public.org_discovery_findings; b public.org_businesses; v_role text; v text; cur text; v_replaced boolean := false; v_status text; s public.org_discovery_findings;
  v_seal text; v_origin text;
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
  IF b.archived_at IS NOT NULL THEN RAISE EXCEPTION 'Business is archived and read-only' USING ERRCODE = '42501'; END IF;
  cur := nullif(btrim(coalesce(to_jsonb(b) ->> f.field_key, '')), '');
  SELECT seal_status INTO v_seal FROM public.org_discovery_runs WHERE id = f.run_id;
  v_origin := CASE WHEN f.sealed AND v_seal = 'sealed' THEN 'sealed_provider' ELSE 'unsealed' END;

  IF p_action = 'reject' THEN
    UPDATE public.org_discovery_findings SET status = 'rejected', previous_value = cur, decided_by = auth.uid(), decided_at = now() WHERE id = f.id;
    INSERT INTO public.org_discovery_reviews (finding_id, run_id, organization_id, business_id, action, field_key, suggested_value, previous_value, evidence_snippet, source_url, reviewer_id, note, evidence_origin)
      VALUES (f.id, f.run_id, f.organization_id, f.business_id, 'rejected', f.field_key, f.suggested_value, cur, f.evidence_snippet, f.source_url, auth.uid(), p_note, v_origin);
    RETURN jsonb_build_object('status', 'rejected');
  END IF;

  IF p_action = 'accept' THEN
    IF v_origin <> 'sealed_provider' THEN RAISE EXCEPTION 'This result was not sealed by the server; edit or reject this finding' USING ERRCODE = '22023'; END IF;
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
  -- A value a person wrote is recorded as a founder edit, never as provider evidence.
  INSERT INTO public.org_discovery_reviews (finding_id, run_id, organization_id, business_id, action, field_key, suggested_value, applied_value, previous_value, replaced_existing, evidence_snippet, source_url, reviewer_id, note, evidence_origin)
    VALUES (f.id, f.run_id, f.organization_id, f.business_id, v_status, f.field_key, f.suggested_value, v, cur, v_replaced, f.evidence_snippet, f.source_url, auth.uid(), p_note,
      CASE WHEN v_status = 'edited' THEN 'founder_edit' ELSE v_origin END);
  FOR s IN SELECT * FROM public.org_discovery_findings WHERE run_id = f.run_id AND field_key = f.field_key AND status = 'pending' AND id <> f.id ORDER BY id FOR UPDATE LOOP
    UPDATE public.org_discovery_findings SET status = 'superseded', previous_value = cur, decided_by = auth.uid(), decided_at = now() WHERE id = s.id;
    INSERT INTO public.org_discovery_reviews (finding_id, run_id, organization_id, business_id, action, field_key, suggested_value, previous_value, evidence_snippet, source_url, reviewer_id, note, evidence_origin)
      VALUES (s.id, s.run_id, s.organization_id, s.business_id, 'superseded', s.field_key, s.suggested_value, cur, s.evidence_snippet, s.source_url, auth.uid(), 'Another finding for this field was applied.',
        CASE WHEN s.sealed AND v_seal = 'sealed' THEN 'sealed_provider' ELSE 'unsealed' END);
  END LOOP;
  RETURN jsonb_build_object('status', v_status, 'replaced_existing', v_replaced);
END $$;