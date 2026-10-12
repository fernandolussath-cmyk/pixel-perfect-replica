BEGIN;

-- Programa de parceiros: os dados financeiros e de atribuição só são visíveis ao administrador.
CREATE TABLE IF NOT EXISTS public.partner_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  owner_name text NOT NULL DEFAULT '',
  avatar_url text,
  active boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo','pausado','encerrado')),
  starts_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '12 months'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT partner_codes_dates_check CHECK (expires_at > starts_at)
);

CREATE UNIQUE INDEX IF NOT EXISTS partner_codes_code_upper_uidx
  ON public.partner_codes (upper(code));

CREATE TABLE IF NOT EXISTS public.partner_referrals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id uuid NOT NULL REFERENCES public.partner_codes(id) ON DELETE RESTRICT,
  referred_user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  referred_name text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT 'utilizador'
    CHECK (category IN ('vendedor','passageiro','motoqueiro','prestador','utilizador')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS partner_referrals_partner_created_idx
  ON public.partner_referrals (partner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS partner_referrals_category_created_idx
  ON public.partner_referrals (category, created_at DESC);

CREATE TABLE IF NOT EXISTS public.partner_rewards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id uuid NOT NULL REFERENCES public.partner_codes(id) ON DELETE RESTRICT,
  referred_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  source_type text NOT NULL CHECK (source_type IN ('mercado','mototaxi')),
  source_id uuid NOT NULL,
  platform_commission_kz numeric(14,2) NOT NULL DEFAULT 0 CHECK (platform_commission_kz >= 0),
  partner_reward_kz numeric(14,2) NOT NULL DEFAULT 0 CHECK (partner_reward_kz >= 0),
  platform_share_kz numeric(14,2) NOT NULL DEFAULT 0 CHECK (platform_share_kz >= 0),
  status text NOT NULL DEFAULT 'aguarda_comissao'
    CHECK (status IN ('aguarda_comissao','pendente','pago','anulado')),
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz,
  UNIQUE (source_type, source_id)
);

CREATE INDEX IF NOT EXISTS partner_rewards_partner_status_idx
  ON public.partner_rewards (partner_id, status, created_at DESC);

-- Registo de pagamentos feitos pelo administrador a cada parceiro.
-- Permite pagamentos parciais e reduz o saldo em dívida sem apagar o histórico.
CREATE TABLE IF NOT EXISTS public.partner_payment_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id uuid NOT NULL REFERENCES public.partner_codes(id) ON DELETE RESTRICT,
  amount_kz numeric(14,2) NOT NULL CHECK (amount_kz > 0),
  note text NOT NULL DEFAULT '',
  paid_at timestamptz NOT NULL DEFAULT now(),
  paid_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS partner_payment_records_partner_paid_idx
  ON public.partner_payment_records (partner_id, paid_at DESC);

ALTER TABLE public.partner_payment_records ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON public.partner_payment_records TO authenticated;
GRANT ALL ON public.partner_payment_records TO service_role;

DROP POLICY IF EXISTS "Admin gere pagamentos de parceiros" ON public.partner_payment_records;
CREATE POLICY "Admin gere pagamentos de parceiros" ON public.partner_payment_records
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));


ALTER TABLE public.partner_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.partner_referrals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.partner_rewards ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.partner_codes TO authenticated;
GRANT SELECT ON public.partner_referrals TO authenticated;
GRANT SELECT, UPDATE ON public.partner_rewards TO authenticated;
GRANT ALL ON public.partner_codes, public.partner_referrals, public.partner_rewards TO service_role;

DROP POLICY IF EXISTS "Admin gere códigos de parceiros" ON public.partner_codes;
CREATE POLICY "Admin gere códigos de parceiros" ON public.partner_codes
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Admin consulta referências de parceiros" ON public.partner_referrals;
CREATE POLICY "Admin consulta referências de parceiros" ON public.partner_referrals
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Admin gere recompensas de parceiros" ON public.partner_rewards;
CREATE POLICY "Admin gere recompensas de parceiros" ON public.partner_rewards
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Os 20 códigos iniciais são únicos. Os nomes são rótulos temporários editáveis no painel.
INSERT INTO public.partner_codes (code, owner_name)
VALUES
  ('BIE2026-P01', 'Parceiro 01'),
  ('BIE2026-P02', 'Parceiro 02'),
  ('BIE2026-P03', 'Parceiro 03'),
  ('BIE2026-P04', 'Parceiro 04'),
  ('BIE2026-P05', 'Parceiro 05'),
  ('BIE2026-P06', 'Parceiro 06'),
  ('BIE2026-P07', 'Parceiro 07'),
  ('BIE2026-P08', 'Parceiro 08'),
  ('BIE2026-P09', 'Parceiro 09'),
  ('BIE2026-P10', 'Parceiro 10'),
  ('BIE2026-P11', 'Parceiro 11'),
  ('BIE2026-P12', 'Parceiro 12'),
  ('BIE2026-P13', 'Parceiro 13'),
  ('BIE2026-P14', 'Parceiro 14'),
  ('BIE2026-P15', 'Parceiro 15'),
  ('BIE2026-P16', 'Parceiro 16'),
  ('BIE2026-P17', 'Parceiro 17'),
  ('BIE2026-P18', 'Parceiro 18'),
  ('BIE2026-P19', 'Parceiro 19'),
  ('BIE2026-P20', 'Parceiro 20')
ON CONFLICT (code) DO NOTHING;

-- A referência é guardada uma única vez no momento de criação da conta.
CREATE OR REPLACE FUNCTION public.capture_partner_referral()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_code text;
  v_partner_id uuid;
  v_category text;
BEGIN
  v_code := upper(trim(COALESCE(NEW.raw_user_meta_data ->> 'partner_code', '')));
  IF v_code = '' THEN
    RETURN NEW;
  END IF;

  SELECT id INTO v_partner_id
  FROM public.partner_codes
  WHERE upper(code) = v_code
    AND active = true
    AND status = 'ativo'
    AND starts_at <= now()
    AND expires_at > now()
  LIMIT 1;

  -- Código ausente/inválido/expirado nunca bloqueia o registo da conta.
  IF v_partner_id IS NULL THEN
    RETURN NEW;
  END IF;

  v_category := CASE lower(COALESCE(
    NEW.raw_user_meta_data ->> 'user_category',
    NEW.raw_user_meta_data ->> 'account_type',
    'utilizador'
  ))
    WHEN 'vendedor' THEN 'vendedor'
    WHEN 'seller' THEN 'vendedor'
    WHEN 'passageiro' THEN 'passageiro'
    WHEN 'motoqueiro' THEN 'motoqueiro'
    WHEN 'driver' THEN 'motoqueiro'
    WHEN 'prestador' THEN 'prestador'
    WHEN 'service_provider' THEN 'prestador'
    ELSE 'utilizador'
  END;

  INSERT INTO public.partner_referrals (partner_id, referred_user_id, referred_name, category)
  VALUES (v_partner_id, NEW.id, trim(COALESCE(NEW.raw_user_meta_data ->> 'full_name', NEW.raw_user_meta_data ->> 'name', '')), v_category)
  ON CONFLICT (referred_user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS auth_user_partner_referral ON auth.users;
CREATE TRIGGER auth_user_partner_referral
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.capture_partner_referral();

-- Regista a recompensa apenas a partir da comissão real de uma venda do mercado.
-- 40% da comissão efectivamente paga ao Bazar vai para o parceiro; 60% fica no Bazar.
-- Os pedidos do Bazar do Bié Express não passam pela tabela public.commissions.
CREATE OR REPLACE FUNCTION public.record_marketplace_partner_reward()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid;
  v_sale public.sales%ROWTYPE;
  v_referral record;
  v_existing public.partner_rewards%ROWTYPE;
  v_new_status text;
BEGIN
  SELECT * INTO v_sale
  FROM public.sales
  WHERE id = NEW.sale_id;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  SELECT user_id INTO v_user_id
  FROM public.sellers
  WHERE id = NEW.seller_id;
  IF v_user_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_existing
  FROM public.partner_rewards
  WHERE source_type = 'mercado' AND source_id = v_sale.id;

  IF FOUND THEN
    UPDATE public.partner_rewards
    SET platform_commission_kz = GREATEST(COALESCE(NEW.amount, 0), 0),
        partner_reward_kz = ROUND(GREATEST(COALESCE(NEW.amount, 0), 0) * 0.40, 2),
        platform_share_kz = ROUND(GREATEST(COALESCE(NEW.amount, 0), 0) * 0.60, 2),
        status = CASE
          WHEN public.partner_rewards.status = 'pago' THEN 'pago'
          WHEN NEW.status IN ('isento','anulado','cancelado','cancelada') THEN 'anulado'
          WHEN NEW.status = 'pago' AND public.partner_rewards.status <> 'anulado' THEN 'pendente'
          ELSE public.partner_rewards.status
        END
    WHERE id = v_existing.id;
    RETURN NEW;
  END IF;

  SELECT a.partner_id, a.created_at AS referred_at, p.starts_at, p.expires_at
  INTO v_referral
  FROM public.partner_referrals a
  JOIN public.partner_codes p ON p.id = a.partner_id
  WHERE a.referred_user_id = v_user_id
    AND v_sale.sold_at >= a.created_at
    AND v_sale.sold_at >= p.starts_at
    AND v_sale.sold_at <= p.expires_at
    AND p.active = true
    AND p.status = 'ativo'
  LIMIT 1;

  IF NOT FOUND OR COALESCE(NEW.amount, 0) <= 0
     OR NEW.status IN ('isento','anulado','cancelado','cancelada') THEN
    RETURN NEW;
  END IF;

  v_new_status := CASE WHEN NEW.status = 'pago' THEN 'pendente' ELSE 'aguarda_comissao' END;
  INSERT INTO public.partner_rewards (
    partner_id, referred_user_id, source_type, source_id,
    platform_commission_kz, partner_reward_kz, platform_share_kz, status
  )
  VALUES (
    v_referral.partner_id, v_user_id, 'mercado', v_sale.id,
    GREATEST(COALESCE(NEW.amount, 0), 0),
    ROUND(GREATEST(COALESCE(NEW.amount, 0), 0) * 0.40, 2),
    ROUND(GREATEST(COALESCE(NEW.amount, 0), 0) * 0.60, 2),
    v_new_status
  )
  ON CONFLICT (source_type, source_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS commissions_partner_reward ON public.commissions;
CREATE TRIGGER commissions_partner_reward
  AFTER INSERT OR UPDATE OF status, amount ON public.commissions
  FOR EACH ROW EXECUTE FUNCTION public.record_marketplace_partner_reward();

-- O mesmo princípio é aplicado ao mototáxi, com base na comissão registada na viagem.
-- A recompensa só fica pendente para pagamento quando a comissão da viagem é paga ao Bazar.
CREATE OR REPLACE FUNCTION public.record_mototaxi_partner_reward()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid;
  v_referral record;
  v_existing public.partner_rewards%ROWTYPE;
  v_commission numeric(14,2);
BEGIN
  IF lower(COALESCE(NEW.status, '')) IN ('cancelado','recusado','expirado','reembolsado','reembolsada','anulado') THEN
    UPDATE public.partner_rewards
    SET status = 'anulado'
    WHERE source_type = 'mototaxi'
      AND source_id = NEW.id
      AND status <> 'pago';
    RETURN NEW;
  END IF;

  IF NEW.status <> 'concluida' OR NEW.completed_at IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT user_id INTO v_user_id
  FROM public.mototaxi_drivers
  WHERE id = NEW.driver_id;
  IF v_user_id IS NULL THEN
    RETURN NEW;
  END IF;

  v_commission := GREATEST(COALESCE(NEW.commission_amount_kz, 0), 0);
  IF v_commission <= 0 THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_existing
  FROM public.partner_rewards
  WHERE source_type = 'mototaxi' AND source_id = NEW.id;

  IF FOUND THEN
    UPDATE public.partner_rewards
    SET platform_commission_kz = v_commission,
        partner_reward_kz = ROUND(v_commission * 0.40, 2),
        platform_share_kz = ROUND(v_commission * 0.60, 2),
        status = CASE
          WHEN public.partner_rewards.status IN ('pago','anulado') THEN public.partner_rewards.status
          WHEN NEW.commission_status = 'pago' THEN 'pendente'
          ELSE public.partner_rewards.status
        END
    WHERE id = v_existing.id;
    RETURN NEW;
  END IF;

  SELECT a.partner_id
  INTO v_referral
  FROM public.partner_referrals a
  JOIN public.partner_codes p ON p.id = a.partner_id
  WHERE a.referred_user_id = v_user_id
    AND a.created_at <= NEW.completed_at
    AND p.starts_at <= NEW.completed_at
    AND p.expires_at >= NEW.completed_at
    AND p.active = true
    AND p.status = 'ativo'
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.partner_rewards (
    partner_id, referred_user_id, source_type, source_id,
    platform_commission_kz, partner_reward_kz, platform_share_kz, status
  )
  VALUES (
    v_referral.partner_id, v_user_id, 'mototaxi', NEW.id,
    v_commission, ROUND(v_commission * 0.40, 2), ROUND(v_commission * 0.60, 2),
    CASE WHEN NEW.commission_status = 'pago' THEN 'pendente' ELSE 'aguarda_comissao' END
  )
  ON CONFLICT (source_type, source_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS mototaxi_partner_reward ON public.mototaxi_ride_requests;
CREATE TRIGGER mototaxi_partner_reward
  AFTER INSERT OR UPDATE OF status, completed_at, commission_status, commission_amount_kz
  ON public.mototaxi_ride_requests
  FOR EACH ROW EXECUTE FUNCTION public.record_mototaxi_partner_reward();

CREATE OR REPLACE FUNCTION public.cancel_marketplace_partner_reward_on_refund()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $partner_body$
BEGIN
  IF lower(trim(COALESCE(NEW.status, ''))) IN (
    'cancelado','cancelada','reembolsado','reembolsada','devolvido','devolvida','anulado'
  ) THEN
    -- Recompensas ainda não pagas são anuladas; o histórico de pagamentos feitos mantém-se.
    UPDATE public.partner_rewards
    SET status = 'anulado'
    WHERE source_type = 'mercado'
      AND source_id = NEW.id
      AND status <> 'pago';
  END IF;
  RETURN NEW;
END;
$partner_body$;

DROP TRIGGER IF EXISTS sales_partner_reward_refund ON public.sales;
CREATE TRIGGER sales_partner_reward_refund
  AFTER UPDATE OF status ON public.sales
  FOR EACH ROW EXECUTE FUNCTION public.cancel_marketplace_partner_reward_on_refund();

-- Atualiza a categoria quando uma conta referida começa a operar como prestador,
-- motoqueiro ou passageiro. A referência original permanece imutável.
CREATE OR REPLACE FUNCTION public.sync_partner_category_for_driver()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $partner_body$
BEGIN
  UPDATE public.partner_referrals
  SET category = 'motoqueiro'
  WHERE referred_user_id = NEW.user_id;
  RETURN NEW;
END;
$partner_body$;

DROP TRIGGER IF EXISTS partner_category_from_driver ON public.mototaxi_drivers;
CREATE TRIGGER partner_category_from_driver
  AFTER INSERT OR UPDATE OF user_id ON public.mototaxi_drivers
  FOR EACH ROW EXECUTE FUNCTION public.sync_partner_category_for_driver();

CREATE OR REPLACE FUNCTION public.sync_partner_category_for_passenger()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $partner_body$
BEGIN
  UPDATE public.partner_referrals
  SET category = 'passageiro'
  WHERE referred_user_id = NEW.user_id;
  RETURN NEW;
END;
$partner_body$;

DROP TRIGGER IF EXISTS partner_category_from_passenger ON public.mototaxi_passengers;
CREATE TRIGGER partner_category_from_passenger
  AFTER INSERT OR UPDATE OF user_id ON public.mototaxi_passengers
  FOR EACH ROW EXECUTE FUNCTION public.sync_partner_category_for_passenger();

CREATE OR REPLACE FUNCTION public.sync_partner_category_for_service_provider()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $partner_body$
DECLARE
  v_user_id uuid;
BEGIN
  SELECT user_id INTO v_user_id
  FROM public.sellers
  WHERE id = NEW.seller_id;

  IF v_user_id IS NOT NULL THEN
    UPDATE public.partner_referrals
    SET category = 'prestador'
    WHERE referred_user_id = v_user_id;
  END IF;
  RETURN NEW;
END;
$partner_body$;

DROP TRIGGER IF EXISTS partner_category_from_service_provider ON public.services;
CREATE TRIGGER partner_category_from_service_provider
  AFTER INSERT OR UPDATE OF seller_id ON public.services
  FOR EACH ROW EXECUTE FUNCTION public.sync_partner_category_for_service_provider();

-- Só o administrador pode executar as operações de leitura/gestão das tabelas.
NOTIFY pgrst, 'reload schema';
COMMIT;
