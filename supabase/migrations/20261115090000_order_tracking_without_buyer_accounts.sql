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

ALTER TABLE public.product_reservations
  ADD COLUMN IF NOT EXISTS status_history jsonb NOT NULL DEFAULT '[]'::jsonb;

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

-- Keep an immutable timeline in the private reservation row whenever its state changes.
CREATE OR REPLACE FUNCTION public.record_product_reservation_status()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  UPDATE public.product_reservations
  SET status_history = COALESCE(status_history, '[]'::jsonb) ||
    jsonb_build_array(jsonb_build_object('status', NEW.status, 'created_at', now()))
  WHERE id = NEW.id;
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
UPDATE public.product_reservations
SET status_history = jsonb_build_array(jsonb_build_object('status', status, 'created_at', created_at))
WHERE status_history = '[]'::jsonb;

NOTIFY pgrst, 'reload schema';
