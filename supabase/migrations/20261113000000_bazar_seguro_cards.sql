-- Bazar Seguro: credenciais físicas com QR e validade de 90 dias.
-- A tabela guarda apenas o token aleatório associado ao cartão; nunca dados pessoais no QR.
create table if not exists public.safety_cards (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  subject_type text not null check (subject_type in ('passageiro','motorista')),
  passenger_id uuid references public.mototaxi_passengers(id) on delete restrict,
  driver_id uuid references public.mototaxi_drivers(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  token uuid not null unique default pg_catalog.gen_random_uuid(),
  status text not null default 'activo' check (status in ('activo','renovado','revogado')),
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '90 days'),
  created_by uuid not null references auth.users(id),
  replaced_by uuid references public.safety_cards(id),
  created_at timestamptz not null default now(),
  constraint safety_cards_subject_check check (
    (subject_type = 'passageiro' and passenger_id is not null and driver_id is null)
    or (subject_type = 'motorista' and driver_id is not null and passenger_id is null)
  )
);

create index if not exists safety_cards_subject_idx
  on public.safety_cards(subject_type, passenger_id, driver_id, created_at desc);
create index if not exists safety_cards_expiry_idx
  on public.safety_cards(expires_at) where status = 'activo';
create unique index if not exists safety_cards_one_active_per_subject_idx
  on public.safety_cards(subject_type, coalesce(passenger_id, driver_id))
  where status = 'activo';

create table if not exists public.safety_card_events (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  card_id uuid not null references public.safety_cards(id) on delete restrict,
  event_type text not null check (event_type in ('emitido','renovado','revogado')),
  performed_by uuid references auth.users(id),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists safety_card_events_card_idx
  on public.safety_card_events(card_id, created_at desc);

alter table public.safety_cards enable row level security;
alter table public.safety_card_events enable row level security;
revoke all on public.safety_cards from anon, authenticated;
revoke all on public.safety_card_events from anon, authenticated;
grant select on public.safety_cards to authenticated;
grant select on public.safety_card_events to authenticated;

drop policy if exists "Admins read Bazar Seguro cards" on public.safety_cards;
create policy "Admins read Bazar Seguro cards"
  on public.safety_cards for select to authenticated
  using (exists (
    select 1 from public.user_roles ur
    where ur.user_id = (select auth.uid()) and ur.role = 'admin'
  ));

drop policy if exists "Admins read Bazar Seguro events" on public.safety_card_events;
create policy "Admins read Bazar Seguro events"
  on public.safety_card_events for select to authenticated
  using (exists (
    select 1 from public.user_roles ur
    where ur.user_id = (select auth.uid()) and ur.role = 'admin'
  ));

create or replace function public.admin_issue_safety_card(
  p_subject_type text,
  p_subject_id uuid
)
returns public.safety_cards
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_card public.safety_cards;
  v_user_id uuid;
  v_passenger_status text;
begin
  if auth.uid() is null or not exists (
    select 1 from public.user_roles ur
    where ur.user_id = auth.uid() and ur.role = 'admin'
  ) then
    raise exception 'Acesso reservado à administração.' using errcode = '42501';
  end if;

  if p_subject_type = 'passageiro' then
    select mp.user_id, mp.bi_status into v_user_id, v_passenger_status
    from public.mototaxi_passengers mp where mp.id = p_subject_id;
    if v_passenger_status is distinct from 'verificado' then
      raise exception 'O BI do passageiro precisa de estar verificado antes da emissão.';
    end if;
  elsif p_subject_type = 'motorista' then
    select md.user_id into v_user_id
    from public.mototaxi_drivers md
    where md.id = p_subject_id and md.approval_status = 'aprovado';
  else
    raise exception 'Tipo de cartão inválido.';
  end if;

  if v_user_id is null then
    raise exception 'Registo não encontrado ou motorista ainda não aprovado.';
  end if;

  update public.safety_cards sc
    set status = 'renovado'
    where sc.status = 'activo' and sc.expires_at <= now()
      and ((p_subject_type = 'passageiro' and sc.passenger_id = p_subject_id)
        or (p_subject_type = 'motorista' and sc.driver_id = p_subject_id));

  if exists (
    select 1 from public.safety_cards sc
    where sc.status = 'activo'
      and sc.expires_at > now()
      and ((p_subject_type = 'passageiro' and sc.passenger_id = p_subject_id)
        or (p_subject_type = 'motorista' and sc.driver_id = p_subject_id))
  ) then
    raise exception 'Este titular já possui um cartão activo. Utilize Renovar.';
  end if;

  insert into public.safety_cards(subject_type, passenger_id, driver_id, user_id, created_by)
  values (
    p_subject_type,
    case when p_subject_type = 'passageiro' then p_subject_id else null end,
    case when p_subject_type = 'motorista' then p_subject_id else null end,
    v_user_id,
    auth.uid()
  )
  returning * into v_card;

  insert into public.safety_card_events(card_id, event_type, performed_by)
  values (v_card.id, 'emitido', auth.uid());

  return v_card;
end;
$$;

create or replace function public.admin_renew_safety_card(p_card_id uuid)
returns public.safety_cards
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old public.safety_cards;
  v_new public.safety_cards;
begin
  if auth.uid() is null or not exists (
    select 1 from public.user_roles ur
    where ur.user_id = auth.uid() and ur.role = 'admin'
  ) then
    raise exception 'Acesso reservado à administração.' using errcode = '42501';
  end if;

  select * into v_old from public.safety_cards where id = p_card_id for update;
  if not found then raise exception 'Cartão não encontrado.'; end if;
  if v_old.status <> 'activo' then raise exception 'Só é possível renovar um cartão activo.'; end if;

  if v_old.subject_type = 'passageiro' and not exists (
    select 1 from public.mototaxi_passengers mp
    where mp.id = v_old.passenger_id and mp.bi_status = 'verificado'
  ) then
    raise exception 'O BI do passageiro já não está verificado. Não é possível renovar.';
  end if;
  if v_old.subject_type = 'motorista' and not exists (
    select 1 from public.mototaxi_drivers md
    where md.id = v_old.driver_id and md.approval_status = 'aprovado'
  ) then
    raise exception 'O motorista não está aprovado. Não é possível renovar.';
  end if;

  update public.safety_cards set status = 'renovado' where id = v_old.id;

  insert into public.safety_cards(subject_type, passenger_id, driver_id, user_id, created_by)
  values (v_old.subject_type, v_old.passenger_id, v_old.driver_id, v_old.user_id, auth.uid())
  returning * into v_new;

  update public.safety_cards set replaced_by = v_new.id where id = v_old.id;

  insert into public.safety_card_events(card_id, event_type, performed_by, details)
  values (v_old.id, 'renovado', auth.uid(), jsonb_build_object('new_card_id', v_new.id));
  insert into public.safety_card_events(card_id, event_type, performed_by, details)
  values (v_new.id, 'emitido', auth.uid(), jsonb_build_object('previous_card_id', v_old.id));

  return v_new;
end;
$$;

create or replace function public.admin_revoke_safety_card(p_card_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not exists (
    select 1 from public.user_roles ur
    where ur.user_id = auth.uid() and ur.role = 'admin'
  ) then
    raise exception 'Acesso reservado à administração.' using errcode = '42501';
  end if;

  update public.safety_cards set status = 'revogado'
  where id = p_card_id and status = 'activo';
  if not found then raise exception 'Cartão activo não encontrado.'; end if;

  insert into public.safety_card_events(card_id, event_type, performed_by)
  values (p_card_id, 'revogado', auth.uid());
end;
$$;

create or replace function public.verify_safety_card(p_token uuid)
returns table (
  found boolean,
  is_valid boolean,
  card_status text,
  subject_type text,
  display_name text,
  municipality text,
  vehicle_description text,
  issued_at timestamptz,
  expires_at timestamptz,
  card_code text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_card public.safety_cards;
  v_name text;
  v_municipality text;
  v_vehicle text;
  v_status text;
  v_eligible boolean := true;
begin
  select * into v_card from public.safety_cards sc where sc.token = p_token;
  if not found then
    return query select false, false, 'nao_encontrado'::text, null::text, null::text,
      null::text, null::text, null::timestamptz, null::timestamptz, null::text;
    return;
  end if;

  if v_card.subject_type = 'passageiro' then
    select mp.full_name, coalesce(pr.municipality, ''), mp.bi_status = 'verificado'
      into v_name, v_municipality, v_eligible
    from public.mototaxi_passengers mp
    left join public.profiles pr on pr.id = mp.user_id
    where mp.id = v_card.passenger_id;
    v_vehicle := null;
  else
    select md.full_name, md.municipality,
      concat_ws(' ', md.vehicle_make, md.vehicle_model, md.vehicle_plate),
      md.approval_status = 'aprovado'
      into v_name, v_municipality, v_vehicle, v_eligible
    from public.mototaxi_drivers md
    where md.id = v_card.driver_id;
  end if;

  v_status := case
    when coalesce(v_eligible, false) = false then 'suspenso'
    when v_card.status = 'revogado' then 'revogado'
    when v_card.expires_at <= now() then 'expirado'
    when v_card.status = 'renovado' then 'substituido'
    else 'activo'
  end;

  return query select true, (v_status = 'activo'), v_status, v_card.subject_type,
    coalesce(v_name, 'Titular registado'), coalesce(v_municipality, ''),
    v_vehicle, v_card.issued_at, v_card.expires_at,
    upper(left(replace(v_card.id::text, '-', ''), 10));
end;
$$;

revoke all on function public.admin_issue_safety_card(text, uuid) from public, anon;
revoke all on function public.admin_renew_safety_card(uuid) from public, anon;
revoke all on function public.admin_revoke_safety_card(uuid) from public, anon;
grant execute on function public.admin_issue_safety_card(text, uuid) to authenticated;
grant execute on function public.admin_renew_safety_card(uuid) to authenticated;
grant execute on function public.admin_revoke_safety_card(uuid) to authenticated;

revoke all on function public.verify_safety_card(uuid) from public;
grant execute on function public.verify_safety_card(uuid) to anon, authenticated;


-- Acesso do titular ao seu próprio cartão (sem expor cartões de terceiros).
alter table public.safety_cards alter column created_by drop not null;
grant select on public.safety_cards to authenticated;
drop policy if exists "Titulares leem o seu cartão" on public.safety_cards;
create policy "Titulares leem o seu cartão"
  on public.safety_cards for select to authenticated
  using (user_id = (select auth.uid()));

-- Emissão automática quando a validação do BI ou a aprovação do motorista é concluída.
create or replace function public.auto_issue_passenger_safety_card()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.bi_status = 'verificado'
     and (tg_op = 'INSERT' or old.bi_status is distinct from 'verificado')
     and not exists (
       select 1 from public.safety_cards sc
       where sc.subject_type = 'passageiro'
         and sc.passenger_id = new.id
         and sc.status = 'activo'
         and sc.expires_at > now()
     ) then
    insert into public.safety_cards(subject_type, passenger_id, user_id)
    values ('passageiro', new.id, new.user_id);
    insert into public.safety_card_events(card_id, event_type)
    select sc.id, 'emitido' from public.safety_cards sc
    where sc.subject_type = 'passageiro' and sc.passenger_id = new.id
    order by sc.created_at desc limit 1;
  end if;
  return new;
end;
$$;

create or replace function public.auto_issue_driver_safety_card()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.approval_status = 'aprovado'
     and (tg_op = 'INSERT' or old.approval_status is distinct from 'aprovado')
     and not exists (
       select 1 from public.safety_cards sc
       where sc.subject_type = 'motorista'
         and sc.driver_id = new.id
         and sc.status = 'activo'
         and sc.expires_at > now()
     ) then
    insert into public.safety_cards(subject_type, driver_id, user_id)
    values ('motorista', new.id, new.user_id);
    insert into public.safety_card_events(card_id, event_type)
    select sc.id, 'emitido' from public.safety_cards sc
    where sc.subject_type = 'motorista' and sc.driver_id = new.id
    order by sc.created_at desc limit 1;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_auto_issue_passenger_safety_card on public.mototaxi_passengers;
create trigger trg_auto_issue_passenger_safety_card
  after insert or update of bi_status on public.mototaxi_passengers
  for each row execute function public.auto_issue_passenger_safety_card();

drop trigger if exists trg_auto_issue_driver_safety_card on public.mototaxi_drivers;
create trigger trg_auto_issue_driver_safety_card
  after insert or update of approval_status on public.mototaxi_drivers
  for each row execute function public.auto_issue_driver_safety_card();

revoke all on function public.auto_issue_passenger_safety_card() from public, anon, authenticated;
revoke all on function public.auto_issue_driver_safety_card() from public, anon, authenticated;


-- Emissão inicial para titulares que já cumpriam os critérios antes da instalação.
with new_passenger_cards as (
  insert into public.safety_cards(subject_type, passenger_id, user_id)
  select 'passageiro', mp.id, mp.user_id
  from public.mototaxi_passengers mp
  where mp.bi_status = 'verificado'
    and not exists (
      select 1 from public.safety_cards sc
      where sc.subject_type = 'passageiro' and sc.passenger_id = mp.id
        and sc.status = 'activo' and sc.expires_at > now()
    )
  returning id
)
insert into public.safety_card_events(card_id, event_type)
select id, 'emitido' from new_passenger_cards;

with new_driver_cards as (
  insert into public.safety_cards(subject_type, driver_id, user_id)
  select 'motorista', md.id, md.user_id
  from public.mototaxi_drivers md
  where md.approval_status = 'aprovado'
    and not exists (
      select 1 from public.safety_cards sc
      where sc.subject_type = 'motorista' and sc.driver_id = md.id
        and sc.status = 'activo' and sc.expires_at > now()
    )
  returning id
)
insert into public.safety_card_events(card_id, event_type)
select id, 'emitido' from new_driver_cards;
