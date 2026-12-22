ALTER TABLE public.product_reservations ADD COLUMN IF NOT EXISTS buyer_user_id uuid;
CREATE INDEX IF NOT EXISTS product_reservations_buyer_user_id_idx ON public.product_reservations (buyer_user_id, created_at DESC) WHERE buyer_user_id IS NOT NULL;
GRANT SELECT ON public.product_reservations TO authenticated;
CREATE POLICY "Buyer reads own reservations" ON public.product_reservations FOR SELECT TO authenticated USING (buyer_user_id = auth.uid());