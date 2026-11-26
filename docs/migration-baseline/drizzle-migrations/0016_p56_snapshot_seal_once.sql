CREATE OR REPLACE FUNCTION public.p56_snapshot_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'cutover snapshots cannot be deleted'; END IF;
  IF NEW.label IS DISTINCT FROM OLD.label OR NEW.created_at IS DISTINCT FROM OLD.created_at OR OLD.verified_at IS NOT NULL
     OR (OLD.table_counts <> '{}'::jsonb AND NEW.table_counts IS DISTINCT FROM OLD.table_counts)
     OR (OLD.table_fingerprints <> '{}'::jsonb AND NEW.table_fingerprints IS DISTINCT FROM OLD.table_fingerprints) THEN
    RAISE EXCEPTION 'cutover snapshot is immutable once sealed/verified'; END IF;
  RETURN NEW; END $$;