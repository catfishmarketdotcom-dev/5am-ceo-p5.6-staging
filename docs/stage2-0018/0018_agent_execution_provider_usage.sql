ALTER TABLE public.agent_executions ADD COLUMN provider_usage jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.agent_executions ADD CONSTRAINT agent_executions_provider_usage_object CHECK (jsonb_typeof(provider_usage) = 'object');

CREATE OR REPLACE FUNCTION public.p4_record_execution_usage(p_id uuid, p_usage jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  e public.agent_executions;
  v_ai jsonb := coalesce(p_usage->'ai', '{}'::jsonb);
  v_search jsonb := coalesce(p_usage->'search', '{}'::jsonb);
  v_ai_status text := coalesce(v_ai->>'cost_status', 'unknown');
  v_search_status text := coalesce(v_search->>'cost_status', 'unknown');
BEGIN
  IF p_usage IS NULL OR jsonb_typeof(p_usage) <> 'object' OR p_usage - 'ai' - 'search' <> '{}'::jsonb THEN
    RAISE EXCEPTION 'Invalid provider usage envelope' USING ERRCODE='22023';
  END IF;
  IF v_ai - 'calls' - 'input_tokens' - 'output_tokens' - 'cost_credits' - 'cost_status' <> '{}'::jsonb
    OR v_search - 'requests' - 'results' - 'credits' - 'cost_status' <> '{}'::jsonb THEN
    RAISE EXCEPTION 'Provider usage contains unsupported fields' USING ERRCODE='22023';
  END IF;
  IF v_ai_status NOT IN ('provider_reported','estimated','unknown') OR v_search_status NOT IN ('provider_reported','estimated','unknown') THEN
    RAISE EXCEPTION 'Invalid cost status' USING ERRCODE='22023';
  END IF;
  IF coalesce((v_ai->>'calls')::numeric,0) < 0 OR coalesce((v_ai->>'input_tokens')::numeric,0) < 0
    OR coalesce((v_ai->>'output_tokens')::numeric,0) < 0 OR coalesce((v_ai->>'cost_credits')::numeric,0) < 0
    OR coalesce((v_search->>'requests')::numeric,0) < 0 OR coalesce((v_search->>'results')::numeric,0) < 0
    OR coalesce((v_search->>'credits')::numeric,0) < 0 THEN
    RAISE EXCEPTION 'Provider usage cannot be negative' USING ERRCODE='22023';
  END IF;
  SELECT * INTO e FROM public.agent_executions WHERE id=p_id FOR UPDATE;
  IF e.id IS NULL THEN RAISE EXCEPTION 'Unknown execution' USING ERRCODE='22023'; END IF;
  PERFORM public.p4_assert_scope(e.organization_id, e.business_id);
  UPDATE public.agent_executions SET provider_usage=jsonb_build_object(
    'ai', jsonb_build_object(
      'calls', coalesce((v_ai->>'calls')::bigint,0),
      'input_tokens', (v_ai->>'input_tokens')::bigint,
      'output_tokens', (v_ai->>'output_tokens')::bigint,
      'cost_credits', (v_ai->>'cost_credits')::numeric,
      'cost_status', v_ai_status),
    'search', jsonb_build_object(
      'requests', coalesce((v_search->>'requests')::bigint,0),
      'results', coalesce((v_search->>'results')::bigint,0),
      'credits', (v_search->>'credits')::numeric,
      'cost_status', v_search_status))
    WHERE id=p_id;
END $$;

REVOKE ALL ON FUNCTION public.p4_record_execution_usage(uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.p4_record_execution_usage(uuid,jsonb) TO authenticated, service_role;