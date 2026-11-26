CREATE TABLE public.automation_cutover_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  label text NOT NULL,
  table_counts jsonb NOT NULL DEFAULT '{}'::jsonb,
  table_fingerprints jsonb NOT NULL DEFAULT '{}'::jsonb,
  verified_at timestamptz,
  verification jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.automation_cutover_snapshot_rows (
  snapshot_id uuid NOT NULL REFERENCES public.automation_cutover_snapshots(id),
  source_table text NOT NULL,
  source_id uuid NOT NULL,
  row_data jsonb NOT NULL,
  row_sha256 text NOT NULL,
  PRIMARY KEY (snapshot_id, source_table, source_id)
);
GRANT SELECT ON public.automation_cutover_snapshots, public.automation_cutover_snapshot_rows TO authenticated;
GRANT ALL ON public.automation_cutover_snapshots, public.automation_cutover_snapshot_rows TO service_role;
ALTER TABLE public.automation_cutover_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_cutover_snapshot_rows ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Platform admins read snapshots" ON public.automation_cutover_snapshots FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE POLICY "Platform admins read snapshot rows" ON public.automation_cutover_snapshot_rows FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE OR REPLACE FUNCTION public.p56_snapshot_rows_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN RAISE EXCEPTION 'cutover snapshot rows are append-only'; END $$;
CREATE TRIGGER snapshot_rows_immutable BEFORE UPDATE OR DELETE ON public.automation_cutover_snapshot_rows FOR EACH ROW EXECUTE FUNCTION public.p56_snapshot_rows_immutable();
CREATE OR REPLACE FUNCTION public.p56_snapshot_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'cutover snapshots cannot be deleted'; END IF;
  IF NEW.label IS DISTINCT FROM OLD.label OR NEW.table_counts IS DISTINCT FROM OLD.table_counts OR NEW.table_fingerprints IS DISTINCT FROM OLD.table_fingerprints OR NEW.created_at IS DISTINCT FROM OLD.created_at OR OLD.verified_at IS NOT NULL THEN
    RAISE EXCEPTION 'cutover snapshot is immutable (only first verification may be recorded)'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER snapshot_immutable BEFORE UPDATE OR DELETE ON public.automation_cutover_snapshots FOR EACH ROW EXECUTE FUNCTION public.p56_snapshot_immutable();