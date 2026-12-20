-- Secure registry for external AI provider connections.
-- API credentials are encrypted by the Edge Function and are never readable from the client.
create table if not exists public.nova_ai_providers (
  id uuid primary key default gen_random_uuid(),
  provider_key text not null check (provider_key in ('openai','anthropic','mistral','xai','custom')),
  display_name text not null check (char_length(display_name) between 2 and 80),
  model text not null check (char_length(model) between 1 and 120),
  base_url text,
  api_key_ciphertext text not null,
  enabled boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.nova_ai_providers enable row level security;
revoke all on public.nova_ai_providers from anon, authenticated;
grant all on public.nova_ai_providers to service_role;

create index if not exists nova_ai_providers_created_at_idx
  on public.nova_ai_providers (created_at desc);

comment on table public.nova_ai_providers is
  'NOVA Admin-managed external AI provider connections. API keys are AES-GCM encrypted in the Edge Function and accessible only to the server-side service role.';
