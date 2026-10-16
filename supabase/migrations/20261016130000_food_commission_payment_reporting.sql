create table if not exists public.food_commission_payments (
 id uuid primary key default gen_random_uuid(),
 restaurant_id uuid not null references public.food_restaurants(id) on delete cascade,
 owner_id uuid not null references auth.users(id) on delete cascade,
 amount_kz numeric(12,2) not null check (amount_kz > 0),
 payment_method text not null,
 payment_reference text not null,
 notes text,
 status text not null default 'pendente' check (status in ('pendente','confirmado','rejeitado')),
 created_at timestamptz not null default now(),
 reviewed_at timestamptz,
 reviewed_by uuid references auth.users(id)
);
alter table public.food_commission_payments enable row level security;
drop policy if exists "restaurant owners view own commission payments" on public.food_commission_payments;
create policy "restaurant owners view own commission payments" on public.food_commission_payments for select to authenticated using (owner_id = auth.uid() or public.is_admin());
drop policy if exists "restaurant owners submit commission payments" on public.food_commission_payments;
create policy "restaurant owners submit commission payments" on public.food_commission_payments for insert to authenticated with check (owner_id = auth.uid() and exists(select 1 from public.food_restaurants r where r.id=restaurant_id and r.owner_id=auth.uid()));
create or replace function public.report_food_commission_payment(_restaurant_id uuid, _amount_kz numeric, _payment_method text, _payment_reference text, _notes text default null)
returns uuid language plpgsql security definer set search_path=public as $$
declare v_id uuid;
begin
 if not exists(select 1 from public.food_restaurants where id=_restaurant_id and owner_id=auth.uid()) then raise exception 'Restaurante não encontrado ou sem permissão.'; end if;
 if _amount_kz <= 0 or coalesce(trim(_payment_reference),'')='' then raise exception 'Indica um valor válido e a referência do pagamento.'; end if;
 insert into public.food_commission_payments(restaurant_id,owner_id,amount_kz,payment_method,payment_reference,notes)
 values(_restaurant_id,auth.uid(),_amount_kz,_payment_method,trim(_payment_reference),nullif(trim(_notes),'')) returning id into v_id;
 return v_id;
end; $$;
create or replace function public.review_food_commission_payment(_id uuid, _status text)
returns void language plpgsql security definer set search_path=public as $$
begin
 if not public.is_admin() then raise exception 'Apenas a administração pode confirmar pagamentos.'; end if;
 if _status not in ('confirmado','rejeitado') then raise exception 'Estado inválido.'; end if;
 update public.food_commission_payments set status=_status,reviewed_at=now(),reviewed_by=auth.uid() where id=_id and status='pendente';
 if not found then raise exception 'Pagamento não encontrado ou já revisto.'; end if;
end; $$;
grant execute on function public.report_food_commission_payment(uuid,numeric,text,text,text) to authenticated;
grant execute on function public.review_food_commission_payment(uuid,text) to authenticated;
