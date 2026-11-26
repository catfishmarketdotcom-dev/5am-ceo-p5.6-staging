-- Read-only. Rehydrates each source record from the independent snapshot alone.
-- No credentials or payloads are returned; only counts, differences and SHA-256 fingerprints.
WITH selected AS (SELECT id FROM public.automation_cutover_snapshots ORDER BY created_at DESC LIMIT 1),
saved AS (SELECT s.* FROM public.automation_cutover_snapshot_rows s JOIN selected x ON x.id=s.snapshot_id),
restored AS (
  SELECT source_table,source_id,to_jsonb(jsonb_populate_record(NULL::public.agent_integration_events,row_data)) AS row_data FROM saved WHERE source_table='agent_integration_events'
  UNION ALL SELECT source_table,source_id,to_jsonb(jsonb_populate_record(NULL::public.n8n_events,row_data)) FROM saved WHERE source_table='n8n_events'
  UNION ALL SELECT source_table,source_id,to_jsonb(jsonb_populate_record(NULL::public.n8n_workflow_executions,row_data)) FROM saved WHERE source_table='n8n_workflow_executions'
  UNION ALL SELECT source_table,source_id,to_jsonb(jsonb_populate_record(NULL::public.n8n_workflows,row_data)) FROM saved WHERE source_table='n8n_workflows'
  UNION ALL SELECT source_table,source_id,to_jsonb(jsonb_populate_record(NULL::public.n8n_service_credentials,row_data)) FROM saved WHERE source_table='n8n_service_credentials'
),live AS (
  SELECT 'agent_integration_events'::text AS source_table,id AS source_id,to_jsonb(t) AS row_data FROM public.agent_integration_events t
  UNION ALL SELECT 'n8n_events',id,to_jsonb(t) FROM public.n8n_events t
  UNION ALL SELECT 'n8n_workflow_executions',id,to_jsonb(t) FROM public.n8n_workflow_executions t
  UNION ALL SELECT 'n8n_workflows',id,to_jsonb(t) FROM public.n8n_workflows t
  UNION ALL SELECT 'n8n_service_credentials',id,to_jsonb(t) FROM public.n8n_service_credentials t
),comparison AS (
 SELECT coalesce(l.source_table,r.source_table) AS source_table,count(l.source_id) AS live_count,count(r.source_id) AS restored_count,
   count(*) FILTER(WHERE l.row_data IS DISTINCT FROM r.row_data) AS differences,
   encode(sha256(convert_to(coalesce(string_agg(encode(sha256(convert_to(l.row_data::text,'UTF8')),'hex'),'' ORDER BY l.source_id),''),'UTF8')),'hex') AS live_sha256,
   encode(sha256(convert_to(coalesce(string_agg(encode(sha256(convert_to(r.row_data::text,'UTF8')),'hex'),'' ORDER BY r.source_id),''),'UTF8')),'hex') AS restored_sha256
 FROM live l FULL JOIN restored r USING(source_table,source_id) GROUP BY coalesce(l.source_table,r.source_table)
)
SELECT jsonb_build_object('snapshot_id',(SELECT id FROM selected),'restoration',
  (SELECT jsonb_agg(to_jsonb(c) ORDER BY source_table) FROM comparison c),
  'mode',(SELECT dispatch_mode FROM public.automation_control),
  'canonical_events',(SELECT count(*) FROM public.automation_events),
  'canonical_deliveries',(SELECT count(*) FROM public.automation_deliveries),
  'workflow_enabled',(SELECT enabled FROM public.n8n_workflows WHERE workflow_key='p5_test_sink'),
  'event_map',(SELECT jsonb_agg(jsonb_build_object('event_id',e.id,'type',e.event_type,'routed',e.routed,'deliveries',
    (SELECT coalesce(jsonb_agg(jsonb_build_object('delivery_id',d.id,'status',d.status,'retries',d.retry_count,'error',d.error_message,'locked_until',d.locked_until)),'[]'::jsonb)
      FROM public.n8n_workflow_executions d WHERE d.event_id=e.id)) ORDER BY e.created_at) FROM public.n8n_events e)) AS checkpoint;
