-- Associate newly created product reservations with the authenticated buyer.
-- Historical guest reservations remain NULL and retain their tracking codes.
BEGIN;

ALTER TABLE public.product_reservations
  ADD COLUMN IF NOT EXISTS buyer_user_id uuid
  REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS product_reservations_buyer_user_created_idx
  ON public.product_reservations (buyer_user_id, created_at DESC)
  WHERE buyer_user_id IS NOT NULL;

COMMENT ON COLUMN public.product_reservations.buyer_user_id IS
  'Authenticated account that created this order. NULL is preserved for historical guest checkouts.';

NOTIFY pgrst, 'reload schema';
COMMIT;
