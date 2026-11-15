-- Order tracking for guest checkout. Private buyer data remains inaccessible to public clients.
ALTER TABLE public.product_reservations
  ADD COLUMN IF NOT EXISTS tracking_code text;

-- Give existing reservations a tracking code before enforcing uniqueness and NOT NULL.
UPDATE public.product_reservations
SET tracking_code = upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16))
WHERE tracking_code IS NULL OR tracking_code = '';

CREATE UNIQUE INDEX IF NOT EXISTS product_reservations_tracking_code_uidx
  ON public.product_reservations (tracking_code);

ALTER TABLE public.product_reservations
  ALTER COLUMN tracking_code SET NOT NULL;

-- Keep the current reservation lifecycle and add fulfilment milestones.
DO $$
DECLARE c record;
BEGIN
  FOR c IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.product_reservations'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE public.product_reservations DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

ALTER TABLE public.product_reservations
  ADD CONSTRAINT product_reservations_status_check
  CHECK (status IN ('active', 'confirmed', 'expired_sold', 'cancelled', 'preparing', 'shipped', 'delivered', 'refused'));

CREATE TABLE IF NOT EXISTS public.product_reservation_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id uuid NOT NULL REFERENCES public.product_reservations(id) ON DELETE CASCADE,
  status text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS product_reservation_status_history_reservation_idx
  ON public.product_reservation_status_history (reservation_id, created_at);

ALTER TABLE public.product_reservation_status_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.product_reservation_status_history FROM anon, authenticated;
GRANT ALL ON public.product_reservation_status_history TO service_role;

-- Generate an opaque 64-bit human-typeable code on every new reservation.
CREATE OR REPLACE FUNCTION public.set_product_reservation_tracking_code()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE v_code text;
BEGIN
  IF NEW.tracking_code IS NULL OR NEW.tracking_code = '' THEN
    LOOP
      v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16));
      EXIT WHEN NOT EXISTS (
        SELECT 1 FROM public.product_reservations
        WHERE tracking_code = v_code
      );
    END LOOP;
    NEW.tracking_code := v_code;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.set_product_reservation_tracking_code() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_product_reservation_tracking_code() TO service_role;

DROP TRIGGER IF EXISTS product_reservations_set_tracking_code ON public.product_reservations;
CREATE TRIGGER product_reservations_set_tracking_code
  BEFORE INSERT ON public.product_reservations
  FOR EACH ROW EXECUTE FUNCTION public.set_product_reservation_tracking_code();

-- Keep an immutable timeline whenever a reservation is created or its state changes.
CREATE OR REPLACE FUNCTION public.record_product_reservation_status()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.product_reservation_status_history (reservation_id, status)
    VALUES (NEW.id, NEW.status);
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO public.product_reservation_status_history (reservation_id, status)
    VALUES (NEW.id, NEW.status);
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.record_product_reservation_status() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_product_reservation_status() TO service_role;

DROP TRIGGER IF EXISTS product_reservations_record_status ON public.product_reservations;
CREATE TRIGGER product_reservations_record_status
  AFTER INSERT OR UPDATE OF status ON public.product_reservations
  FOR EACH ROW EXECUTE FUNCTION public.record_product_reservation_status();

-- Backfill the initial timeline entry for existing reservations.
INSERT INTO public.product_reservation_status_history (reservation_id, status, created_at)
SELECT pr.id, pr.status, pr.created_at
FROM public.product_reservations pr
WHERE NOT EXISTS (
  SELECT 1 FROM public.product_reservation_status_history h
  WHERE h.reservation_id = pr.id
);

NOTIFY pgrst, 'reload schema';
