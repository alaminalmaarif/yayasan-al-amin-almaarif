create table if not exists public.ra_agent_approval_intents (
 id uuid primary key default gen_random_uuid(),
 admin_id uuid not null references auth.users(id) on delete cascade,
 action text not null check (action in ('add_transaction')),
 payload jsonb not null,
 created_at timestamptz not null default now(),
 expires_at timestamptz not null,
 consumed_at timestamptz
);
create index if not exists ra_agent_approval_admin_expiry on public.ra_agent_approval_intents(admin_id,expires_at);
alter table public.ra_agent_approval_intents enable row level security;
revoke all on public.ra_agent_approval_intents from anon, authenticated;
grant all on public.ra_agent_approval_intents to service_role;
