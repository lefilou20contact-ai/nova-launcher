-- Restrict direct table writes so admins cannot edit the Owner policy row.
drop policy if exists "NOVA AI owners and admins manage permitted policies" on public.nova_ai_policies;
create policy "NOVA AI owners and admins manage permitted policies"
on public.nova_ai_policies for all to authenticated
using (
  exists (
    select 1 from public.nova_admins actor
    where actor.user_id = (select auth.uid())
      and (
        actor.role = 'owner'
        or (actor.role = 'admin' and public.nova_ai_policies.role <> 'owner')
      )
  )
)
with check (
  (config ->> 'core_safety') = 'true'
  and exists (
    select 1 from public.nova_admins actor
    where actor.user_id = (select auth.uid())
      and (
        actor.role = 'owner'
        or (actor.role = 'admin' and public.nova_ai_policies.role <> 'owner')
      )
  )
);
