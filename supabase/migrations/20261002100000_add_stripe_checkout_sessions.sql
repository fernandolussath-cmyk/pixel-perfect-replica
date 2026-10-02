-- Stripe checkout sessions and secure handoff into the existing seller-confirmation flow.
BEGIN;

CREATE TABLE IF NOT EXISTS public.stripe_checkout_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  stripe_session_id text NOT NULL UNIQUE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  seller_id uuid NOT NULL REFERENCES public.sellers(id) ON DELETE CASCADE,
  buyer_name text NOT NULL,
  buyer_phone text NOT NULL,
  buyer_address text NOT NULL DEFAULT '',
  public_landmarks text NOT NULL DEFAULT '',
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_price_kz numeric(14,2) NOT NULL,
  amount_total numeric(14,2) NOT NULL,
  currency text NOT NULL DEFAULT 'usd',
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','paid','expired','requires_review')),
  reservation_id uuid REFERENCES public.product_reservations(id) ON DELETE SET NULL,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS stripe_checkout_sessions_seller_idx
  ON public.stripe_checkout_sessions (seller_id, created_at DESC);
CREATE INDEX IF NOT EXISTS stripe_checkout_sessions_product_idx
  ON public.stripe_checkout_sessions (product_id, created_at DESC);

ALTER TABLE public.stripe_checkout_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.stripe_checkout_sessions FROM anon, authenticated;
GRANT ALL ON public.stripe_checkout_sessions TO service_role;

CREATE OR REPLACE FUNCTION public.finalize_stripe_checkout(_stripe_session_id text)
RETURNS TABLE(status text, reservation_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session public.stripe_checkout_sessions%ROWTYPE;
  v_product public.products%ROWTYPE;
  v_pending integer := 0;
  v_available integer := 0;
  v_reservation_id uuid;
BEGIN
  SELECT * INTO v_session
  FROM public.stripe_checkout_sessions
  WHERE stripe_session_id = _stripe_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sessão Stripe não encontrada.';
  END IF;

  IF v_session.status <> 'pending' THEN
    RETURN QUERY SELECT v_session.status, v_session.reservation_id;
    RETURN;
  END IF;

  PERFORM public.expire_product_reservations();

  SELECT * INTO v_product
  FROM public.products
  WHERE id = v_session.product_id
  FOR UPDATE;

  IF NOT FOUND OR v_product.status <> 'aprovado' THEN
    UPDATE public.stripe_checkout_sessions
    SET status = 'requires_review'
    WHERE id = v_session.id;
    INSERT INTO public.notifications (type, message, metadata)
    VALUES (
      'stripe_requer_revisao',
      'Pagamento Stripe recebido, mas o produto já não está disponível para criar o pedido.',
      jsonb_build_object('stripe_session_id', _stripe_session_id, 'product_id', v_session.product_id, 'seller_id', v_session.seller_id)
    );
    RETURN QUERY SELECT 'requires_review'::text, NULL::uuid;
    RETURN;
  END IF;

  IF length(trim(COALESCE(v_product.delivery_location, ''))) < 5 THEN
    UPDATE public.stripe_checkout_sessions
    SET status = 'requires_review'
    WHERE id = v_session.id;
    INSERT INTO public.notifications (type, message, metadata)
    VALUES (
      'stripe_requer_revisao',
      'Pagamento Stripe recebido, mas o produto não tem local público de entrega configurado.',
      jsonb_build_object('stripe_session_id', _stripe_session_id, 'product_id', v_session.product_id, 'seller_id', v_session.seller_id)
    );
    RETURN QUERY SELECT 'requires_review'::text, NULL::uuid;
    RETURN;
  END IF;

  SELECT COALESCE(sum(pr.requested_quantity), 0)::integer
  INTO v_pending
  FROM public.product_reservations pr
  WHERE pr.product_id = v_product.id
    AND pr.status = 'active'
    AND pr.expires_at > now();

  v_available := GREATEST(COALESCE(v_product.quantity, 0) - v_pending, 0);
  IF v_session.quantity > v_available THEN
    UPDATE public.stripe_checkout_sessions
    SET status = 'requires_review'
    WHERE id = v_session.id;
    INSERT INTO public.notifications (type, message, metadata)
    VALUES (
      'stripe_requer_revisao',
      'Pagamento Stripe recebido, mas o stock disponível já não é suficiente. Requer intervenção.',
      jsonb_build_object('stripe_session_id', _stripe_session_id, 'product_id', v_session.product_id, 'seller_id', v_session.seller_id, 'quantity', v_session.quantity, 'available', v_available)
    );
    RETURN QUERY SELECT 'requires_review'::text, NULL::uuid;
    RETURN;
  END IF;

  INSERT INTO public.product_reservations (
    product_id, seller_id, buyer_name, buyer_phone, buyer_address,
    public_landmarks, payment_method, requested_quantity, status, expires_at
  )
  VALUES (
    v_product.id, v_product.seller_id, trim(v_session.buyer_name), trim(v_session.buyer_phone),
    trim(v_session.buyer_address), trim(v_session.public_landmarks),
    'stripe', v_session.quantity, 'active', now() + interval '24 hours'
  )
  RETURNING id INTO v_reservation_id;

  UPDATE public.stripe_checkout_sessions
  SET status = 'paid', reservation_id = v_reservation_id, paid_at = now()
  WHERE id = v_session.id;

  INSERT INTO public.notifications (type, message, metadata)
  VALUES (
    'pedido_compra_pendente',
    'Pagamento Stripe recebido: pedido à espera da tua confirmação — ' || v_session.quantity || ' unidade(s) de ' || v_product.name,
    jsonb_build_object(
      'product_id', v_product.id,
      'reservation_id', v_reservation_id,
      'seller_id', v_product.seller_id,
      'buyer_name', v_session.buyer_name,
      'quantity', v_session.quantity,
      'payment_method', 'stripe',
      'stripe_session_id', _stripe_session_id
    )
  );

  RETURN QUERY SELECT 'paid'::text, v_reservation_id;
END;
$$;

REVOKE ALL ON FUNCTION public.finalize_stripe_checkout(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_stripe_checkout(text) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
