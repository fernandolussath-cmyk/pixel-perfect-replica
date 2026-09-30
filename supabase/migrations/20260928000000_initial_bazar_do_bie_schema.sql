-- Initial schema for the Bazar do Bié Supabase project.
-- The previous schema existed only under drizzle/migrations, so Supabase's
-- migration runner had no baseline to create the public tables.
-- Apply only to a fresh Supabase project with an empty public schema.

-- ============ ROLES ============
CREATE TYPE public.app_role AS ENUM ('admin', 'seller');

CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;

CREATE POLICY "Utilizador ve os seus papeis" ON public.user_roles
  FOR SELECT TO authenticated USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'));

-- ============ PROFILES ============
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  municipality text NOT NULL DEFAULT '',
  address text NOT NULL DEFAULT '',
  avatar_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Ver o proprio perfil" ON public.profiles FOR SELECT TO authenticated
  USING (auth.uid() = id OR public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Atualizar o proprio perfil" ON public.profiles FOR UPDATE TO authenticated
  USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
CREATE POLICY "Criar o proprio perfil" ON public.profiles FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = id);

-- ============ MUNICIPALITIES ============
CREATE TABLE public.municipalities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  province text NOT NULL DEFAULT 'Bié',
  country text NOT NULL DEFAULT 'Angola',
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (name, province, country)
);
GRANT SELECT ON public.municipalities TO anon, authenticated;
GRANT ALL ON public.municipalities TO service_role;
ALTER TABLE public.municipalities ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Municipios visiveis" ON public.municipalities FOR SELECT TO anon, authenticated USING (active);
CREATE POLICY "Admin gere municipios" ON public.municipalities FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

INSERT INTO public.municipalities (name) VALUES
  ('Kuito'), ('Andulo'), ('Camacupa'), ('Catabola'), ('Chinguar'),
  ('Chitembo'), ('Cuemba'), ('Cunhinga'), ('Nharea');

-- ============ CATEGORIES ============
CREATE TABLE public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  slug text NOT NULL UNIQUE,
  description text NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT true,
  position int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.categories TO anon, authenticated;
GRANT ALL ON public.categories TO service_role;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Categorias visiveis" ON public.categories FOR SELECT TO anon, authenticated USING (active OR public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admin gere categorias" ON public.categories FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

INSERT INTO public.categories (name, slug, position) VALUES
  ('Eletrónicos','eletronicos',1), ('Telefones','telefones',2), ('Computadores','computadores',3),
  ('Roupas','roupas',4), ('Calçados','calcados',5), ('Móveis','moveis',6),
  ('Eletrodomésticos','eletrodomesticos',7), ('Alimentos','alimentos',8), ('Beleza','beleza',9),
  ('Automóveis e acessórios','automoveis',10), ('Agricultura','agricultura',11),
  ('Serviços','servicos',12), ('Outros','outros',13);

-- ============ SELLERS ============
CREATE TABLE public.sellers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL DEFAULT '',
  store_name text,
  phone text NOT NULL DEFAULT '',
  municipality text NOT NULL DEFAULT '',
  address text NOT NULL DEFAULT '',
  logo_url text,
  account_status text NOT NULL DEFAULT 'ativa',
  can_publish boolean NOT NULL DEFAULT true,
  block_reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.sellers TO anon;
GRANT SELECT, INSERT, UPDATE ON public.sellers TO authenticated;
GRANT ALL ON public.sellers TO service_role;
ALTER TABLE public.sellers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Vendedores publicos" ON public.sellers FOR SELECT TO anon USING (true);
CREATE POLICY "Vendedores visiveis autenticado" ON public.sellers FOR SELECT TO authenticated USING (true);
CREATE POLICY "Vendedor cria a sua ficha" ON public.sellers FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Vendedor atualiza a sua ficha" ON public.sellers FOR UPDATE TO authenticated
  USING (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'))
  WITH CHECK (auth.uid() = user_id OR public.has_role(auth.uid(), 'admin'));

-- ============ PRODUCTS ============
CREATE TABLE public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id uuid NOT NULL REFERENCES public.sellers(id) ON DELETE CASCADE,
  category_id uuid REFERENCES public.categories(id) ON DELETE SET NULL,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  price numeric(14,2) NOT NULL DEFAULT 0,
  quantity int NOT NULL DEFAULT 1,
  location text NOT NULL DEFAULT '',
  contact_phone text NOT NULL DEFAULT '',
  condition text NOT NULL DEFAULT 'novo',
  status text NOT NULL DEFAULT 'pendente',
  rejection_reason text,
  is_demo boolean NOT NULL DEFAULT false,
  sold_count int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX products_status_idx ON public.products (status, created_at DESC);
CREATE INDEX products_seller_idx ON public.products (seller_id);
GRANT SELECT ON public.products TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.products TO authenticated;
GRANT ALL ON public.products TO service_role;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Produtos aprovados publicos" ON public.products FOR SELECT TO anon
  USING (status IN ('aprovado','vendido'));
CREATE POLICY "Produtos visiveis autenticado" ON public.products FOR SELECT TO authenticated
  USING (status IN ('aprovado','vendido')
     OR public.has_role(auth.uid(), 'admin')
     OR seller_id IN (SELECT id FROM public.sellers WHERE user_id = auth.uid()));
CREATE POLICY "Vendedor atualiza os seus produtos" ON public.products FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR seller_id IN (SELECT id FROM public.sellers WHERE user_id = auth.uid()))
  WITH CHECK (public.has_role(auth.uid(), 'admin') OR seller_id IN (SELECT id FROM public.sellers WHERE user_id = auth.uid()));
CREATE POLICY "Vendedor apaga os seus produtos" ON public.products FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR seller_id IN (SELECT id FROM public.sellers WHERE user_id = auth.uid()));

-- ============ PRODUCT IMAGES ============
CREATE TABLE public.product_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  url text NOT NULL,
  position int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX product_images_product_idx ON public.product_images (product_id, position);
GRANT SELECT ON public.product_images TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_images TO authenticated;
GRANT ALL ON public.product_images TO service_role;
ALTER TABLE public.product_images ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Imagens publicas" ON public.product_images FOR SELECT TO anon
  USING (EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_id AND p.status IN ('aprovado','vendido')));
CREATE POLICY "Imagens visiveis autenticado" ON public.product_images FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_id
     AND (p.status IN ('aprovado','vendido') OR public.has_role(auth.uid(),'admin')
          OR p.seller_id IN (SELECT id FROM public.sellers WHERE user_id = auth.uid()))));
CREATE POLICY "Vendedor gere imagens" ON public.product_images FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_id
     AND (public.has_role(auth.uid(),'admin') OR p.seller_id IN (SELECT id FROM public.sellers WHERE user_id = auth.uid()))))
  WITH CHECK (EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_id
     AND (public.has_role(auth.uid(),'admin') OR p.seller_id IN (SELECT id FROM public.sellers WHERE user_id = auth.uid()))));

-- ============ SALES ============
CREATE TABLE public.sales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  seller_id uuid NOT NULL REFERENCES public.sellers(id) ON DELETE CASCADE,
  buyer_name text,
  amount numeric(14,2) NOT NULL,
  sold_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'registada',
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.sales TO authenticated;
GRANT ALL ON public.sales TO service_role;
ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Vendas visiveis ao dono e admin" ON public.sales FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR seller_id IN (SELECT id FROM public.sellers WHERE user_id = auth.uid()));

-- ============ COMMISSIONS ============
CREATE TABLE public.commissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id uuid NOT NULL UNIQUE REFERENCES public.sales(id) ON DELETE CASCADE,
  seller_id uuid NOT NULL REFERENCES public.sellers(id) ON DELETE CASCADE,
  percent numeric(5,2) NOT NULL DEFAULT 5,
  amount numeric(14,2) NOT NULL,
  status text NOT NULL DEFAULT 'pendente',
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz
);
GRANT SELECT ON public.commissions TO authenticated;
GRANT ALL ON public.commissions TO service_role;
ALTER TABLE public.commissions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Comissoes visiveis ao dono e admin" ON public.commissions FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR seller_id IN (SELECT id FROM public.sellers WHERE user_id = auth.uid()));

-- ============ COMMISSION PAYMENTS ============
CREATE TABLE public.commission_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  commission_id uuid NOT NULL REFERENCES public.commissions(id) ON DELETE CASCADE,
  seller_id uuid NOT NULL REFERENCES public.sellers(id) ON DELETE CASCADE,
  amount numeric(14,2) NOT NULL,
  paid_on date NOT NULL,
  method text NOT NULL DEFAULT '',
  reference text NOT NULL DEFAULT '',
  proof_path text,
  status text NOT NULL DEFAULT 'em_analise',
  admin_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  confirmed_at timestamptz
);
GRANT SELECT ON public.commission_payments TO authenticated;
GRANT ALL ON public.commission_payments TO service_role;
ALTER TABLE public.commission_payments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Pagamentos visiveis ao dono e admin" ON public.commission_payments FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR seller_id IN (SELECT id FROM public.sellers WHERE user_id = auth.uid()));

-- ============ NOTIFICATIONS ============
CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL,
  recipient text NOT NULL DEFAULT 'admin',
  message text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_created_idx ON public.notifications (created_at DESC);
GRANT SELECT, UPDATE ON public.notifications TO authenticated;
GRANT ALL ON public.notifications TO service_role;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admin ve notificacoes" ON public.notifications FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'admin'));
CREATE POLICY "Admin atualiza notificacoes" ON public.notifications FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));

-- ============ COMMENTS ============
CREATE TABLE public.comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  author_name text NOT NULL,
  text text NOT NULL,
  status text NOT NULL DEFAULT 'publicado',
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.comments TO anon, authenticated;
GRANT ALL ON public.comments TO service_role;
ALTER TABLE public.comments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Comentarios publicados visiveis" ON public.comments FOR SELECT TO anon, authenticated
  USING (status = 'publicado' OR public.has_role(auth.uid(),'admin'));
CREATE POLICY "Admin modera comentarios" ON public.comments FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));

-- ============ SITE SETTINGS (publicas) ============
CREATE TABLE public.site_settings (
  id boolean PRIMARY KEY DEFAULT true,
  contact_email text NOT NULL DEFAULT 'amandiolussati@gmail.com',
  admin_email text NOT NULL DEFAULT 'fernandolussath@gmail.com',
  whatsapp text NOT NULL DEFAULT '+244931243054',
  instagram_url text NOT NULL DEFAULT '',
  delivery_note text NOT NULL DEFAULT 'Entregas em locais públicos/combinados entre comprador e vendedor.',
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT site_settings_single_row CHECK (id)
);
GRANT SELECT ON public.site_settings TO anon, authenticated;
GRANT ALL ON public.site_settings TO service_role;
ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Definicoes publicas" ON public.site_settings FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Admin altera definicoes" ON public.site_settings FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
INSERT INTO public.site_settings (id) VALUES (true);

-- ============ BANK SETTINGS (privadas) ============
CREATE TABLE public.bank_settings (
  id boolean PRIMARY KEY DEFAULT true,
  bank_name text NOT NULL DEFAULT '',
  account_holder text NOT NULL DEFAULT 'Amândio Lusati',
  account_number text NOT NULL DEFAULT '',
  iban text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT bank_settings_single_row CHECK (id)
);
GRANT SELECT, UPDATE ON public.bank_settings TO authenticated;
GRANT ALL ON public.bank_settings TO service_role;
ALTER TABLE public.bank_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Vendedor autenticado ve dados bancarios" ON public.bank_settings FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admin altera dados bancarios" ON public.bank_settings FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
INSERT INTO public.bank_settings (id) VALUES (true);

-- ============ NEW USER TRIGGER ============
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_full_name text := COALESCE(NEW.raw_user_meta_data->>'full_name', '');
  v_phone text := COALESCE(NEW.raw_user_meta_data->>'phone', '');
  v_municipality text := COALESCE(NEW.raw_user_meta_data->>'municipality', '');
  v_address text := COALESCE(NEW.raw_user_meta_data->>'address', '');
  v_store text := NULLIF(COALESCE(NEW.raw_user_meta_data->>'store_name', ''), '');
BEGIN
  INSERT INTO public.profiles (id, full_name, phone, municipality, address)
  VALUES (NEW.id, v_full_name, v_phone, v_municipality, v_address)
  ON CONFLICT (id) DO NOTHING;

  IF lower(NEW.email) = 'fernandolussath@gmail.com' THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'admin')
    ON CONFLICT DO NOTHING;
  ELSE
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'seller')
    ON CONFLICT DO NOTHING;

    INSERT INTO public.sellers (user_id, full_name, store_name, phone, municipality, address)
    VALUES (NEW.id, v_full_name, v_store, v_phone, v_municipality, v_address)
    ON CONFLICT (user_id) DO NOTHING;

    INSERT INTO public.notifications (type, message, metadata)
    VALUES ('novo_vendedor', 'Novo vendedor registado: ' || COALESCE(NULLIF(v_full_name,''), NEW.email),
            jsonb_build_object('user_id', NEW.id, 'email', NEW.email));
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
