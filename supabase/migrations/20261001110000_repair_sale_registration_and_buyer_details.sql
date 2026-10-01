-- Repair seller-side sale registration and retain buyer details for the admin.
BEGIN;

ALTER TABLE public.sales
  ADD COLUMN IF NOT EXISTS quantity integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS buyer_phone text,
  ADD COLUMN IF NOT EXISTS buyer_address text,
  ADD COLUMN IF NOT EXISTS public_landmarks text,
  ADD COLUMN IF NOT EXISTS payment_method text;

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS sold_count integer NOT NULL DEFAULT 0;

UPDATE public.products SET sold_count = 0 WHERE sold_count IS NULL;
UPDATE public.sales SET quantity = 1 WHERE quantity IS NULL OR quantity < 1;

DROP FUNCTION IF EXISTS public.register_product_sale(uuid,uuid,integer,numeric,text);

CREATE OR REPLACE FUNCTION public.register_product_sale(
  _product_id uuid,
  _seller_id uuid,
  _quantity integer,
  _amount numeric,
  _buyer_name text,
  _buyer_phone text,
  _buyer_address text,
  _public_landmarks text,
  _payment_method text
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
    RAISE EXCEPTION 'Indica uma quantidade vendida válida.';
  END IF;
  IF _amount IS NULL OR _amount <= 0 THEN
    RAISE EXCEPTION 'Indica um valor total válido.';
  END IF;
  IF length(trim(COALESCE(_buyer_name, ''))) < 2 THEN
    RAISE EXCEPTION 'Indica o nome do comprador.';
  END IF;
  IF COALESCE(_payment_method, '') NOT IN ('keche', 'iban', 'express', 'outro') THEN
    RAISE EXCEPTION 'Escolhe uma forma de pagamento válida.';
  END IF;

  SELECT *
  INTO v_product
  FROM public.products
  WHERE id = _product_id
    AND seller_id = _seller_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Produto não encontrado na conta deste vendedor.';
  END IF;
  IF v_product.status <> 'aprovado' THEN
    RAISE EXCEPTION 'Só é possível registar vendas de produtos aprovados e disponíveis.';
  END IF;
  IF COALESCE(v_product.quantity, 0) < _quantity THEN
    RAISE EXCEPTION 'Stock insuficiente. Estão disponíveis % unidade(s).', COALESCE(v_product.quantity, 0);
  END IF;

  INSERT INTO public.sales (
    product_id, seller_id, buyer_name, buyer_phone, buyer_address,
    public_landmarks, payment_method, amount, quantity, sold_at, status
  )
  VALUES (
    v_product.id, _seller_id, trim(_buyer_name),
    NULLIF(trim(COALESCE(_buyer_phone, '')), ''),
    NULLIF(trim(COALESCE(_buyer_address, '')), ''),
    NULLIF(trim(COALESCE(_public_landmarks, '')), ''),
    _payment_method, _amount, _quantity, now(), 'registada'
  )
  RETURNING id INTO v_sale_id;

  v_commission := round(_amount * 0.05, 2);

  INSERT INTO public.commissions (sale_id, seller_id, percent, amount, status)
  VALUES (v_sale_id, _seller_id, 5, v_commission, 'pendente');

  UPDATE public.products
  SET
    quantity = quantity - _quantity,
    sold_count = COALESCE(sold_count, 0) + _quantity,
    status = CASE WHEN quantity - _quantity <= 0 THEN 'vendido' ELSE 'aprovado' END,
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
      'buyer_name', trim(_buyer_name),
      'buyer_phone', NULLIF(trim(COALESCE(_buyer_phone, '')), ''),
      'quantity', _quantity,
      'amount', _amount,
      'remaining_quantity', remaining_quantity
    )
  );

  INSERT INTO public.notifications (type, message, metadata)
  VALUES (
    'comissao_pendente',
    'Comissão pendente de ' || v_commission || ' Kz — ' ||
      COALESCE(NULLIF((SELECT store_name FROM public.sellers WHERE id = _seller_id), ''),
               (SELECT full_name FROM public.sellers WHERE id = _seller_id)),
    jsonb_build_object('sale_id', v_sale_id, 'amount', v_commission, 'quantity', _quantity)
  );

  sale_id := v_sale_id;
  commission_amount := v_commission;
  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.register_product_sale(uuid,uuid,integer,numeric,text,text,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.register_product_sale(uuid,uuid,integer,numeric,text,text,text,text,text) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
