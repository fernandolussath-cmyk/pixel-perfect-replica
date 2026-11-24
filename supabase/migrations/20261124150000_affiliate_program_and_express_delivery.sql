-- Affiliate programme, order attribution and Bazar do Bié Express hand-off.
BEGIN;

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS affiliate_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS affiliate_commission_percent numeric(5,2) NOT NULL DEFAULT 0;

ALTER TABLE public.products
  DROP CONSTRAINT IF EXISTS products_affiliate_commission_percent_valid;
ALTER TABLE public.products
  ADD CONSTRAINT products_affiliate_commission_percent_valid
  CHECK (affiliate_commission_percent >= 0 AND affiliate_commission_percent <= 100);

CREATE TABLE IF NOT EXISTS public.affiliates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  code text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT affiliates_code_valid CHECK (code ~ '^[A-Z0-9-]{6,24}$')
);

CREATE UNIQUE INDEX IF NOT EXISTS affiliates_code_upper_uidx ON public.affiliates (upper(code));
CREATE INDEX IF NOT EXISTS affiliates_status_created_idx ON public.affiliates (status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.affiliate_clicks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  affiliate_id uuid NOT NULL REFERENCES public.affiliates(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  visitor_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (affiliate_id, product_id, visitor_key)
);
CREATE INDEX IF NOT EXISTS affiliate_clicks_affiliate_created_idx
  ON public.affiliate_clicks (affiliate_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.affiliate_payout_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  affiliate_id uuid NOT NULL REFERENCES public.affiliates(id) ON DELETE RESTRICT,
  amount_kz numeric(14,2) NOT NULL CHECK (amount_kz > 0),
  status text NOT NULL DEFAULT 'em_analise'
    CHECK (status IN ('em_analise','pago','rejeitado')),
  note text NOT NULL DEFAULT '',
  admin_note text NOT NULL DEFAULT '',
  requested_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS affiliate_payout_requests_affiliate_status_idx
  ON public.affiliate_payout_requests (affiliate_id, status, requested_at DESC);

ALTER TABLE public.product_reservations
  ADD COLUMN IF NOT EXISTS affiliate_id uuid REFERENCES public.affiliates(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS affiliate_code_snapshot text,
  ADD COLUMN IF NOT EXISTS affiliate_commission_percent_snapshot numeric(5,2) NOT NULL DEFAULT 0;

ALTER TABLE public.sales
  ADD COLUMN IF NOT EXISTS reservation_id uuid UNIQUE REFERENCES public.product_reservations(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS public.affiliate_commissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  affiliate_id uuid NOT NULL REFERENCES public.affiliates(id) ON DELETE RESTRICT,
  reservation_id uuid NOT NULL UNIQUE REFERENCES public.product_reservations(id) ON DELETE RESTRICT,
  sale_id uuid NOT NULL UNIQUE REFERENCES public.sales(id) ON DELETE RESTRICT,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  product_name_snapshot text NOT NULL DEFAULT '',
  quantity integer NOT NULL CHECK (quantity > 0),
  base_amount_kz numeric(14,2) NOT NULL CHECK (base_amount_kz >= 0),
  percent numeric(5,2) NOT NULL CHECK (percent > 0 AND percent <= 100),
  amount_kz numeric(14,2) NOT NULL CHECK (amount_kz >= 0),
  status text NOT NULL DEFAULT 'aguarda_entrega'
    CHECK (status IN ('aguarda_entrega','disponivel','solicitada','paga','anulada')),
  payout_request_id uuid REFERENCES public.affiliate_payout_requests(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  delivered_at timestamptz,
  paid_at timestamptz
);
CREATE INDEX IF NOT EXISTS affiliate_commissions_affiliate_status_idx
  ON public.affiliate_commissions (affiliate_id, status, created_at DESC);

ALTER TABLE public.affiliates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.affiliate_clicks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.affiliate_payout_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.affiliate_commissions ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.affiliates, public.affiliate_clicks, public.affiliate_payout_requests, public.affiliate_commissions TO authenticated;
GRANT ALL ON public.affiliates, public.affiliate_clicks, public.affiliate_payout_requests, public.affiliate_commissions TO service_role;

DROP POLICY IF EXISTS "Afiliado consulta a propria conta" ON public.affiliates;
CREATE POLICY "Afiliado consulta a propria conta" ON public.affiliates
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Admin consulta cliques de afiliados" ON public.affiliate_clicks;
CREATE POLICY "Admin consulta cliques de afiliados" ON public.affiliate_clicks
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Afiliado consulta as proprias comissoes" ON public.affiliate_commissions;
CREATE POLICY "Afiliado consulta as proprias comissoes" ON public.affiliate_commissions
  FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.affiliates a WHERE a.id = affiliate_id AND a.user_id = auth.uid())
    OR public.has_role(auth.uid(), 'admin')
  );

DROP POLICY IF EXISTS "Afiliado consulta os proprios levantamentos" ON public.affiliate_payout_requests;
CREATE POLICY "Afiliado consulta os proprios levantamentos" ON public.affiliate_payout_requests
  FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.affiliates a WHERE a.id = affiliate_id AND a.user_id = auth.uid())
    OR public.has_role(auth.uid(), 'admin')
  );

CREATE OR REPLACE FUNCTION public.reserve_product_with_affiliate(
  _product_id uuid,
  _buyer_name text,
  _buyer_phone text,
  _buyer_address text,
  _public_landmarks text,
  _payment_method text,
  _quantity integer,
  _buyer_municipality text,
  _buyer_province text,
  _affiliate_code text DEFAULT NULL
)
RETURNS TABLE(reservation_id uuid, expires_at timestamptz, remaining_quantity integer, unit_price numeric, delivery_fee numeric, delivery_included boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_result record;
  v_affiliate_id uuid;
  v_percent numeric(5,2);
  v_code text := upper(trim(COALESCE(_affiliate_code, '')));
BEGIN
  FOR v_result IN
    SELECT * FROM public.reserve_product(
      _product_id, _buyer_name, _buyer_phone, _buyer_address, _public_landmarks,
      _payment_method, _quantity, _buyer_municipality, _buyer_province
    )
  LOOP
    IF v_code <> '' THEN
      SELECT a.id, p.affiliate_commission_percent
        INTO v_affiliate_id, v_percent
      FROM public.affiliates a
      JOIN public.products p ON p.id = _product_id
      WHERE upper(a.code) = v_code
        AND a.status = 'active'
        AND p.affiliate_enabled = true
        AND p.affiliate_commission_percent > 0
      LIMIT 1;

      IF v_affiliate_id IS NOT NULL THEN
        UPDATE public.product_reservations
        SET affiliate_id = v_affiliate_id,
            affiliate_code_snapshot = v_code,
            affiliate_commission_percent_snapshot = v_percent
        WHERE id = v_result.reservation_id;
      END IF;
    END IF;
    reservation_id := v_result.reservation_id;
    expires_at := v_result.expires_at;
    remaining_quantity := v_result.remaining_quantity;
    unit_price := v_result.unit_price;
    delivery_fee := v_result.delivery_fee;
    delivery_included := v_result.delivery_included;
    RETURN NEXT;
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.reserve_product_cart_with_affiliates(
  _items jsonb,
  _buyer_name text,
  _buyer_phone text,
  _buyer_address text,
  _public_landmarks text,
  _buyer_municipality text,
  _buyer_province text
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_result jsonb;
  v_row jsonb;
  v_code text;
  v_affiliate_id uuid;
  v_percent numeric(5,2);
BEGIN
  v_result := public.reserve_product_cart(
    _items, _buyer_name, _buyer_phone, _buyer_address, _public_landmarks,
    _buyer_municipality, _buyer_province
  );

  FOR v_row IN SELECT value FROM jsonb_array_elements(v_result)
  LOOP
    SELECT upper(trim(COALESCE(item.value->>'affiliateCode', '')))
      INTO v_code
    FROM jsonb_array_elements(_items) AS item(value)
    WHERE item.value->>'productId' = v_row->>'product_id'
    LIMIT 1;

    IF COALESCE(v_code, '') <> '' THEN
      SELECT a.id, p.affiliate_commission_percent
        INTO v_affiliate_id, v_percent
      FROM public.affiliates a
      JOIN public.products p ON p.id = (v_row->>'product_id')::uuid
      WHERE upper(a.code) = v_code
        AND a.status = 'active'
        AND p.affiliate_enabled = true
        AND p.affiliate_commission_percent > 0
      LIMIT 1;

      IF v_affiliate_id IS NOT NULL THEN
        UPDATE public.product_reservations
        SET affiliate_id = v_affiliate_id,
            affiliate_code_snapshot = v_code,
            affiliate_commission_percent_snapshot = v_percent
        WHERE id = (v_row->>'reservation_id')::uuid;
      END IF;
    END IF;
    v_affiliate_id := NULL;
    v_percent := NULL;
  END LOOP;

  RETURN v_result;
END;
$$;

-- The seller confirms stock and the sale. The affiliate reward is held until the
-- Bazar Express delivery is marked as delivered by the administration.
CREATE OR REPLACE FUNCTION public.confirm_product_reservation(_reservation_id uuid, _seller_id uuid)
RETURNS TABLE(sale_id uuid, commission_amount numeric, remaining_quantity integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_reservation public.product_reservations%ROWTYPE;
  v_product public.products%ROWTYPE;
  v_sale_id uuid;
  v_commission numeric(14,2);
  v_amount numeric(14,2);
  v_goods_amount numeric(14,2);
  v_unit_price numeric(14,2);
  v_delivery_fee numeric(14,2);
  v_affiliate_amount numeric(14,2);
BEGIN
  SELECT * INTO v_reservation FROM public.product_reservations
  WHERE id = _reservation_id AND seller_id = _seller_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pedido de compra não encontrado neste painel.'; END IF;

  SELECT * INTO v_product FROM public.products WHERE id = v_reservation.product_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'O produto deste pedido já não existe.'; END IF;

  SELECT * INTO v_reservation FROM public.product_reservations
  WHERE id = _reservation_id AND seller_id = _seller_id FOR UPDATE;

  IF v_reservation.status <> 'active' THEN RAISE EXCEPTION 'Este pedido já foi confirmado, cancelado ou expirou.'; END IF;
  IF v_reservation.expires_at <= now() THEN RAISE EXCEPTION 'O prazo deste pedido expirou. O comprador deve fazer um novo pedido.'; END IF;
  IF v_product.status NOT IN ('aprovado', 'reservado') THEN RAISE EXCEPTION 'Este produto não está disponível para concluir o pedido.'; END IF;
  IF COALESCE(v_product.quantity, 0) < v_reservation.requested_quantity THEN
    RAISE EXCEPTION 'Stock insuficiente para confirmar este pedido. Existem % unidade(s).', COALESCE(v_product.quantity, 0);
  END IF;

  v_unit_price := COALESCE(NULLIF(v_reservation.unit_price_snapshot, 0), v_product.price);
  v_delivery_fee := COALESCE(v_reservation.delivery_fee_snapshot, 0);
  v_goods_amount := round(v_unit_price * v_reservation.requested_quantity, 2);
  v_amount := round(v_goods_amount + v_delivery_fee, 2);
  v_commission := round(v_goods_amount * 0.055, 2);

  INSERT INTO public.sales (
    reservation_id, product_id, seller_id, buyer_name, buyer_phone, buyer_address,
    public_landmarks, payment_method, amount, delivery_fee_amount, quantity, sold_at, status
  )
  VALUES (
    v_reservation.id, v_product.id, _seller_id, v_reservation.buyer_name, v_reservation.buyer_phone,
    v_reservation.buyer_address, v_reservation.public_landmarks, v_reservation.payment_method,
    v_amount, v_delivery_fee, v_reservation.requested_quantity, now(), 'registada'
  ) RETURNING id INTO v_sale_id;

  INSERT INTO public.commissions (sale_id, seller_id, percent, amount, status)
  VALUES (v_sale_id, _seller_id, 5.5, v_commission, 'pendente');

  IF v_reservation.affiliate_id IS NOT NULL
     AND v_reservation.affiliate_commission_percent_snapshot > 0 THEN
    v_affiliate_amount := round(
      v_goods_amount * v_reservation.affiliate_commission_percent_snapshot / 100,
      2
    );
    INSERT INTO public.affiliate_commissions (
      affiliate_id, reservation_id, sale_id, product_id, product_name_snapshot,
      quantity, base_amount_kz, percent, amount_kz, status
    )
    VALUES (
      v_reservation.affiliate_id, v_reservation.id, v_sale_id, v_product.id, v_product.name,
      v_reservation.requested_quantity, v_goods_amount,
      v_reservation.affiliate_commission_percent_snapshot, v_affiliate_amount, 'aguarda_entrega'
    );
  END IF;

  UPDATE public.products
  SET quantity = quantity - v_reservation.requested_quantity,
      sold_count = COALESCE(sold_count, 0) + v_reservation.requested_quantity,
      status = CASE WHEN quantity - v_reservation.requested_quantity <= 0 THEN 'vendido' ELSE 'aprovado' END,
      updated_at = now()
  WHERE id = v_product.id
  RETURNING quantity INTO remaining_quantity;

  UPDATE public.product_reservations SET status = 'confirmed', resolved_at = now()
  WHERE id = v_reservation.id AND status = 'active';
  IF NOT FOUND THEN RAISE EXCEPTION 'Este pedido já foi processado por outra operação.'; END IF;

  INSERT INTO public.notifications (type, message, metadata)
  VALUES ('produto_vendido', 'Venda confirmada pelo vendedor: ' || v_reservation.requested_quantity || ' unidade(s) de ' || v_product.name,
    jsonb_build_object('product_id', v_product.id, 'reservation_id', v_reservation.id, 'sale_id', v_sale_id,
      'seller_id', _seller_id, 'buyer_name', v_reservation.buyer_name, 'quantity', v_reservation.requested_quantity,
      'amount', v_amount, 'delivery_fee_amount', v_delivery_fee, 'remaining_quantity', remaining_quantity));
  INSERT INTO public.notifications (type, message, metadata)
  VALUES ('comissao_pendente', 'Comissão pendente de ' || v_commission || ' Kz', 
    jsonb_build_object('sale_id', v_sale_id, 'seller_id', _seller_id, 'amount', v_commission, 'quantity', v_reservation.requested_quantity));

  sale_id := v_sale_id;
  commission_amount := v_commission;
  RETURN NEXT;
END;
$function$;

CREATE OR REPLACE FUNCTION public.settle_affiliate_commission_on_delivery()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status = 'delivered' THEN
      UPDATE public.affiliate_commissions
      SET status = 'disponivel', delivered_at = COALESCE(delivered_at, now())
      WHERE reservation_id = NEW.id AND status = 'aguarda_entrega';
    ELSIF NEW.status IN ('refused','cancelled','expired','expired_sold') THEN
      UPDATE public.affiliate_commissions
      SET status = 'anulada'
      WHERE reservation_id = NEW.id AND status IN ('aguarda_entrega','disponivel');
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS affiliate_commission_delivery_status ON public.product_reservations;
CREATE TRIGGER affiliate_commission_delivery_status
  AFTER UPDATE OF status ON public.product_reservations
  FOR EACH ROW EXECUTE FUNCTION public.settle_affiliate_commission_on_delivery();

CREATE OR REPLACE FUNCTION public.request_affiliate_payout()
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_affiliate_id uuid;
  v_amount numeric(14,2);
  v_request_id uuid;
BEGIN
  SELECT id INTO v_affiliate_id
  FROM public.affiliates
  WHERE user_id = auth.uid() AND status = 'active'
  FOR UPDATE;
  IF v_affiliate_id IS NULL THEN RAISE EXCEPTION 'Activa uma conta de afiliado antes de solicitar um levantamento.'; END IF;

  SELECT COALESCE(sum(amount_kz), 0) INTO v_amount
  FROM public.affiliate_commissions
  WHERE affiliate_id = v_affiliate_id AND status = 'disponivel';
  IF v_amount <= 0 THEN RAISE EXCEPTION 'Não existe saldo disponível para levantamento.'; END IF;

  INSERT INTO public.affiliate_payout_requests (affiliate_id, amount_kz)
  VALUES (v_affiliate_id, v_amount)
  RETURNING id INTO v_request_id;

  UPDATE public.affiliate_commissions
  SET status = 'solicitada', payout_request_id = v_request_id
  WHERE affiliate_id = v_affiliate_id AND status = 'disponivel';

  RETURN v_request_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.review_affiliate_payout(
  _request_id uuid,
  _decision text,
  _admin_note text DEFAULT ''
)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_request public.affiliate_payout_requests%ROWTYPE;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Apenas a administração pode rever levantamentos de afiliados.';
  END IF;
  IF _decision NOT IN ('pago','rejeitado') THEN
    RAISE EXCEPTION 'Decisão de pagamento inválida.';
  END IF;

  SELECT * INTO v_request FROM public.affiliate_payout_requests
  WHERE id = _request_id FOR UPDATE;
  IF NOT FOUND OR v_request.status <> 'em_analise' THEN
    RAISE EXCEPTION 'Pedido de levantamento não encontrado ou já revisto.';
  END IF;

  UPDATE public.affiliate_payout_requests
  SET status = _decision,
      admin_note = trim(COALESCE(_admin_note,'')),
      reviewed_at = now(),
      reviewed_by = auth.uid()
  WHERE id = _request_id;

  IF _decision = 'pago' THEN
    UPDATE public.affiliate_commissions
    SET status = 'paga', paid_at = now()
    WHERE payout_request_id = _request_id AND status = 'solicitada';
  ELSE
    UPDATE public.affiliate_commissions
    SET status = 'disponivel', payout_request_id = NULL
    WHERE payout_request_id = _request_id AND status = 'solicitada';
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.reserve_product_with_affiliate(uuid,text,text,text,text,text,integer,text,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.reserve_product_cart_with_affiliates(jsonb,text,text,text,text,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.request_affiliate_payout() TO authenticated;
GRANT EXECUTE ON FUNCTION public.review_affiliate_payout(uuid,text,text) TO authenticated;

REVOKE ALL ON FUNCTION public.settle_affiliate_commission_on_delivery() FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
