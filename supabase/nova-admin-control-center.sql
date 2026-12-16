-- NOVA Admin Control Center
-- Applied to project swcvqjwepzzaekolkxao. Public reads are limited to the project registry;
-- all writes and overview statistics are protected by authenticated owner/admin RPC checks.

create table if not exists public.nova_projects (
  repository text primary key,
  enabled boolean not null default true,
  visibility text not null default 'library' check (visibility in ('library','admin')),
  category text not null default 'Applications',
  note text not null default '',
  added_by uuid references auth.users(id),
  updated_at timestamptz not null default now(),
  constraint nova_projects_repository_format check (repository ~ '^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$')
);
alter table public.nova_projects enable row level security;
revoke all on public.nova_projects from anon, authenticated;
grant select on public.nova_projects to anon, authenticated;
drop policy if exists "NOVA projects are readable" on public.nova_projects;
create policy "NOVA library projects are readable" on public.nova_projects
  for select to anon, authenticated using (visibility = 'library');

insert into public.nova_projects(repository, enabled, visibility, category, note)
values
 ('lefilou20contact-ai/plume-launcher', true, 'library', 'Jeux', 'Launcher Minecraft. Linux : .deb prioritaire, AppImage en secours.'),
 ('lefilou20contact-ai/astra-echos', true, 'admin', 'Projet de test', 'Projet réservé au laboratoire de tests NOVA.')
on conflict (repository) do nothing;

create or replace function public.nova_admin_list_projects()
returns table(repository text, enabled boolean, visibility text, category text, note text, updated_at timestamptz)
language plpgsql stable security definer set search_path = public, auth
as $$
begin
  if not exists (select 1 from public.nova_admins a where a.user_id = auth.uid() and a.role in ('owner','admin')) then
    raise exception 'Accès réservé aux administrateurs NOVA.';
  end if;
  return query select p.repository, p.enabled, p.visibility, p.category, p.note, p.updated_at
    from public.nova_projects p order by p.visibility, p.repository;
end;
$$;

create or replace function public.nova_admin_save_project(
  p_repository text, p_enabled boolean, p_visibility text, p_category text, p_note text
) returns text language plpgsql security definer set search_path = public, auth
as $$
declare clean_repo text := lower(trim(p_repository));
begin
  if not exists (select 1 from public.nova_admins a where a.user_id = auth.uid() and a.role in ('owner','admin')) then
    raise exception 'Accès réservé aux administrateurs NOVA.';
  end if;
  if clean_repo !~ '^[a-z0-9_.-]+/[a-z0-9_.-]+$' then
    raise exception 'Dépôt GitHub invalide. Format attendu : propriétaire/depot.';
  end if;
  if p_visibility not in ('library','admin') then raise exception 'Visibilité invalide.'; end if;
  insert into public.nova_projects(repository, enabled, visibility, category, note, added_by, updated_at)
  values (clean_repo, coalesce(p_enabled,true), p_visibility,
    left(coalesce(nullif(trim(p_category),''),'Applications'),80), left(coalesce(p_note,''),500), auth.uid(), now())
  on conflict (repository) do update set enabled=excluded.enabled, visibility=excluded.visibility,
    category=excluded.category, note=excluded.note, updated_at=now();
  return 'Projet enregistré.';
end;
$$;

create or replace function public.nova_admin_delete_project(p_repository text)
returns text language plpgsql security definer set search_path = public, auth
as $$
begin
  if not exists (select 1 from public.nova_admins a where a.user_id = auth.uid() and a.role in ('owner','admin')) then
    raise exception 'Accès réservé aux administrateurs NOVA.';
  end if;
  if lower(trim(p_repository)) = 'lefilou20contact-ai/plume-launcher' then
    raise exception 'Plume Launcher est une source principale protégée.';
  end if;
  delete from public.nova_projects p where p.repository = lower(trim(p_repository));
  return 'Projet retiré du catalogue NOVA.';
end;
$$;

create or replace function public.nova_admin_overview()
returns jsonb language plpgsql stable security definer set search_path = public, auth
as $$
declare result jsonb;
begin
  if not exists (select 1 from public.nova_admins a where a.user_id = auth.uid() and a.role in ('owner','admin')) then
    raise exception 'Accès réservé aux administrateurs NOVA.';
  end if;
  select jsonb_build_object(
    'registered_users', (select count(*) from auth.users),
    'active_users', (select count(*) from public.nova_presence p where p.last_seen > now() - interval '5 minutes'),
    'administrators', (select count(*) from public.nova_admins),
    'projects', (select count(*) from public.nova_projects where enabled),
    'checked_at', now()
  ) into result;
  return result;
end;
$$;

revoke all on function public.nova_admin_list_projects() from public, anon;
revoke all on function public.nova_admin_save_project(text,boolean,text,text,text) from public, anon;
revoke all on function public.nova_admin_delete_project(text) from public, anon;
revoke all on function public.nova_admin_overview() from public, anon;
grant execute on function public.nova_admin_list_projects() to authenticated;
grant execute on function public.nova_admin_save_project(text,boolean,text,text,text) to authenticated;
grant execute on function public.nova_admin_delete_project(text) to authenticated;
grant execute on function public.nova_admin_overview() to authenticated;
