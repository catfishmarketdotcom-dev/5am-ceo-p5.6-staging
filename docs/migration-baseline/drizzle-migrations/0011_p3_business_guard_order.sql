DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['org_tasks','org_mentions','org_agent_logs','org_monitor_keywords','org_opportunities','org_briefs','org_agent_settings','org_business_knowledge'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS p3_business_guard ON public.%I', t);
    EXECUTE format('CREATE TRIGGER zz_p3_business_guard BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.p3_business_guard()', t);
  END LOOP; END $$;