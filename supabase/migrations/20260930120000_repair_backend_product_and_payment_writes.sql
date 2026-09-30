-- Repair live backend permissions and missing columns for Bazar do Bie.
-- This migration intentionally does NOT bootstrap an empty database. Apply
-- 20260928000000_initial_bazar_do_bie_schema.sql first if core tables are absent.
-- Safe to re-run; existing seller/product records are preserved.

DO $$
BEGIN
  IF to_regclass('public.sellers') IS NULL OR to_regclass('public.products') IS NULL THEN
    RAISE EXCEPTION
      'Bazar do Bie baseline schema is missing: public.sellers and/or public.products do not exist. Apply the initial migration to the correct Supabase/Lovable project first.';
  END IF;
END
$$;

ALTER TABLE public.sellers
  ADD COLUMN IF NOT EXISTS payment_methods text[] NOT NULL DEFAULT ARRAY[]::text[],
  ADD COLUMN IF NOT EXISTS payment_details jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS delivery_location text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS contact_email text NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS public.product_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  url text NOT NULL,
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS product_images_product_position_idx
  ON public.product_images (product_id, position);

GRANT SELECT ON public.sellers TO anon;
GRANT SELECT, INSERT, UPDATE ON public.sellers TO authenticated;
GRANT ALL ON public.sellers TO service_role;
GRANT SELECT ON public.products TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.products TO authenticated;
GRANT ALL ON public.products TO service_role;
GRANT SELECT ON public.product_images TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.product_images TO authenticated;
GRANT ALL ON public.product_images TO service_role;

ALTER TABLE public.sellers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_images ENABLE ROW LEVEL SECURITY;

-- Prevent seller accounts from editing payment settings for another seller or
-- changing role/approval controls. Payment fields remain editable by their owner.
CREATE OR REPLACE FUNCTION public.guard_seller_privileged_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role'
     AND NOT public.has_role(auth.uid(), 'admin') THEN
    IF NEW.user_id IS DISTINCT FROM OLD.user_id
       OR NEW.account_status IS DISTINCT FROM OLD.account_status
       OR NEW.can_publish IS DISTINCT FROM OLD.can_publish
       OR NEW.block_reason IS DISTINCT FROM OLD.block_reason THEN
      RAISE EXCEPTION 'Only an administrator can change seller account permissions.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_seller_privileged_fields ON public.sellers;
CREATE TRIGGER guard_seller_privileged_fields
BEFORE UPDATE ON public.sellers
FOR EACH ROW EXECUTE FUNCTION public.guard_seller_privileged_fields();

-- Sellers may submit pending products, but cannot approve their own listings
-- or alter privileged listing fields after insertion.
CREATE OR REPLACE FUNCTION public.guard_product_privileged_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF coalesce(auth.role(), '') <> 'service_role'
       AND NOT public.has_role(auth.uid(), 'admin')
       AND (
         NEW.status IS DISTINCT FROM 'pendente'
         OR NEW.sold_count IS DISTINCT FROM 0
         OR NEW.is_demo IS DISTINCT FROM false
         OR NOT EXISTS (
           SELECT 1 FROM public.sellers s
           WHERE s.id = NEW.seller_id
             AND s.user_id = auth.uid()
             AND s.can_publish = true
         )
       ) THEN
      RAISE EXCEPTION 'Sellers can only submit their own products for approval.';
    END IF;
  ELSIF coalesce(auth.role(), '') <> 'service_role'
        AND NOT public.has_role(auth.uid(), 'admin') THEN
    IF NEW.seller_id IS DISTINCT FROM OLD.seller_id
       OR NEW.status IS DISTINCT FROM OLD.status
       OR NEW.rejection_reason IS DISTINCT FROM OLD.rejection_reason
       OR NEW.sold_count IS DISTINCT FROM OLD.sold_count
       OR NEW.is_demo IS DISTINCT FROM OLD.is_demo THEN
      RAISE EXCEPTION 'Only an administrator can change product approval or protected fields.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_product_privileged_fields ON public.products;
CREATE TRIGGER guard_product_privileged_fields
BEFORE INSERT OR UPDATE ON public.products
FOR EACH ROW EXECUTE FUNCTION public.guard_product_privileged_fields();

-- Remove any old INSERT policies on products, then install the two intended
-- paths so a permissive legacy policy cannot bypass the pending-only rule.
DO $$
DECLARE policy_row record;
BEGIN
  FOR policy_row IN
    SELECT policyname FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'products' AND cmd = 'INSERT'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.products', policy_row.policyname);
  END LOOP;
END
$$;

CREATE POLICY "Seller creates own pending products"
  ON public.products FOR INSERT TO authenticated
  WITH CHECK (
    seller_id IN (
      SELECT s.id FROM public.sellers s
      WHERE s.user_id = auth.uid() AND s.can_publish = true
    )
    AND status = 'pendente'
    AND sold_count = 0
    AND is_demo = false
  );

CREATE POLICY "Admin creates products"
  ON public.products FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Rebuild image policies so owners can attach photos to their own products,
-- while public visitors only see images of approved/sold listings.
DO $$
DECLARE policy_row record;
BEGIN
  FOR policy_row IN
    SELECT policyname FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'product_images'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.product_images', policy_row.policyname);
  END LOOP;
END
$$;

CREATE POLICY "Approved product images are public"
  ON public.product_images FOR SELECT TO anon
  USING (EXISTS (
    SELECT 1 FROM public.products p
    WHERE p.id = product_id AND p.status IN ('aprovado', 'vendido')
  ));

CREATE POLICY "Product images visible to authenticated owners"
  ON public.product_images FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.products p
    WHERE p.id = product_id
      AND (
        p.status IN ('aprovado', 'vendido')
        OR public.has_role(auth.uid(), 'admin')
        OR p.seller_id IN (SELECT s.id FROM public.sellers s WHERE s.user_id = auth.uid())
      )
  ));

CREATE POLICY "Sellers manage own product images"
  ON public.product_images FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.products p
    WHERE p.id = product_id
      AND (
        public.has_role(auth.uid(), 'admin')
        OR p.seller_id IN (SELECT s.id FROM public.sellers s WHERE s.user_id = auth.uid())
      )
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.products p
    WHERE p.id = product_id
      AND (
        public.has_role(auth.uid(), 'admin')
        OR p.seller_id IN (SELECT s.id FROM public.sellers s WHERE s.user_id = auth.uid())
      )
  ));

COMMENT ON COLUMN public.sellers.payment_methods IS
  'Payment methods selected by the seller.';
COMMENT ON COLUMN public.sellers.payment_details IS
  'Payment destination details; never store PINs or authentication codes.';
COMMENT ON COLUMN public.products.delivery_location IS
  'Publicly displayed delivery or pickup location.';
COMMENT ON COLUMN public.products.contact_email IS
  'Optional contact email for the product listing.';

NOTIFY pgrst, 'reload schema';
