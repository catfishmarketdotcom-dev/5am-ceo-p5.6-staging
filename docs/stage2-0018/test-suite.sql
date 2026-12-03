DO $t$
DECLARE
  oa uuid:=gen_random_uuid(); ob uuid:=gen_random_uuid();
  ba uuid:=gen_random_uuid(); ba2 uuid:=gen_random_uuid(); bb uuid:=gen_random_uuid();
  uo uuid:=gen_random_uuid(); uv uuid:=gen_random_uuid(); ux uuid:=gen_random_uuid(); um uuid:=gen_random_uuid();
  ea uuid; eb uuid; emis uuid; r text:=E'S2RESULTS\n'; v jsonb; st text;
  n0 bigint; n1 bigint; g0 bigint; g1 bigint; ag text;
  procedure_ok boolean;
BEGIN
  SELECT agent_key INTO ag FROM agent_registry ORDER BY agent_key LIMIT 1;
  INSERT INTO organizations(id,name,slug) VALUES (oa,'P56 S2 Synthetic A','p56-s2-a-'||left(oa::text,8)),(ob,'P56 S2 Synthetic B','p56-s2-b-'||left(ob::text,8));
  INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (oa,uo,'owner'),(oa,uv,'viewer'),(ob,ux,'owner'),(oa,um,'manager');
  INSERT INTO org_businesses(id,user_id,name,organization_id) VALUES (ba,uo,'S2 Biz A',oa),(ba2,uo,'S2 Biz A2',oa),(bb,ux,'S2 Biz B',ob);
  INSERT INTO agent_executions(organization_id,business_id,agent_key,trigger_type,triggered_by,status) VALUES (oa,ba,ag,'user',uo,'running') RETURNING id INTO ea;
  INSERT INTO agent_executions(organization_id,business_id,agent_key,trigger_type,triggered_by,status) VALUES (ob,bb,ag,'user',ux,'running') RETURNING id INTO eb;
  INSERT INTO agent_executions(organization_id,business_id,agent_key,trigger_type,triggered_by,status) VALUES (oa,ba2,ag,'user',uo,'running') RETURNING id INTO emis;
  UPDATE agent_executions SET business_id=ba WHERE false; -- noop
  r:=r||'agent='||ag||E'\n';
  -- T1 schema/default
  SELECT provider_usage::text INTO st FROM agent_executions WHERE id=ea;
  r:=r||'T1 default='||st||' not_null='||(SELECT is_nullable FROM information_schema.columns WHERE table_name='agent_executions' AND column_name='provider_usage')||' col_default='||(SELECT column_default FROM information_schema.columns WHERE table_name='agent_executions' AND column_name='provider_usage')||E'\n';
  BEGIN UPDATE agent_executions SET provider_usage='[]' WHERE id=ea; r:=r||E'T1b array accepted (FAIL)\n'; EXCEPTION WHEN others THEN r:=r||'T1b non-object rejected: '||SQLSTATE||E'\n'; END;
  -- T2 grants
  r:=r||'T2 anon='||has_function_privilege('anon','public.p4_record_execution_usage(uuid,jsonb)','EXECUTE')||' public_via_acl='||(SELECT coalesce(array_to_string(proacl,','),'') FROM pg_proc WHERE proname='p4_record_execution_usage')||' auth_exec='||has_function_privilege('authenticated','public.p4_record_execution_usage(uuid,jsonb)','EXECUTE')||' svc='||has_function_privilege('service_role','public.p4_record_execution_usage(uuid,jsonb)','EXECUTE')||' secdef='||(SELECT prosecdef FROM pg_proc WHERE proname='p4_record_execution_usage')||' cfg='||(SELECT array_to_string(proconfig,',') FROM pg_proc WHERE proname='p4_record_execution_usage')||E'\n';
  BEGIN EXECUTE 'SET LOCAL ROLE anon'; PERFORM p4_record_execution_usage(ea,'{}'); EXECUTE 'RESET ROLE'; r:=r||E'T2b anon call allowed (FAIL)\n'; EXCEPTION WHEN others THEN EXECUTE 'RESET ROLE'; r:=r||'T2b anon call rejected: '||SQLSTATE||' '||SQLERRM||E'\n'; END;
  -- helper: act as user via claims + authenticated role
  -- T3 non-member
  PERFORM set_config('request.jwt.claims',json_build_object('sub',gen_random_uuid(),'role','authenticated')::text,true);
  BEGIN EXECUTE 'SET LOCAL ROLE authenticated'; PERFORM p4_record_execution_usage(ea,'{"ai":{"calls":1}}'); EXECUTE 'RESET ROLE'; r:=r||E'T3 non-member allowed (FAIL)\n'; EXCEPTION WHEN others THEN EXECUTE 'RESET ROLE'; r:=r||'T3 non-member rejected: '||SQLSTATE||' '||SQLERRM||E'\n'; END;
  -- T4 cross-tenant owner of B on A's execution
  PERFORM set_config('request.jwt.claims',json_build_object('sub',ux,'role','authenticated')::text,true);
  BEGIN EXECUTE 'SET LOCAL ROLE authenticated'; PERFORM p4_record_execution_usage(ea,'{"ai":{"calls":1}}'); EXECUTE 'RESET ROLE'; r:=r||E'T4 cross-tenant allowed (FAIL)\n'; EXCEPTION WHEN others THEN EXECUTE 'RESET ROLE'; r:=r||'T4 cross-tenant rejected: '||SQLSTATE||' '||SQLERRM||E'\n'; END;
  -- T5 viewer
  PERFORM set_config('request.jwt.claims',json_build_object('sub',uv,'role','authenticated')::text,true);
  BEGIN EXECUTE 'SET LOCAL ROLE authenticated'; PERFORM p4_record_execution_usage(ea,'{"ai":{"calls":1}}'); EXECUTE 'RESET ROLE'; r:=r||E'T5 viewer allowed (FAIL)\n'; EXCEPTION WHEN others THEN EXECUTE 'RESET ROLE'; r:=r||'T5 viewer rejected: '||SQLSTATE||' '||SQLERRM||E'\n'; END;
  -- T6 mismatched business: execution row pointing org A + business of org B (scope derived from row)
  UPDATE agent_executions SET business_id=bb WHERE id=emis;
  PERFORM set_config('request.jwt.claims',json_build_object('sub',uo,'role','authenticated')::text,true);
  BEGIN EXECUTE 'SET LOCAL ROLE authenticated'; PERFORM p4_record_execution_usage(emis,'{"ai":{"calls":1}}'); EXECUTE 'RESET ROLE'; r:=r||E'T6 mismatched business allowed (FAIL)\n'; EXCEPTION WHEN others THEN EXECUTE 'RESET ROLE'; r:=r||'T6 mismatched business rejected: '||SQLSTATE||' '||SQLERRM||E'\n'; END;
  UPDATE agent_executions SET business_id=ba2 WHERE id=emis;
  -- T6b archived business
  UPDATE org_businesses SET archived_at=now() WHERE id=ba2;
  BEGIN EXECUTE 'SET LOCAL ROLE authenticated'; PERFORM p4_record_execution_usage(emis,'{"ai":{"calls":1}}'); EXECUTE 'RESET ROLE'; r:=r||E'T6b archived allowed (FAIL)\n'; EXCEPTION WHEN others THEN EXECUTE 'RESET ROLE'; r:=r||'T6b archived business rejected: '||SQLSTATE||' '||SQLERRM||E'\n'; END;
  -- T7 envelope/subfield/status/negative/unknown id (as owner)
  BEGIN EXECUTE 'SET LOCAL ROLE authenticated'; PERFORM p4_record_execution_usage(ea,'{"ai":{},"other":{}}'); EXECUTE 'RESET ROLE'; r:=r||E'T7a FAIL\n'; EXCEPTION WHEN others THEN EXECUTE 'RESET ROLE'; r:=r||'T7a unsupported envelope: '||SQLSTATE||' '||SQLERRM||E'\n'; END;
  BEGIN EXECUTE 'SET LOCAL ROLE authenticated'; PERFORM p4_record_execution_usage(ea,'[1]'); EXECUTE 'RESET ROLE'; r:=r||E'T7b FAIL\n'; EXCEPTION WHEN others THEN EXECUTE 'RESET ROLE'; r:=r||'T7b non-object envelope: '||SQLSTATE||' '||SQLERRM||E'\n'; END;
  BEGIN EXECUTE 'SET LOCAL ROLE authenticated'; PERFORM p4_record_execution_usage(ea,'{"ai":{"model":"x"}}'); EXECUTE 'RESET ROLE'; r:=r||E'T7c FAIL\n'; EXCEPTION WHEN others THEN EXECUTE 'RESET ROLE'; r:=r||'T7c unsupported ai field: '||SQLSTATE||' '||SQLERRM||E'\n'; END;
  BEGIN EXECUTE 'SET LOCAL ROLE authenticated'; PERFORM p4_record_execution_usage(ea,'{"search":{"url":"x"}}'); EXECUTE 'RESET ROLE'; r:=r||E'T7d FAIL\n'; EXCEPTION WHEN others THEN EXECUTE 'RESET ROLE'; r:=r||'T7d unsupported search field: '||SQLSTATE||' '||SQLERRM||E'\n'; END;
  BEGIN EXECUTE 'SET LOCAL ROLE authenticated'; PERFORM p4_record_execution_usage(ea,'{"ai":{"cost_status":"guess"}}'); EXECUTE 'RESET ROLE'; r:=r||E'T7e FAIL\n'; EXCEPTION WHEN others THEN EXECUTE 'RESET ROLE'; r:=r||'T7e invalid cost status: '||SQLSTATE||' '||SQLERRM||E'\n'; END;
  BEGIN EXECUTE 'SET LOCAL ROLE authenticated'; PERFORM p4_record_execution_usage(ea,'{"search":{"credits":-1}}'); EXECUTE 'RESET ROLE'; r:=r||E'T7f FAIL\n'; EXCEPTION WHEN others THEN EXECUTE 'RESET ROLE'; r:=r||'T7f negative value: '||SQLSTATE||' '||SQLERRM||E'\n'; END;
  BEGIN EXECUTE 'SET LOCAL ROLE authenticated'; PERFORM p4_record_execution_usage(ea,'{"ai":{"calls":"abc"}}'); EXECUTE 'RESET ROLE'; r:=r||E'T7g FAIL\n'; EXCEPTION WHEN others THEN EXECUTE 'RESET ROLE'; r:=r||'T7g non-numeric: '||SQLSTATE||' '||SQLERRM||E'\n'; END;
  BEGIN EXECUTE 'SET LOCAL ROLE authenticated'; PERFORM p4_record_execution_usage(gen_random_uuid(),'{}'); EXECUTE 'RESET ROLE'; r:=r||E'T7h FAIL\n'; EXCEPTION WHEN others THEN EXECUTE 'RESET ROLE'; r:=r||'T7h unknown execution: '||SQLSTATE||' '||SQLERRM||E'\n'; END;
  r:=r||'T7 usage still default after rejects: '||(SELECT provider_usage::text FROM agent_executions WHERE id=ea)||E'\n';
  -- T8 valid recording + no events
  SELECT count(*) INTO n0 FROM n8n_events; SELECT count(*) INTO g0 FROM agent_events;
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM p4_record_execution_usage(ea,'{"ai":{"calls":2,"input_tokens":1200,"output_tokens":300,"cost_credits":0.04,"cost_status":"provider_reported"},"search":{"requests":1,"results":5,"credits":1,"cost_status":"provider_reported"}}');
  EXECUTE 'RESET ROLE';
  r:=r||'T8 owner valid AI+Firecrawl: '||(SELECT provider_usage::text FROM agent_executions WHERE id=ea)||E'\n';
  -- T9 repeated call: replace vs accumulate
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM p4_record_execution_usage(ea,'{"ai":{"calls":1,"input_tokens":10,"cost_status":"estimated"}}');
  EXECUTE 'RESET ROLE';
  r:=r||'T9 repeat (replace expected): '||(SELECT provider_usage::text FROM agent_executions WHERE id=ea)||E'\n';
  -- T10 partial usage on provider failure: AI tokens unknown cost; search failed with 0 results
  PERFORM set_config('request.jwt.claims',json_build_object('sub',um,'role','authenticated')::text,true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM p4_record_execution_usage(ea,'{"ai":{"calls":1,"input_tokens":900},"search":{"requests":1,"results":0}}');
  EXECUTE 'RESET ROLE';
  r:=r||'T10 partial (manager, non-initiator): '||(SELECT provider_usage::text FROM agent_executions WHERE id=ea)||E'\n';
  -- T11 status not changed by usage + outcome independence
  r:=r||'T11 status after usage updates='||(SELECT status FROM agent_executions WHERE id=ea)||E'\n';
  SELECT count(*) INTO n1 FROM n8n_events; SELECT count(*) INTO g1 FROM agent_events;
  r:=r||'T12 usage-only updates: n8n_events '||n0||'->'||n1||' agent_events '||g0||'->'||g1||' aue='||(SELECT count(*) FROM automation_events)||' ad='||(SELECT count(*) FROM automation_deliveries)||E'\n';
  -- T13 service role on org B execution
  PERFORM set_config('request.jwt.claims',json_build_object('role','service_role')::text,true);
  EXECUTE 'SET LOCAL ROLE service_role';
  PERFORM p4_record_execution_usage(eb,'{"search":{"requests":2,"results":3,"cost_status":"unknown"}}');
  EXECUTE 'RESET ROLE';
  r:=r||'T13 service_role valid: '||(SELECT provider_usage::text FROM agent_executions WHERE id=eb)||E'\n';
  -- T14 failed usage call leaves outcome intact: finish run as failed, then bad usage call
  UPDATE agent_executions SET status='failed', error_code='PROVIDER_ERROR' WHERE id=eb;
  SELECT count(*) INTO n0 FROM n8n_events;
  BEGIN PERFORM p4_record_execution_usage(eb,'{"ai":{"calls":-1}}'); r:=r||E'T14 FAIL\n'; EXCEPTION WHEN others THEN r:=r||'T14 bad usage after failure rejected: '||SQLSTATE||E'\n'; END;
  r:=r||'T14 status remains='||(SELECT status FROM agent_executions WHERE id=eb)||' usage unchanged='||(SELECT provider_usage::text FROM agent_executions WHERE id=eb)||' n8n_events during rejected usage call: '||((SELECT count(*) FROM n8n_events)-n0)||' (control: status->failed update produced events total='||(SELECT count(*) FROM n8n_events)||')'||E'\n';
  r:=r||'dispatch='||(SELECT dispatch_mode FROM automation_control)||E'\n';
  RAISE EXCEPTION '%', r;
END $t$;
