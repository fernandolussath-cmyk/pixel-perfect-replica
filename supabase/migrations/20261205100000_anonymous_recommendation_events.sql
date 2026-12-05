-- Anonymous first-party recommendation history.
-- No account identifiers, IP addresses, raw search terms or cross-site tracking are stored.
BEGIN;

CREATE TABLE IF NOT EXISTS public.anonymous_recommendation_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  visitor_id uuid NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('product_view', 'category_select', 'cart_add')),
  product_id uuid REFERENCES public.products(id) ON DELETE CASCADE,
  category_slug text CHECK (category_slug IS NULL OR length(category_slug) BETWEEN 1 AND 80),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (event_type = 'product_view' AND product_id IS NOT NULL)
    OR (event_type = 'category_select' AND category_slug IS NOT NULL)
    OR event_type = 'cart_add'
  )
);

CREATE INDEX IF NOT EXISTS anonymous_recommendation_events_visitor_created_idx
  ON public.anonymous_recommendation_events(visitor_id, created_at DESC);

ALTER TABLE public.anonymous_recommendation_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.anonymous_recommendation_events FROM anon, authenticated;
GRANT ALL ON TABLE public.anonymous_recommendation_events TO service_role;

COMMENT ON TABLE public.anonymous_recommendation_events IS
  'First-party anonymous recommendation signals. Retain no longer than 90 days; service-role access only.';

COMMIT;
