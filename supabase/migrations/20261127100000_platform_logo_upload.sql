alter table public.site_settings add column if not exists logo_url text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('site-brand', 'site-brand', true, 2097152, ARRAY['image/png','image/jpeg','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 2097152, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public can view platform logo assets" on storage.objects;
create policy "Public can view platform logo assets" on storage.objects
for select using (bucket_id = 'site-brand');
