
-- Social CEO v1: monitor keywords + unified mention inbox

CREATE TABLE public.monitor_keywords (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  keyword text NOT NULL,
  kind text NOT NULL DEFAULT 'brand' CHECK (kind IN ('brand','competitor','product','topic')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, keyword)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.monitor_keywords TO authenticated;
GRANT ALL ON public.monitor_keywords TO service_role;
ALTER TABLE public.monitor_keywords ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own keywords" ON public.monitor_keywords
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE TABLE public.mentions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  platform text NOT NULL,                    -- reddit, x, web, news, forum
  external_url text NOT NULL,
  author text,
  title text,
  snippet text NOT NULL,
  posted_at timestamptz,
  matched_keyword text,
  sentiment text CHECK (sentiment IN ('positive','neutral','negative','angry','excited','confused')),
  intent text CHECK (intent IN ('purchase','question','complaint','praise','recommendation_request','comparison','support','spam','other')),
  urgency int CHECK (urgency BETWEEN 0 AND 100),
  score int CHECK (score BETWEEN 0 AND 100),
  summary text,
  suggested_reply text,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','replied','dismissed','snoozed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, external_url)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mentions TO authenticated;
GRANT ALL ON public.mentions TO service_role;
ALTER TABLE public.mentions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own mentions" ON public.mentions
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE TRIGGER trg_mentions_updated
  BEFORE UPDATE ON public.mentions
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX mentions_user_status_created_idx
  ON public.mentions (user_id, status, created_at DESC);
