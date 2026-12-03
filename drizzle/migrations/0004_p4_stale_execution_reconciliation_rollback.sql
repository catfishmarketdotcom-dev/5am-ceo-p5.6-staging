DROP TRIGGER IF EXISTS p4_block_ambiguous_retry ON public.agent_executions;
DROP FUNCTION IF EXISTS public.p4_block_ambiguous_retry();
DROP FUNCTION IF EXISTS public.p4_reconcile_stale_executions(uuid, uuid, integer);
ALTER TABLE public.agent_executions DROP CONSTRAINT IF EXISTS agent_executions_status_check;
ALTER TABLE public.agent_executions ADD CONSTRAINT agent_executions_status_check CHECK (status = ANY (ARRAY['running','success','no_results','paused','unavailable','rate_limited','failed','rejected']));
ALTER VIEW public.automation_platform_workflow_directory SET (security_invoker = false);