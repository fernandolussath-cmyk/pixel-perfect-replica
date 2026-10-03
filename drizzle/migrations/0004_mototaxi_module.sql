-- Módulo Mototáxi (Bazar do Bié) — estruturas isoladas, sem reutilizar tabelas de produtos.

create table public.mototaxi_drivers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  full_name text not null default '',
  phone text not null default '',
  photo_url text,
  vehicle_make text not null default '',
  vehicle_model text not null default '',
  vehicle_color text not null default '',
  vehicle_plate text not null default '',
  municipality text not null default 'Cuito',
  rating numeric(3,2) not null default 0,
  trips_count integer not null default 0,
  approval_status text not null default 'pendente' check (approval_status in ('pendente','em_analise','aprovado','rejeitado','suspenso')),
  is_available boolean not null default false,
  lat double precision,
  lng double precision,
  location_updated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index mototaxi_drivers_public_idx on public.mototaxi_drivers (approval_status, is_available) where lat is not null and lng is not null;

create table public.mototaxi_ride_requests (
  id uuid primary key default gen_random_uuid(),
  passenger_token uuid not null,
  driver_id uuid not null references public.mototaxi_drivers(id) on delete cascade,
  passenger_name text not null,
  passenger_phone text not null,
  pickup_lat double precision not null,
  pickup_lng double precision not null,
  pickup_description text not null default '',
  destination_description text not null default '',
  status text not null default 'pendente' check (status in ('pendente','aceite','recusado','cancelado','expirado')),
  accepted_at timestamptz,
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '10 minutes'
);

create index mototaxi_ride_requests_driver_idx on public.mototaxi_ride_requests (driver_id, status, expires_at);
create index mototaxi_ride_requests_token_idx on public.mototaxi_ride_requests (passenger_token);

-- Protege campos sensíveis do motoqueiro: só o administrador altera aprovação, avaliação e viagens.
create or replace function public.protect_mototaxi_driver_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
begin
  if auth.uid() is not null and not public.has_role(auth.uid(), 'admin') then
    new.approval_status := old.approval_status;
    new.rating := old.rating;
    new.trips_count := old.trips_count;
    new.user_id := old.user_id;
  end if;
  new.updated_at := now();
  return new;
end;
$function$;

create trigger protect_mototaxi_driver_fields
before update on public.mototaxi_drivers
for each row execute function public.protect_mototaxi_driver_fields();

-- RLS: motoqueiro só vê/edita o próprio perfil; telefone nunca é público (listagem pública vai por função de servidor, sem coluna de telefone).
alter table public.mototaxi_drivers enable row level security;
grant select, insert, update on public.mototaxi_drivers to authenticated;
grant all on public.mototaxi_drivers to service_role;

create policy "Motoqueiro le o proprio perfil" on public.mototaxi_drivers
for select to authenticated using (auth.uid() = user_id);
create policy "Motoqueiro cria o proprio perfil" on public.mototaxi_drivers
for insert to authenticated with check (auth.uid() = user_id);
create policy "Motoqueiro atualiza o proprio perfil" on public.mototaxi_drivers
for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- RLS: pedidos de viagem só para o motoqueiro visado; passageiro (sem conta) acede sempre por funções de servidor.
alter table public.mototaxi_ride_requests enable row level security;
grant select, update on public.mototaxi_ride_requests to authenticated;
grant all on public.mototaxi_ride_requests to service_role;

create policy "Motoqueiro ve pedidos dirigidos a ele" on public.mototaxi_ride_requests
for select to authenticated using (
  exists (select 1 from public.mototaxi_drivers d where d.id = mototaxi_ride_requests.driver_id and d.user_id = auth.uid())
);
create policy "Motoqueiro responde a pedidos pendentes" on public.mototaxi_ride_requests
for update to authenticated
using (
  exists (select 1 from public.mototaxi_drivers d where d.id = mototaxi_ride_requests.driver_id and d.user_id = auth.uid())
  and status = 'pendente'
)
with check (
  exists (select 1 from public.mototaxi_drivers d where d.id = mototaxi_ride_requests.driver_id and d.user_id = auth.uid())
);
