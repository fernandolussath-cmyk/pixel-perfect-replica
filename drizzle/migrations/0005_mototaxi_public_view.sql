-- Vista pública do módulo Mototáxi: só motoqueiros aprovados, disponíveis e com localização recente. Nunca expõe telefone.
create or replace view public.mototaxi_available_drivers as
select
  id,
  full_name,
  photo_url,
  vehicle_make,
  vehicle_model,
  vehicle_color,
  vehicle_plate,
  municipality,
  rating,
  trips_count,
  lat,
  lng,
  location_updated_at
from public.mototaxi_drivers
where approval_status = 'aprovado'
  and is_available
  and lat is not null
  and lng is not null
  and location_updated_at > now() - interval '15 minutes';

comment on view public.mototaxi_available_drivers is 'Listagem pública do módulo Mototáxi (sem telefone; acesso do passageiro via função de servidor).';

grant select on public.mototaxi_available_drivers to anon, authenticated;
