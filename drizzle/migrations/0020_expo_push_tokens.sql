create table if not exists public.expo_push_tokens (
  expo_push_token text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  platform text not null check (platform in ('ios', 'android')),
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

create index if not exists expo_push_tokens_user_id_idx
  on public.expo_push_tokens(user_id);

alter table public.expo_push_tokens enable row level security;

revoke all on public.expo_push_tokens from anon, authenticated;
grant select, insert, update, delete on public.expo_push_tokens to authenticated;
grant all on public.expo_push_tokens to service_role;

drop policy if exists "Users manage their own Expo push tokens" on public.expo_push_tokens;
create policy "Users manage their own Expo push tokens"
  on public.expo_push_tokens
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);