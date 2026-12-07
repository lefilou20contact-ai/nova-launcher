-- NOVA Launcher : compteur de sessions actives, sans compte utilisateur.
-- À exécuter dans Supabase SQL Editor.
-- Les sessions sont identifiées par un UUID aléatoire local, pas par une identité.

create table if not exists public.nova_presence (
  session_id uuid primary key,
  last_seen timestamptz not null default now()
);

alter table public.nova_presence enable row level security;

-- Aucune lecture/écriture directe de la table depuis le client anon.
revoke all on table public.nova_presence from anon, authenticated;

create or replace function public.nova_heartbeat(p_session_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.nova_presence (session_id, last_seen)
  values (p_session_id, now())
  on conflict (session_id)
  do update set last_seen = excluded.last_seen;

  delete from public.nova_presence
  where last_seen < now() - interval '30 days';
end;
$$;

create or replace function public.nova_active_users()
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::integer
  from public.nova_presence
  where last_seen >= now() - interval '5 minutes';
$$;

revoke all on function public.nova_heartbeat(uuid) from public;
revoke all on function public.nova_active_users() from public;
grant execute on function public.nova_heartbeat(uuid) to anon, authenticated;
grant execute on function public.nova_active_users() to anon, authenticated;
