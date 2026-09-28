CREATE OR REPLACE FUNCTION public.protect_product_fields()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.has_role(auth.uid(), 'admin') THEN
    NEW.status := OLD.status;
    NEW.sold_count := OLD.sold_count;
    NEW.seller_id := OLD.seller_id;
    NEW.is_demo := OLD.is_demo;
    NEW.rejection_reason := OLD.rejection_reason;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER protect_product_fields BEFORE UPDATE ON public.products
FOR EACH ROW EXECUTE FUNCTION public.protect_product_fields();

CREATE OR REPLACE FUNCTION public.protect_seller_fields()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.has_role(auth.uid(), 'admin') THEN
    NEW.can_publish := OLD.can_publish;
    NEW.account_status := OLD.account_status;
    NEW.block_reason := OLD.block_reason;
    NEW.user_id := OLD.user_id;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER protect_seller_fields BEFORE UPDATE ON public.sellers
FOR EACH ROW EXECUTE FUNCTION public.protect_seller_fields();