-- Keep buyer checkout responsive when many reservations have expired.
-- Process a small batch per checkout instead of finalizing the entire backlog.
BEGIN;

CREATE OR REPLACE FUNCTION public.expire_product_reservations()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r record;
  v_sale_id uuid;
  v_commission numeric(14,2);
  v_count integer := 0;
BEGIN
  FOR r IN
    SELECT
      pr.id AS reservation_id,
      pr.product_id,
      pr.seller_id,
      pr.buyer_name,
      pr.requested_quantity,
      p.name AS product_name,
      p.price,
      p.quantity AS remaining_quantity,
      s.full_name,
      s.store_name
    FROM public.product_reservations pr
    JOIN public.products p ON p.id = pr.product_id
    JOIN public.sellers s ON s.id = pr.seller_id
    WHERE pr.status = 'active'
      AND pr.expires_at <= now()
      AND p.status IN ('aprovado', 'reservado')
    ORDER BY pr.expires_at ASC
    LIMIT 20
    FOR UPDATE OF pr SKIP LOCKED
  LOOP
    UPDATE public.product_reservations
    SET status = 'expired_sold', resolved_at = now()
    WHERE id = r.reservation_id AND status = 'active';

    IF NOT FOUND THEN CONTINUE; END IF;

    INSERT INTO public.sales (
      product_id, seller_id, buyer_name, amount, quantity, sold_at, status
    )
    VALUES (
      r.product_id, r.seller_id, r.buyer_name,
      r.price * r.requested_quantity, r.requested_quantity, now(), 'registada'
    )
    RETURNING id INTO v_sale_id;

    v_commission := round((r.price * r.requested_quantity) * 0.05, 2);

    INSERT INTO public.commissions (sale_id, seller_id, percent, amount, status)
    VALUES (v_sale_id, r.seller_id, 5, v_commission, 'pendente');

    UPDATE public.products
    SET
      sold_count = COALESCE(sold_count, 0) + r.requested_quantity,
      status = CASE WHEN quantity <= 0 THEN 'vendido' ELSE 'aprovado' END,
      updated_at = now()
    WHERE id = r.product_id;

    INSERT INTO public.notifications (type, message, metadata)
    VALUES (
      'produto_vendido_automaticamente',
      'Compra confirmada após 24 horas: ' || r.requested_quantity || ' unidade(s) de ' || r.product_name,
      jsonb_build_object(
        'product_id', r.product_id,
        'reservation_id', r.reservation_id,
        'sale_id', v_sale_id,
        'quantity', r.requested_quantity
      )
    );

    INSERT INTO public.notifications (type, message, metadata)
    VALUES (
      'comissao_pendente',
      'Comissão pendente de ' || v_commission || ' Kz — ' ||
        COALESCE(NULLIF(r.store_name, ''), r.full_name),
      jsonb_build_object(
        'sale_id', v_sale_id,
        'amount', v_commission,
        'quantity', r.requested_quantity,
        'automatic_expiry', true
      )
    );

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.expire_product_reservations() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_product_reservations() TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
