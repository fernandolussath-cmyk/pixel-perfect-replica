-- Permite solicitações públicas de entrega externa do Bazar do Bié Express.
-- Entregas de marketplace continuam protegidas por autenticação.

create or replace function public.create_external_express_delivery(
  _sender_name text, _sender_phone text, _pickup_address text, _pickup_reference text,
  _recipient_name text, _recipient_phone text, _delivery_address text, _delivery_reference text,
  _package_type text, _package_description text, _package_quantity integer, _package_weight text,
  _package_size text, _notes text, _destination_zone_id uuid, _origin_zone_id uuid, _payment_method text
)
returns table(delivery_id uuid, tracking_code text, total_price numeric)
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_user uuid := (select auth.uid());
  v_settings public.express_settings%rowtype;
  v_zone public.express_zones%rowtype;
  v_delivery_id uuid;
  v_tracking text;
  v_total numeric(14,2);
begin
  if length(trim(coalesce(_sender_name,''))) < 2 or length(trim(coalesce(_recipient_name,''))) < 2 then
    raise exception 'Indica os nomes do remetente e destinatário.';
  end if;
  if length(trim(coalesce(_sender_phone,''))) < 6 or length(trim(coalesce(_recipient_phone,''))) < 6 then
    raise exception 'Indica os telefones do remetente e destinatário.';
  end if;
  if length(trim(coalesce(_pickup_address,''))) < 3 or length(trim(coalesce(_delivery_address,''))) < 3 then
    raise exception 'Indica os locais de recolha e entrega.';
  end if;
  if coalesce(_package_quantity,0) < 1 then
    raise exception 'A quantidade da encomenda deve ser pelo menos 1.';
  end if;

  select * into v_settings from public.express_settings where id = true;
  if v_settings.base_price is null then
    raise exception 'O preço do Bazar do Bié Express ainda não foi configurado pelo administrador.';
  end if;

  select * into v_zone from public.express_zones where id = _destination_zone_id and active = true;
  if not found then
    raise exception 'Seleciona uma zona de entrega válida.';
  end if;

  v_total := round(v_settings.base_price + v_zone.delivery_fee + v_settings.additional_fee, 2);

  insert into public.express_deliveries(
    tracking_code, delivery_type, requester_user_id,
    sender_name, sender_phone, pickup_address, pickup_reference,
    recipient_name, recipient_phone, delivery_address, delivery_reference,
    package_type, package_description, package_quantity, package_weight, package_size, notes,
    origin_zone_id, destination_zone_id,
    base_price, zone_fee, discount_percent, discount_amount, additional_fee, total_price,
    payment_method, payment_status, delivery_status
  ) values (
    '', 'external', v_user,
    trim(_sender_name), trim(_sender_phone), trim(_pickup_address), trim(coalesce(_pickup_reference,'')),
    trim(_recipient_name), trim(_recipient_phone), trim(_delivery_address), trim(coalesce(_delivery_reference,'')),
    trim(coalesce(_package_type,'Encomenda')), trim(coalesce(_package_description,'')), _package_quantity,
    trim(coalesce(_package_weight,'')), trim(coalesce(_package_size,'')), trim(coalesce(_notes,'')),
    _origin_zone_id, _destination_zone_id,
    v_settings.base_price, v_zone.delivery_fee, 0, 0, v_settings.additional_fee, v_total,
    trim(coalesce(_payment_method,'')), 'pendente', 'solicitacao_recebida'
  )
  returning id, tracking_code, total_price into v_delivery_id, v_tracking, v_total;

  insert into public.notifications(type, recipient, message, metadata)
  values (
    'express_nova_entrega_externa', 'admin',
    'Nova solicitação externa do Bazar do Bié Express: ' || v_tracking,
    jsonb_build_object('delivery_id', v_delivery_id, 'tracking_code', v_tracking)
  );

  return query select v_delivery_id, v_tracking, v_total;
end;
$function$;

grant execute on function public.create_external_express_delivery(
  text,text,text,text,text,text,text,text,text,text,integer,text,text,text,uuid,uuid,text
) to anon;
