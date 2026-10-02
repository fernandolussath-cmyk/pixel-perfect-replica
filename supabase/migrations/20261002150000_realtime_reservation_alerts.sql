-- Bazar do Bié: real-time seller alerts for new product reservations.
BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'product_reservations'
      AND policyname = 'Seller reads own reservations'
  ) THEN
    CREATE POLICY "Seller reads own reservations"
      ON public.product_reservations
      FOR SELECT TO authenticated
      USING (
        public.has_role(auth.uid(), 'admin')
        OR seller_id IN (
          SELECT s.id
          FROM public.sellers s
          WHERE s.user_id = auth.uid()
        )
      );
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'product_reservations'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.product_reservations;
  END IF;
END
$$;

COMMIT;
