-- NOVA : rôles d'administration sécurisés.
-- À exécuter dans Supabase SQL Editor après avoir créé ton compte Auth.
-- Remplace l'adresse ci-dessous par l'adresse exacte de TON compte Supabase Auth.

create table if not exists public.nova_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'admin')),
  added_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.nova_admin_invites (
  email text primary key,
  invited_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

alter table public.nova_admins enable row level security;
alter table public.nova_admin_invites enable row level security;
revoke all on public.nova_admins from anon, authenticated;
revoke all on public.nova_admin_invites from anon, authenticated;

create or replace function public.nova_my_role()
returns text
language sql
stable
security definer
set search_path = public, auth
as $$
  select role from public.nova_admins where user_id = auth.uid() limit 1;
$$;

create or replace function public.nova_list_admins()
returns table(email text, role text, added_at timestamptz)
language plpgsql
stable
security definer
set search_path = public, auth
as $$
begin
  if not exists (select 1 from public.nova_admins where user_id = auth.uid() and role = 'owner') then
    raise exception 'Accès réservé au propriétaire NOVA.';
  end if;
  return query
    select u.email::text, a.role, a.created_at
    from public.nova_admins a join auth.users u on u.id = a.user_id
    order by (a.role = 'owner') desc, u.email;
end;
$$;

create or replace function public.nova_invite_admin(p_email text)
returns text
language plpgsql
security definer
set search_path = public, auth
as $$
declare target_id uuid; clean_email text;
begin
  if not exists (select 1 from public.nova_admins where user_id = auth.uid() and role = 'owner') then
    raise exception 'Seul le propriétaire peut ajouter un administrateur.';
  end if;
  clean_email := lower(trim(p_email));
  if clean_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'Adresse e-mail invalide.';
  end if;
  select id into target_id from auth.users where lower(email) = clean_email limit 1;
  if target_id is not null then
    insert into public.nova_admins(user_id, role, added_by)
    values (target_id, 'admin', auth.uid())
    on conflict (user_id) do update set role = 'admin', added_by = auth.uid()
      where public.nova_admins.role <> 'owner';
    return 'Administrateur ajouté.';
  end if;
  insert into public.nova_admin_invites(email, invited_by)
  values (clean_email, auth.uid())
  on conflict (email) do update set invited_by = auth.uid(), created_at = now();
  return 'Adresse ajoutée aux invitations en attente. La personne devra créer son compte NOVA avec cette adresse.';
end;
$$;

create or replace function public.nova_remove_admin(p_email text)
returns text
language plpgsql
security definer
set search_path = public, auth
as $$
declare clean_email text;
begin
  if not exists (select 1 from public.nova_admins where user_id = auth.uid() and role = 'owner') then
    raise exception 'Seul le propriétaire peut retirer un administrateur.';
  end if;
  clean_email := lower(trim(p_email));
  delete from public.nova_admins a using auth.users u
    where a.user_id = u.id and lower(u.email) = clean_email and a.role = 'admin';
  delete from public.nova_admin_invites where email = clean_email;
  return 'Droits administrateur retirés si ce compte était présent.';
end;
$$;

create or replace function public.nova_accept_admin_invite()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare invite_exists boolean;
begin
  select exists(select 1 from public.nova_admin_invites where email = lower(new.email)) into invite_exists;
  if invite_exists then
    insert into public.nova_admins(user_id, role, added_by)
    select new.id, 'admin', invited_by from public.nova_admin_invites where email = lower(new.email)
    on conflict (user_id) do nothing;
    delete from public.nova_admin_invites where email = lower(new.email);
  end if;
  return new;
end;
$$;

drop trigger if exists nova_accept_admin_invite on auth.users;
create trigger nova_accept_admin_invite
after insert on auth.users
for each row execute procedure public.nova_accept_admin_invite();

grant execute on function public.nova_my_role() to authenticated;
grant execute on function public.nova_list_admins() to authenticated;
grant execute on function public.nova_invite_admin(text) to authenticated;
grant execute on function public.nova_remove_admin(text) to authenticated;

-- BOOTSTRAP DU PROPRIÉTAIRE : exécute ce bloc une seule fois après la création
-- du compte Auth, en remplaçant l'adresse par la tienne.
insert into public.nova_admins(user_id, role)
select id, 'owner' from auth.users
where lower(email) = lower('TON-ADRESSE-E-MAIL')
on conflict (user_id) do update set role = 'owner';

-- Vérification : cette requête doit afficher ton adresse avec le rôle owner.
select u.email, a.role from public.nova_admins a
join auth.users u on u.id = a.user_id;
