-- Distinguish user affiliates from the Bazar do Bié institutional affiliate.
BEGIN;

ALTER TABLE public.affiliates
  ALTER COLUMN user_id DROP NOT NULL;

ALTER TABLE public.affiliates
  ADD COLUMN IF NOT EXISTS affiliate_type text NOT NULL DEFAULT 'user';

ALTER TABLE public.affiliates
  DROP CONSTRAINT IF EXISTS affiliates_type_valid;
ALTER TABLE public.affiliates
  ADD CONSTRAINT affiliates_type_valid
  CHECK (affiliate_type IN ('user','platform'));

CREATE UNIQUE INDEX IF NOT EXISTS affiliates_single_platform_uidx
  ON public.affiliates (affiliate_type)
  WHERE affiliate_type = 'platform';

INSERT INTO public.affiliates (user_id, code, affiliate_type, status)
VALUES (NULL, 'BAZARDO-BIE', 'platform', 'active')
ON CONFLICT (code) DO NOTHING;

NOTIFY pgrst, 'reload schema';
COMMIT;
