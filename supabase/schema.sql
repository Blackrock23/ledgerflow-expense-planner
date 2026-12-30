-- LedgerFlow Cloud Sync Schema for Supabase
-- Run this once in your Supabase Dashboard -> SQL Editor.

create table if not exists public.ledgerflow_accounts (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,
  name text not null,
  color text not null default '#0E7C5B',
  currency text not null default 'INR' check (currency in ('INR', 'USD', 'EUR', 'GBP')),
  pin text,
  transactions jsonb not null default '[]'::jsonb,
  goals jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists idx_ledgerflow_accounts_user_updated
  on public.ledgerflow_accounts (user_id, updated_at desc);

-- Automatically update updated_at on every row change
create or replace function public.ledgerflow_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_ledgerflow_accounts_updated_at on public.ledgerflow_accounts;
create trigger trg_ledgerflow_accounts_updated_at
  before update on public.ledgerflow_accounts
  for each row
  execute function public.ledgerflow_set_updated_at();

-- Strict Row Level Security (each authenticated user only accesses their own data)
alter table public.ledgerflow_accounts enable row level security;

drop policy if exists "Users can view own accounts" on public.ledgerflow_accounts;
create policy "Users can view own accounts"
  on public.ledgerflow_accounts for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own accounts" on public.ledgerflow_accounts;
create policy "Users can insert own accounts"
  on public.ledgerflow_accounts for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own accounts" on public.ledgerflow_accounts;
create policy "Users can update own accounts"
  on public.ledgerflow_accounts for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own accounts" on public.ledgerflow_accounts;
create policy "Users can delete own accounts"
  on public.ledgerflow_accounts for delete
  using (auth.uid() = user_id);
