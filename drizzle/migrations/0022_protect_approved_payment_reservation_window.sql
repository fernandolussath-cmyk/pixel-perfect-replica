CREATE OR REPLACE FUNCTION public.review_buyer_payment_proof(_proof_id uuid, _admin_user_id uuid, _approve boolean, _note text DEFAULT '')
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_proof public.buyer_payment_proofs%ROWTYPE;
  v_reservation public.product_reservations%ROWTYPE;
BEGIN
  IF NOT public.has_role(_admin_user_id, 'admin') THEN
    RAISE EXCEPTION 'Apenas o administrador pode rever pagamentos.';
  END IF;
  SELECT * INTO v_proof FROM public.buyer_payment_proofs WHERE id = _proof_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Comprovativo não encontrado.'; END IF;
  IF v_proof.status <> 'em_analise' THEN RAISE EXCEPTION 'Este comprovativo já foi revisto.'; END IF;

  SELECT * INTO v_reservation FROM public.product_reservations WHERE id = v_proof.reservation_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Encomenda não encontrada.'; END IF;
  IF _approve AND v_reservation.status <> 'active' THEN
    RAISE EXCEPTION 'Não é possível aprovar o pagamento: a encomenda já não está activa. Verifique o pagamento e a necessidade de reembolso ao comprador.';
  END IF;

  UPDATE public.product_reservations
  SET payment_status = CASE WHEN _approve THEN 'confirmed' ELSE 'rejected' END,
      expires_at = CASE WHEN _approve THEN GREATEST(expires_at, now() + interval '24 hours') ELSE expires_at END,
      payment_confirmed_at = CASE WHEN _approve THEN now() ELSE NULL END,
      payment_confirmed_by = CASE WHEN _approve THEN _admin_user_id ELSE NULL END,
      payment_rejection_reason = CASE WHEN _approve THEN NULL ELSE left(trim(COALESCE(_note, '')), 400) END
  WHERE id = v_proof.reservation_id AND payment_method = 'reference'
    AND payment_status IN ('awaiting_payment','proof_submitted','rejected');
  IF NOT FOUND THEN RAISE EXCEPTION 'A encomenda já foi paga ou não aceita este método.'; END IF;

  UPDATE public.buyer_payment_proofs
  SET status = CASE WHEN _approve THEN 'confirmado' ELSE 'rejeitado' END,
      admin_note = left(trim(COALESCE(_note, '')), 400), reviewed_at = now(), reviewed_by = _admin_user_id
  WHERE id = _proof_id;
END;
$$;
REVOKE ALL ON FUNCTION public.review_buyer_payment_proof(uuid,uuid,boolean,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.review_buyer_payment_proof(uuid,uuid,boolean,text) TO service_role;
NOTIFY pgrst, 'reload schema';