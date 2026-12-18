-- NOVA AI hybrid open-weight architecture.
-- Supabase stores job metadata and controlled training examples; model weights run on a private GPU host.
create table if not exists public.nova_ai_training_jobs (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'queued'
    check (status in ('queued','running','succeeded','failed','cancelled')),
  base_model text not null default 'Qwen/Qwen3-4B',
  worker_job_id text,
  dataset jsonb not null default '[]'::jsonb check (jsonb_typeof(dataset) = 'array'),
  training_config jsonb not null default '{"method":"lora","epochs":1,"rank":16}'::jsonb,
  adapter_storage_path text,
  metrics jsonb not null default '{}'::jsonb,
  error_summary text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);

alter table public.nova_ai_training_jobs enable row level security;
revoke all on public.nova_ai_training_jobs from anon, authenticated;
grant select, insert, update on public.nova_ai_training_jobs to authenticated;

drop policy if exists "NOVA AI admins manage training jobs" on public.nova_ai_training_jobs;
create policy "NOVA AI admins manage training jobs"
on public.nova_ai_training_jobs for all to authenticated
using (
  exists (
    select 1 from public.nova_admins a
    where a.user_id = (select auth.uid()) and a.role in ('owner','admin')
  )
)
with check (
  exists (
    select 1 from public.nova_admins a
    where a.user_id = (select auth.uid()) and a.role in ('owner','admin')
  )
);

create index if not exists nova_ai_training_jobs_created_at_idx
  on public.nova_ai_training_jobs (created_at desc);
create index if not exists nova_ai_training_jobs_status_idx
  on public.nova_ai_training_jobs (status);

comment on table public.nova_ai_training_jobs is
  'NOVA AI fine-tuning job registry. Base model weights and GPU execution remain on the private model host; Supabase stores metadata and dataset records.';
