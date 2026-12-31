-- Migration 0004 : Finances (pricing_rules, payment_intents, transactions append-only, platform_settings)

create or replace function public.block_modifications()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Table en ajout uniquement (append-only) : % interdite sur %', tg_op, tg_table_name;
end;
$$;

-- Append-only sur audit_logs
drop trigger if exists trg_audit_logs_append_only on public.audit_logs;
create trigger trg_audit_logs_append_only
  before update or delete on public.audit_logs
  for each row execute function public.block_modifications();

-- Règles tarifaires versionnées par catégorie et organisation
create table if not exists public.pricing_rules (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  category_id uuid not null references public.vehicle_categories(id) on delete restrict,
  base_fare numeric(19,4) not null check (base_fare >= 0),
  per_km_rate numeric(19,4) not null check (per_km_rate >= 0),
  minimum_fare numeric(19,4) not null check (minimum_fare >= 0),
  currency char(3) not null default 'MGA',
  valid_from timestamptz not null default now(),
  valid_to timestamptz,
  created_at timestamptz not null default now()
);

create unique index if not exists idx_pricing_rules_active
  on public.pricing_rules(org_id, category_id) where valid_to is null;

-- Intentions de paiement
create table if not exists public.payment_intents (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  amount numeric(19,4) not null check (amount >= 0),
  currency char(3) not null default 'MGA',
  provider text not null check (provider in ('mvola', 'orange_money', 'airtel_money', 'card', 'cash')),
  provider_reference text not null unique,
  status text not null default 'pending' check (status in ('pending', 'captured', 'refunded', 'failed')),
  captured_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_payment_intents_booking on public.payment_intents(booking_id, created_at desc);

drop trigger if exists trg_payment_intents_updated_at on public.payment_intents;
create trigger trg_payment_intents_updated_at
  before update on public.payment_intents
  for each row execute function public.update_updated_at_column();

-- Ledger comptable append-only
create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid references public.bookings(id) on delete set null,
  org_id uuid not null references public.organizations(id) on delete cascade,
  type text not null check (type in ('payment', 'refund', 'commission', 'adjustment', 'payout')),
  amount numeric(19,4) not null,
  currency char(3) not null default 'MGA',
  commission_amount numeric(19,4) not null default 0,
  net_amount numeric(19,4) not null default 0,
  idempotency_key text unique,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_transactions_booking on public.transactions(booking_id, created_at desc);
create index if not exists idx_transactions_org_created on public.transactions(org_id, created_at desc);

drop trigger if exists trg_transactions_append_only on public.transactions;
create trigger trg_transactions_append_only
  before update or delete on public.transactions
  for each row execute function public.block_modifications();

-- Paramètres globaux plateforme (taux de commission, etc.)
create table if not exists public.platform_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
