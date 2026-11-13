-- Bazar Seguro: reforça a elegibilidade de motoristas.
-- Nenhum cartão é emitido em massa por esta migração.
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
  v_bi_status text;
begin
  if auth.uid() is null or not exists (
    select 1 from public.user_roles ur
    where ur.user_id = auth.uid() and ur.role = 'admin'
  ) then
    raise exception 'Acesso reservado à administração.' using errcode = '42501';
  end if;

  if p_subject_type = 'passageiro' then
    select mp.user_id, mp.bi_status into v_user_id, v_bi_status
    from public.mototaxi_passengers mp where mp.id = p_subject_id;
    if v_bi_status is distinct from 'verificado' then
      raise exception 'O BI do passageiro precisa de estar verificado antes da emissão.';
    end if;
  elsif p_subject_type = 'motorista' then
    select md.user_id, md.bi_status into v_user_id, v_bi_status
    from public.mototaxi_drivers md
    where md.id = p_subject_id and md.approval_status = 'aprovado';
    if v_bi_status is distinct from 'verificado' then
      raise exception 'O BI do motorista precisa de estar verificado e o registo aprovado.';
    end if;
  else
    raise exception 'Tipo de cartão inválido.';
  end if;

  if v_user_id is null then
    raise exception 'Registo não encontrado ou titular não elegível.';
  end if;

  update public.safety_cards sc
    set status = 'renovado'
    where sc.status = 'activo' and sc.expires_at <= now()
      and ((p_subject_type = 'passageiro' and sc.passenger_id = p_subject_id)
        or (p_subject_type = 'motorista' and sc.driver_id = p_subject_id));

  if exists (
    select 1 from public.safety_cards sc
    where sc.status = 'activo' and sc.expires_at > now()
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
    where md.id = v_old.driver_id
      and md.approval_status = 'aprovado'
      and md.bi_status = 'verificado'
  ) then
    raise exception 'O motorista precisa de estar aprovado e ter BI verificado para renovar.';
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

create or replace function public.auto_issue_driver_safety_card()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_card_id uuid;
begin
  if new.approval_status = 'aprovado'
     and new.bi_status = 'verificado'
     and (
       tg_op = 'INSERT'
       or old.approval_status is distinct from 'aprovado'
       or old.bi_status is distinct from 'verificado'
     )
     and not exists (
       select 1 from public.safety_cards sc
       where sc.subject_type = 'motorista'
         and sc.driver_id = new.id
         and sc.status = 'activo'
         and sc.expires_at > now()
     ) then
    insert into public.safety_cards(subject_type, driver_id, user_id)
    values ('motorista', new.id, new.user_id)
    returning id into v_card_id;

    insert into public.safety_card_events(card_id, event_type)
    values (v_card_id, 'emitido');
  end if;
  return new;
end;
$$;

drop trigger if exists trg_auto_issue_driver_safety_card on public.mototaxi_drivers;
create trigger trg_auto_issue_driver_safety_card
  after insert or update of approval_status, bi_status on public.mototaxi_drivers
  for each row execute function public.auto_issue_driver_safety_card();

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
      (md.approval_status = 'aprovado' and md.bi_status = 'verificado')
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
revoke all on function public.auto_issue_driver_safety_card() from public, anon, authenticated;
revoke all on function public.verify_safety_card(uuid) from public;
grant execute on function public.admin_issue_safety_card(text, uuid) to authenticated;
grant execute on function public.admin_renew_safety_card(uuid) to authenticated;
grant execute on function public.verify_safety_card(uuid) to anon, authenticated;
