-- Bazar do Bié: atomic seller-side sale registration with inventory quantity.

BEGIN;

CREATE OR REPLACE FUNCTION public.register_product_sale(
  _product_id uuid,
  _seller_id uuid,
  _quantity integer,
  _amount numeric,
  _buyer_name text
)
RETURNS TABLE (
  sale_id uuid,
  commission_amount numeric,
  remaining_quantity integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_product public.products%ROWTYPE;
  v_sale_id uuid;
  v_commission numeric(14,2);
BEGIN
  IF _quantity IS NULL OR _quantity < 1 THEN
    RAISE EXCEPTION 'Indica uma quantidade de venda válida.';
  END IF;

  IF _amount IS NULL OR _amount <= 0 THEN
    RAISE EXCEPTION 'Indica um valor total de venda válido.';
  END IF;

  SELECT *
  INTO v_product
  FROM public.products
  WHERE id = _product_id
    AND seller_id = _seller_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Produto não encontrado.';
  END IF;

  IF v_product.status <> 'aprovado' THEN
    IF v_product.status = 'reservado' THEN
      RAISE EXCEPTION 'Este produto não tem unidades disponíveis; as unidades restantes estão reservadas para compradores.';
    END IF;
    RAISE EXCEPTION 'Só é possível registar a venda de produtos disponíveis.';
  END IF;

  IF v_product.quantity < _quantity THEN
    RAISE EXCEPTION 'A quantidade indicada é superior ao stock disponível. Restam % unidade(s).', v_product.quantity;
  END IF;

  INSERT INTO public.sales (
    product_id,
    seller_id,
    buyer_name,
    amount,
    quantity,
    sold_at,
    status
  )
  VALUES (
    v_product.id,
    _seller_id,
    NULLIF(trim(COALESCE(_buyer_name, '')), ''),
    _amount,
    _quantity,
    now(),
    'registada'
  )
  RETURNING id INTO v_sale_id;

  v_commission := round(_amount * 0.055, 2);

  INSERT INTO public.commissions (
    sale_id,
    seller_id,
    percent,
    amount,
    status
  )
  VALUES (
    v_sale_id,
    _seller_id,
    5.5,
    v_commission,
    'pendente'
  );

  UPDATE public.products
  SET
    quantity = quantity - _quantity,
    sold_count = sold_count + _quantity,
    status = CASE
      WHEN quantity - _quantity <= 0 THEN 'vendido'
      ELSE 'aprovado'
    END,
    updated_at = now()
  WHERE id = v_product.id
  RETURNING quantity INTO remaining_quantity;

  INSERT INTO public.notifications (type, message, metadata)
  VALUES (
    'produto_vendido',
    'Venda registada: ' || _quantity || ' unidade(s) de ' || v_product.name,
    jsonb_build_object(
      'product_id', v_product.id,
      'sale_id', v_sale_id,
      'seller_id', _seller_id,
      'buyer_name', NULLIF(trim(COALESCE(_buyer_name, '')), ''),
      'quantity', _quantity,
      'amount', _amount,
      'remaining_quantity', remaining_quantity
    )
  );

  INSERT INTO public.notifications (type, message, metadata)
  VALUES (
    'comissao_pendente',
    'Comissão pendente de ' || v_commission || ' Kz — '
      || COALESCE(NULLIF((SELECT store_name FROM public.sellers WHERE id = _seller_id), ''),
                  (SELECT full_name FROM public.sellers WHERE id = _seller_id)),
    jsonb_build_object(
      'sale_id', v_sale_id,
      'amount', v_commission,
      'quantity', _quantity
    )
  );

  sale_id := v_sale_id;
  commission_amount := v_commission;
  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.register_product_sale(uuid,uuid,integer,numeric,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.register_product_sale(uuid,uuid,integer,numeric,text) TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
