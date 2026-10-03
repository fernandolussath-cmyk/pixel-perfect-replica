BEGIN;

-- BI obrigatório com exatamente 14 caracteres alfanuméricos.
ALTER TABLE public.mototaxi_passengers
  DROP CONSTRAINT IF EXISTS mototaxi_passengers_bi_format_check;
ALTER TABLE public.mototaxi_passengers
  ADD CONSTRAINT mototaxi_passengers_bi_format_check
  CHECK (bi_number ~ '^[A-Za-z0-9]{14}$') NOT VALID;

ALTER TABLE public.mototaxi_drivers
  DROP CONSTRAINT IF EXISTS mototaxi_drivers_bi_format_check;
ALTER TABLE public.mototaxi_drivers
  ADD CONSTRAINT mototaxi_drivers_bi_format_check
  CHECK (bi_number IS NULL OR bi_number ~ '^[A-Za-z0-9]{14}$') NOT VALID;

-- Impede reutilização do mesmo BI entre passageiros e motoqueiros.
CREATE OR REPLACE FUNCTION public.validate_mototaxi_bi_unique()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  normalized_bi text;
  duplicate_found boolean := false;
BEGIN
  normalized_bi := upper(regexp_replace(trim(coalesce(NEW.bi_number, '')), '[^A-Za-z0-9]', '', 'g'));

  IF normalized_bi = '' THEN
    RAISE EXCEPTION 'O número do BI é obrigatório.';
  END IF;

  IF length(normalized_bi) <> 14 THEN
    RAISE EXCEPTION 'O número do BI deve conter exatamente 14 caracteres.';
  END IF;

  NEW.bi_number := normalized_bi;

  -- Evita duas contas usarem o mesmo BI em transações concorrentes.
  PERFORM pg_advisory_xact_lock(hashtext(normalized_bi));

  IF TG_TABLE_NAME = 'mototaxi_passengers' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.mototaxi_passengers
      WHERE bi_number = normalized_bi AND id <> NEW.id
    ) OR EXISTS (
      SELECT 1 FROM public.mototaxi_drivers
      WHERE bi_number = normalized_bi
    ) INTO duplicate_found;
  ELSE
    SELECT EXISTS (
      SELECT 1 FROM public.mototaxi_drivers
      WHERE bi_number = normalized_bi AND id <> NEW.id
    ) OR EXISTS (
      SELECT 1 FROM public.mototaxi_passengers
      WHERE bi_number = normalized_bi
    ) INTO duplicate_found;
  END IF;

  IF duplicate_found THEN
    RAISE EXCEPTION 'Este número de BI já está cadastrado e não pode ser usado noutra conta.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS mototaxi_passengers_bi_unique ON public.mototaxi_passengers;
CREATE TRIGGER mototaxi_passengers_bi_unique
BEFORE INSERT OR UPDATE OF bi_number ON public.mototaxi_passengers
FOR EACH ROW EXECUTE FUNCTION public.validate_mototaxi_bi_unique();

DROP TRIGGER IF EXISTS mototaxi_drivers_bi_unique ON public.mototaxi_drivers;
CREATE TRIGGER mototaxi_drivers_bi_unique
BEFORE INSERT OR UPDATE OF bi_number ON public.mototaxi_drivers
FOR EACH ROW EXECUTE FUNCTION public.validate_mototaxi_bi_unique();

CREATE INDEX IF NOT EXISTS mototaxi_drivers_bi_idx ON public.mototaxi_drivers(bi_number);

NOTIFY pgrst, 'reload schema';
COMMIT;