-- Applied to Supabase project swcvqjwepzzaekolkxao as nova_ai_private_model_storage.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('nova-ai-models', 'nova-ai-models', false, 52428800, array['application/octet-stream','application/x-joblib','application/gzip'])
on conflict (id) do update set public = false, file_size_limit = 52428800,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "NOVA AI admins read model files" on storage.objects;
create policy "NOVA AI admins read model files" on storage.objects for select to authenticated
using (bucket_id = 'nova-ai-models' and exists (
  select 1 from public.nova_admins a where a.user_id = (select auth.uid()) and a.role in ('owner','admin')
));

drop policy if exists "NOVA AI admins upload model files" on storage.objects;
create policy "NOVA AI admins upload model files" on storage.objects for insert to authenticated
with check (bucket_id = 'nova-ai-models' and exists (
  select 1 from public.nova_admins a where a.user_id = (select auth.uid()) and a.role in ('owner','admin')
));

drop policy if exists "NOVA AI admins update model files" on storage.objects;
create policy "NOVA AI admins update model files" on storage.objects for update to authenticated
using (bucket_id = 'nova-ai-models' and exists (
  select 1 from public.nova_admins a where a.user_id = (select auth.uid()) and a.role in ('owner','admin')
))
with check (bucket_id = 'nova-ai-models' and exists (
  select 1 from public.nova_admins a where a.user_id = (select auth.uid()) and a.role in ('owner','admin')
));

drop policy if exists "NOVA AI owners delete model files" on storage.objects;
create policy "NOVA AI owners delete model files" on storage.objects for delete to authenticated
using (bucket_id = 'nova-ai-models' and exists (
  select 1 from public.nova_admins a where a.user_id = (select auth.uid()) and a.role = 'owner'
));
