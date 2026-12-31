-- =============================================================================
-- NosyRide — Migrations SQL consolidées (20 migrations)
-- Exécuter intégralement dans Supabase -> SQL Editor (rôle postgres)
-- =============================================================================

-- >>> BEGIN MIGRATION: 20261228000001_iam.sql
-- Migration 0001 : IAM (organisations, profils, rôles, permissions, adhésions, audit)

create extension if not exists "pgcrypto" with schema extensions;

-- Fonction générique updated_at
create or replace function public.update_updated_at_column()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Organisations (multi-tenant)
create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  country_code char(2) not null default 'MG',
  status text not null default 'active' check (status in ('active', 'suspended', 'inactive')),
  timezone text not null default 'Indian/Antananarivo',
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_organizations_updated_at on public.organizations;
create trigger trg_organizations_updated_at
  before update on public.organizations
  for each row execute function public.update_updated_at_column();

-- Profils (extension 1:1 de auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  first_name text not null default '',
  last_name text not null default '',
  phone text,
  status text not null default 'active' check (status in ('active', 'deactivated')),
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.update_updated_at_column();

-- Rôles RBAC
create table if not exists public.roles (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code in ('SUPER_ADMIN', 'ADMIN', 'DRIVER', 'CLIENT')),
  label text not null,
  rank integer not null default 0,
  created_at timestamptz not null default now()
);

-- Permissions
create table if not exists public.permissions (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  description text not null default '',
  created_at timestamptz not null default now()
);

-- Table de liaison rôles <-> permissions
create table if not exists public.role_permissions (
  role_id uuid not null references public.roles(id) on delete cascade,
  permission_id uuid not null references public.permissions(id) on delete cascade,
  primary key (role_id, permission_id)
);

-- Adhésions utilisateur <-> organisation <-> rôle
create table if not exists public.organization_members (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role_id uuid not null references public.roles(id) on delete restrict,
  status text not null default 'active' check (status in ('active', 'invited', 'revoked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (org_id, user_id, role_id)
);

create index if not exists idx_org_members_user on public.organization_members(user_id);
create index if not exists idx_org_members_org on public.organization_members(org_id);

drop trigger if exists trg_organization_members_updated_at on public.organization_members;
create trigger trg_organization_members_updated_at
  before update on public.organization_members
  for each row execute function public.update_updated_at_column();

-- Journal d'audit append-only
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid references public.organizations(id) on delete set null,
  actor_id uuid references public.profiles(id) on delete set null,
  table_name text not null,
  record_id text not null,
  action text not null check (action in ('INSERT', 'UPDATE', 'DELETE')),
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_created_at on public.audit_logs(created_at desc);
create index if not exists idx_audit_logs_table_record on public.audit_logs(table_name, record_id);
-- <<< END MIGRATION: 20261228000001_iam.sql

-- >>> BEGIN MIGRATION: 20261228000002_fleet.sql
-- Migration 0002 : Flotte (catégories, véhicules, chauffeurs, affectations uniques)

create table if not exists public.vehicle_categories (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code in ('STANDARD', 'COMFORT', 'VAN')),
  label text not null,
  base_capacity integer not null default 4 check (base_capacity > 0),
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_vehicle_categories_updated_at on public.vehicle_categories;
create trigger trg_vehicle_categories_updated_at
  before update on public.vehicle_categories
  for each row execute function public.update_updated_at_column();

create table if not exists public.vehicles (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  category_id uuid not null references public.vehicle_categories(id) on delete restrict,
  plate_number text not null,
  brand text not null default '',
  model text not null default '',
  color text not null default '',
  status text not null default 'active' check (status in ('active', 'maintenance', 'inactive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (org_id, plate_number)
);

create index if not exists idx_vehicles_org on public.vehicles(org_id);
create index if not exists idx_vehicles_category on public.vehicles(category_id);

drop trigger if exists trg_vehicles_updated_at on public.vehicles;
create trigger trg_vehicles_updated_at
  before update on public.vehicles
  for each row execute function public.update_updated_at_column();

create table if not exists public.drivers (
  id uuid primary key references public.profiles(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  license_number text not null,
  national_id_number text,
  rating numeric(3,2) not null default 5.00 check (rating >= 0 and rating <= 5),
  rating_count integer not null default 0 check (rating_count >= 0),
  status text not null default 'offline' check (status in ('online', 'offline', 'busy', 'suspended')),
  is_verified boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_drivers_org_status on public.drivers(org_id, status);

drop trigger if exists trg_drivers_updated_at on public.drivers;
create trigger trg_drivers_updated_at
  before update on public.drivers
  for each row execute function public.update_updated_at_column();

create table if not exists public.driver_vehicle_assignments (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.drivers(id) on delete cascade,
  vehicle_id uuid not null references public.vehicles(id) on delete cascade,
  assigned_at timestamptz not null default now(),
  ended_at timestamptz,
  is_active boolean not null default true
);

-- Un seul véhicule actif par chauffeur et un seul chauffeur actif par véhicule
create unique index if not exists idx_dva_active_driver
  on public.driver_vehicle_assignments(driver_id) where is_active = true;
create unique index if not exists idx_dva_active_vehicle
  on public.driver_vehicle_assignments(vehicle_id) where is_active = true;
-- <<< END MIGRATION: 20261228000002_fleet.sql

-- >>> BEGIN MIGRATION: 20261228000003_bookings.sql
-- Migration 0003 : Réservations, offres, historique statuts, messages, notations

create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  customer_id uuid not null references public.profiles(id) on delete restrict,
  driver_id uuid references public.drivers(id) on delete set null,
  vehicle_id uuid references public.vehicles(id) on delete set null,
  category_id uuid not null references public.vehicle_categories(id) on delete restrict,
  service_type text not null default 'immediate' check (service_type in ('immediate', 'scheduled')),
  status text not null default 'requested' check (
    status in ('requested', 'offered', 'accepted', 'in_progress', 'completed', 'cancelled')
  ),
  pickup_lat double precision not null check (pickup_lat between -90 and 90),
  pickup_lng double precision not null check (pickup_lng between -180 and 180),
  pickup_address text,
  dropoff_lat double precision not null check (dropoff_lat between -90 and 90),
  dropoff_lng double precision not null check (dropoff_lng between -180 and 180),
  dropoff_address text,
  distance_km numeric(10,2) not null default 0 check (distance_km >= 0),
  estimated_price numeric(19,4) not null default 0 check (estimated_price >= 0),
  final_price numeric(19,4) check (final_price is null or final_price >= 0),
  currency char(3) not null default 'MGA',
  payment_method text not null default 'cash' check (
    payment_method in ('mvola', 'orange_money', 'airtel_money', 'card', 'cash')
  ),
  payment_status text not null default 'pending' check (
    payment_status in ('pending', 'paid', 'refunded', 'failed', 'cancelled')
  ),
  scheduled_at timestamptz,
  notes text,
  completed_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_bookings_customer on public.bookings(customer_id, created_at desc);
create index if not exists idx_bookings_driver on public.bookings(driver_id, created_at desc);
create index if not exists idx_bookings_org_status on public.bookings(org_id, status, created_at desc);

drop trigger if exists trg_bookings_updated_at on public.bookings;
create trigger trg_bookings_updated_at
  before update on public.bookings
  for each row execute function public.update_updated_at_column();

create table if not exists public.booking_offers (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  driver_id uuid not null references public.drivers(id) on delete cascade,
  status text not null default 'offered' check (status in ('offered', 'accepted', 'rejected', 'expired')),
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  unique (booking_id, driver_id)
);

create index if not exists idx_booking_offers_driver on public.booking_offers(driver_id, status);

create table if not exists public.booking_status_history (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  old_status text,
  new_status text not null,
  changed_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_booking_status_history_booking on public.booking_status_history(booking_id, created_at asc);

create table if not exists public.booking_messages (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  content text not null check (char_length(trim(content)) between 1 and 2000),
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_booking_messages_booking on public.booking_messages(booking_id, created_at asc);

create table if not exists public.booking_ratings (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique references public.bookings(id) on delete cascade,
  customer_id uuid not null references public.profiles(id) on delete cascade,
  driver_id uuid not null references public.drivers(id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  comment text check (comment is null or char_length(comment) <= 1000),
  created_at timestamptz not null default now()
);

create index if not exists idx_booking_ratings_driver on public.booking_ratings(driver_id, created_at desc);
-- <<< END MIGRATION: 20261228000003_bookings.sql

-- >>> BEGIN MIGRATION: 20261228000004_finance.sql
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
-- <<< END MIGRATION: 20261228000004_finance.sql

-- >>> BEGIN MIGRATION: 20261228000005_gps.sql
-- Migration 0005 : GPS (driver_locations live, gps_traces partitionnée par mois, gps_deduplication_log)

create table if not exists public.driver_locations (
  driver_id uuid primary key references public.drivers(id) on delete cascade,
  lat double precision check (lat is null or lat between -90 and 90),
  lng double precision check (lng is null or lng between -180 and 180),
  vehicle_category_id uuid references public.vehicle_categories(id) on delete set null,
  is_available boolean not null default false,
  updated_at timestamptz not null default now()
);

create index if not exists idx_driver_locations_available
  on public.driver_locations(is_available, updated_at desc)
  where is_available = true;

-- Traces GPS historiques partitionnées par mois
create table if not exists public.gps_traces (
  id uuid not null default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  vehicle_id uuid not null references public.vehicles(id) on delete cascade,
  driver_id uuid references public.drivers(id) on delete set null,
  timestamp_captured timestamptz not null,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  accuracy double precision,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  primary key (id, timestamp_captured)
) partition by range (timestamp_captured);

create table if not exists public.gps_traces_default
  partition of public.gps_traces default;

create index if not exists idx_gps_traces_ts_brin
  on public.gps_traces using brin (timestamp_captured);
create index if not exists idx_gps_traces_vehicle_ts
  on public.gps_traces(vehicle_id, timestamp_captured desc);

-- Log de déduplication idempotent pour l'ingestion GPS
create table if not exists public.gps_deduplication_log (
  device_event_id uuid not null,
  org_id uuid not null references public.organizations(id) on delete cascade,
  received_at timestamptz not null default now(),
  primary key (device_event_id, org_id)
);
-- <<< END MIGRATION: 20261228000005_gps.sql

-- >>> BEGIN MIGRATION: 20261228000006_security_rls.sql
-- Migration 0006 : Sécurité, fonctions d'aide RBAC, RLS sur les 23 tables, GRANT minimaux et triggers d'audit

-- Fonctions d'aide RBAC (SECURITY DEFINER + search_path fixé)
create or replace function public.get_active_orgs()
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select distinct om.org_id
  from public.organization_members om
  where om.user_id = auth.uid()
    and om.status = 'active';
$$;

create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.organization_members om
    join public.roles r on r.id = om.role_id
    where om.user_id = auth.uid()
      and om.status = 'active'
      and r.code = 'SUPER_ADMIN'
  );
$$;

create or replace function public.is_any_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.organization_members om
    join public.roles r on r.id = om.role_id
    where om.user_id = auth.uid()
      and om.status = 'active'
      and r.code in ('SUPER_ADMIN', 'ADMIN')
  );
$$;

create or replace function public.is_admin_of_org(p_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_super_admin() or exists (
    select 1
    from public.organization_members om
    join public.roles r on r.id = om.role_id
    where om.user_id = auth.uid()
      and om.org_id = p_org_id
      and om.status = 'active'
      and r.code in ('SUPER_ADMIN', 'ADMIN')
  );
$$;

create or replace function public.is_org_member(p_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.organization_members om
    where om.user_id = auth.uid()
      and om.org_id = p_org_id
      and om.status = 'active'
  );
$$;

create or replace function public.is_org_driver(p_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.drivers d
    where d.id = auth.uid()
      and d.org_id = p_org_id
  );
$$;

create or replace function public.is_booking_participant(p_booking_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.bookings b
    where b.id = p_booking_id
      and (
        b.customer_id = auth.uid()
        or b.driver_id = auth.uid()
        or public.is_admin_of_org(b.org_id)
      )
  );
$$;

create or replace function public.can_view_profile(p_profile_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_profile_id = auth.uid()
    or public.is_any_admin()
    or exists (
      select 1
      from public.bookings b
      where (b.customer_id = auth.uid() and b.driver_id = p_profile_id)
         or (b.driver_id = auth.uid() and b.customer_id = p_profile_id)
    );
$$;

-- Trigger protection des champs sensibles de profiles (non-admin ne peut modifier ni status ni email)
create or replace function public.protect_profile_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_any_admin() then
    if new.status is distinct from old.status then
      raise exception 'Modification du statut interdite';
    end if;
    if new.email is distinct from old.email then
      raise exception 'Modification de l''email interdite';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_profile_fields on public.profiles;
create trigger trg_protect_profile_fields
  before update on public.profiles
  for each row execute function public.protect_profile_fields();

-- Trigger historique automatique des statuts de course
create or replace function public.log_booking_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.booking_status_history (booking_id, old_status, new_status, changed_by)
    values (
      new.id,
      case when tg_op = 'INSERT' then null else old.status end,
      new.status,
      auth.uid()
    );
  end if;
  return new;
end;
$$;

drop trigger if exists trg_log_booking_status on public.bookings;
create trigger trg_log_booking_status
  after insert or update of status on public.bookings
  for each row execute function public.log_booking_status();

-- Trigger audit append-only
create or replace function public.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_id uuid;
  v_record_id text;
  v_old jsonb;
  v_new jsonb;
begin
  v_old := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) else null end;
  v_new := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) else null end;
  v_record_id := coalesce(v_new->>'id', v_old->>'id', '');
  begin
    v_org_id := coalesce(nullif(v_new->>'org_id', ''), nullif(v_old->>'org_id', ''))::uuid;
  exception when others then
    v_org_id := null;
  end;

  insert into public.audit_logs (org_id, actor_id, table_name, record_id, action, old_data, new_data)
  values (v_org_id, auth.uid(), tg_table_name, v_record_id, tg_op, v_old, v_new);

  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_audit_bookings on public.bookings;
create trigger trg_audit_bookings
  after insert or update or delete on public.bookings
  for each row execute function public.audit_row_change();

drop trigger if exists trg_audit_drivers on public.drivers;
create trigger trg_audit_drivers
  after insert or update or delete on public.drivers
  for each row execute function public.audit_row_change();

drop trigger if exists trg_audit_payment_intents on public.payment_intents;
create trigger trg_audit_payment_intents
  after insert or update or delete on public.payment_intents
  for each row execute function public.audit_row_change();

drop trigger if exists trg_audit_organization_members on public.organization_members;
create trigger trg_audit_organization_members
  after insert or update or delete on public.organization_members
  for each row execute function public.audit_row_change();

-- Activation RLS sur les 23 tables métier
alter table public.organizations enable row level security;
alter table public.profiles enable row level security;
alter table public.roles enable row level security;
alter table public.permissions enable row level security;
alter table public.role_permissions enable row level security;
alter table public.organization_members enable row level security;
alter table public.audit_logs enable row level security;
alter table public.vehicle_categories enable row level security;
alter table public.vehicles enable row level security;
alter table public.drivers enable row level security;
alter table public.driver_vehicle_assignments enable row level security;
alter table public.bookings enable row level security;
alter table public.booking_offers enable row level security;
alter table public.booking_status_history enable row level security;
alter table public.booking_messages enable row level security;
alter table public.booking_ratings enable row level security;
alter table public.pricing_rules enable row level security;
alter table public.payment_intents enable row level security;
alter table public.transactions enable row level security;
alter table public.platform_settings enable row level security;
alter table public.driver_locations enable row level security;
alter table public.gps_traces enable row level security;
alter table public.gps_deduplication_log enable row level security;

-- Politiques RLS
-- organizations
drop policy if exists organizations_select on public.organizations;
create policy organizations_select on public.organizations for select to authenticated using (true);
drop policy if exists organizations_write on public.organizations;
create policy organizations_write on public.organizations for update to authenticated
  using (public.is_admin_of_org(id)) with check (public.is_admin_of_org(id));
drop policy if exists organizations_insert on public.organizations;
create policy organizations_insert on public.organizations for insert to authenticated
  with check (public.is_super_admin());
drop policy if exists organizations_delete on public.organizations;
create policy organizations_delete on public.organizations for delete to authenticated
  using (public.is_super_admin());

-- profiles
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (public.can_view_profile(id));
drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles for insert to authenticated
  with check (id = auth.uid());
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_any_admin())
  with check (id = auth.uid() or public.is_any_admin());

-- roles, permissions, role_permissions
drop policy if exists roles_select on public.roles;
create policy roles_select on public.roles for select to authenticated using (true);
drop policy if exists permissions_select on public.permissions;
create policy permissions_select on public.permissions for select to authenticated using (true);
drop policy if exists role_permissions_select on public.role_permissions;
create policy role_permissions_select on public.role_permissions for select to authenticated using (true);

-- organization_members
drop policy if exists org_members_select on public.organization_members;
create policy org_members_select on public.organization_members for select to authenticated
  using (user_id = auth.uid() or public.is_any_admin());

-- audit_logs
drop policy if exists audit_logs_select on public.audit_logs;
create policy audit_logs_select on public.audit_logs for select to authenticated
  using (public.is_super_admin());

-- vehicle_categories (public read)
drop policy if exists vehicle_categories_select on public.vehicle_categories;
create policy vehicle_categories_select on public.vehicle_categories for select to anon, authenticated using (true);
drop policy if exists vehicle_categories_all on public.vehicle_categories;
create policy vehicle_categories_all on public.vehicle_categories for all to authenticated
  using (public.is_any_admin()) with check (public.is_any_admin());

-- vehicles
drop policy if exists vehicles_select on public.vehicles;
create policy vehicles_select on public.vehicles for select to authenticated using (true);
drop policy if exists vehicles_all on public.vehicles;
create policy vehicles_all on public.vehicles for all to authenticated
  using (public.is_admin_of_org(org_id)) with check (public.is_admin_of_org(org_id));

-- drivers, driver_vehicle_assignments
drop policy if exists drivers_select on public.drivers;
create policy drivers_select on public.drivers for select to authenticated using (true);
drop policy if exists dva_select on public.driver_vehicle_assignments;
create policy dva_select on public.driver_vehicle_assignments for select to authenticated using (true);

-- bookings
drop policy if exists bookings_select on public.bookings;
create policy bookings_select on public.bookings for select to authenticated
  using (
    customer_id = auth.uid()
    or driver_id = auth.uid()
    or public.is_admin_of_org(org_id)
    or (
      driver_id is null
      and status in ('requested', 'offered')
      and public.is_org_driver(org_id)
    )
  );

-- booking_offers
drop policy if exists booking_offers_select on public.booking_offers;
create policy booking_offers_select on public.booking_offers for select to authenticated
  using (driver_id = auth.uid() or public.is_booking_participant(booking_id));

-- booking_status_history
drop policy if exists booking_status_history_select on public.booking_status_history;
create policy booking_status_history_select on public.booking_status_history for select to authenticated
  using (public.is_booking_participant(booking_id));

-- booking_messages
drop policy if exists booking_messages_select on public.booking_messages;
create policy booking_messages_select on public.booking_messages for select to authenticated
  using (public.is_booking_participant(booking_id));
drop policy if exists booking_messages_insert on public.booking_messages;
create policy booking_messages_insert on public.booking_messages for insert to authenticated
  with check (sender_id = auth.uid() and public.is_booking_participant(booking_id));
drop policy if exists booking_messages_update on public.booking_messages;
create policy booking_messages_update on public.booking_messages for update to authenticated
  using (public.is_booking_participant(booking_id))
  with check (public.is_booking_participant(booking_id));

-- booking_ratings
drop policy if exists booking_ratings_select on public.booking_ratings;
create policy booking_ratings_select on public.booking_ratings for select to authenticated
  using (public.is_booking_participant(booking_id) or public.is_any_admin());

-- pricing_rules
drop policy if exists pricing_rules_select on public.pricing_rules;
create policy pricing_rules_select on public.pricing_rules for select to authenticated using (true);
drop policy if exists pricing_rules_all on public.pricing_rules;
create policy pricing_rules_all on public.pricing_rules for all to authenticated
  using (public.is_admin_of_org(org_id)) with check (public.is_admin_of_org(org_id));

-- payment_intents, transactions
drop policy if exists payment_intents_select on public.payment_intents;
create policy payment_intents_select on public.payment_intents for select to authenticated
  using (public.is_admin_of_org(org_id) or public.is_booking_participant(booking_id));
drop policy if exists transactions_select on public.transactions;
create policy transactions_select on public.transactions for select to authenticated
  using (
    public.is_admin_of_org(org_id)
    or (booking_id is not null and public.is_booking_participant(booking_id))
  );

-- platform_settings
drop policy if exists platform_settings_select on public.platform_settings;
create policy platform_settings_select on public.platform_settings for select to authenticated using (true);

-- driver_locations (coordonnées anonymisées des véhicules sur la carte)
drop policy if exists driver_locations_select on public.driver_locations;
create policy driver_locations_select on public.driver_locations for select to authenticated using (true);

-- Privilèges SQL (moindre privilège)
grant usage on schema public to anon, authenticated, service_role;
revoke all on all tables in schema public from anon, authenticated;

grant select on public.vehicle_categories to anon;
grant select on
  public.organizations,
  public.profiles,
  public.roles,
  public.permissions,
  public.role_permissions,
  public.organization_members,
  public.audit_logs,
  public.vehicle_categories,
  public.vehicles,
  public.drivers,
  public.driver_vehicle_assignments,
  public.bookings,
  public.booking_offers,
  public.booking_status_history,
  public.booking_messages,
  public.booking_ratings,
  public.pricing_rules,
  public.payment_intents,
  public.transactions,
  public.platform_settings,
  public.driver_locations
to authenticated;

grant insert, update, delete on
  public.organizations,
  public.vehicle_categories,
  public.vehicles,
  public.pricing_rules
to authenticated;

grant insert, update on public.profiles to authenticated;
grant insert (booking_id, sender_id, content) on public.booking_messages to authenticated;
grant update (read_at) on public.booking_messages to authenticated;

-- Droits d'exécution des helpers
revoke all on function public.get_active_orgs() from public;
revoke all on function public.is_super_admin() from public;
revoke all on function public.is_any_admin() from public;
revoke all on function public.is_admin_of_org(uuid) from public;
revoke all on function public.is_org_member(uuid) from public;
revoke all on function public.is_org_driver(uuid) from public;
revoke all on function public.is_booking_participant(uuid) from public;
revoke all on function public.can_view_profile(uuid) from public;

grant execute on function public.get_active_orgs() to authenticated;
grant execute on function public.is_super_admin() to authenticated;
grant execute on function public.is_any_admin() to authenticated;
grant execute on function public.is_admin_of_org(uuid) to authenticated;
grant execute on function public.is_org_member(uuid) to authenticated;
grant execute on function public.is_org_driver(uuid) to authenticated;
grant execute on function public.is_booking_participant(uuid) to authenticated;
grant execute on function public.can_view_profile(uuid) to authenticated;
-- <<< END MIGRATION: 20261228000006_security_rls.sql

-- >>> BEGIN MIGRATION: 20261228000007_finance_functions.sql
-- Migration 0007 : Fonctions financières (commission, capture idempotente, webhook, démo, remboursement)

create or replace function public.get_main_org_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id
  from public.organizations
  where status = 'active'
  order by created_at asc
  limit 1;
$$;

create or replace function public.get_commission_rate()
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select (value->>'rate')::numeric from public.platform_settings where key = 'commission_rate'),
    0.10
  );
$$;

create or replace function public._capture_payment_intent(p_intent_id uuid)
returns public.payment_intents
language plpgsql
security definer
set search_path = public
as $$
declare
  v_intent public.payment_intents%rowtype;
  v_rate numeric;
  v_commission numeric(19,4);
  v_net numeric(19,4);
begin
  select * into v_intent
  from public.payment_intents
  where id = p_intent_id
  for update;

  if not found then
    raise exception 'Intention de paiement introuvable';
  end if;

  if v_intent.status = 'captured' then
    return v_intent;
  end if;

  if v_intent.status in ('failed', 'refunded') then
    raise exception 'Impossible de capturer un paiement %', v_intent.status;
  end if;

  update public.payment_intents
  set status = 'captured',
      captured_at = now(),
      updated_at = now()
  where id = p_intent_id
  returning * into v_intent;

  v_rate := public.get_commission_rate();
  v_commission := round(v_intent.amount * v_rate, 2);
  v_net := v_intent.amount - v_commission;

  insert into public.transactions (
    booking_id,
    org_id,
    type,
    amount,
    currency,
    commission_amount,
    net_amount,
    idempotency_key,
    metadata
  )
  values (
    v_intent.booking_id,
    v_intent.org_id,
    'payment',
    v_intent.amount,
    v_intent.currency,
    v_commission,
    v_net,
    v_intent.id::text,
    jsonb_build_object('provider', v_intent.provider, 'provider_reference', v_intent.provider_reference)
  )
  on conflict (idempotency_key) do nothing;

  update public.bookings
  set payment_status = 'paid',
      updated_at = now()
  where id = v_intent.booking_id;

  return v_intent;
end;
$$;

create or replace function public.process_payment_webhook(
  p_provider_ref text,
  p_status text,
  p_org_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_intent public.payment_intents%rowtype;
begin
  if p_status not in ('captured', 'failed', 'refunded') then
    raise exception 'Statut webhook invalide';
  end if;

  select * into v_intent
  from public.payment_intents
  where provider_reference = p_provider_ref
    and org_id = p_org_id
  for update;

  if not found then
    raise exception 'Intention de paiement introuvable';
  end if;

  if p_status = 'captured' then
    perform public._capture_payment_intent(v_intent.id);
  elsif p_status = 'failed' then
    if v_intent.status = 'pending' then
      update public.payment_intents
      set status = 'failed', updated_at = now()
      where id = v_intent.id;

      update public.bookings
      set payment_status = 'failed', updated_at = now()
      where id = v_intent.booking_id and payment_status = 'pending';
    end if;
  elsif p_status = 'refunded' then
    if v_intent.status = 'captured' then
      update public.payment_intents
      set status = 'refunded', updated_at = now()
      where id = v_intent.id;

      update public.bookings
      set payment_status = 'refunded', updated_at = now()
      where id = v_intent.booking_id;
    end if;
  end if;
end;
$$;

create or replace function public.initiate_payment(
  p_booking_id uuid,
  p_method text
)
returns public.payment_intents
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_booking public.bookings%rowtype;
  v_intent public.payment_intents%rowtype;
  v_amount numeric(19,4);
  v_ref text;
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;

  if p_method not in ('mvola', 'orange_money', 'airtel_money', 'card') then
    raise exception 'Méthode de paiement invalide';
  end if;

  select * into v_booking
  from public.bookings
  where id = p_booking_id;

  if not found then
    raise exception 'Course introuvable';
  end if;

  if v_booking.customer_id <> v_uid and not public.is_admin_of_org(v_booking.org_id) then
    raise exception 'Non autorisé';
  end if;

  if v_booking.status = 'cancelled' then
    raise exception 'Impossible de payer une course annulée';
  end if;

  if exists (
    select 1 from public.payment_intents
    where booking_id = p_booking_id and status = 'captured'
  ) then
    raise exception 'Cette course est déjà payée';
  end if;

  v_amount := coalesce(v_booking.final_price, v_booking.estimated_price);

  select * into v_intent
  from public.payment_intents
  where booking_id = p_booking_id and status = 'pending'
  order by created_at desc
  limit 1;

  if found then
    update public.payment_intents
    set provider = p_method,
        amount = v_amount,
        updated_at = now()
    where id = v_intent.id
    returning * into v_intent;
  else
    v_ref := 'NR-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16));
    insert into public.payment_intents (booking_id, org_id, amount, currency, provider, provider_reference, status)
    values (v_booking.id, v_booking.org_id, v_amount, v_booking.currency, p_method, v_ref, 'pending')
    returning * into v_intent;
  end if;

  update public.bookings
  set payment_method = p_method, updated_at = now()
  where id = p_booking_id;

  return v_intent;
end;
$$;

create or replace function public.confirm_payment_demo(p_provider_ref text)
returns public.payment_intents
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_intent public.payment_intents%rowtype;
  v_booking public.bookings%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;

  select * into v_intent
  from public.payment_intents
  where provider_reference = p_provider_ref;

  if not found then
    raise exception 'Intention de paiement introuvable';
  end if;

  select * into v_booking
  from public.bookings
  where id = v_intent.booking_id;

  if v_booking.customer_id <> v_uid and not public.is_admin_of_org(v_booking.org_id) then
    raise exception 'Non autorisé';
  end if;

  if v_intent.provider = 'cash' then
    raise exception 'Les paiements en espèces sont confirmés à la fin de la course';
  end if;

  if v_intent.status = 'captured' then
    raise exception 'Ce paiement est déjà confirmé';
  end if;

  return public._capture_payment_intent(v_intent.id);
end;
$$;

create or replace function public.record_refund(
  p_booking_id uuid,
  p_amount numeric
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_booking public.bookings%rowtype;
  v_paid numeric(19,4);
  v_refunded numeric(19,4);
begin
  if v_uid is null or not public.is_any_admin() then
    raise exception 'Non autorisé';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'Montant de remboursement invalide';
  end if;

  select * into v_booking
  from public.bookings
  where id = p_booking_id;

  if not found then
    raise exception 'Course introuvable';
  end if;

  if not public.is_admin_of_org(v_booking.org_id) then
    raise exception 'Non autorisé';
  end if;

  select coalesce(sum(amount), 0) into v_paid
  from public.transactions
  where booking_id = p_booking_id and type = 'payment';

  select coalesce(abs(sum(amount)), 0) into v_refunded
  from public.transactions
  where booking_id = p_booking_id and type = 'refund';

  if v_refunded + p_amount > v_paid then
    raise exception 'Le remboursement dépasse le montant payé disponible';
  end if;

  insert into public.transactions (
    booking_id,
    org_id,
    type,
    amount,
    currency,
    commission_amount,
    net_amount,
    metadata
  )
  values (
    v_booking.id,
    v_booking.org_id,
    'refund',
    -p_amount,
    v_booking.currency,
    0,
    -p_amount,
    jsonb_build_object('refunded_by', v_uid)
  );

  if v_refunded + p_amount >= v_paid then
    update public.bookings
    set payment_status = 'refunded', updated_at = now()
    where id = p_booking_id;

    update public.payment_intents
    set status = 'refunded', updated_at = now()
    where booking_id = p_booking_id and status = 'captured';
  end if;
end;
$$;

-- Droits minimaux
revoke all on function public.get_main_org_id() from public;
revoke all on function public.get_commission_rate() from public;
revoke all on function public._capture_payment_intent(uuid) from public;
revoke all on function public.process_payment_webhook(text, text, uuid) from public;
revoke all on function public.initiate_payment(uuid, text) from public;
revoke all on function public.confirm_payment_demo(text) from public;
revoke all on function public.record_refund(uuid, numeric) from public;

grant execute on function public.process_payment_webhook(text, text, uuid) to service_role;
grant execute on function public.initiate_payment(uuid, text) to authenticated;
grant execute on function public.confirm_payment_demo(text) to authenticated;
grant execute on function public.record_refund(uuid, numeric) to authenticated;
-- <<< END MIGRATION: 20261228000007_finance_functions.sql

-- >>> BEGIN MIGRATION: 20261228000008_booking_functions.sql
-- Migration 0008 : Fonctions réservations, chauffeurs, GPS et véhicules à proximité

drop function if exists public.haversine_km(double precision, double precision, double precision, double precision);
create or replace function public.haversine_km(
  lat1 double precision,
  lng1 double precision,
  lat2 double precision,
  lng2 double precision
)
returns double precision
language sql
immutable
as $$
  select 6371.0 * 2.0 * asin(
    sqrt(
      least(1.0,
        power(sin(radians(lat2 - lat1) / 2.0), 2) +
        cos(radians(lat1)) * cos(radians(lat2)) *
        power(sin(radians(lng2 - lng1) / 2.0), 2)
      )
    )
  );
$$;

-- Estimation initiale (surchargée par la migration 0013 pour le multi-catégories)
drop function if exists public.estimate_price(double precision, double precision, double precision, double precision, uuid);
create or replace function public.estimate_price(
  p_pickup_lat double precision,
  p_pickup_lng double precision,
  p_dropoff_lat double precision,
  p_dropoff_lng double precision,
  p_category_id uuid default null
)
returns table (
  category_id uuid,
  category_label text,
  distance_km numeric,
  base_fare numeric,
  per_km_rate numeric,
  minimum_fare numeric,
  estimated_price numeric,
  currency char(3)
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_org_id uuid := public.get_main_org_id();
  v_dist numeric;
begin
  if p_pickup_lat is null or p_pickup_lng is null or p_dropoff_lat is null or p_dropoff_lng is null then
    raise exception 'Coordonnées manquantes';
  end if;
  if p_pickup_lat not between -90 and 90 or p_dropoff_lat not between -90 and 90
     or p_pickup_lng not between -180 and 180 or p_dropoff_lng not between -180 and 180 then
    raise exception 'Coordonnées invalides';
  end if;

  v_dist := round(greatest(public.haversine_km(p_pickup_lat, p_pickup_lng, p_dropoff_lat, p_dropoff_lng) * 1.3, 0.2)::numeric, 2);

  return query
  select
    vc.id,
    vc.label,
    v_dist,
    pr.base_fare,
    pr.per_km_rate,
    pr.minimum_fare,
    (ceil(greatest(pr.minimum_fare, pr.base_fare + pr.per_km_rate * v_dist) / 100.0) * 100.0)::numeric,
    pr.currency
  from public.vehicle_categories vc
  join public.pricing_rules pr
    on pr.category_id = vc.id
   and pr.org_id = v_org_id
   and pr.valid_to is null
  where vc.is_active = true
    and (p_category_id is null or vc.id = p_category_id)
  order by vc.sort_order asc, vc.label asc;
end;
$$;

create or replace function public.create_booking_request(
  p_pickup_lat double precision,
  p_pickup_lng double precision,
  p_dropoff_lat double precision,
  p_dropoff_lng double precision,
  p_category_id uuid default null,
  p_payment_method text default 'cash',
  p_pickup_address text default null,
  p_dropoff_address text default null,
  p_service_type text default 'immediate',
  p_scheduled_at timestamptz default null,
  p_notes text default null
)
returns public.bookings
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles%rowtype;
  v_org_id uuid := public.get_main_org_id();
  v_category_id uuid := p_category_id;
  v_est record;
  v_booking public.bookings%rowtype;
  v_ref text;
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;

  select * into v_profile from public.profiles where id = v_uid;
  if not found or v_profile.status <> 'active' then
    raise exception 'Compte désactivé';
  end if;

  if p_payment_method not in ('mvola', 'orange_money', 'airtel_money', 'card', 'cash') then
    raise exception 'Méthode de paiement invalide';
  end if;

  if p_service_type not in ('immediate', 'scheduled') then
    raise exception 'Type de service invalide';
  end if;

  if p_service_type = 'scheduled' and p_scheduled_at is null then
    raise exception 'Date de réservation programmée requise';
  end if;

  if v_category_id is null then
    select id into v_category_id
    from public.vehicle_categories
    where is_active = true
    order by sort_order asc, label asc
    limit 1;
  end if;

  select * into v_est
  from public.estimate_price(p_pickup_lat, p_pickup_lng, p_dropoff_lat, p_dropoff_lng, v_category_id)
  limit 1;

  if not found then
    raise exception 'Catégorie de véhicule introuvable';
  end if;

  insert into public.bookings (
    org_id, customer_id, category_id, service_type, status,
    pickup_lat, pickup_lng, pickup_address,
    dropoff_lat, dropoff_lng, dropoff_address,
    distance_km, estimated_price, final_price, currency,
    payment_method, payment_status, scheduled_at, notes
  )
  values (
    v_org_id, v_uid, v_est.category_id, p_service_type, 'requested',
    p_pickup_lat, p_pickup_lng, p_pickup_address,
    p_dropoff_lat, p_dropoff_lng, p_dropoff_address,
    v_est.distance_km, v_est.estimated_price, null, v_est.currency,
    p_payment_method, 'pending', p_scheduled_at, p_notes
  )
  returning * into v_booking;

  v_ref := 'NR-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16));
  insert into public.payment_intents (booking_id, org_id, amount, currency, provider, provider_reference, status)
  values (v_booking.id, v_org_id, v_booking.estimated_price, v_booking.currency, p_payment_method, v_ref, 'pending');

  return v_booking;
end;
$$;

create or replace function public.get_my_bookings()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_result jsonb;
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;

  select coalesce(jsonb_agg(row_to_json(q) order by q.created_at desc), '[]'::jsonb)
  into v_result
  from (
    select
      b.id,
      b.customer_id,
      b.driver_id,
      (b.driver_id = v_uid) as is_driver,
      b.category_id,
      vc.label as category_label,
      b.status,
      b.service_type,
      b.pickup_address,
      b.pickup_lat,
      b.pickup_lng,
      b.dropoff_address,
      b.dropoff_lat,
      b.dropoff_lng,
      b.distance_km,
      b.estimated_price,
      b.final_price,
      b.currency,
      b.payment_method,
      b.payment_status,
      v.plate_number as vehicle_plate,
      case
        when b.driver_id = v_uid then trim(concat(cp.first_name, ' ', cp.last_name))
        else trim(concat(dp.first_name, ' ', dp.last_name))
      end as counterpart_name,
      exists(select 1 from public.booking_ratings br where br.booking_id = b.id) as has_rating,
      b.scheduled_at,
      b.created_at,
      b.completed_at,
      b.cancelled_at
    from public.bookings b
    join public.vehicle_categories vc on vc.id = b.category_id
    left join public.vehicles v on v.id = b.vehicle_id
    left join public.profiles cp on cp.id = b.customer_id
    left join public.profiles dp on dp.id = b.driver_id
    where b.customer_id = v_uid or b.driver_id = v_uid
  ) q;

  return v_result;
end;
$$;

create or replace function public.get_booking_details(p_booking_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_b public.bookings%rowtype;
  v_result jsonb;
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;

  select * into v_b from public.bookings where id = p_booking_id;
  if not found or not (
    v_b.customer_id = v_uid
    or v_b.driver_id = v_uid
    or public.is_admin_of_org(v_b.org_id)
  ) then
    raise exception 'Course introuvable';
  end if;

  select jsonb_build_object(
    'id', v_b.id,
    'org_id', v_b.org_id,
    'customer_id', v_b.customer_id,
    'driver_id', v_b.driver_id,
    'vehicle_id', v_b.vehicle_id,
    'category_id', v_b.category_id,
    'category_label', (select label from public.vehicle_categories where id = v_b.category_id),
    'service_type', v_b.service_type,
    'status', v_b.status,
    'pickup_lat', v_b.pickup_lat,
    'pickup_lng', v_b.pickup_lng,
    'pickup_address', v_b.pickup_address,
    'dropoff_lat', v_b.dropoff_lat,
    'dropoff_lng', v_b.dropoff_lng,
    'dropoff_address', v_b.dropoff_address,
    'distance_km', v_b.distance_km,
    'estimated_price', v_b.estimated_price,
    'final_price', v_b.final_price,
    'currency', v_b.currency,
    'payment_method', v_b.payment_method,
    'payment_status', v_b.payment_status,
    'notes', v_b.notes,
    'scheduled_at', v_b.scheduled_at,
    'created_at', v_b.created_at,
    'completed_at', v_b.completed_at,
    'cancelled_at', v_b.cancelled_at,
    'customer_name', (select trim(concat(first_name, ' ', last_name)) from public.profiles where id = v_b.customer_id),
    'customer_phone', (select phone from public.profiles where id = v_b.customer_id),
    'driver_name', (select trim(concat(first_name, ' ', last_name)) from public.profiles where id = v_b.driver_id),
    'driver_phone', (select phone from public.profiles where id = v_b.driver_id),
    'driver_rating', (select rating from public.drivers where id = v_b.driver_id),
    'vehicle_label', (select trim(concat(brand, ' ', model)) from public.vehicles where id = v_b.vehicle_id),
    'vehicle_plate', (select plate_number from public.vehicles where id = v_b.vehicle_id),
    'status_history', coalesce((
      select jsonb_agg(jsonb_build_object(
        'old_status', h.old_status,
        'new_status', h.new_status,
        'created_at', h.created_at
      ) order by h.created_at asc)
      from public.booking_status_history h
      where h.booking_id = v_b.id
    ), '[]'::jsonb),
    'payment_intent', (
      select jsonb_build_object(
        'id', pi.id,
        'provider', pi.provider,
        'provider_reference', pi.provider_reference,
        'amount', pi.amount,
        'status', pi.status,
        'captured_at', pi.captured_at
      )
      from public.payment_intents pi
      where pi.booking_id = v_b.id
      order by pi.created_at desc
      limit 1
    ),
    'transactions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id,
        'type', t.type,
        'amount', t.amount,
        'commission_amount', t.commission_amount,
        'net_amount', t.net_amount,
        'currency', t.currency,
        'created_at', t.created_at
      ) order by t.created_at desc)
      from public.transactions t
      where t.booking_id = v_b.id
    ), '[]'::jsonb),
    'rating', (
      select jsonb_build_object('rating', br.rating, 'comment', br.comment)
      from public.booking_ratings br
      where br.booking_id = v_b.id
      limit 1
    )
  ) into v_result;

  return v_result;
end;
$$;

create or replace function public.get_available_bookings()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_driver public.drivers%rowtype;
  v_result jsonb;
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;

  select * into v_driver from public.drivers where id = v_uid;
  if not found then
    raise exception 'Profil chauffeur introuvable';
  end if;

  select coalesce(jsonb_agg(row_to_json(q) order by q.created_at desc), '[]'::jsonb)
  into v_result
  from (
    select
      b.id,
      trim(concat(p.first_name, ' ', p.last_name)) as customer_name,
      b.category_id,
      vc.label as category_label,
      b.status,
      b.service_type,
      b.pickup_address,
      b.pickup_lat,
      b.pickup_lng,
      b.dropoff_address,
      b.dropoff_lat,
      b.dropoff_lng,
      b.distance_km,
      b.estimated_price,
      b.currency,
      b.payment_method,
      b.notes,
      b.scheduled_at,
      b.created_at,
      bo.status as my_offer_status
    from public.bookings b
    join public.profiles p on p.id = b.customer_id
    join public.vehicle_categories vc on vc.id = b.category_id
    left join public.booking_offers bo
      on bo.booking_id = b.id and bo.driver_id = v_uid
    where b.org_id = v_driver.org_id
      and b.driver_id is null
      and b.status in ('requested', 'offered')
      and b.customer_id <> v_uid
      and coalesce(bo.status, '') <> 'rejected'
    order by b.created_at desc
    limit 50
  ) q;

  return v_result;
end;
$$;

create or replace function public.accept_booking(p_booking_id uuid)
returns public.bookings
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_driver public.drivers%rowtype;
  v_vehicle public.vehicles%rowtype;
  v_booking public.bookings%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;

  select * into v_driver from public.drivers where id = v_uid for update;
  if not found then
    raise exception 'Profil chauffeur introuvable';
  end if;
  if not v_driver.is_verified then
    raise exception 'Votre compte chauffeur doit être vérifié par un administrateur';
  end if;
  if v_driver.status = 'suspended' then
    raise exception 'Votre compte chauffeur est suspendu';
  end if;

  select v.* into v_vehicle
  from public.driver_vehicle_assignments dva
  join public.vehicles v on v.id = dva.vehicle_id
  where dva.driver_id = v_uid and dva.is_active = true
  limit 1;

  if not found then
    raise exception 'Aucun véhicule actif affecté';
  end if;

  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found then
    raise exception 'Course introuvable';
  end if;
  if v_booking.org_id <> v_driver.org_id then
    raise exception 'Course appartenant à une autre organisation';
  end if;
  if v_booking.customer_id = v_uid then
    raise exception 'Impossible d''accepter votre propre course';
  end if;
  if v_booking.driver_id is not null or v_booking.status not in ('requested', 'offered') then
    raise exception 'Cette course n''est plus disponible';
  end if;
  if v_vehicle.category_id <> v_booking.category_id then
    raise exception 'Votre véhicule ne correspond pas à la catégorie demandée';
  end if;
  if exists (
    select 1 from public.booking_offers
    where booking_id = p_booking_id and driver_id = v_uid and status = 'rejected'
  ) then
    raise exception 'Vous avez déjà refusé cette course';
  end if;

  update public.bookings
  set driver_id = v_uid,
      vehicle_id = v_vehicle.id,
      status = 'accepted',
      final_price = coalesce(final_price, estimated_price),
      updated_at = now()
  where id = p_booking_id
  returning * into v_booking;

  insert into public.booking_offers (booking_id, driver_id, status, responded_at)
  values (p_booking_id, v_uid, 'accepted', now())
  on conflict (booking_id, driver_id)
  do update set status = 'accepted', responded_at = now();

  update public.drivers set status = 'busy', updated_at = now() where id = v_uid;
  update public.driver_locations set is_available = false, updated_at = now() where driver_id = v_uid;

  return v_booking;
end;
$$;

create or replace function public.reject_booking_offer(p_booking_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;
  if not exists (select 1 from public.drivers where id = v_uid) then
    raise exception 'Profil chauffeur introuvable';
  end if;

  insert into public.booking_offers (booking_id, driver_id, status, responded_at)
  values (p_booking_id, v_uid, 'rejected', now())
  on conflict (booking_id, driver_id)
  do update set status = 'rejected', responded_at = now();
end;
$$;

create or replace function public.update_booking_status(
  p_booking_id uuid,
  p_status text
)
returns public.bookings
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_b public.bookings%rowtype;
  v_is_admin boolean;
  v_cash_intent_id uuid;
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;

  select * into v_b from public.bookings where id = p_booking_id for update;
  if not found then
    raise exception 'Course introuvable';
  end if;

  v_is_admin := public.is_admin_of_org(v_b.org_id);

  if p_status = 'in_progress' then
    if v_b.status <> 'accepted' then
      raise exception 'Transition invalide vers in_progress';
    end if;
    if v_b.driver_id <> v_uid and not v_is_admin then
      raise exception 'Non autorisé';
    end if;
    update public.bookings set status = 'in_progress', updated_at = now()
    where id = p_booking_id returning * into v_b;

  elsif p_status = 'completed' then
    if v_b.status <> 'in_progress' then
      raise exception 'Transition invalide vers completed';
    end if;
    if v_b.driver_id <> v_uid and not v_is_admin then
      raise exception 'Non autorisé';
    end if;
    update public.bookings
    set status = 'completed',
        final_price = coalesce(final_price, estimated_price),
        completed_at = now(),
        updated_at = now()
    where id = p_booking_id returning * into v_b;

    if v_b.driver_id is not null then
      update public.drivers set status = 'online', updated_at = now()
      where id = v_b.driver_id and status = 'busy';
      update public.driver_locations set is_available = true, updated_at = now()
      where driver_id = v_b.driver_id;
    end if;

    -- Capture automatique des espèces à la clôture de la course
    select id into v_cash_intent_id
    from public.payment_intents
    where booking_id = p_booking_id and provider = 'cash' and status = 'pending'
    order by created_at desc
    limit 1;
    if v_cash_intent_id is not null then
      perform public._capture_payment_intent(v_cash_intent_id);
    end if;

  elsif p_status = 'cancelled' then
    if v_b.status in ('completed', 'cancelled') then
      raise exception 'Course déjà terminée ou annulée';
    end if;
    if not v_is_admin then
      if v_b.customer_id = v_uid and v_b.status in ('requested', 'offered', 'accepted') then
        null;
      elsif v_b.driver_id = v_uid and v_b.status = 'accepted' then
        null;
      else
        raise exception 'Non autorisé à annuler cette course';
      end if;
    end if;

    update public.bookings
    set status = 'cancelled',
        cancelled_at = now(),
        payment_status = case when payment_status = 'pending' then 'cancelled' else payment_status end,
        updated_at = now()
    where id = p_booking_id returning * into v_b;

    update public.payment_intents
    set status = 'failed', updated_at = now()
    where booking_id = p_booking_id and status = 'pending';

    if v_b.driver_id is not null then
      update public.drivers set status = 'online', updated_at = now()
      where id = v_b.driver_id and status = 'busy';
      update public.driver_locations set is_available = true, updated_at = now()
      where driver_id = v_b.driver_id;
    end if;
  else
    raise exception 'Statut cible non pris en charge';
  end if;

  return v_b;
end;
$$;

create or replace function public.submit_rating(
  p_booking_id uuid,
  p_rating integer,
  p_comment text default null
)
returns public.booking_ratings
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_b public.bookings%rowtype;
  v_rating public.booking_ratings%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;
  if p_rating is null or p_rating < 1 or p_rating > 5 then
    raise exception 'La note doit être comprise entre 1 et 5';
  end if;

  select * into v_b from public.bookings where id = p_booking_id;
  if not found or v_b.customer_id <> v_uid then
    raise exception 'Course introuvable';
  end if;
  if v_b.status <> 'completed' then
    raise exception 'Vous ne pouvez noter qu''une course terminée';
  end if;
  if v_b.driver_id is null then
    raise exception 'Aucun chauffeur à noter';
  end if;

  insert into public.booking_ratings (booking_id, customer_id, driver_id, rating, comment)
  values (p_booking_id, v_uid, v_b.driver_id, p_rating, nullif(trim(coalesce(p_comment, '')), ''))
  returning * into v_rating;

  update public.drivers d
  set rating = round((select avg(rating)::numeric from public.booking_ratings where driver_id = v_b.driver_id), 2),
      rating_count = (select count(*)::integer from public.booking_ratings where driver_id = v_b.driver_id),
      updated_at = now()
  where d.id = v_b.driver_id;

  return v_rating;
end;
$$;

create or replace function public.become_driver(
  p_license_number text,
  p_plate_number text,
  p_category_id uuid
)
returns public.drivers
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_org_id uuid := public.get_main_org_id();
  v_driver_role_id uuid;
  v_driver public.drivers%rowtype;
  v_vehicle_id uuid;
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;

  select id into v_driver_role_id from public.roles where code = 'DRIVER';

  insert into public.organization_members (org_id, user_id, role_id, status)
  values (v_org_id, v_uid, v_driver_role_id, 'active')
  on conflict (org_id, user_id, role_id) do update set status = 'active', updated_at = now();

  insert into public.drivers (id, org_id, license_number, status, is_verified)
  values (v_uid, v_org_id, trim(p_license_number), 'offline', false)
  on conflict (id) do update set license_number = trim(p_license_number), updated_at = now()
  returning * into v_driver;

  select id into v_vehicle_id
  from public.vehicles
  where org_id = v_org_id and upper(plate_number) = upper(trim(p_plate_number))
  limit 1;

  if v_vehicle_id is null then
    insert into public.vehicles (org_id, category_id, plate_number, status)
    values (v_org_id, p_category_id, upper(trim(p_plate_number)), 'active')
    returning id into v_vehicle_id;
  else
    update public.vehicles set category_id = p_category_id, status = 'active', updated_at = now()
    where id = v_vehicle_id;
  end if;

  update public.driver_vehicle_assignments
  set is_active = false, ended_at = now()
  where (driver_id = v_uid or vehicle_id = v_vehicle_id) and is_active = true;

  insert into public.driver_vehicle_assignments (driver_id, vehicle_id, is_active)
  values (v_uid, v_vehicle_id, true);

  return v_driver;
end;
$$;

create or replace function public.get_driver_profile()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_result jsonb;
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;

  select jsonb_build_object(
    'id', d.id,
    'first_name', p.first_name,
    'last_name', p.last_name,
    'email', p.email,
    'phone', p.phone,
    'avatar_url', p.avatar_url,
    'org_id', d.org_id,
    'license_number', d.license_number,
    'national_id_number', d.national_id_number,
    'rating', d.rating,
    'rating_count', d.rating_count,
    'status', d.status,
    'is_verified', d.is_verified,
    'category_id', v.category_id,
    'category_label', vc.label,
    'vehicle', case when v.id is null then null else jsonb_build_object(
      'id', v.id,
      'brand', v.brand,
      'model', v.model,
      'color', v.color,
      'plate_number', v.plate_number
    ) end
  ) into v_result
  from public.drivers d
  join public.profiles p on p.id = d.id
  left join public.driver_vehicle_assignments dva on dva.driver_id = d.id and dva.is_active = true
  left join public.vehicles v on v.id = dva.vehicle_id
  left join public.vehicle_categories vc on vc.id = v.category_id
  where d.id = v_uid;

  return v_result;
end;
$$;

create or replace function public.update_driver_profile(
  p_license_number text default null,
  p_plate_number text default null,
  p_category_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_vehicle_id uuid;
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;

  if p_license_number is not null and trim(p_license_number) <> '' then
    update public.drivers set license_number = trim(p_license_number), updated_at = now()
    where id = v_uid;
  end if;

  select vehicle_id into v_vehicle_id
  from public.driver_vehicle_assignments
  where driver_id = v_uid and is_active = true
  limit 1;

  if v_vehicle_id is not null then
    update public.vehicles
    set plate_number = coalesce(nullif(upper(trim(p_plate_number)), ''), plate_number),
        category_id = coalesce(p_category_id, category_id),
        updated_at = now()
    where id = v_vehicle_id;
  end if;

  return public.get_driver_profile();
end;
$$;

create or replace function public.get_driver_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_d public.drivers%rowtype;
  v_result jsonb;
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;

  select * into v_d from public.drivers where id = v_uid;
  if not found then
    raise exception 'Profil chauffeur introuvable';
  end if;

  select jsonb_build_object(
    'total_rides', (select count(*) from public.bookings where driver_id = v_uid and status = 'completed'),
    'today_rides', (select count(*) from public.bookings where driver_id = v_uid and status = 'completed' and completed_at >= date_trunc('day', now())),
    'active_rides', (select count(*) from public.bookings where driver_id = v_uid and status in ('accepted', 'in_progress')),
    'accepted', (select count(*) from public.bookings where driver_id = v_uid and status = 'accepted'),
    'gross_revenue', coalesce((select sum(t.amount) from public.transactions t join public.bookings b on b.id = t.booking_id where b.driver_id = v_uid and t.type = 'payment'), 0),
    'net_earnings', coalesce((select sum(t.net_amount) from public.transactions t join public.bookings b on b.id = t.booking_id where b.driver_id = v_uid and t.type = 'payment'), 0),
    'commission_total', coalesce((select sum(t.commission_amount) from public.transactions t join public.bookings b on b.id = t.booking_id where b.driver_id = v_uid and t.type = 'payment'), 0),
    'rating', v_d.rating,
    'rating_count', v_d.rating_count,
    'status', v_d.status,
    'is_verified', v_d.is_verified,
    'day', current_date
  ) into v_result;

  return v_result;
end;
$$;

create or replace function public.set_driver_availability(
  p_status text,
  p_lat double precision default null,
  p_lng double precision default null
)
returns public.drivers
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_d public.drivers%rowtype;
  v_cat_id uuid;
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;
  if p_status not in ('online', 'offline') then
    raise exception 'Statut invalide';
  end if;

  select * into v_d from public.drivers where id = v_uid for update;
  if not found then
    raise exception 'Profil chauffeur introuvable';
  end if;

  if p_status = 'online' then
    if not v_d.is_verified then
      raise exception 'Votre compte chauffeur n''est pas encore vérifié';
    end if;
    if v_d.status = 'suspended' then
      raise exception 'Votre compte chauffeur est suspendu';
    end if;

    select v.category_id into v_cat_id
    from public.driver_vehicle_assignments dva
    join public.vehicles v on v.id = dva.vehicle_id
    where dva.driver_id = v_uid and dva.is_active = true
    limit 1;

    update public.drivers set status = 'online', updated_at = now()
    where id = v_uid returning * into v_d;

    insert into public.driver_locations (driver_id, lat, lng, vehicle_category_id, is_available, updated_at)
    values (v_uid, p_lat, p_lng, v_cat_id, true, now())
    on conflict (driver_id) do update
      set lat = coalesce(p_lat, public.driver_locations.lat),
          lng = coalesce(p_lng, public.driver_locations.lng),
          vehicle_category_id = coalesce(v_cat_id, public.driver_locations.vehicle_category_id),
          is_available = true,
          updated_at = now();
  else
    if v_d.status = 'busy' then
      raise exception 'Impossible de passer hors ligne pendant une course active';
    end if;
    update public.drivers set status = 'offline', updated_at = now()
    where id = v_uid returning * into v_d;
    update public.driver_locations set is_available = false, updated_at = now()
    where driver_id = v_uid;
  end if;

  return v_d;
end;
$$;

create or replace function public.update_driver_location(
  p_lat double precision,
  p_lng double precision
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_d public.drivers%rowtype;
  v_cat_id uuid;
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'Coordonnées invalides';
  end if;

  select * into v_d from public.drivers where id = v_uid;
  if not found or v_d.status not in ('online', 'busy') then
    raise exception 'Chauffeur non disponible pour partager sa position';
  end if;

  select v.category_id into v_cat_id
  from public.driver_vehicle_assignments dva
  join public.vehicles v on v.id = dva.vehicle_id
  where dva.driver_id = v_uid and dva.is_active = true
  limit 1;

  insert into public.driver_locations (driver_id, lat, lng, vehicle_category_id, is_available, updated_at)
  values (v_uid, p_lat, p_lng, v_cat_id, (v_d.status = 'online'), now())
  on conflict (driver_id) do update
    set lat = p_lat,
        lng = p_lng,
        vehicle_category_id = coalesce(v_cat_id, public.driver_locations.vehicle_category_id),
        is_available = (v_d.status = 'online'),
        updated_at = now();
end;
$$;

drop function if exists public.nearby_vehicles(double precision, double precision, double precision, uuid);
create or replace function public.nearby_vehicles(
  p_lat double precision,
  p_lng double precision,
  p_radius_km double precision default 10,
  p_category_id uuid default null
)
returns table (
  driver_id uuid,
  first_name text,
  last_name text,
  rating numeric,
  rating_count integer,
  category_id uuid,
  category_label text,
  plate_number text,
  status text,
  lat double precision,
  lng double precision,
  distance_km double precision
)
language sql
stable
security definer
set search_path = public
as $$
  select
    d.id,
    p.first_name,
    p.last_name,
    d.rating,
    d.rating_count,
    v.category_id,
    vc.label,
    v.plate_number,
    d.status,
    dl.lat,
    dl.lng,
    round(public.haversine_km(p_lat, p_lng, dl.lat, dl.lng)::numeric, 2)::double precision as distance_km
  from public.driver_locations dl
  join public.drivers d on d.id = dl.driver_id
  join public.profiles p on p.id = d.id
  join public.driver_vehicle_assignments dva on dva.driver_id = d.id and dva.is_active = true
  join public.vehicles v on v.id = dva.vehicle_id
  join public.vehicle_categories vc on vc.id = v.category_id
  where d.status = 'online'
    and d.is_verified = true
    and p.status = 'active'
    and dl.is_available = true
    and dl.lat is not null
    and dl.lng is not null
    and dl.updated_at > now() - interval '10 minutes'
    and (p_category_id is null or v.category_id = p_category_id)
    and public.haversine_km(p_lat, p_lng, dl.lat, dl.lng) <= p_radius_km
  order by distance_km asc
  limit 50;
$$;

create or replace function public.ingest_gps_point(
  p_org_id uuid,
  p_vehicle_id uuid,
  p_event_id uuid,
  p_ts timestamptz,
  p_lat double precision,
  p_lng double precision,
  p_accuracy double precision default null,
  p_meta jsonb default '{}'::jsonb
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_driver_id uuid;
begin
  select dva.driver_id into v_driver_id
  from public.vehicles v
  join public.driver_vehicle_assignments dva on dva.vehicle_id = v.id and dva.is_active = true
  where v.id = p_vehicle_id and v.org_id = p_org_id and v.status = 'active'
  limit 1;

  if v_driver_id is null then
    raise exception 'Véhicule invalide ou sans chauffeur actif';
  end if;

  if v_uid is not null and v_driver_id <> v_uid and not public.is_admin_of_org(p_org_id) then
    raise exception 'Non autorisé';
  end if;

  insert into public.gps_deduplication_log (device_event_id, org_id)
  values (p_event_id, p_org_id)
  on conflict (device_event_id, org_id) do nothing;

  if not found then
    return false;
  end if;

  insert into public.gps_traces (org_id, vehicle_id, driver_id, timestamp_captured, lat, lng, accuracy, metadata)
  values (p_org_id, p_vehicle_id, v_driver_id, p_ts, p_lat, p_lng, p_accuracy, coalesce(p_meta, '{}'::jsonb));

  return true;
end;
$$;

-- Droits minimaux
revoke all on function public.haversine_km(double precision, double precision, double precision, double precision) from public;
revoke all on function public.estimate_price(double precision, double precision, double precision, double precision, uuid) from public;
grant execute on function public.estimate_price(double precision, double precision, double precision, double precision, uuid) to anon, authenticated;

revoke all on function public.create_booking_request(double precision, double precision, double precision, double precision, uuid, text, text, text, text, timestamptz, text) from public;
grant execute on function public.create_booking_request(double precision, double precision, double precision, double precision, uuid, text, text, text, text, timestamptz, text) to authenticated;

revoke all on function public.get_my_bookings() from public;
grant execute on function public.get_my_bookings() to authenticated;

revoke all on function public.get_booking_details(uuid) from public;
grant execute on function public.get_booking_details(uuid) to authenticated;

revoke all on function public.get_available_bookings() from public;
grant execute on function public.get_available_bookings() to authenticated;

revoke all on function public.accept_booking(uuid) from public;
grant execute on function public.accept_booking(uuid) to authenticated;

revoke all on function public.reject_booking_offer(uuid) from public;
grant execute on function public.reject_booking_offer(uuid) to authenticated;

revoke all on function public.update_booking_status(uuid, text) from public;
grant execute on function public.update_booking_status(uuid, text) to authenticated;

revoke all on function public.submit_rating(uuid, integer, text) from public;
grant execute on function public.submit_rating(uuid, integer, text) to authenticated;

revoke all on function public.become_driver(text, text, uuid) from public;
grant execute on function public.become_driver(text, text, uuid) to authenticated;

revoke all on function public.get_driver_profile() from public;
grant execute on function public.get_driver_profile() to authenticated;

revoke all on function public.update_driver_profile(text, text, uuid) from public;
grant execute on function public.update_driver_profile(text, text, uuid) to authenticated;

revoke all on function public.get_driver_stats() from public;
grant execute on function public.get_driver_stats() to authenticated;

revoke all on function public.set_driver_availability(text, double precision, double precision) from public;
grant execute on function public.set_driver_availability(text, double precision, double precision) to authenticated;

revoke all on function public.update_driver_location(double precision, double precision) from public;
grant execute on function public.update_driver_location(double precision, double precision) to authenticated;

revoke all on function public.nearby_vehicles(double precision, double precision, double precision, uuid) from public;
grant execute on function public.nearby_vehicles(double precision, double precision, double precision, uuid) to authenticated;

revoke all on function public.ingest_gps_point(uuid, uuid, uuid, timestamptz, double precision, double precision, double precision, jsonb) from public;
grant execute on function public.ingest_gps_point(uuid, uuid, uuid, timestamptz, double precision, double precision, double precision, jsonb) to authenticated, service_role;
-- <<< END MIGRATION: 20261228000008_booking_functions.sql

-- >>> BEGIN MIGRATION: 20261228000009_admin_functions.sql
-- Migration 0009 : Fonctions d'administration (utilisateurs, chauffeurs, courses, paiements, stats, commission)

create or replace function public.admin_get_users()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  if not public.is_any_admin() then
    raise exception 'Non autorisé';
  end if;

  select coalesce(jsonb_agg(row_to_json(q) order by q.created_at desc), '[]'::jsonb)
  into v_result
  from (
    select
      p.id,
      p.email,
      p.first_name,
      p.last_name,
      p.phone,
      p.avatar_url,
      p.status,
      coalesce((
        select r.code
        from public.organization_members om
        join public.roles r on r.id = om.role_id
        where om.user_id = p.id and om.status = 'active'
        order by r.rank desc
        limit 1
      ), 'CLIENT') as role,
      exists(select 1 from public.drivers d where d.id = p.id) as is_driver,
      (select count(*) from public.bookings b where b.customer_id = p.id) as rides_count,
      p.created_at
    from public.profiles p
  ) q;

  return v_result;
end;
$$;

create or replace function public.admin_set_user_status(
  p_user_id uuid,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_any_admin() then
    raise exception 'Non autorisé';
  end if;
  if p_status not in ('active', 'deactivated') then
    raise exception 'Statut utilisateur invalide';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'Impossible de modifier votre propre statut';
  end if;

  if not public.is_super_admin() and exists (
    select 1
    from public.organization_members om
    join public.roles r on r.id = om.role_id
    where om.user_id = p_user_id and om.status = 'active' and r.code = 'SUPER_ADMIN'
  ) then
    raise exception 'Seul un super administrateur peut modifier un SUPER_ADMIN';
  end if;

  update public.profiles set status = p_status, updated_at = now()
  where id = p_user_id;

  if p_status = 'deactivated' then
    update public.drivers set status = 'offline', updated_at = now() where id = p_user_id;
    update public.driver_locations set is_available = false, updated_at = now() where driver_id = p_user_id;
  end if;
end;
$$;

create or replace function public.admin_get_drivers()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  if not public.is_any_admin() then
    raise exception 'Non autorisé';
  end if;

  select coalesce(jsonb_agg(row_to_json(q) order by q.created_at desc), '[]'::jsonb)
  into v_result
  from (
    select
      d.id,
      p.first_name,
      p.last_name,
      p.email,
      p.phone,
      p.avatar_url,
      d.org_id,
      d.license_number,
      d.national_id_number,
      d.rating,
      d.rating_count,
      d.status,
      d.is_verified,
      p.status as profile_status,
      v.category_id,
      vc.label as category_label,
      trim(concat(v.brand, ' ', v.model)) as vehicle_label,
      v.plate_number as vehicle_plate,
      (select count(*) from public.bookings b where b.driver_id = d.id and b.status = 'completed') as completed_rides,
      coalesce((select sum(t.amount) from public.transactions t join public.bookings b on b.id = t.booking_id where b.driver_id = d.id and t.type = 'payment'), 0) as gross_revenue,
      coalesce((select sum(t.net_amount) from public.transactions t join public.bookings b on b.id = t.booking_id where b.driver_id = d.id and t.type = 'payment'), 0) as net_earnings,
      d.created_at
    from public.drivers d
    join public.profiles p on p.id = d.id
    left join public.driver_vehicle_assignments dva on dva.driver_id = d.id and dva.is_active = true
    left join public.vehicles v on v.id = dva.vehicle_id
    left join public.vehicle_categories vc on vc.id = v.category_id
  ) q;

  return v_result;
end;
$$;

create or replace function public.admin_set_driver_status(
  p_driver_id uuid,
  p_status text default null,
  p_is_verified boolean default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_any_admin() then
    raise exception 'Non autorisé';
  end if;
  if p_status is not null and p_status not in ('online', 'offline', 'suspended') then
    raise exception 'Statut chauffeur invalide';
  end if;

  update public.drivers
  set status = coalesce(p_status, status),
      is_verified = coalesce(p_is_verified, is_verified),
      updated_at = now()
  where id = p_driver_id;

  if p_status in ('offline', 'suspended') then
    update public.driver_locations set is_available = false, updated_at = now()
    where driver_id = p_driver_id;
  end if;
end;
$$;

create or replace function public.admin_get_bookings()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  if not public.is_any_admin() then
    raise exception 'Non autorisé';
  end if;

  select coalesce(jsonb_agg(row_to_json(q) order by q.created_at desc), '[]'::jsonb)
  into v_result
  from (
    select
      b.id,
      b.customer_id,
      trim(concat(cp.first_name, ' ', cp.last_name)) as customer_name,
      b.driver_id,
      trim(concat(dp.first_name, ' ', dp.last_name)) as driver_name,
      vc.label as category_label,
      b.status,
      b.service_type,
      b.pickup_address,
      b.pickup_lat,
      b.pickup_lng,
      b.dropoff_address,
      b.dropoff_lat,
      b.dropoff_lng,
      b.distance_km,
      b.estimated_price,
      b.final_price,
      b.currency,
      b.payment_method,
      b.payment_status,
      v.plate_number as vehicle_plate,
      (select br.rating from public.booking_ratings br where br.booking_id = b.id limit 1) as rating,
      b.scheduled_at,
      b.created_at,
      b.completed_at,
      b.cancelled_at
    from public.bookings b
    join public.profiles cp on cp.id = b.customer_id
    left join public.profiles dp on dp.id = b.driver_id
    join public.vehicle_categories vc on vc.id = b.category_id
    left join public.vehicles v on v.id = b.vehicle_id
    order by b.created_at desc
    limit 200
  ) q;

  return v_result;
end;
$$;

create or replace function public.admin_get_payments()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  if not public.is_any_admin() then
    raise exception 'Non autorisé';
  end if;

  select jsonb_build_object(
    'commission_rate', public.get_commission_rate(),
    'totals', jsonb_build_object(
      'gross_revenue', coalesce((select sum(amount) from public.transactions where type = 'payment'), 0),
      'commission_total', coalesce((select sum(commission_amount) from public.transactions where type = 'payment'), 0),
      'net_drivers_total', coalesce((select sum(net_amount) from public.transactions where type = 'payment'), 0),
      'refunds_total', coalesce((select abs(sum(amount)) from public.transactions where type = 'refund'), 0),
      'paid_bookings', (select count(*) from public.bookings where payment_status = 'paid')
    ),
    'intents', coalesce((
      select jsonb_agg(row_to_json(i) order by i.created_at desc)
      from (
        select
          pi.id,
          pi.booking_id,
          trim(concat(cp.first_name, ' ', cp.last_name)) as customer_name,
          trim(concat(dp.first_name, ' ', dp.last_name)) as driver_name,
          pi.amount,
          pi.currency,
          pi.provider,
          pi.provider_reference,
          pi.status,
          b.status as booking_status,
          pi.created_at,
          pi.captured_at
        from public.payment_intents pi
        join public.bookings b on b.id = pi.booking_id
        join public.profiles cp on cp.id = b.customer_id
        left join public.profiles dp on dp.id = b.driver_id
        order by pi.created_at desc
        limit 200
      ) i
    ), '[]'::jsonb),
    'transactions', coalesce((
      select jsonb_agg(row_to_json(tx) order by tx.created_at desc)
      from (
        select id, booking_id, type, amount, commission_amount, net_amount, currency, created_at
        from public.transactions
        order by created_at desc
        limit 300
      ) tx
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

create or replace function public.admin_get_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  if not public.is_any_admin() then
    raise exception 'Non autorisé';
  end if;

  select jsonb_build_object(
    'rides_total', (select count(*) from public.bookings),
    'rides_today', (select count(*) from public.bookings where created_at >= date_trunc('day', now())),
    'rides_week', (select count(*) from public.bookings where created_at >= now() - interval '7 days'),
    'rides_month', (select count(*) from public.bookings where created_at >= date_trunc('month', now())),
    'rides_active', (select count(*) from public.bookings where status in ('requested', 'offered', 'accepted', 'in_progress')),
    'rides_completed', (select count(*) from public.bookings where status = 'completed'),
    'rides_cancelled', (select count(*) from public.bookings where status = 'cancelled'),
    'rides_requested', (select count(*) from public.bookings where status = 'requested'),
    'revenue_total', coalesce((select sum(amount) from public.transactions where type = 'payment'), 0),
    'revenue_today', coalesce((select sum(amount) from public.transactions where type = 'payment' and created_at >= date_trunc('day', now())), 0),
    'revenue_month', coalesce((select sum(amount) from public.transactions where type = 'payment' and created_at >= date_trunc('month', now())), 0),
    'commission_total', coalesce((select sum(commission_amount) from public.transactions where type = 'payment'), 0),
    'refunds_total', coalesce((select abs(sum(amount)) from public.transactions where type = 'refund'), 0),
    'average_fare', coalesce((select round(avg(coalesce(final_price, estimated_price)), 0) from public.bookings where status = 'completed'), 0),
    'satisfaction_rate', coalesce((select round(avg(rating) * 20, 0) from public.booking_ratings), 100),
    'ratings_count', (select count(*) from public.booking_ratings),
    'drivers_total', (select count(*) from public.drivers),
    'drivers_online', (select count(*) from public.drivers where status = 'online'),
    'drivers_pending', (select count(*) from public.drivers where is_verified = false),
    'drivers_suspended', (select count(*) from public.drivers where status = 'suspended'),
    'users_total', (select count(*) from public.profiles),
    'users_active', (select count(*) from public.profiles where status = 'active'),
    'users_pending_drivers', (select count(*) from public.drivers where is_verified = false),
    'rides_by_status', coalesce((
      select jsonb_object_agg(status, cnt)
      from (select status, count(*) as cnt from public.bookings group by status) s
    ), '{}'::jsonb),
    'rides_by_method', coalesce((
      select jsonb_object_agg(payment_method, cnt)
      from (select payment_method, count(*) as cnt from public.bookings group by payment_method) m
    ), '{}'::jsonb),
    'revenue_last_7_days', coalesce((
      select jsonb_agg(jsonb_build_object('day', d.day::date, 'amount', coalesce(t.sum_amt, 0)) order by d.day)
      from generate_series(date_trunc('day', now()) - interval '6 days', date_trunc('day', now()), interval '1 day') as d(day)
      left join (
        select date_trunc('day', created_at) as day, sum(amount) as sum_amt
        from public.transactions
        where type = 'payment'
        group by 1
      ) t on t.day = d.day
    ), '[]'::jsonb),
    'recent_rides', coalesce((
      select jsonb_agg(row_to_json(rr))
      from (
        select b.id, b.status, b.estimated_price, b.pickup_address, b.dropoff_address, b.created_at
        from public.bookings b
        order by b.created_at desc
        limit 5
      ) rr
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

create or replace function public.admin_update_commission(p_rate numeric)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_any_admin() then
    raise exception 'Non autorisé';
  end if;
  if p_rate is null or p_rate < 0 or p_rate > 0.5 then
    raise exception 'Le taux de commission doit être compris entre 0 et 0.5 (0 à 50 %%)';
  end if;

  insert into public.platform_settings (key, value, updated_by, updated_at)
  values ('commission_rate', jsonb_build_object('rate', p_rate), auth.uid(), now())
  on conflict (key) do update
    set value = jsonb_build_object('rate', p_rate),
        updated_by = auth.uid(),
        updated_at = now();
end;
$$;

revoke all on function public.admin_get_users() from public;
revoke all on function public.admin_set_user_status(uuid, text) from public;
revoke all on function public.admin_get_drivers() from public;
revoke all on function public.admin_set_driver_status(uuid, text, boolean) from public;
revoke all on function public.admin_get_bookings() from public;
revoke all on function public.admin_get_payments() from public;
revoke all on function public.admin_get_stats() from public;
revoke all on function public.admin_update_commission(numeric) from public;

grant execute on function public.admin_get_users() to authenticated;
grant execute on function public.admin_set_user_status(uuid, text) to authenticated;
grant execute on function public.admin_get_drivers() to authenticated;
grant execute on function public.admin_set_driver_status(uuid, text, boolean) to authenticated;
grant execute on function public.admin_get_bookings() to authenticated;
grant execute on function public.admin_get_payments() to authenticated;
grant execute on function public.admin_get_stats() to authenticated;
grant execute on function public.admin_update_commission(numeric) to authenticated;
-- <<< END MIGRATION: 20261228000009_admin_functions.sql

-- >>> BEGIN MIGRATION: 20261228000010_iam_triggers.sql
-- Migration 0010 : Trigger handle_new_user, rattrapage comptes existants et RPC get_my_context

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_id uuid := public.get_main_org_id();
  v_client_role_id uuid;
begin
  insert into public.profiles (id, email, first_name, last_name, phone, status)
  values (
    new.id,
    coalesce(new.email, new.id::text || '@nosyride.local'),
    coalesce(new.raw_user_meta_data->>'first_name', ''),
    coalesce(new.raw_user_meta_data->>'last_name', ''),
    nullif(trim(coalesce(new.raw_user_meta_data->>'phone', '')), ''),
    'active'
  )
  on conflict (id) do nothing;

  if v_org_id is not null then
    select id into v_client_role_id from public.roles where code = 'CLIENT';
    if v_client_role_id is not null then
      insert into public.organization_members (org_id, user_id, role_id, status)
      values (v_org_id, new.id, v_client_role_id, 'active')
      on conflict (org_id, user_id, role_id) do nothing;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Rattrapage des comptes auth.users créés avant la migration
insert into public.profiles (id, email, first_name, last_name, phone, status)
select
  u.id,
  coalesce(u.email, u.id::text || '@nosyride.local'),
  coalesce(u.raw_user_meta_data->>'first_name', ''),
  coalesce(u.raw_user_meta_data->>'last_name', ''),
  nullif(trim(coalesce(u.raw_user_meta_data->>'phone', '')), ''),
  'active'
from auth.users u
on conflict (id) do nothing;

create or replace function public.get_my_context()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles%rowtype;
  v_role text := 'CLIENT';
  v_org_id uuid;
  v_driver public.drivers%rowtype;
  v_is_driver boolean := false;
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;

  select * into v_profile from public.profiles where id = v_uid;

  select r.code, om.org_id into v_role, v_org_id
  from public.organization_members om
  join public.roles r on r.id = om.role_id
  where om.user_id = v_uid and om.status = 'active'
  order by r.rank desc
  limit 1;

  v_role := coalesce(v_role, 'CLIENT');
  v_org_id := coalesce(v_org_id, public.get_main_org_id());

  select * into v_driver from public.drivers where id = v_uid;
  v_is_driver := found;

  return jsonb_build_object(
    'profile', to_jsonb(v_profile),
    'role', v_role,
    'org_id', v_org_id,
    'is_driver', v_is_driver,
    'driver_status', case when v_is_driver then v_driver.status else null end,
    'driver_verified', case when v_is_driver then v_driver.is_verified else false end,
    'is_admin', v_role in ('ADMIN', 'SUPER_ADMIN'),
    'is_super_admin', v_role = 'SUPER_ADMIN'
  );
end;
$$;

revoke all on function public.get_my_context() from public;
grant execute on function public.get_my_context() to authenticated;
-- <<< END MIGRATION: 20261228000010_iam_triggers.sql

-- >>> BEGIN MIGRATION: 20261228000011_seed_system.sql
-- Migration 0011 : Données système NosyRide (organisation, rôles, permissions, catégories, grille MGA, commission 10 %)

-- Organisation principale NosyRide (Nosy Be)
insert into public.organizations (id, name, country_code, status, timezone, settings)
values (
  '11111111-1111-4111-8111-111111111111',
  'NosyRide',
  'MG',
  'active',
  'Indian/Antananarivo',
  jsonb_build_object('currency', 'MGA', 'center', jsonb_build_object('lat', -13.3159, 'lng', 48.2667))
)
on conflict (id) do update
  set name = excluded.name,
      country_code = excluded.country_code,
      timezone = excluded.timezone,
      settings = excluded.settings;

-- Rôles RBAC
insert into public.roles (code, label, rank)
values
  ('CLIENT', 'Client', 10),
  ('DRIVER', 'Chauffeur', 20),
  ('ADMIN', 'Administrateur', 80),
  ('SUPER_ADMIN', 'Super Administrateur', 100)
on conflict (code) do update
  set label = excluded.label,
      rank = excluded.rank;

-- Permissions
insert into public.permissions (code, description)
values
  ('bookings.create', 'Créer une réservation de course'),
  ('bookings.accept', 'Accepter une course en attente'),
  ('bookings.manage', 'Gérer toutes les courses'),
  ('drivers.verify', 'Vérifier ou suspendre des chauffeurs'),
  ('finance.refund', 'Enregistrer un remboursement'),
  ('settings.update', 'Modifier les paramètres de la plateforme')
on conflict (code) do nothing;

-- Liaison rôles <-> permissions
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
cross join public.permissions p
where r.code = 'SUPER_ADMIN'
on conflict do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.code in ('bookings.manage', 'drivers.verify', 'finance.refund', 'settings.update')
where r.code = 'ADMIN'
on conflict do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.code in ('bookings.create', 'bookings.accept')
where r.code = 'DRIVER'
on conflict do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.code in ('bookings.create')
where r.code = 'CLIENT'
on conflict do nothing;

-- Catégories de véhicules
insert into public.vehicle_categories (code, label, base_capacity, sort_order, is_active)
values
  ('STANDARD', 'Standard', 4, 1, true),
  ('COMFORT', 'Confort', 4, 2, true),
  ('VAN', 'Van', 8, 3, true)
on conflict (code) do update
  set label = excluded.label,
      base_capacity = excluded.base_capacity,
      sort_order = excluded.sort_order,
      is_active = excluded.is_active;

-- Grille tarifaire active en Ariary (MGA)
insert into public.pricing_rules (org_id, category_id, base_fare, per_km_rate, minimum_fare, currency)
select '11111111-1111-4111-8111-111111111111'::uuid, vc.id, v.base_fare, v.per_km_rate, v.minimum_fare, 'MGA'
from (values
  ('STANDARD', 3000::numeric, 1500::numeric, 5000::numeric),
  ('COMFORT', 5000::numeric, 2500::numeric, 8000::numeric),
  ('VAN', 8000::numeric, 3500::numeric, 12000::numeric)
) as v(code, base_fare, per_km_rate, minimum_fare)
join public.vehicle_categories vc on vc.code = v.code
where not exists (
  select 1 from public.pricing_rules pr
  where pr.org_id = '11111111-1111-4111-8111-111111111111'::uuid
    and pr.category_id = vc.id
    and pr.valid_to is null
);

-- Commission plateforme par défaut : 10 %
insert into public.platform_settings (key, value)
values ('commission_rate', jsonb_build_object('rate', 0.10))
on conflict (key) do nothing;
-- <<< END MIGRATION: 20261228000011_seed_system.sql

-- >>> BEGIN MIGRATION: 20261228000012_storage_realtime.sql
-- Migration 0012 : Storage (bucket public avatars 2 Mo) et publication Realtime

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  true,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists avatars_public_read on storage.objects;
create policy avatars_public_read
  on storage.objects for select
  using (bucket_id = 'avatars');

drop policy if exists avatars_user_insert on storage.objects;
create policy avatars_user_insert
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists avatars_user_update on storage.objects;
create policy avatars_user_update
  on storage.objects for update to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists avatars_user_delete on storage.objects;
create policy avatars_user_delete
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Replica identity full pour diffusion Realtime complète
alter table public.bookings replica identity full;
alter table public.booking_messages replica identity full;
alter table public.driver_locations replica identity full;
alter table public.booking_status_history replica identity full;

-- Ajout idempotent à la publication supabase_realtime
do $$
declare
  v_table text;
begin
  foreach v_table in array array['bookings', 'booking_messages', 'driver_locations', 'booking_status_history'] loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = v_table
    ) then
      execute format('alter publication supabase_realtime add table public.%I', v_table);
    end if;
  end loop;
end;
$$;
-- <<< END MIGRATION: 20261228000012_storage_realtime.sql

-- >>> BEGIN MIGRATION: 20261228000013_estimate_price_categories.sql
-- Migration 0013 : estimate_price multi-catégories
-- Sans filtre de catégorie (p_category_id IS NULL), retourne une ligne par catégorie active triée par sort_order.
-- Avec p_category_id fourni, retourne uniquement cette catégorie (erreur explicite si introuvable).

create or replace function public.estimate_price(
  p_pickup_lat double precision,
  p_pickup_lng double precision,
  p_dropoff_lat double precision,
  p_dropoff_lng double precision,
  p_category_id uuid default null
)
returns table (
  category_id uuid,
  category_label text,
  distance_km numeric,
  base_fare numeric,
  per_km_rate numeric,
  minimum_fare numeric,
  estimated_price numeric,
  currency char(3)
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_org_id uuid := public.get_main_org_id();
  v_dist numeric;
begin
  if p_pickup_lat is null or p_pickup_lng is null or p_dropoff_lat is null or p_dropoff_lng is null then
    raise exception 'Coordonnées manquantes';
  end if;
  if p_pickup_lat not between -90 and 90 or p_dropoff_lat not between -90 and 90
     or p_pickup_lng not between -180 and 180 or p_dropoff_lng not between -180 and 180 then
    raise exception 'Coordonnées invalides';
  end if;

  if p_category_id is not null and not exists (
    select 1 from public.vehicle_categories vc
    where vc.id = p_category_id and vc.is_active = true
  ) then
    raise exception 'Catégorie de véhicule introuvable';
  end if;

  v_dist := round(greatest(public.haversine_km(p_pickup_lat, p_pickup_lng, p_dropoff_lat, p_dropoff_lng) * 1.3, 0.2)::numeric, 2);

  return query
  select
    vc.id,
    vc.label,
    v_dist,
    pr.base_fare,
    pr.per_km_rate,
    pr.minimum_fare,
    (ceil(greatest(pr.minimum_fare, pr.base_fare + pr.per_km_rate * v_dist) / 100.0) * 100.0)::numeric,
    pr.currency
  from public.vehicle_categories vc
  join public.pricing_rules pr
    on pr.category_id = vc.id
   and pr.org_id = v_org_id
   and pr.valid_to is null
  where vc.is_active = true
    and (p_category_id is null or vc.id = p_category_id)
  order by vc.sort_order asc, vc.label asc;
end;
$$;

revoke all on function public.estimate_price(double precision, double precision, double precision, double precision, uuid) from public;
grant execute on function public.estimate_price(double precision, double precision, double precision, double precision, uuid) to anon, authenticated;
-- <<< END MIGRATION: 20261228000013_estimate_price_categories.sql

-- >>> BEGIN MIGRATION: 20261230000014_production_hardening.sql
-- Migration 0014 : Durcissement production (suppression confirmation démo, encaissement espèces vérifié)

-- 1. Retirer définitivement le raccourci de confirmation de paiement côté client
revoke all on function public.confirm_payment_demo(text) from public, authenticated, anon;
drop function if exists public.confirm_payment_demo(text);

-- 2. Confirmation explicite de l'encaissement espèces par le chauffeur assigné ou un admin
create or replace function public.confirm_cash_payment(p_booking_id uuid)
returns public.payment_intents
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_booking public.bookings%rowtype;
  v_intent public.payment_intents%rowtype;
  v_amount numeric(19,4);
  v_ref text;
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;

  select * into v_booking
  from public.bookings
  where id = p_booking_id
  for update;

  if not found then
    raise exception 'Course introuvable';
  end if;

  if v_booking.driver_id <> v_uid and not public.is_admin_of_org(v_booking.org_id) then
    raise exception 'Seul le chauffeur assigné ou un administrateur peut confirmer l''encaissement en espèces';
  end if;

  if v_booking.payment_method <> 'cash' then
    raise exception 'Cette course n''est pas réglée en espèces';
  end if;

  if v_booking.status not in ('in_progress', 'completed') then
    raise exception 'La course doit être en cours ou terminée pour confirmer l''encaissement';
  end if;

  if v_booking.payment_status = 'paid' then
    select * into v_intent
    from public.payment_intents
    where booking_id = p_booking_id and status = 'captured'
    order by captured_at desc nulls last, created_at desc
    limit 1;
    if found then
      return v_intent;
    end if;
    raise exception 'Cette course est déjà marquée comme payée';
  end if;

  v_amount := coalesce(v_booking.final_price, v_booking.estimated_price);

  select * into v_intent
  from public.payment_intents
  where booking_id = p_booking_id and provider = 'cash' and status = 'pending'
  order by created_at desc
  limit 1;

  if not found then
    v_ref := 'CASH-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 14));
    insert into public.payment_intents (booking_id, org_id, amount, currency, provider, provider_reference, status)
    values (v_booking.id, v_booking.org_id, v_amount, v_booking.currency, 'cash', v_ref, 'pending')
    returning * into v_intent;
  else
    update public.payment_intents
    set amount = v_amount,
        updated_at = now()
    where id = v_intent.id
    returning * into v_intent;
  end if;

  return public._capture_payment_intent(v_intent.id);
end;
$$;

revoke all on function public.confirm_cash_payment(uuid) from public;
grant execute on function public.confirm_cash_payment(uuid) to authenticated;
-- <<< END MIGRATION: 20261230000014_production_hardening.sql

-- >>> BEGIN MIGRATION: 20261230000015_roles_vehicles_custom_fields.sql
-- Migration 0015 : Séparation stricte des rôles, types de véhicules extensibles (Bajaja, Taxi, Moto) et champs personnalisés Super Admin

RESET ROLE;

-- =============================================================================
-- 1. TYPES DE VÉHICULES EXTENSIBLES (Bajaja, Taxi, Moto + ajout libre par SUPER_ADMIN)
-- =============================================================================

alter table public.vehicle_categories
  drop constraint if exists vehicle_categories_code_check;

alter table public.vehicle_categories
  add column if not exists description text not null default '',
  add column if not exists icon_key text not null default 'car';

alter table public.vehicle_categories
  drop constraint if exists vehicle_categories_code_format_check;

alter table public.vehicle_categories
  add constraint vehicle_categories_code_format_check
  check (code ~ '^[A-Z0-9_]{2,32}$');

alter table public.vehicle_categories
  drop constraint if exists vehicle_categories_icon_key_check;

alter table public.vehicle_categories
  add constraint vehicle_categories_icon_key_check
  check (icon_key in ('bajaja', 'taxi', 'moto', 'car', 'van', 'suv', 'boat', 'bike'));

-- Désactiver les anciennes catégories génériques si présentes (sans supprimer pour préserver l'historique)
update public.vehicle_categories
set is_active = false, updated_at = now()
where code in ('STANDARD', 'COMFORT', 'VAN');

-- Insérer / activer les 3 types de véhicules principaux de Nosy Be
insert into public.vehicle_categories (code, label, description, icon_key, base_capacity, sort_order, is_active)
values
  ('BAJAJA', 'Bajaja', 'Tuk-tuk local agile, idéal pour les trajets en ville et plages', 'bajaja', 3, 1, true),
  ('TAXI', 'Taxi', 'Voiture climatisée confortable pour ville, port et aéroport', 'taxi', 4, 2, true),
  ('MOTO', 'Moto', 'Rapide et économique pour une personne sans gros bagages', 'moto', 1, 3, true)
on conflict (code) do update
  set label = excluded.label,
      description = excluded.description,
      icon_key = excluded.icon_key,
      base_capacity = excluded.base_capacity,
      sort_order = excluded.sort_order,
      is_active = true,
      updated_at = now();

-- Règles tarifaires actives en Ariary (MGA) pour Bajaja, Taxi, Moto
insert into public.pricing_rules (org_id, category_id, base_fare, per_km_rate, minimum_fare, currency)
select
  public.get_main_org_id(),
  vc.id,
  v.base_fare,
  v.per_km_rate,
  v.minimum_fare,
  'MGA'
from (values
  ('BAJAJA', 2000::numeric, 1000::numeric, 3000::numeric),
  ('TAXI',   4000::numeric, 1800::numeric, 6000::numeric),
  ('MOTO',   1500::numeric,  800::numeric, 2500::numeric)
) as v(code, base_fare, per_km_rate, minimum_fare)
join public.vehicle_categories vc on vc.code = v.code
where public.get_main_org_id() is not null
  and not exists (
    select 1 from public.pricing_rules pr
    where pr.org_id = public.get_main_org_id()
      and pr.category_id = vc.id
      and pr.valid_to is null
  );

-- =============================================================================
-- 2. CHAMPS PERSONNALISÉS CONFIGURABLES PAR LE SUPER_ADMIN
-- =============================================================================

alter table public.profiles
  add column if not exists custom_data jsonb not null default '{}'::jsonb;

alter table public.drivers
  add column if not exists custom_data jsonb not null default '{}'::jsonb;

alter table public.bookings
  add column if not exists custom_data jsonb not null default '{}'::jsonb;

create table if not exists public.custom_field_definitions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  target_role text not null check (target_role in ('CLIENT', 'DRIVER')),
  context text not null default 'profile' check (context in ('profile', 'booking')),
  field_key text not null check (field_key ~ '^[a-z][a-z0-9_]{1,40}$'),
  label text not null,
  placeholder text not null default '',
  field_type text not null default 'text' check (field_type in ('text', 'textarea', 'number', 'tel', 'select', 'checkbox', 'date')),
  options jsonb not null default '[]'::jsonb,
  is_required boolean not null default false,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (org_id, target_role, context, field_key),
  check (not (target_role = 'DRIVER' and context = 'booking'))
);

create index if not exists idx_custom_fields_lookup
  on public.custom_field_definitions(org_id, target_role, context, is_active, sort_order);

drop trigger if exists trg_custom_fields_updated_at on public.custom_field_definitions;
create trigger trg_custom_fields_updated_at
  before update on public.custom_field_definitions
  for each row execute function public.update_updated_at_column();

alter table public.custom_field_definitions enable row level security;

drop policy if exists custom_fields_select on public.custom_field_definitions;
create policy custom_fields_select on public.custom_field_definitions
  for select to authenticated
  using (is_active = true or public.is_super_admin());

drop policy if exists custom_fields_manage on public.custom_field_definitions;
create policy custom_fields_manage on public.custom_field_definitions
  for all to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

grant select on public.custom_field_definitions to authenticated;
grant insert, update, delete on public.custom_field_definitions to authenticated;

-- Exemples utiles désactivables / modifiables par le Super Admin
-- (Laissez vide en production si non souhaité — ici on n'ajoute pas de données superflues.)

-- =============================================================================
-- 3. SÉPARATION STRICTE DES RÔLES (Client ≠ Chauffeur ≠ Admin)
-- =============================================================================

-- Empêcher un CLIENT de devenir chauffeur par lui-même
do $$
begin
  if to_regprocedure('public.become_driver(text, text, uuid)') is not null then
    revoke all on function public.become_driver(text, text, uuid) from public, authenticated, anon;
  end if;
end $$;
drop function if exists public.become_driver(text, text, uuid);

-- Helper interne : rôle principal actif d'un utilisateur
create or replace function public.get_user_primary_role(p_user_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select r.code
    from public.organization_members om
    join public.roles r on r.id = om.role_id
    where om.user_id = p_user_id and om.status = 'active'
    order by r.rank desc
    limit 1
  ), 'CLIENT');
$$;

revoke all on function public.get_user_primary_role(uuid) from public;
grant execute on function public.get_user_primary_role(uuid) to authenticated;

-- Mettre à jour create_booking_request :
--   - Interdire strictement aux comptes CHAUFFEUR de réserver un véhicule
--   - Accepter et valider p_custom_data (champs dynamiques booking CLIENT)
drop function if exists public.create_booking_request(double precision, double precision, double precision, double precision, uuid, text, text, text, text, timestamptz, text);
drop function if exists public.create_booking_request(double precision, double precision, double precision, double precision, uuid, text, text, text, text, timestamptz, text, jsonb);

create or replace function public.create_booking_request(
  p_pickup_lat double precision,
  p_pickup_lng double precision,
  p_dropoff_lat double precision,
  p_dropoff_lng double precision,
  p_category_id uuid default null,
  p_payment_method text default 'cash',
  p_pickup_address text default null,
  p_dropoff_address text default null,
  p_service_type text default 'immediate',
  p_scheduled_at timestamptz default null,
  p_notes text default null,
  p_custom_data jsonb default '{}'::jsonb
)
returns public.bookings
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles%rowtype;
  v_role text;
  v_org_id uuid := public.get_main_org_id();
  v_category_id uuid := p_category_id;
  v_est record;
  v_booking public.bookings%rowtype;
  v_ref text;
  v_missing_label text;
  v_safe_custom jsonb := coalesce(p_custom_data, '{}'::jsonb);
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;

  select * into v_profile from public.profiles where id = v_uid;
  if not found or v_profile.status <> 'active' then
    raise exception 'Compte désactivé';
  end if;

  v_role := public.get_user_primary_role(v_uid);
  if v_role = 'DRIVER' then
    raise exception 'Un compte chauffeur ne peut pas réserver un véhicule';
  end if;

  if jsonb_typeof(v_safe_custom) <> 'object' then
    v_safe_custom := '{}'::jsonb;
  end if;

  -- Vérification serveur des champs personnalisés obligatoires pour la réservation client
  select cf.label into v_missing_label
  from public.custom_field_definitions cf
  where cf.org_id = v_org_id
    and cf.target_role = 'CLIENT'
    and cf.context = 'booking'
    and cf.is_active = true
    and cf.is_required = true
    and (
      not (v_safe_custom ? cf.field_key)
      or v_safe_custom->cf.field_key is null
      or jsonb_typeof(v_safe_custom->cf.field_key) = 'null'
      or (jsonb_typeof(v_safe_custom->cf.field_key) = 'string' and trim(v_safe_custom->>cf.field_key) = '')
      or (jsonb_typeof(v_safe_custom->cf.field_key) = 'boolean' and (v_safe_custom->>cf.field_key)::boolean = false)
    )
  order by cf.sort_order asc
  limit 1;

  if v_missing_label is not null then
    raise exception 'Le champ obligatoire « % » doit être rempli', v_missing_label;
  end if;

  if p_payment_method not in ('mvola', 'orange_money', 'airtel_money', 'card', 'cash') then
    raise exception 'Méthode de paiement invalide';
  end if;

  if p_service_type not in ('immediate', 'scheduled') then
    raise exception 'Type de service invalide';
  end if;

  if p_service_type = 'scheduled' and p_scheduled_at is null then
    raise exception 'Date de réservation programmée requise';
  end if;

  if v_category_id is null then
    select id into v_category_id
    from public.vehicle_categories
    where is_active = true
    order by sort_order asc, label asc
    limit 1;
  end if;

  select * into v_est
  from public.estimate_price(p_pickup_lat, p_pickup_lng, p_dropoff_lat, p_dropoff_lng, v_category_id)
  limit 1;

  if not found then
    raise exception 'Type de véhicule introuvable ou inactif';
  end if;

  insert into public.bookings (
    org_id, customer_id, category_id, service_type, status,
    pickup_lat, pickup_lng, pickup_address,
    dropoff_lat, dropoff_lng, dropoff_address,
    distance_km, estimated_price, final_price, currency,
    payment_method, payment_status, scheduled_at, notes, custom_data
  )
  values (
    v_org_id, v_uid, v_est.category_id, p_service_type, 'requested',
    p_pickup_lat, p_pickup_lng, p_pickup_address,
    p_dropoff_lat, p_dropoff_lng, p_dropoff_address,
    v_est.distance_km, v_est.estimated_price, null, v_est.currency,
    p_payment_method, 'pending', p_scheduled_at, p_notes, v_safe_custom
  )
  returning * into v_booking;

  v_ref := 'NR-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16));
  insert into public.payment_intents (booking_id, org_id, amount, currency, provider, provider_reference, status)
  values (v_booking.id, v_org_id, v_booking.estimated_price, v_booking.currency, p_payment_method, v_ref, 'pending');

  return v_booking;
end;
$$;

revoke all on function public.create_booking_request(double precision, double precision, double precision, double precision, uuid, text, text, text, text, timestamptz, text, jsonb) from public;
grant execute on function public.create_booking_request(double precision, double precision, double precision, double precision, uuid, text, text, text, text, timestamptz, text, jsonb) to authenticated;

-- Inclure custom_data dans get_booking_details
create or replace function public.get_booking_details(p_booking_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_b public.bookings%rowtype;
  v_result jsonb;
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;

  select * into v_b from public.bookings where id = p_booking_id;
  if not found or not (
    v_b.customer_id = v_uid
    or v_b.driver_id = v_uid
    or public.is_admin_of_org(v_b.org_id)
  ) then
    raise exception 'Course introuvable';
  end if;

  select jsonb_build_object(
    'id', v_b.id,
    'org_id', v_b.org_id,
    'customer_id', v_b.customer_id,
    'driver_id', v_b.driver_id,
    'vehicle_id', v_b.vehicle_id,
    'category_id', v_b.category_id,
    'category_label', (select label from public.vehicle_categories where id = v_b.category_id),
    'service_type', v_b.service_type,
    'status', v_b.status,
    'pickup_lat', v_b.pickup_lat,
    'pickup_lng', v_b.pickup_lng,
    'pickup_address', v_b.pickup_address,
    'dropoff_lat', v_b.dropoff_lat,
    'dropoff_lng', v_b.dropoff_lng,
    'dropoff_address', v_b.dropoff_address,
    'distance_km', v_b.distance_km,
    'estimated_price', v_b.estimated_price,
    'final_price', v_b.final_price,
    'currency', v_b.currency,
    'payment_method', v_b.payment_method,
    'payment_status', v_b.payment_status,
    'notes', v_b.notes,
    'custom_data', coalesce(v_b.custom_data, '{}'::jsonb),
    'scheduled_at', v_b.scheduled_at,
    'created_at', v_b.created_at,
    'completed_at', v_b.completed_at,
    'cancelled_at', v_b.cancelled_at,
    'customer_name', (select trim(concat(first_name, ' ', last_name)) from public.profiles where id = v_b.customer_id),
    'customer_phone', (select phone from public.profiles where id = v_b.customer_id),
    'driver_name', (select trim(concat(first_name, ' ', last_name)) from public.profiles where id = v_b.driver_id),
    'driver_phone', (select phone from public.profiles where id = v_b.driver_id),
    'driver_rating', (select rating from public.drivers where id = v_b.driver_id),
    'vehicle_label', (select trim(concat(brand, ' ', model)) from public.vehicles where id = v_b.vehicle_id),
    'vehicle_plate', (select plate_number from public.vehicles where id = v_b.vehicle_id),
    'status_history', coalesce((
      select jsonb_agg(jsonb_build_object(
        'old_status', h.old_status,
        'new_status', h.new_status,
        'created_at', h.created_at
      ) order by h.created_at asc)
      from public.booking_status_history h
      where h.booking_id = v_b.id
    ), '[]'::jsonb),
    'payment_intent', (
      select jsonb_build_object(
        'id', pi.id,
        'provider', pi.provider,
        'provider_reference', pi.provider_reference,
        'amount', pi.amount,
        'status', pi.status,
        'captured_at', pi.captured_at
      )
      from public.payment_intents pi
      where pi.booking_id = v_b.id
      order by pi.created_at desc
      limit 1
    ),
    'transactions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id,
        'type', t.type,
        'amount', t.amount,
        'commission_amount', t.commission_amount,
        'net_amount', t.net_amount,
        'currency', t.currency,
        'created_at', t.created_at
      ) order by t.created_at desc)
      from public.transactions t
      where t.booking_id = v_b.id
    ), '[]'::jsonb),
    'rating', (
      select jsonb_build_object('rating', br.rating, 'comment', br.comment)
      from public.booking_ratings br
      where br.booking_id = v_b.id
      limit 1
    )
  ) into v_result;

  return v_result;
end;
$$;

-- Inclure custom_data dans get_available_bookings (visible par le chauffeur avant d'accepter)
create or replace function public.get_available_bookings()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_driver public.drivers%rowtype;
  v_result jsonb;
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;

  select * into v_driver from public.drivers where id = v_uid;
  if not found then
    raise exception 'Profil chauffeur introuvable';
  end if;

  select coalesce(jsonb_agg(row_to_json(q) order by q.created_at desc), '[]'::jsonb)
  into v_result
  from (
    select
      b.id,
      trim(concat(p.first_name, ' ', p.last_name)) as customer_name,
      b.category_id,
      vc.label as category_label,
      b.status,
      b.service_type,
      b.pickup_address,
      b.pickup_lat,
      b.pickup_lng,
      b.dropoff_address,
      b.dropoff_lat,
      b.dropoff_lng,
      b.distance_km,
      b.estimated_price,
      b.currency,
      b.payment_method,
      b.notes,
      coalesce(b.custom_data, '{}'::jsonb) as custom_data,
      b.scheduled_at,
      b.created_at,
      bo.status as my_offer_status
    from public.bookings b
    join public.profiles p on p.id = b.customer_id
    join public.vehicle_categories vc on vc.id = b.category_id
    left join public.booking_offers bo
      on bo.booking_id = b.id and bo.driver_id = v_uid
    where b.org_id = v_driver.org_id
      and b.driver_id is null
      and b.status in ('requested', 'offered')
      and b.customer_id <> v_uid
      and coalesce(bo.status, '') <> 'rejected'
    order by b.created_at desc
    limit 50
  ) q;

  return v_result;
end;
$$;

-- Inclure custom_data dans get_driver_profile
create or replace function public.get_driver_profile()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_result jsonb;
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;

  select jsonb_build_object(
    'id', d.id,
    'first_name', p.first_name,
    'last_name', p.last_name,
    'email', p.email,
    'phone', p.phone,
    'avatar_url', p.avatar_url,
    'org_id', d.org_id,
    'license_number', d.license_number,
    'national_id_number', d.national_id_number,
    'rating', d.rating,
    'rating_count', d.rating_count,
    'status', d.status,
    'is_verified', d.is_verified,
    'custom_data', coalesce(d.custom_data, '{}'::jsonb),
    'category_id', v.category_id,
    'category_label', vc.label,
    'category_icon', vc.icon_key,
    'vehicle', case when v.id is null then null else jsonb_build_object(
      'id', v.id,
      'brand', v.brand,
      'model', v.model,
      'color', v.color,
      'plate_number', v.plate_number
    ) end
  ) into v_result
  from public.drivers d
  join public.profiles p on p.id = d.id
  left join public.driver_vehicle_assignments dva on dva.driver_id = d.id and dva.is_active = true
  left join public.vehicles v on v.id = dva.vehicle_id
  left join public.vehicle_categories vc on vc.id = v.category_id
  where d.id = v_uid;

  return v_result;
end;
$$;

-- Permettre au chauffeur de sauvegarder uniquement ses champs personnalisés (pas changer son type de véhicule librement)
create or replace function public.save_my_driver_custom_data(p_custom_data jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_org_id uuid := public.get_main_org_id();
  v_missing_label text;
  v_safe jsonb := coalesce(p_custom_data, '{}'::jsonb);
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;
  if not exists (select 1 from public.drivers where id = v_uid) then
    raise exception 'Profil chauffeur introuvable';
  end if;
  if jsonb_typeof(v_safe) <> 'object' then
    raise exception 'Données invalides';
  end if;

  select cf.label into v_missing_label
  from public.custom_field_definitions cf
  where cf.org_id = v_org_id
    and cf.target_role = 'DRIVER'
    and cf.context = 'profile'
    and cf.is_active = true
    and cf.is_required = true
    and (
      not (v_safe ? cf.field_key)
      or v_safe->cf.field_key is null
      or jsonb_typeof(v_safe->cf.field_key) = 'null'
      or (jsonb_typeof(v_safe->cf.field_key) = 'string' and trim(v_safe->>cf.field_key) = '')
      or (jsonb_typeof(v_safe->cf.field_key) = 'boolean' and (v_safe->>cf.field_key)::boolean = false)
    )
  order by cf.sort_order asc
  limit 1;

  if v_missing_label is not null then
    raise exception 'Le champ obligatoire « % » doit être rempli', v_missing_label;
  end if;

  update public.drivers
  set custom_data = v_safe,
      updated_at = now()
  where id = v_uid;

  return public.get_driver_profile();
end;
$$;

revoke all on function public.save_my_driver_custom_data(jsonb) from public;
grant execute on function public.save_my_driver_custom_data(jsonb) to authenticated;

-- Restreindre update_driver_profile : un chauffeur met à jour son permis/plaque mais seul un admin change la catégorie
create or replace function public.update_driver_profile(
  p_license_number text default null,
  p_plate_number text default null,
  p_category_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_vehicle_id uuid;
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;
  if not exists (select 1 from public.drivers where id = v_uid) then
    raise exception 'Profil chauffeur introuvable';
  end if;

  if p_license_number is not null and trim(p_license_number) <> '' then
    update public.drivers set license_number = trim(p_license_number), updated_at = now()
    where id = v_uid;
  end if;

  select vehicle_id into v_vehicle_id
  from public.driver_vehicle_assignments
  where driver_id = v_uid and is_active = true
  limit 1;

  if v_vehicle_id is not null then
    update public.vehicles
    set plate_number = coalesce(nullif(upper(trim(p_plate_number)), ''), plate_number),
        category_id = case when public.is_any_admin() and p_category_id is not null then p_category_id else category_id end,
        updated_at = now()
    where id = v_vehicle_id;
  end if;

  return public.get_driver_profile();
end;
$$;

-- =============================================================================
-- 4. RPC SUPER_ADMIN : GESTION DES TYPES DE VÉHICULES & FLOTTE
-- =============================================================================

create or replace function public.admin_get_vehicle_categories()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_org_id uuid := public.get_main_org_id();
  v_result jsonb;
begin
  if not public.is_any_admin() then
    raise exception 'Non autorisé';
  end if;

  select coalesce(jsonb_agg(row_to_json(q) order by q.sort_order asc, q.label asc), '[]'::jsonb)
  into v_result
  from (
    select
      vc.id,
      vc.code,
      vc.label,
      vc.description,
      vc.icon_key,
      vc.base_capacity,
      vc.sort_order,
      vc.is_active,
      coalesce(pr.base_fare, 0) as base_fare,
      coalesce(pr.per_km_rate, 0) as per_km_rate,
      coalesce(pr.minimum_fare, 0) as minimum_fare,
      coalesce(pr.currency, 'MGA') as currency,
      (select count(*) from public.vehicles v where v.category_id = vc.id) as vehicles_count,
      (select count(*) from public.bookings b where b.category_id = vc.id) as bookings_count
    from public.vehicle_categories vc
    left join lateral (
      select pr2.base_fare, pr2.per_km_rate, pr2.minimum_fare, pr2.currency
      from public.pricing_rules pr2
      where pr2.org_id = v_org_id
        and pr2.category_id = vc.id
        and pr2.valid_to is null
      order by pr2.valid_from desc
      limit 1
    ) pr on true
  ) q;

  return v_result;
end;
$$;

create or replace function public.admin_upsert_vehicle_category(
  p_id uuid default null,
  p_code text default null,
  p_label text default null,
  p_description text default '',
  p_icon_key text default 'car',
  p_base_capacity integer default 4,
  p_sort_order integer default 10,
  p_is_active boolean default true,
  p_base_fare numeric default 3000,
  p_per_km_rate numeric default 1500,
  p_minimum_fare numeric default 5000
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_id uuid := public.get_main_org_id();
  v_code text;
  v_cat public.vehicle_categories%rowtype;
begin
  if not public.is_super_admin() then
    raise exception 'Seul le Super Administrateur peut gérer les types de véhicules';
  end if;

  if p_label is null or trim(p_label) = '' then
    raise exception 'Le nom du type de véhicule est obligatoire';
  end if;
  if p_base_capacity is null or p_base_capacity < 1 or p_base_capacity > 60 then
    raise exception 'La capacité doit être comprise entre 1 et 60 places';
  end if;
  if p_icon_key not in ('bajaja', 'taxi', 'moto', 'car', 'van', 'suv', 'boat', 'bike') then
    raise exception 'Icône invalide';
  end if;
  if coalesce(p_base_fare, -1) < 0 or coalesce(p_per_km_rate, -1) < 0 or coalesce(p_minimum_fare, -1) < 0 then
    raise exception 'Les tarifs ne peuvent pas être négatifs';
  end if;

  v_code := upper(regexp_replace(trim(coalesce(nullif(p_code, ''), p_label)), '[^A-Za-z0-9]+', '_', 'g'));
  v_code := trim(both '_' from v_code);
  if v_code !~ '^[A-Z0-9_]{2,32}$' then
    raise exception 'Code de type invalide (2 à 32 lettres, chiffres ou _)';
  end if;

  if p_id is null then
    insert into public.vehicle_categories (code, label, description, icon_key, base_capacity, sort_order, is_active)
    values (
      v_code,
      trim(p_label),
      trim(coalesce(p_description, '')),
      p_icon_key,
      p_base_capacity,
      coalesce(p_sort_order, 10),
      coalesce(p_is_active, true)
    )
    returning * into v_cat;
  else
    update public.vehicle_categories
    set code = v_code,
        label = trim(p_label),
        description = trim(coalesce(p_description, '')),
        icon_key = p_icon_key,
        base_capacity = p_base_capacity,
        sort_order = coalesce(p_sort_order, sort_order),
        is_active = coalesce(p_is_active, is_active),
        updated_at = now()
    where id = p_id
    returning * into v_cat;

    if not found then
      raise exception 'Type de véhicule introuvable';
    end if;
  end if;

  -- Clôturer l'ancienne règle tarifaire active et insérer la nouvelle
  update public.pricing_rules
  set valid_to = now()
  where org_id = v_org_id
    and category_id = v_cat.id
    and valid_to is null;

  insert into public.pricing_rules (org_id, category_id, base_fare, per_km_rate, minimum_fare, currency)
  values (v_org_id, v_cat.id, p_base_fare, p_per_km_rate, p_minimum_fare, 'MGA');

  return to_jsonb(v_cat);
end;
$$;

create or replace function public.admin_delete_vehicle_category(p_category_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_used boolean;
begin
  if not public.is_super_admin() then
    raise exception 'Seul le Super Administrateur peut supprimer un type de véhicule';
  end if;

  v_used := exists (select 1 from public.vehicles where category_id = p_category_id)
         or exists (select 1 from public.bookings where category_id = p_category_id);

  if v_used then
    update public.vehicle_categories set is_active = false, updated_at = now()
    where id = p_category_id;
    return jsonb_build_object('mode', 'deactivated');
  end if;

  delete from public.pricing_rules where category_id = p_category_id;
  delete from public.vehicle_categories where id = p_category_id;
  return jsonb_build_object('mode', 'deleted');
end;
$$;

create or replace function public.admin_get_vehicles()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  if not public.is_any_admin() then
    raise exception 'Non autorisé';
  end if;

  select coalesce(jsonb_agg(row_to_json(q) order by q.created_at desc), '[]'::jsonb)
  into v_result
  from (
    select
      v.id,
      v.org_id,
      v.category_id,
      vc.label as category_label,
      vc.icon_key as category_icon,
      v.plate_number,
      v.brand,
      v.model,
      v.color,
      v.status,
      dva.driver_id,
      trim(concat(p.first_name, ' ', p.last_name)) as driver_name,
      v.created_at
    from public.vehicles v
    join public.vehicle_categories vc on vc.id = v.category_id
    left join public.driver_vehicle_assignments dva on dva.vehicle_id = v.id and dva.is_active = true
    left join public.profiles p on p.id = dva.driver_id
  ) q;

  return v_result;
end;
$$;

create or replace function public.admin_upsert_vehicle(
  p_id uuid default null,
  p_category_id uuid default null,
  p_plate_number text default null,
  p_brand text default '',
  p_model text default '',
  p_color text default '',
  p_status text default 'active'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_id uuid := public.get_main_org_id();
  v_veh public.vehicles%rowtype;
begin
  if not public.is_any_admin() then
    raise exception 'Non autorisé';
  end if;
  if p_category_id is null then
    raise exception 'Type de véhicule requis';
  end if;
  if p_plate_number is null or trim(p_plate_number) = '' then
    raise exception 'Plaque d''immatriculation requise';
  end if;
  if p_status not in ('active', 'maintenance', 'inactive') then
    raise exception 'Statut véhicule invalide';
  end if;

  if p_id is null then
    insert into public.vehicles (org_id, category_id, plate_number, brand, model, color, status)
    values (
      v_org_id,
      p_category_id,
      upper(trim(p_plate_number)),
      trim(coalesce(p_brand, '')),
      trim(coalesce(p_model, '')),
      trim(coalesce(p_color, '')),
      p_status
    )
    returning * into v_veh;
  else
    update public.vehicles
    set category_id = p_category_id,
        plate_number = upper(trim(p_plate_number)),
        brand = trim(coalesce(p_brand, '')),
        model = trim(coalesce(p_model, '')),
        color = trim(coalesce(p_color, '')),
        status = p_status,
        updated_at = now()
    where id = p_id
    returning * into v_veh;
  end if;

  return to_jsonb(v_veh);
end;
$$;

create or replace function public.admin_assign_vehicle(
  p_driver_id uuid,
  p_vehicle_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_any_admin() then
    raise exception 'Non autorisé';
  end if;

  update public.driver_vehicle_assignments
  set is_active = false, ended_at = now()
  where driver_id = p_driver_id and is_active = true;

  if p_vehicle_id is not null then
    update public.driver_vehicle_assignments
    set is_active = false, ended_at = now()
    where vehicle_id = p_vehicle_id and is_active = true;

    insert into public.driver_vehicle_assignments (driver_id, vehicle_id, is_active)
    values (p_driver_id, p_vehicle_id, true);
  end if;
end;
$$;

-- Promotion / création de fiche chauffeur par Admin ou Super Admin
create or replace function public.admin_promote_driver(
  p_user_id uuid,
  p_license_number text,
  p_vehicle_id uuid default null,
  p_plate_number text default null,
  p_category_id uuid default null,
  p_is_verified boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_id uuid := public.get_main_org_id();
  v_driver_role_id uuid;
  v_client_role_id uuid;
  v_driver public.drivers%rowtype;
  v_veh_id uuid := p_vehicle_id;
begin
  if not public.is_any_admin() then
    raise exception 'Non autorisé';
  end if;
  if p_license_number is null or trim(p_license_number) = '' then
    raise exception 'Numéro de permis obligatoire';
  end if;

  select id into v_driver_role_id from public.roles where code = 'DRIVER';
  select id into v_client_role_id from public.roles where code = 'CLIENT';

  -- Retirer le rôle CLIENT pour garantir la séparation stricte
  if v_client_role_id is not null then
    delete from public.organization_members
    where org_id = v_org_id and user_id = p_user_id and role_id = v_client_role_id;
  end if;

  insert into public.organization_members (org_id, user_id, role_id, status)
  values (v_org_id, p_user_id, v_driver_role_id, 'active')
  on conflict (org_id, user_id, role_id) do update set status = 'active', updated_at = now();

  insert into public.drivers (id, org_id, license_number, status, is_verified)
  values (p_user_id, v_org_id, trim(p_license_number), 'offline', coalesce(p_is_verified, true))
  on conflict (id) do update
    set license_number = trim(p_license_number),
        is_verified = coalesce(p_is_verified, public.drivers.is_verified),
        updated_at = now()
  returning * into v_driver;

  if v_veh_id is null and p_plate_number is not null and trim(p_plate_number) <> '' and p_category_id is not null then
    insert into public.vehicles (org_id, category_id, plate_number, status)
    values (v_org_id, p_category_id, upper(trim(p_plate_number)), 'active')
    on conflict (org_id, plate_number) do update set category_id = p_category_id, status = 'active', updated_at = now()
    returning id into v_veh_id;
  end if;

  if v_veh_id is not null then
    perform public.admin_assign_vehicle(p_user_id, v_veh_id);
  end if;

  return to_jsonb(v_driver);
end;
$$;

-- Changement de rôle strict par Super Admin
create or replace function public.admin_set_user_role(
  p_user_id uuid,
  p_role_code text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_id uuid := public.get_main_org_id();
  v_role_id uuid;
begin
  if not public.is_super_admin() then
    raise exception 'Seul le Super Administrateur peut modifier les rôles';
  end if;
  if p_role_code not in ('CLIENT', 'DRIVER', 'ADMIN', 'SUPER_ADMIN') then
    raise exception 'Rôle invalide';
  end if;
  if p_user_id = auth.uid() and p_role_code <> 'SUPER_ADMIN' then
    raise exception 'Impossible de rétrograder votre propre compte Super Admin';
  end if;

  select id into v_role_id from public.roles where code = p_role_code;
  if v_role_id is null then
    raise exception 'Rôle introuvable';
  end if;

  delete from public.organization_members
  where org_id = v_org_id and user_id = p_user_id;

  insert into public.organization_members (org_id, user_id, role_id, status)
  values (v_org_id, p_user_id, v_role_id, 'active');

  if p_role_code = 'DRIVER' then
    insert into public.drivers (id, org_id, license_number, status, is_verified)
    values (p_user_id, v_org_id, 'À compléter', 'offline', false)
    on conflict (id) do nothing;
  end if;
end;
$$;

-- Mettre à jour admin_get_users, admin_get_drivers et admin_get_bookings pour inclure custom_data
create or replace function public.admin_get_users()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  if not public.is_any_admin() then
    raise exception 'Non autorisé';
  end if;

  select coalesce(jsonb_agg(row_to_json(q) order by q.created_at desc), '[]'::jsonb)
  into v_result
  from (
    select
      p.id,
      p.email,
      p.first_name,
      p.last_name,
      p.phone,
      p.avatar_url,
      p.status,
      coalesce(p.custom_data, '{}'::jsonb) as custom_data,
      public.get_user_primary_role(p.id) as role,
      exists(select 1 from public.drivers d where d.id = p.id) as is_driver,
      (select count(*) from public.bookings b where b.customer_id = p.id) as rides_count,
      p.created_at
    from public.profiles p
  ) q;

  return v_result;
end;
$$;

create or replace function public.admin_get_drivers()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  if not public.is_any_admin() then
    raise exception 'Non autorisé';
  end if;

  select coalesce(jsonb_agg(row_to_json(q) order by q.created_at desc), '[]'::jsonb)
  into v_result
  from (
    select
      d.id,
      p.first_name,
      p.last_name,
      p.email,
      p.phone,
      p.avatar_url,
      d.org_id,
      d.license_number,
      d.national_id_number,
      d.rating,
      d.rating_count,
      d.status,
      d.is_verified,
      coalesce(d.custom_data, '{}'::jsonb) as custom_data,
      p.status as profile_status,
      v.id as vehicle_id,
      v.category_id,
      vc.label as category_label,
      vc.icon_key as category_icon,
      trim(concat(v.brand, ' ', v.model)) as vehicle_label,
      v.plate_number as vehicle_plate,
      (select count(*) from public.bookings b where b.driver_id = d.id and b.status = 'completed') as completed_rides,
      coalesce((select sum(t.amount) from public.transactions t join public.bookings b on b.id = t.booking_id where b.driver_id = d.id and t.type = 'payment'), 0) as gross_revenue,
      coalesce((select sum(t.net_amount) from public.transactions t join public.bookings b on b.id = t.booking_id where b.driver_id = d.id and t.type = 'payment'), 0) as net_earnings,
      d.created_at
    from public.drivers d
    join public.profiles p on p.id = d.id
    left join public.driver_vehicle_assignments dva on dva.driver_id = d.id and dva.is_active = true
    left join public.vehicles v on v.id = dva.vehicle_id
    left join public.vehicle_categories vc on vc.id = v.category_id
  ) q;

  return v_result;
end;
$$;

create or replace function public.admin_get_bookings()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  if not public.is_any_admin() then
    raise exception 'Non autorisé';
  end if;

  select coalesce(jsonb_agg(row_to_json(q) order by q.created_at desc), '[]'::jsonb)
  into v_result
  from (
    select
      b.id,
      b.customer_id,
      trim(concat(cp.first_name, ' ', cp.last_name)) as customer_name,
      b.driver_id,
      trim(concat(dp.first_name, ' ', dp.last_name)) as driver_name,
      vc.label as category_label,
      b.status,
      b.service_type,
      b.pickup_address,
      b.pickup_lat,
      b.pickup_lng,
      b.dropoff_address,
      b.dropoff_lat,
      b.dropoff_lng,
      b.distance_km,
      b.estimated_price,
      b.final_price,
      b.currency,
      b.payment_method,
      b.payment_status,
      v.plate_number as vehicle_plate,
      coalesce(b.custom_data, '{}'::jsonb) as custom_data,
      (select br.rating from public.booking_ratings br where br.booking_id = b.id limit 1) as rating,
      b.scheduled_at,
      b.created_at,
      b.completed_at,
      b.cancelled_at
    from public.bookings b
    join public.profiles cp on cp.id = b.customer_id
    left join public.profiles dp on dp.id = b.driver_id
    join public.vehicle_categories vc on vc.id = b.category_id
    left join public.vehicles v on v.id = b.vehicle_id
    order by b.created_at desc
    limit 200
  ) q;

  return v_result;
end;
$$;

-- =============================================================================
-- 5. RPC SUPER_ADMIN : GESTION DES CHAMPS PERSONNALISÉS
-- =============================================================================

create or replace function public.list_custom_fields(
  p_target_role text default null,
  p_context text default null
)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(row_to_json(q) order by q.sort_order asc, q.created_at asc), '[]'::jsonb)
  from (
    select
      id, target_role, context, field_key, label, placeholder,
      field_type, options, is_required, is_active, sort_order, created_at
    from public.custom_field_definitions
    where org_id = public.get_main_org_id()
      and is_active = true
      and (p_target_role is null or target_role = p_target_role)
      and (p_context is null or context = p_context)
  ) q;
$$;

create or replace function public.admin_get_custom_fields()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  if not public.is_super_admin() then
    raise exception 'Seul le Super Administrateur peut consulter la configuration des champs';
  end if;

  select coalesce(jsonb_agg(row_to_json(q) order by q.target_role asc, q.context asc, q.sort_order asc, q.created_at asc), '[]'::jsonb)
  into v_result
  from (
    select
      id, target_role, context, field_key, label, placeholder,
      field_type, options, is_required, is_active, sort_order, created_at
    from public.custom_field_definitions
    where org_id = public.get_main_org_id()
  ) q;

  return v_result;
end;
$$;

create or replace function public.admin_upsert_custom_field(
  p_id uuid default null,
  p_target_role text default 'CLIENT',
  p_context text default 'booking',
  p_field_key text default null,
  p_label text default null,
  p_placeholder text default '',
  p_field_type text default 'text',
  p_options jsonb default '[]'::jsonb,
  p_is_required boolean default false,
  p_is_active boolean default true,
  p_sort_order integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_id uuid := public.get_main_org_id();
  v_key text;
  v_row public.custom_field_definitions%rowtype;
begin
  if not public.is_super_admin() then
    raise exception 'Seul le Super Administrateur peut configurer les champs personnalisés';
  end if;
  if p_target_role not in ('CLIENT', 'DRIVER') then
    raise exception 'Cible invalide (CLIENT ou DRIVER)';
  end if;
  if p_context not in ('profile', 'booking') then
    raise exception 'Contexte invalide (profile ou booking)';
  end if;
  if p_target_role = 'DRIVER' and p_context = 'booking' then
    raise exception 'Les chauffeurs ne peuvent avoir que des champs de profil';
  end if;
  if p_label is null or trim(p_label) = '' then
    raise exception 'Le libellé du champ est obligatoire';
  end if;
  if p_field_type not in ('text', 'textarea', 'number', 'tel', 'select', 'checkbox', 'date') then
    raise exception 'Type de champ invalide';
  end if;

  v_key := lower(regexp_replace(trim(coalesce(nullif(p_field_key, ''), p_label)), '[^a-zA-Z0-9]+', '_', 'g'));
  v_key := trim(both '_' from v_key);
  if v_key ~ '^[0-9]' then
    v_key := 'champ_' || v_key;
  end if;
  if v_key !~ '^[a-z][a-z0-9_]{1,40}$' then
    raise exception 'Identifiant de champ invalide';
  end if;

  if p_id is null then
    insert into public.custom_field_definitions (
      org_id, target_role, context, field_key, label, placeholder,
      field_type, options, is_required, is_active, sort_order
    )
    values (
      v_org_id, p_target_role, p_context, v_key, trim(p_label), trim(coalesce(p_placeholder, '')),
      p_field_type, case when jsonb_typeof(p_options) = 'array' then p_options else '[]'::jsonb end,
      coalesce(p_is_required, false), coalesce(p_is_active, true), coalesce(p_sort_order, 0)
    )
    returning * into v_row;
  else
    update public.custom_field_definitions
    set target_role = p_target_role,
        context = p_context,
        field_key = v_key,
        label = trim(p_label),
        placeholder = trim(coalesce(p_placeholder, '')),
        field_type = p_field_type,
        options = case when jsonb_typeof(p_options) = 'array' then p_options else '[]'::jsonb end,
        is_required = coalesce(p_is_required, false),
        is_active = coalesce(p_is_active, true),
        sort_order = coalesce(p_sort_order, 0),
        updated_at = now()
    where id = p_id and org_id = v_org_id
    returning * into v_row;

    if not found then
      raise exception 'Champ personnalisé introuvable';
    end if;
  end if;

  return to_jsonb(v_row);
end;
$$;

create or replace function public.admin_delete_custom_field(p_field_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_super_admin() then
    raise exception 'Seul le Super Administrateur peut supprimer un champ';
  end if;
  delete from public.custom_field_definitions where id = p_field_id;
end;
$$;

-- Droits d'exécution minimaux
revoke all on function public.admin_get_vehicle_categories() from public;
revoke all on function public.admin_upsert_vehicle_category(uuid, text, text, text, text, integer, integer, boolean, numeric, numeric, numeric) from public;
revoke all on function public.admin_delete_vehicle_category(uuid) from public;
revoke all on function public.admin_get_vehicles() from public;
revoke all on function public.admin_upsert_vehicle(uuid, uuid, text, text, text, text, text) from public;
revoke all on function public.admin_assign_vehicle(uuid, uuid) from public;
revoke all on function public.admin_promote_driver(uuid, text, uuid, text, uuid, boolean) from public;
revoke all on function public.admin_set_user_role(uuid, text) from public;
revoke all on function public.list_custom_fields(text, text) from public;
revoke all on function public.admin_get_custom_fields() from public;
revoke all on function public.admin_upsert_custom_field(uuid, text, text, text, text, text, text, jsonb, boolean, boolean, integer) from public;
revoke all on function public.admin_delete_custom_field(uuid) from public;

grant execute on function public.admin_get_vehicle_categories() to authenticated;
grant execute on function public.admin_upsert_vehicle_category(uuid, text, text, text, text, integer, integer, boolean, numeric, numeric, numeric) to authenticated;
grant execute on function public.admin_delete_vehicle_category(uuid) to authenticated;
grant execute on function public.admin_get_vehicles() to authenticated;
grant execute on function public.admin_upsert_vehicle(uuid, uuid, text, text, text, text, text) to authenticated;
grant execute on function public.admin_assign_vehicle(uuid, uuid) to authenticated;
grant execute on function public.admin_promote_driver(uuid, text, uuid, text, uuid, boolean) to authenticated;
grant execute on function public.admin_set_user_role(uuid, text) to authenticated;
grant execute on function public.list_custom_fields(text, text) to authenticated;
grant execute on function public.admin_get_custom_fields() to authenticated;
grant execute on function public.admin_upsert_custom_field(uuid, text, text, text, text, text, text, jsonb, boolean, boolean, integer) to authenticated;
grant execute on function public.admin_delete_custom_field(uuid) to authenticated;
-- <<< END MIGRATION: 20261230000015_roles_vehicles_custom_fields.sql

-- >>> BEGIN MIGRATION: 20261230000016_signup_account_type.sql
-- Migration 0016 : Choix du type de compte à l'inscription (Client / Chauffeur uniquement)
-- Sécurité stricte : ADMIN et SUPER_ADMIN ne sont jamais exposés ni attribuables via l'inscription publique.

RESET ROLE;

-- 1. Liste publique des rôles autorisés lors de la création de compte (jamais ADMIN ni SUPER_ADMIN)
create or replace function public.list_signup_roles()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'code', r.code,
        'label', r.label
      )
      order by r.rank asc, r.label asc
    ),
    '[]'::jsonb
  )
  from public.roles r
  where upper(r.code) not in ('ADMIN', 'SUPER_ADMIN');
$$;

revoke all on function public.list_signup_roles() from public;
grant execute on function public.list_signup_roles() to anon, authenticated;

-- 2. Trigger d'inscription sécurisé : accepte uniquement CLIENT ou DRIVER (liste blanche stricte)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_id uuid := public.get_main_org_id();
  v_requested_role text;
  v_assigned_role text;
  v_role_id uuid;
  v_license text;
  v_desired_type text;
  v_desired_plate text;
  v_driver_custom jsonb := '{}'::jsonb;
begin
  -- Profil utilisateur
  insert into public.profiles (id, email, first_name, last_name, phone, status)
  values (
    new.id,
    coalesce(new.email, new.id::text || '@nosyride.local'),
    left(trim(coalesce(new.raw_user_meta_data->>'first_name', '')), 80),
    left(trim(coalesce(new.raw_user_meta_data->>'last_name', '')), 80),
    nullif(left(trim(coalesce(new.raw_user_meta_data->>'phone', '')), 32), ''),
    'active'
  )
  on conflict (id) do nothing;

  -- Liste blanche stricte : un utilisateur public ne peut jamais s'auto-attribuer ADMIN ou SUPER_ADMIN
  v_requested_role := upper(trim(coalesce(new.raw_user_meta_data->>'account_type', 'CLIENT')));
  if v_requested_role in ('CLIENT', 'DRIVER') then
    v_assigned_role := v_requested_role;
  else
    v_assigned_role := 'CLIENT';
  end if;

  if v_org_id is not null then
    select id into v_role_id
    from public.roles
    where code = v_assigned_role
    limit 1;

    if v_role_id is not null then
      insert into public.organization_members (org_id, user_id, role_id, status)
      values (v_org_id, new.id, v_role_id, 'active')
      on conflict (org_id, user_id, role_id) do nothing;
    end if;

    -- Si le compte créé est un chauffeur : créer la fiche chauffeur en attente de validation Admin
    if v_assigned_role = 'DRIVER' then
      v_license := coalesce(
        nullif(left(trim(coalesce(new.raw_user_meta_data->>'license_number', '')), 64), ''),
        'À compléter'
      );
      v_desired_type := nullif(left(trim(coalesce(new.raw_user_meta_data->>'desired_vehicle_type', '')), 64), '');
      v_desired_plate := nullif(upper(left(trim(coalesce(new.raw_user_meta_data->>'desired_plate_number', '')), 32)), '');

      if v_desired_type is not null then
        v_driver_custom := v_driver_custom || jsonb_build_object('vehicule_souhaite', v_desired_type);
      end if;
      if v_desired_plate is not null then
        v_driver_custom := v_driver_custom || jsonb_build_object('plaque_souhaitee', v_desired_plate);
      end if;

      insert into public.drivers (id, org_id, license_number, status, is_verified, custom_data)
      values (new.id, v_org_id, v_license, 'offline', false, v_driver_custom)
      on conflict (id) do nothing;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
-- <<< END MIGRATION: 20261230000016_signup_account_type.sql

-- >>> BEGIN MIGRATION: 20261230000017_fleet_managers.sql
-- Migration 0017 : Gestionnaires de flotte (clé permanente unique, liaison 1-à-N chauffeurs, revenus & suivi GPS temps réel)

RESET ROLE;

-- =============================================================================
-- 1. AJOUT DU RÔLE FLEET_MANAGER (Gestionnaire de flotte)
-- =============================================================================

alter table public.roles
  drop constraint if exists roles_code_check;

alter table public.roles
  add constraint roles_code_check
  check (code in ('SUPER_ADMIN', 'ADMIN', 'FLEET_MANAGER', 'DRIVER', 'CLIENT'));

insert into public.roles (code, label, rank)
values ('FLEET_MANAGER', 'Gestionnaire de flotte', 40)
on conflict (code) do update
  set label = excluded.label,
      rank = excluded.rank;

-- =============================================================================
-- 2. GÉNÉRATEUR DE CLÉ DE FLOTTE PERMANENTE ET UNIQUE (NRF-XXXXXXXX)
-- =============================================================================

create or replace function public.generate_unique_fleet_key()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_chars constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_key text;
  v_i integer;
  v_hash text;
  v_idx integer;
  v_tries integer := 0;
begin
  loop
    v_tries := v_tries + 1;
    v_hash := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
    v_key := 'NRF-';
    for v_i in 1..8 loop
      v_idx := (get_byte(decode(substr(v_hash, (v_i - 1) * 2 + 1, 2), 'hex'), 0) % length(v_chars)) + 1;
      v_key := v_key || substr(v_chars, v_idx, 1);
    end loop;

    exit when not exists (select 1 from public.fleet_managers where fleet_key = v_key);
    if v_tries > 25 then
      raise exception 'Impossible de générer une clé de flotte unique';
    end if;
  end loop;

  return v_key;
end;
$$;

revoke all on function public.generate_unique_fleet_key() from public, anon, authenticated;

-- =============================================================================
-- 3. TABLE public.fleet_managers + CLÉ IMMUABLE
-- =============================================================================

create table if not exists public.fleet_managers (
  id uuid primary key references public.profiles(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  company_name text not null default '',
  fleet_key text not null unique check (fleet_key ~ '^NRF-[A-Z0-9]{8}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.fleet_managers
  alter column fleet_key set default public.generate_unique_fleet_key();

drop trigger if exists trg_fleet_managers_updated_at on public.fleet_managers;
create trigger trg_fleet_managers_updated_at
  before update on public.fleet_managers
  for each row execute function public.update_updated_at_column();

-- Garantir que la clé de flotte ne change JAMAIS après création
create or replace function public.block_fleet_key_change()
returns trigger
language plpgsql
as $$
begin
  if new.fleet_key is distinct from old.fleet_key then
    raise exception 'La clé de flotte est permanente et ne peut pas être modifiée';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_fleet_key_immutable on public.fleet_managers;
create trigger trg_fleet_key_immutable
  before update on public.fleet_managers
  for each row execute function public.block_fleet_key_change();

alter table public.fleet_managers enable row level security;

drop policy if exists fleet_managers_select on public.fleet_managers;
create policy fleet_managers_select on public.fleet_managers
  for select to authenticated
  using (id = auth.uid() or public.is_any_admin());

drop policy if exists fleet_managers_update_own on public.fleet_managers;
create policy fleet_managers_update_own on public.fleet_managers
  for update to authenticated
  using (id = auth.uid() or public.is_any_admin())
  with check (id = auth.uid() or public.is_any_admin());

grant select, update on public.fleet_managers to authenticated;

-- =============================================================================
-- 4. LIAISON OPTIONNELLE CHAUFFEUR (0 ou 1) <-> GESTIONNAIRE (0, 1 ou N)
-- =============================================================================

alter table public.drivers
  add column if not exists fleet_manager_id uuid references public.fleet_managers(id) on delete set null;

create index if not exists idx_drivers_fleet_manager
  on public.drivers(fleet_manager_id)
  where fleet_manager_id is not null;

-- Autoriser la diffusion Realtime sur public.drivers pour le tableau de bord flotte
alter table public.drivers replica identity full;
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'drivers'
  ) then
    alter publication supabase_realtime add table public.drivers;
  end if;
end $$;

-- Permettre à un gestionnaire de flotte de lire la fiche de SES chauffeurs liés
drop policy if exists drivers_select_fleet on public.drivers;
create policy drivers_select_fleet on public.drivers
  for select to authenticated
  using (fleet_manager_id = auth.uid());

-- =============================================================================
-- 5. RATTRAPAGE DES COMPTES FLEET_MANAGER DÉJÀ EXISTANTS
-- =============================================================================

insert into public.fleet_managers (id, org_id, company_name)
select om.user_id, om.org_id, coalesce(nullif(trim(concat(p.first_name, ' ', p.last_name)), ''), 'Ma flotte')
from public.organization_members om
join public.roles r on r.id = om.role_id
join public.profiles p on p.id = om.user_id
where r.code = 'FLEET_MANAGER' and om.status = 'active'
on conflict (id) do nothing;

-- =============================================================================
-- 6. INSCRIPTION PUBLIQUE (Client, Chauffeur, Gestionnaire de flotte — JAMAIS Admin / Super Admin)
-- =============================================================================

create or replace function public.list_signup_roles()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'code', r.code,
        'label', r.label
      )
      order by r.rank asc, r.label asc
    ),
    '[]'::jsonb
  )
  from public.roles r
  where upper(r.code) not in ('ADMIN', 'SUPER_ADMIN');
$$;

revoke all on function public.list_signup_roles() from public;
grant execute on function public.list_signup_roles() to anon, authenticated;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_id uuid := public.get_main_org_id();
  v_requested_role text;
  v_assigned_role text;
  v_role_id uuid;
  v_license text;
  v_desired_type text;
  v_desired_plate text;
  v_signup_fleet_key text;
  v_manager_id uuid;
  v_company text;
  v_driver_custom jsonb := '{}'::jsonb;
begin
  -- Profil utilisateur
  insert into public.profiles (id, email, first_name, last_name, phone, status)
  values (
    new.id,
    coalesce(new.email, new.id::text || '@nosyride.local'),
    left(trim(coalesce(new.raw_user_meta_data->>'first_name', '')), 80),
    left(trim(coalesce(new.raw_user_meta_data->>'last_name', '')), 80),
    nullif(left(trim(coalesce(new.raw_user_meta_data->>'phone', '')), 32), ''),
    'active'
  )
  on conflict (id) do nothing;

  -- Liste blanche stricte : jamais ADMIN ni SUPER_ADMIN via l'inscription publique
  v_requested_role := upper(trim(coalesce(new.raw_user_meta_data->>'account_type', 'CLIENT')));
  if v_requested_role in ('CLIENT', 'DRIVER', 'FLEET_MANAGER') then
    v_assigned_role := v_requested_role;
  else
    v_assigned_role := 'CLIENT';
  end if;

  if v_org_id is not null then
    select id into v_role_id
    from public.roles
    where code = v_assigned_role
    limit 1;

    if v_role_id is not null then
      insert into public.organization_members (org_id, user_id, role_id, status)
      values (v_org_id, new.id, v_role_id, 'active')
      on conflict (org_id, user_id, role_id) do nothing;
    end if;

    -- Gestionnaire de flotte : clé permanente générée automatiquement dès la création
    if v_assigned_role = 'FLEET_MANAGER' then
      v_company := left(trim(coalesce(new.raw_user_meta_data->>'company_name', '')), 120);
      insert into public.fleet_managers (id, org_id, company_name)
      values (new.id, v_org_id, v_company)
      on conflict (id) do nothing;
    end if;

    -- Chauffeur : fiche en attente de validation Admin + liaison flotte facultative par clé
    if v_assigned_role = 'DRIVER' then
      v_license := coalesce(
        nullif(left(trim(coalesce(new.raw_user_meta_data->>'license_number', '')), 64), ''),
        'À compléter'
      );
      v_desired_type := nullif(left(trim(coalesce(new.raw_user_meta_data->>'desired_vehicle_type', '')), 64), '');
      v_desired_plate := nullif(upper(left(trim(coalesce(new.raw_user_meta_data->>'desired_plate_number', '')), 32)), '');
      v_signup_fleet_key := upper(trim(coalesce(new.raw_user_meta_data->>'fleet_key', '')));

      if v_signup_fleet_key <> '' then
        select id into v_manager_id
        from public.fleet_managers
        where fleet_key = v_signup_fleet_key
        limit 1;
      end if;

      if v_desired_type is not null then
        v_driver_custom := v_driver_custom || jsonb_build_object('vehicule_souhaite', v_desired_type);
      end if;
      if v_desired_plate is not null then
        v_driver_custom := v_driver_custom || jsonb_build_object('plaque_souhaitee', v_desired_plate);
      end if;

      insert into public.drivers (id, org_id, license_number, status, is_verified, fleet_manager_id, custom_data)
      values (new.id, v_org_id, v_license, 'offline', false, v_manager_id, v_driver_custom)
      on conflict (id) do nothing;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- =============================================================================
-- 7. CONTEXTE UTILISATEUR & PROFIL CHAUFFEUR MIS À JOUR
-- =============================================================================

create or replace function public.get_my_context()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles%rowtype;
  v_role text := 'CLIENT';
  v_org_id uuid;
  v_driver public.drivers%rowtype;
  v_fleet public.fleet_managers%rowtype;
  v_is_driver boolean := false;
  v_is_fleet boolean := false;
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;

  select * into v_profile from public.profiles where id = v_uid;

  select r.code, om.org_id into v_role, v_org_id
  from public.organization_members om
  join public.roles r on r.id = om.role_id
  where om.user_id = v_uid and om.status = 'active'
  order by r.rank desc
  limit 1;

  v_role := coalesce(v_role, 'CLIENT');
  v_org_id := coalesce(v_org_id, public.get_main_org_id());

  select * into v_driver from public.drivers where id = v_uid;
  v_is_driver := found;

  select * into v_fleet from public.fleet_managers where id = v_uid;
  v_is_fleet := found;

  return jsonb_build_object(
    'profile', to_jsonb(v_profile),
    'role', v_role,
    'org_id', v_org_id,
    'is_driver', v_is_driver,
    'driver_status', case when v_is_driver then v_driver.status else null end,
    'driver_verified', case when v_is_driver then v_driver.is_verified else false end,
    'is_fleet_manager', v_is_fleet,
    'fleet_key', case when v_is_fleet then v_fleet.fleet_key else null end,
    'is_admin', v_role in ('ADMIN', 'SUPER_ADMIN'),
    'is_super_admin', v_role = 'SUPER_ADMIN'
  );
end;
$$;

create or replace function public.get_driver_profile()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_result jsonb;
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;

  select jsonb_build_object(
    'id', d.id,
    'first_name', p.first_name,
    'last_name', p.last_name,
    'email', p.email,
    'phone', p.phone,
    'avatar_url', p.avatar_url,
    'org_id', d.org_id,
    'license_number', d.license_number,
    'national_id_number', d.national_id_number,
    'rating', d.rating,
    'rating_count', d.rating_count,
    'status', d.status,
    'is_verified', d.is_verified,
    'custom_data', coalesce(d.custom_data, '{}'::jsonb),
    'category_id', v.category_id,
    'category_label', vc.label,
    'category_icon', vc.icon_key,
    'fleet_manager', case when fm.id is null then null else jsonb_build_object(
      'id', fm.id,
      'name', trim(concat(fmp.first_name, ' ', fmp.last_name)),
      'company_name', fm.company_name,
      'phone', fmp.phone,
      'email', fmp.email
    ) end,
    'vehicle', case when v.id is null then null else jsonb_build_object(
      'id', v.id,
      'brand', v.brand,
      'model', v.model,
      'color', v.color,
      'plate_number', v.plate_number
    ) end
  ) into v_result
  from public.drivers d
  join public.profiles p on p.id = d.id
  left join public.fleet_managers fm on fm.id = d.fleet_manager_id
  left join public.profiles fmp on fmp.id = fm.id
  left join public.driver_vehicle_assignments dva on dva.driver_id = d.id and dva.is_active = true
  left join public.vehicles v on v.id = dva.vehicle_id
  left join public.vehicle_categories vc on vc.id = v.category_id
  where d.id = v_uid;

  return v_result;
end;
$$;

-- =============================================================================
-- 8. LIAISON / DÉLIAISON PAR CLÉ COMMUNE (CHAUFFEUR)
-- =============================================================================

create or replace function public.driver_link_fleet_by_key(p_fleet_key text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_clean_key text := upper(trim(coalesce(p_fleet_key, '')));
  v_driver public.drivers%rowtype;
  v_manager public.fleet_managers%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;

  select * into v_driver from public.drivers where id = v_uid for update;
  if not found then
    raise exception 'Profil chauffeur introuvable';
  end if;

  if v_clean_key = '' then
    raise exception 'Veuillez saisir une clé de flotte';
  end if;

  select * into v_manager from public.fleet_managers where fleet_key = v_clean_key;
  if not found then
    raise exception 'Aucune flotte trouvée avec cette clé. Vérifiez le code fourni par votre gestionnaire.';
  end if;

  if v_driver.fleet_manager_id is not null and v_driver.fleet_manager_id <> v_manager.id then
    raise exception 'Vous êtes déjà lié à un gestionnaire de flotte. Détachez-vous d''abord avant d''en rejoindre un autre.';
  end if;

  update public.drivers
  set fleet_manager_id = v_manager.id,
      updated_at = now()
  where id = v_uid;

  return public.get_driver_profile();
end;
$$;

create or replace function public.driver_unlink_fleet()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;

  if not exists (select 1 from public.drivers where id = v_uid) then
    raise exception 'Profil chauffeur introuvable';
  end if;

  update public.drivers
  set fleet_manager_id = null,
      updated_at = now()
  where id = v_uid;

  return public.get_driver_profile();
end;
$$;

-- =============================================================================
-- 9. RPC ESPACE GESTIONNAIRE DE FLOTTE (STRICTEMENT LIMITÉ À SES PROPRES CHAUFFEURS)
-- =============================================================================

create or replace function public.get_my_fleet_dashboard()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_org_id uuid := public.get_main_org_id();
  v_manager public.fleet_managers%rowtype;
  v_drivers jsonb;
  v_stats jsonb;
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;

  v_role := public.get_user_primary_role(v_uid);
  if v_role not in ('FLEET_MANAGER', 'ADMIN', 'SUPER_ADMIN') then
    raise exception 'Accès réservé aux gestionnaires de flotte';
  end if;

  select * into v_manager from public.fleet_managers where id = v_uid;
  if not found then
    -- Créer automatiquement le profil gestionnaire et sa clé permanente si manquant
    insert into public.fleet_managers (id, org_id, company_name)
    values (v_uid, v_org_id, '')
    returning * into v_manager;
  end if;

  select coalesce(
    jsonb_agg(row_to_json(q) order by
      case q.status when 'busy' then 1 when 'online' then 2 when 'offline' then 3 else 4 end asc,
      q.name asc
    ),
    '[]'::jsonb
  )
  into v_drivers
  from (
    select
      d.id,
      coalesce(nullif(trim(concat(p.first_name, ' ', p.last_name)), ''), p.email) as name,
      p.first_name,
      p.last_name,
      p.email,
      p.phone,
      p.avatar_url,
      d.license_number,
      d.rating,
      d.rating_count,
      d.status,
      d.is_verified,
      vc.label as category_label,
      vc.icon_key as category_icon,
      trim(concat(v.brand, ' ', v.model)) as vehicle_label,
      v.plate_number as vehicle_plate,
      (select count(*) from public.bookings b where b.driver_id = d.id and b.status = 'completed') as completed_rides,
      (select count(*) from public.bookings b where b.driver_id = d.id and b.status = 'completed' and b.completed_at >= date_trunc('day', now())) as today_rides,
      coalesce((select sum(t.amount) from public.transactions t join public.bookings b on b.id = t.booking_id where b.driver_id = d.id and t.type = 'payment'), 0) as gross_revenue,
      coalesce((select sum(t.net_amount) from public.transactions t join public.bookings b on b.id = t.booking_id where b.driver_id = d.id and t.type = 'payment'), 0) as net_earnings,
      dl.lat,
      dl.lng,
      coalesce(dl.is_available, false) as is_available,
      dl.updated_at as location_updated_at
    from public.drivers d
    join public.profiles p on p.id = d.id
    left join public.driver_vehicle_assignments dva on dva.driver_id = d.id and dva.is_active = true
    left join public.vehicles v on v.id = dva.vehicle_id
    left join public.vehicle_categories vc on vc.id = v.category_id
    left join public.driver_locations dl on dl.driver_id = d.id
    where d.fleet_manager_id = v_manager.id
  ) q;

  select jsonb_build_object(
    'total_drivers', count(*),
    'online_drivers', count(*) filter (where d.status = 'online'),
    'busy_drivers', count(*) filter (where d.status = 'busy'),
    'offline_drivers', count(*) filter (where d.status in ('offline', 'suspended')),
    'total_rides', coalesce((
      select count(*) from public.bookings b
      join public.drivers d2 on d2.id = b.driver_id
      where d2.fleet_manager_id = v_manager.id and b.status = 'completed'
    ), 0),
    'today_rides', coalesce((
      select count(*) from public.bookings b
      join public.drivers d2 on d2.id = b.driver_id
      where d2.fleet_manager_id = v_manager.id and b.status = 'completed' and b.completed_at >= date_trunc('day', now())
    ), 0),
    'gross_revenue', coalesce((
      select sum(t.amount) from public.transactions t
      join public.bookings b on b.id = t.booking_id
      join public.drivers d2 on d2.id = b.driver_id
      where d2.fleet_manager_id = v_manager.id and t.type = 'payment'
    ), 0),
    'net_earnings', coalesce((
      select sum(t.net_amount) from public.transactions t
      join public.bookings b on b.id = t.booking_id
      join public.drivers d2 on d2.id = b.driver_id
      where d2.fleet_manager_id = v_manager.id and t.type = 'payment'
    ), 0)
  )
  into v_stats
  from public.drivers d
  where d.fleet_manager_id = v_manager.id;

  return jsonb_build_object(
    'manager', jsonb_build_object(
      'id', v_manager.id,
      'company_name', v_manager.company_name,
      'fleet_key', v_manager.fleet_key,
      'created_at', v_manager.created_at
    ),
    'stats', v_stats,
    'drivers', v_drivers
  );
end;
$$;

create or replace function public.update_my_fleet_company(p_company_name text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.fleet_managers%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;

  update public.fleet_managers
  set company_name = left(trim(coalesce(p_company_name, '')), 120),
      updated_at = now()
  where id = v_uid
  returning * into v_row;

  if not found then
    raise exception 'Compte gestionnaire de flotte introuvable';
  end if;

  return jsonb_build_object(
    'id', v_row.id,
    'company_name', v_row.company_name,
    'fleet_key', v_row.fleet_key,
    'created_at', v_row.created_at
  );
end;
$$;

create or replace function public.fleet_unlink_driver(p_driver_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;

  update public.drivers
  set fleet_manager_id = null,
      updated_at = now()
  where id = p_driver_id
    and fleet_manager_id = v_uid;

  if not found then
    raise exception 'Ce chauffeur n''est pas lié à votre flotte';
  end if;
end;
$$;

create or replace function public.fleet_get_driver_rides(p_driver_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_result jsonb;
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;

  if not exists (
    select 1 from public.drivers
    where id = p_driver_id
      and (fleet_manager_id = v_uid or public.is_any_admin())
  ) then
    raise exception 'Vous n''êtes pas autorisé à consulter les courses de ce chauffeur';
  end if;

  select coalesce(jsonb_agg(row_to_json(q) order by q.created_at desc), '[]'::jsonb)
  into v_result
  from (
    select
      b.id,
      b.status,
      b.pickup_address,
      b.dropoff_address,
      b.distance_km,
      coalesce(b.final_price, b.estimated_price) as price,
      b.currency,
      b.payment_method,
      b.payment_status,
      vc.label as category_label,
      b.created_at,
      b.completed_at
    from public.bookings b
    join public.vehicle_categories vc on vc.id = b.category_id
    where b.driver_id = p_driver_id
    order by b.created_at desc
    limit 50
  ) q;

  return v_result;
end;
$$;

-- =============================================================================
-- 10. ADMINISTRATION : PRENDRE EN CHARGE FLEET_MANAGER
-- =============================================================================

create or replace function public.admin_set_user_role(
  p_user_id uuid,
  p_role_code text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_id uuid := public.get_main_org_id();
  v_role_id uuid;
begin
  if not public.is_super_admin() then
    raise exception 'Seul le Super Administrateur peut modifier les rôles';
  end if;
  if p_role_code not in ('CLIENT', 'DRIVER', 'FLEET_MANAGER', 'ADMIN', 'SUPER_ADMIN') then
    raise exception 'Rôle invalide';
  end if;
  if p_user_id = auth.uid() and p_role_code <> 'SUPER_ADMIN' then
    raise exception 'Impossible de rétrograder votre propre compte Super Admin';
  end if;

  select id into v_role_id from public.roles where code = p_role_code;
  if v_role_id is null then
    raise exception 'Rôle introuvable';
  end if;

  delete from public.organization_members
  where org_id = v_org_id and user_id = p_user_id;

  insert into public.organization_members (org_id, user_id, role_id, status)
  values (v_org_id, p_user_id, v_role_id, 'active');

  if p_role_code = 'DRIVER' then
    insert into public.drivers (id, org_id, license_number, status, is_verified)
    values (p_user_id, v_org_id, 'À compléter', 'offline', false)
    on conflict (id) do nothing;
  end if;

  if p_role_code = 'FLEET_MANAGER' then
    insert into public.fleet_managers (id, org_id, company_name)
    values (p_user_id, v_org_id, '')
    on conflict (id) do nothing;
  end if;
end;
$$;

create or replace function public.admin_get_users()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  if not public.is_any_admin() then
    raise exception 'Non autorisé';
  end if;

  select coalesce(jsonb_agg(row_to_json(q) order by q.created_at desc), '[]'::jsonb)
  into v_result
  from (
    select
      p.id,
      p.email,
      p.first_name,
      p.last_name,
      p.phone,
      p.avatar_url,
      p.status,
      coalesce(p.custom_data, '{}'::jsonb) as custom_data,
      public.get_user_primary_role(p.id) as role,
      exists(select 1 from public.drivers d where d.id = p.id) as is_driver,
      fm.fleet_key,
      (select count(*) from public.bookings b where b.customer_id = p.id) as rides_count,
      p.created_at
    from public.profiles p
    left join public.fleet_managers fm on fm.id = p.id
  ) q;

  return v_result;
end;
$$;

-- Bloquer aussi la réservation côté serveur pour un FLEET_MANAGER
create or replace function public.create_booking_request(
  p_pickup_lat double precision,
  p_pickup_lng double precision,
  p_dropoff_lat double precision,
  p_dropoff_lng double precision,
  p_category_id uuid default null,
  p_payment_method text default 'cash',
  p_pickup_address text default null,
  p_dropoff_address text default null,
  p_service_type text default 'immediate',
  p_scheduled_at timestamptz default null,
  p_notes text default null,
  p_custom_data jsonb default '{}'::jsonb
)
returns public.bookings
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles%rowtype;
  v_role text;
  v_org_id uuid := public.get_main_org_id();
  v_category_id uuid := p_category_id;
  v_est record;
  v_booking public.bookings%rowtype;
  v_ref text;
  v_missing_label text;
  v_safe_custom jsonb := coalesce(p_custom_data, '{}'::jsonb);
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;

  select * into v_profile from public.profiles where id = v_uid;
  if not found or v_profile.status <> 'active' then
    raise exception 'Compte désactivé';
  end if;

  v_role := public.get_user_primary_role(v_uid);
  if v_role = 'DRIVER' then
    raise exception 'Un compte chauffeur ne peut pas réserver un véhicule';
  end if;
  if v_role = 'FLEET_MANAGER' then
    raise exception 'Un compte gestionnaire de flotte ne peut pas réserver un véhicule';
  end if;

  if jsonb_typeof(v_safe_custom) <> 'object' then
    v_safe_custom := '{}'::jsonb;
  end if;

  select cf.label into v_missing_label
  from public.custom_field_definitions cf
  where cf.org_id = v_org_id
    and cf.target_role = 'CLIENT'
    and cf.context = 'booking'
    and cf.is_active = true
    and cf.is_required = true
    and (
      not (v_safe_custom ? cf.field_key)
      or v_safe_custom->cf.field_key is null
      or jsonb_typeof(v_safe_custom->cf.field_key) = 'null'
      or (jsonb_typeof(v_safe_custom->cf.field_key) = 'string' and trim(v_safe_custom->>cf.field_key) = '')
      or (jsonb_typeof(v_safe_custom->cf.field_key) = 'boolean' and (v_safe_custom->>cf.field_key)::boolean = false)
    )
  order by cf.sort_order asc
  limit 1;

  if v_missing_label is not null then
    raise exception 'Le champ obligatoire « % » doit être rempli', v_missing_label;
  end if;

  if p_payment_method not in ('mvola', 'orange_money', 'airtel_money', 'card', 'cash') then
    raise exception 'Méthode de paiement invalide';
  end if;

  if p_service_type not in ('immediate', 'scheduled') then
    raise exception 'Type de service invalide';
  end if;

  if p_service_type = 'scheduled' and p_scheduled_at is null then
    raise exception 'Date de réservation programmée requise';
  end if;

  if v_category_id is null then
    select id into v_category_id
    from public.vehicle_categories
    where is_active = true
    order by sort_order asc, label asc
    limit 1;
  end if;

  select * into v_est
  from public.estimate_price(p_pickup_lat, p_pickup_lng, p_dropoff_lat, p_dropoff_lng, v_category_id)
  limit 1;

  if not found then
    raise exception 'Type de véhicule introuvable ou inactif';
  end if;

  insert into public.bookings (
    org_id, customer_id, category_id, service_type, status,
    pickup_lat, pickup_lng, pickup_address,
    dropoff_lat, dropoff_lng, dropoff_address,
    distance_km, estimated_price, final_price, currency,
    payment_method, payment_status, scheduled_at, notes, custom_data
  )
  values (
    v_org_id, v_uid, v_est.category_id, p_service_type, 'requested',
    p_pickup_lat, p_pickup_lng, p_pickup_address,
    p_dropoff_lat, p_dropoff_lng, p_dropoff_address,
    v_est.distance_km, v_est.estimated_price, null, v_est.currency,
    p_payment_method, 'pending', p_scheduled_at, p_notes, v_safe_custom
  )
  returning * into v_booking;

  v_ref := 'NR-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16));
  insert into public.payment_intents (booking_id, org_id, amount, currency, provider, provider_reference, status)
  values (v_booking.id, v_org_id, v_booking.estimated_price, v_booking.currency, p_payment_method, v_ref, 'pending');

  return v_booking;
end;
$$;

-- Droits d'exécution minimaux
revoke all on function public.driver_link_fleet_by_key(text) from public;
revoke all on function public.driver_unlink_fleet() from public;
revoke all on function public.get_my_fleet_dashboard() from public;
revoke all on function public.update_my_fleet_company(text) from public;
revoke all on function public.fleet_unlink_driver(uuid) from public;
revoke all on function public.fleet_get_driver_rides(uuid) from public;

grant execute on function public.driver_link_fleet_by_key(text) to authenticated;
grant execute on function public.driver_unlink_fleet() to authenticated;
grant execute on function public.get_my_fleet_dashboard() to authenticated;
grant execute on function public.update_my_fleet_company(text) to authenticated;
grant execute on function public.fleet_unlink_driver(uuid) to authenticated;
grant execute on function public.fleet_get_driver_rides(uuid) to authenticated;
-- <<< END MIGRATION: 20261230000017_fleet_managers.sql

-- >>> BEGIN MIGRATION: 20261230000018_hide_super_admin.sql
-- =============================================================================
-- Migration 0018 : Invisibilité stricte des comptes SUPER_ADMIN
-- Objectif : Les administrateurs (ADMIN) et tous les autres rôles
-- (FLEET_MANAGER, DRIVER, CLIENT) ne doivent jamais voir ni pouvoir interroger
-- ou modifier un compte SUPER_ADMIN (profils, rôles, listes, stats, courses).
-- =============================================================================

-- 1. Helper interne : savoir si un utilisateur possède le rôle actif SUPER_ADMIN
create or replace function public.is_user_super_admin(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.organization_members om
    join public.roles r on r.id = om.role_id
    where om.user_id = p_user_id
      and om.status = 'active'
      and upper(r.code) = 'SUPER_ADMIN'
  );
$$;

revoke all on function public.is_user_super_admin(uuid) from public;
revoke all on function public.is_user_super_admin(uuid) from anon;
grant execute on function public.is_user_super_admin(uuid) to authenticated;

-- 2. Durcir les politiques RLS pour masquer totalement les SUPER_ADMIN
create or replace function public.can_view_profile(p_profile_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_profile_id = auth.uid()
    or public.is_super_admin()
    or (
      not public.is_user_super_admin(p_profile_id)
      and (
        public.is_any_admin()
        or exists (
          select 1
          from public.bookings b
          where (b.customer_id = auth.uid() and b.driver_id = p_profile_id)
             or (b.driver_id = auth.uid() and b.customer_id = p_profile_id)
        )
        or exists (
          select 1
          from public.drivers d
          where d.id = p_profile_id
            and d.fleet_manager_id = auth.uid()
        )
      )
    );
$$;

drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles
  for update to authenticated
  using (
    id = auth.uid()
    or public.is_super_admin()
    or (public.is_any_admin() and not public.is_user_super_admin(id))
  )
  with check (
    id = auth.uid()
    or public.is_super_admin()
    or (public.is_any_admin() and not public.is_user_super_admin(id))
  );

drop policy if exists roles_select on public.roles;
create policy roles_select on public.roles
  for select to authenticated
  using (public.is_super_admin() or upper(code) <> 'SUPER_ADMIN');

drop policy if exists org_members_select on public.organization_members;
create policy org_members_select on public.organization_members
  for select to authenticated
  using (
    user_id = auth.uid()
    or public.is_super_admin()
    or (public.is_any_admin() and not public.is_user_super_admin(user_id))
  );

drop policy if exists drivers_select on public.drivers;
create policy drivers_select on public.drivers
  for select to authenticated
  using (
    id = auth.uid()
    or public.is_super_admin()
    or not public.is_user_super_admin(id)
  );

do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'fleet_managers'
  ) then
    execute 'drop policy if exists fleet_managers_select on public.fleet_managers';
    execute $pol$
      create policy fleet_managers_select on public.fleet_managers
        for select to authenticated
        using (
          id = auth.uid()
          or public.is_super_admin()
          or (public.is_any_admin() and not public.is_user_super_admin(id))
        )
    $pol$;

    execute 'drop policy if exists fleet_managers_update_own on public.fleet_managers';
    execute $pol$
      create policy fleet_managers_update_own on public.fleet_managers
        for update to authenticated
        using (
          id = auth.uid()
          or public.is_super_admin()
          or (public.is_any_admin() and not public.is_user_super_admin(id))
        )
        with check (
          id = auth.uid()
          or public.is_super_admin()
          or (public.is_any_admin() and not public.is_user_super_admin(id))
        )
    $pol$;
  end if;
end $$;

-- 3. Trigger profiles : empêcher tout non-SUPER_ADMIN de modifier un profil SUPER_ADMIN
create or replace function public.protect_profile_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null then
    if not public.is_super_admin()
       and old.id <> auth.uid()
       and public.is_user_super_admin(old.id) then
      raise exception 'Action non autorisée';
    end if;

    if not public.is_any_admin() then
      if new.status is distinct from old.status then
        raise exception 'Modification du statut interdite';
      end if;
      if new.email is distinct from old.email then
        raise exception 'Modification de l''email interdite';
      end if;
    end if;
  end if;
  return new;
end;
$$;

-- 4. RPC administration : exclure strictement les comptes SUPER_ADMIN pour les ADMIN
create or replace function public.admin_get_users()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  if not public.is_any_admin() then
    raise exception 'Non autorisé';
  end if;

  select coalesce(jsonb_agg(row_to_json(q) order by q.created_at desc), '[]'::jsonb)
  into v_result
  from (
    select
      p.id,
      p.email,
      p.first_name,
      p.last_name,
      p.phone,
      p.avatar_url,
      p.status,
      coalesce(p.custom_data, '{}'::jsonb) as custom_data,
      public.get_user_primary_role(p.id) as role,
      exists(select 1 from public.drivers d where d.id = p.id) as is_driver,
      fm.fleet_key,
      (select count(*) from public.bookings b where b.customer_id = p.id) as rides_count,
      p.created_at
    from public.profiles p
    left join public.fleet_managers fm on fm.id = p.id
    where public.is_super_admin()
       or not public.is_user_super_admin(p.id)
  ) q;

  return v_result;
end;
$$;

create or replace function public.admin_get_drivers()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  if not public.is_any_admin() then
    raise exception 'Non autorisé';
  end if;

  select coalesce(jsonb_agg(row_to_json(q) order by q.created_at desc), '[]'::jsonb)
  into v_result
  from (
    select
      d.id,
      p.first_name,
      p.last_name,
      p.email,
      p.phone,
      p.avatar_url,
      d.org_id,
      d.license_number,
      d.national_id_number,
      d.rating,
      d.rating_count,
      d.status,
      d.is_verified,
      coalesce(d.custom_data, '{}'::jsonb) as custom_data,
      p.status as profile_status,
      v.id as vehicle_id,
      v.category_id,
      vc.label as category_label,
      vc.icon_key as category_icon,
      trim(concat(v.brand, ' ', v.model)) as vehicle_label,
      v.plate_number as vehicle_plate,
      (select count(*) from public.bookings b where b.driver_id = d.id and b.status = 'completed') as completed_rides,
      coalesce((select sum(t.amount) from public.transactions t join public.bookings b on b.id = t.booking_id where b.driver_id = d.id and t.type = 'payment'), 0) as gross_revenue,
      coalesce((select sum(t.net_amount) from public.transactions t join public.bookings b on b.id = t.booking_id where b.driver_id = d.id and t.type = 'payment'), 0) as net_earnings,
      d.created_at
    from public.drivers d
    join public.profiles p on p.id = d.id
    left join public.driver_vehicle_assignments dva on dva.driver_id = d.id and dva.is_active = true
    left join public.vehicles v on v.id = dva.vehicle_id
    left join public.vehicle_categories vc on vc.id = v.category_id
    where public.is_super_admin()
       or not public.is_user_super_admin(d.id)
  ) q;

  return v_result;
end;
$$;

create or replace function public.admin_get_bookings()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  if not public.is_any_admin() then
    raise exception 'Non autorisé';
  end if;

  select coalesce(jsonb_agg(row_to_json(q) order by q.created_at desc), '[]'::jsonb)
  into v_result
  from (
    select
      b.id,
      b.customer_id,
      trim(concat(cp.first_name, ' ', cp.last_name)) as customer_name,
      b.driver_id,
      trim(concat(dp.first_name, ' ', dp.last_name)) as driver_name,
      vc.label as category_label,
      b.status,
      b.service_type,
      b.pickup_address,
      b.pickup_lat,
      b.pickup_lng,
      b.dropoff_address,
      b.dropoff_lat,
      b.dropoff_lng,
      b.distance_km,
      b.estimated_price,
      b.final_price,
      b.currency,
      b.payment_method,
      b.payment_status,
      v.plate_number as vehicle_plate,
      coalesce(b.custom_data, '{}'::jsonb) as custom_data,
      (select br.rating from public.booking_ratings br where br.booking_id = b.id limit 1) as rating,
      b.scheduled_at,
      b.created_at,
      b.completed_at,
      b.cancelled_at
    from public.bookings b
    join public.profiles cp on cp.id = b.customer_id
    left join public.profiles dp on dp.id = b.driver_id
    join public.vehicle_categories vc on vc.id = b.category_id
    left join public.vehicles v on v.id = b.vehicle_id
    where public.is_super_admin()
       or (
         not public.is_user_super_admin(b.customer_id)
         and (b.driver_id is null or not public.is_user_super_admin(b.driver_id))
       )
    order by b.created_at desc
    limit 200
  ) q;

  return v_result;
end;
$$;

create or replace function public.admin_get_payments()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_result jsonb;
  v_is_sa boolean := public.is_super_admin();
begin
  if not public.is_any_admin() then
    raise exception 'Non autorisé';
  end if;

  select jsonb_build_object(
    'commission_rate', public.get_commission_rate(),
    'totals', jsonb_build_object(
      'gross_revenue', coalesce((select sum(amount) from public.transactions where type = 'payment'), 0),
      'commission_total', coalesce((select sum(commission_amount) from public.transactions where type = 'payment'), 0),
      'net_drivers_total', coalesce((select sum(net_amount) from public.transactions where type = 'payment'), 0),
      'refunds_total', coalesce((select abs(sum(amount)) from public.transactions where type = 'refund'), 0),
      'paid_bookings', (select count(*) from public.bookings where payment_status = 'paid')
    ),
    'intents', coalesce((
      select jsonb_agg(row_to_json(i) order by i.created_at desc)
      from (
        select
          pi.id,
          pi.booking_id,
          trim(concat(cp.first_name, ' ', cp.last_name)) as customer_name,
          trim(concat(dp.first_name, ' ', dp.last_name)) as driver_name,
          pi.amount,
          pi.currency,
          pi.provider,
          pi.provider_reference,
          pi.status,
          b.status as booking_status,
          pi.created_at,
          pi.captured_at
        from public.payment_intents pi
        join public.bookings b on b.id = pi.booking_id
        join public.profiles cp on cp.id = b.customer_id
        left join public.profiles dp on dp.id = b.driver_id
        where v_is_sa
           or (
             not public.is_user_super_admin(b.customer_id)
             and (b.driver_id is null or not public.is_user_super_admin(b.driver_id))
           )
        order by pi.created_at desc
        limit 200
      ) i
    ), '[]'::jsonb),
    'transactions', coalesce((
      select jsonb_agg(row_to_json(tx) order by tx.created_at desc)
      from (
        select id, booking_id, type, amount, commission_amount, net_amount, currency, created_at
        from public.transactions
        order by created_at desc
        limit 300
      ) tx
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

create or replace function public.admin_get_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_result jsonb;
  v_is_sa boolean := public.is_super_admin();
begin
  if not public.is_any_admin() then
    raise exception 'Non autorisé';
  end if;

  select jsonb_build_object(
    'rides_total', (select count(*) from public.bookings),
    'rides_today', (select count(*) from public.bookings where created_at >= date_trunc('day', now())),
    'rides_week', (select count(*) from public.bookings where created_at >= now() - interval '7 days'),
    'rides_month', (select count(*) from public.bookings where created_at >= date_trunc('month', now())),
    'rides_active', (select count(*) from public.bookings where status in ('requested', 'offered', 'accepted', 'in_progress')),
    'rides_completed', (select count(*) from public.bookings where status = 'completed'),
    'rides_cancelled', (select count(*) from public.bookings where status = 'cancelled'),
    'rides_requested', (select count(*) from public.bookings where status = 'requested'),
    'revenue_total', coalesce((select sum(amount) from public.transactions where type = 'payment'), 0),
    'revenue_today', coalesce((select sum(amount) from public.transactions where type = 'payment' and created_at >= date_trunc('day', now())), 0),
    'revenue_month', coalesce((select sum(amount) from public.transactions where type = 'payment' and created_at >= date_trunc('month', now())), 0),
    'commission_total', coalesce((select sum(commission_amount) from public.transactions where type = 'payment'), 0),
    'refunds_total', coalesce((select abs(sum(amount)) from public.transactions where type = 'refund'), 0),
    'average_fare', coalesce((select round(avg(coalesce(final_price, estimated_price)), 0) from public.bookings where status = 'completed'), 0),
    'satisfaction_rate', coalesce((select round(avg(rating) * 20, 0) from public.booking_ratings), 100),
    'ratings_count', (select count(*) from public.booking_ratings),
    'drivers_total', (select count(*) from public.drivers d where v_is_sa or not public.is_user_super_admin(d.id)),
    'drivers_online', (select count(*) from public.drivers d where d.status = 'online' and (v_is_sa or not public.is_user_super_admin(d.id))),
    'drivers_pending', (select count(*) from public.drivers d where d.is_verified = false and (v_is_sa or not public.is_user_super_admin(d.id))),
    'drivers_suspended', (select count(*) from public.drivers d where d.status = 'suspended' and (v_is_sa or not public.is_user_super_admin(d.id))),
    'users_total', (select count(*) from public.profiles p where v_is_sa or not public.is_user_super_admin(p.id)),
    'users_active', (select count(*) from public.profiles p where p.status = 'active' and (v_is_sa or not public.is_user_super_admin(p.id))),
    'users_pending_drivers', (select count(*) from public.drivers d where d.is_verified = false and (v_is_sa or not public.is_user_super_admin(d.id))),
    'rides_by_status', coalesce((
      select jsonb_object_agg(status, cnt)
      from (select status, count(*) as cnt from public.bookings group by status) s
    ), '{}'::jsonb),
    'rides_by_method', coalesce((
      select jsonb_object_agg(payment_method, cnt)
      from (select payment_method, count(*) as cnt from public.bookings group by payment_method) m
    ), '{}'::jsonb),
    'revenue_last_7_days', coalesce((
      select jsonb_agg(jsonb_build_object('day', d.day::date, 'amount', coalesce(t.sum_amt, 0)) order by d.day)
      from generate_series(date_trunc('day', now()) - interval '6 days', date_trunc('day', now()), interval '1 day') as d(day)
      left join (
        select date_trunc('day', created_at) as day, sum(amount) as sum_amt
        from public.transactions
        where type = 'payment'
        group by 1
      ) t on t.day = d.day
    ), '[]'::jsonb),
    'recent_rides', coalesce((
      select jsonb_agg(row_to_json(rr))
      from (
        select b.id, b.status, b.estimated_price, b.pickup_address, b.dropoff_address, b.created_at
        from public.bookings b
        where v_is_sa
           or (
             not public.is_user_super_admin(b.customer_id)
             and (b.driver_id is null or not public.is_user_super_admin(b.driver_id))
           )
        order by b.created_at desc
        limit 5
      ) rr
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

-- 5. Messages d'erreur neutres (ne jamais révéler qu'un compte est SUPER_ADMIN)
create or replace function public.admin_set_user_status(
  p_user_id uuid,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_any_admin() then
    raise exception 'Non autorisé';
  end if;
  if p_status not in ('active', 'deactivated') then
    raise exception 'Statut utilisateur invalide';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'Impossible de modifier votre propre statut';
  end if;

  if not public.is_super_admin() and public.is_user_super_admin(p_user_id) then
    raise exception 'Utilisateur introuvable';
  end if;

  update public.profiles set status = p_status, updated_at = now()
  where id = p_user_id;

  if p_status = 'deactivated' then
    update public.drivers set status = 'offline', updated_at = now() where id = p_user_id;
    update public.driver_locations set is_available = false, updated_at = now() where driver_id = p_user_id;
  end if;
end;
$$;

create or replace function public.admin_set_driver_status(
  p_driver_id uuid,
  p_status text default null,
  p_is_verified boolean default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_any_admin() then
    raise exception 'Non autorisé';
  end if;
  if p_status is not null and p_status not in ('online', 'offline', 'suspended') then
    raise exception 'Statut chauffeur invalide';
  end if;
  if not public.is_super_admin() and public.is_user_super_admin(p_driver_id) then
    raise exception 'Utilisateur introuvable';
  end if;

  update public.drivers
  set status = coalesce(p_status, status),
      is_verified = coalesce(p_is_verified, is_verified),
      updated_at = now()
  where id = p_driver_id;

  if p_status in ('offline', 'suspended') then
    update public.driver_locations set is_available = false, updated_at = now()
    where driver_id = p_driver_id;
  end if;
end;
$$;

create or replace function public.admin_assign_vehicle(
  p_driver_id uuid,
  p_vehicle_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_any_admin() then
    raise exception 'Non autorisé';
  end if;
  if not public.is_super_admin() and public.is_user_super_admin(p_driver_id) then
    raise exception 'Utilisateur introuvable';
  end if;

  update public.driver_vehicle_assignments
  set is_active = false, ended_at = now()
  where driver_id = p_driver_id and is_active = true;

  if p_vehicle_id is not null then
    update public.driver_vehicle_assignments
    set is_active = false, ended_at = now()
    where vehicle_id = p_vehicle_id and is_active = true;

    insert into public.driver_vehicle_assignments (driver_id, vehicle_id, is_active)
    values (p_driver_id, p_vehicle_id, true);
  end if;
end;
$$;

create or replace function public.admin_promote_driver(
  p_user_id uuid,
  p_license_number text,
  p_vehicle_id uuid default null,
  p_plate_number text default null,
  p_category_id uuid default null,
  p_is_verified boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_id uuid := public.get_main_org_id();
  v_driver_role_id uuid;
  v_client_role_id uuid;
  v_driver public.drivers%rowtype;
  v_veh_id uuid := p_vehicle_id;
begin
  if not public.is_any_admin() then
    raise exception 'Non autorisé';
  end if;
  if not public.is_super_admin() and public.is_user_super_admin(p_user_id) then
    raise exception 'Utilisateur introuvable';
  end if;
  if p_license_number is null or trim(p_license_number) = '' then
    raise exception 'Numéro de permis obligatoire';
  end if;

  select id into v_driver_role_id from public.roles where code = 'DRIVER';
  select id into v_client_role_id from public.roles where code = 'CLIENT';

  if v_client_role_id is not null then
    delete from public.organization_members
    where org_id = v_org_id and user_id = p_user_id and role_id = v_client_role_id;
  end if;

  insert into public.organization_members (org_id, user_id, role_id, status)
  values (v_org_id, p_user_id, v_driver_role_id, 'active')
  on conflict (org_id, user_id, role_id) do update set status = 'active', updated_at = now();

  insert into public.drivers (id, org_id, license_number, status, is_verified)
  values (p_user_id, v_org_id, trim(p_license_number), 'offline', coalesce(p_is_verified, true))
  on conflict (id) do update
    set license_number = trim(p_license_number),
        is_verified = coalesce(p_is_verified, public.drivers.is_verified),
        updated_at = now()
  returning * into v_driver;

  if v_veh_id is null and p_plate_number is not null and trim(p_plate_number) <> '' and p_category_id is not null then
    insert into public.vehicles (org_id, category_id, plate_number, status)
    values (v_org_id, p_category_id, upper(trim(p_plate_number)), 'active')
    on conflict (org_id, plate_number) do update set category_id = p_category_id, status = 'active', updated_at = now()
    returning id into v_veh_id;
  end if;

  if v_veh_id is not null then
    perform public.admin_assign_vehicle(p_user_id, v_veh_id);
  end if;

  return to_jsonb(v_driver);
end;
$$;

-- Ne pas divulguer les permissions exclusives via admin_set_user_role
create or replace function public.admin_set_user_role(
  p_user_id uuid,
  p_role_code text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_id uuid := public.get_main_org_id();
  v_role_id uuid;
begin
  if not public.is_super_admin() then
    raise exception 'Non autorisé';
  end if;
  if p_role_code not in ('CLIENT', 'DRIVER', 'FLEET_MANAGER', 'ADMIN', 'SUPER_ADMIN') then
    raise exception 'Rôle invalide';
  end if;
  if p_user_id = auth.uid() and p_role_code <> 'SUPER_ADMIN' then
    raise exception 'Impossible de rétrograder votre propre compte';
  end if;

  select id into v_role_id from public.roles where code = p_role_code;
  if v_role_id is null then
    raise exception 'Rôle introuvable';
  end if;

  delete from public.organization_members
  where org_id = v_org_id and user_id = p_user_id;

  insert into public.organization_members (org_id, user_id, role_id, status)
  values (v_org_id, p_user_id, v_role_id, 'active');

  if p_role_code = 'DRIVER' then
    insert into public.drivers (id, org_id, license_number, status, is_verified)
    values (p_user_id, v_org_id, 'À compléter', 'offline', false)
    on conflict (id) do nothing;
  end if;

  if p_role_code = 'FLEET_MANAGER' then
    insert into public.fleet_managers (id, org_id, company_name)
    values (p_user_id, v_org_id, '')
    on conflict (id) do nothing;
  end if;
end;
$$;
-- <<< END MIGRATION: 20261230000018_hide_super_admin.sql

-- >>> BEGIN MIGRATION: 20261231000019_fleet_workflow_live_map.sql
-- =============================================================================
-- Migration 0019 : Workflow de liaison Flotte avec validation PIN,
-- gestion véhicules flotte, versements chauffeurs et carte GPS temps réel
-- =============================================================================

-- 1. Colonnes / Tables métier Flotte
alter table public.vehicles
  add column if not exists fleet_manager_id uuid references public.fleet_managers(id) on delete set null;

create index if not exists idx_vehicles_fleet_manager
  on public.vehicles(fleet_manager_id)
  where fleet_manager_id is not null;

create table if not exists public.fleet_link_requests (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  driver_id uuid not null references public.drivers(id) on delete cascade,
  fleet_manager_id uuid not null references public.fleet_managers(id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  note text not null default '',
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_fleet_link_one_pending
  on public.fleet_link_requests(driver_id)
  where status = 'pending';

create index if not exists idx_fleet_link_manager_status
  on public.fleet_link_requests(fleet_manager_id, status, created_at desc);

drop trigger if exists trg_fleet_link_requests_updated_at on public.fleet_link_requests;
create trigger trg_fleet_link_requests_updated_at
  before update on public.fleet_link_requests
  for each row execute function public.update_updated_at_column();

alter table public.fleet_link_requests enable row level security;

drop policy if exists fleet_link_requests_select on public.fleet_link_requests;
create policy fleet_link_requests_select on public.fleet_link_requests
  for select to authenticated
  using (
    driver_id = auth.uid()
    or fleet_manager_id = auth.uid()
    or public.is_super_admin()
    or (public.is_any_admin() and not public.is_user_super_admin(driver_id))
  );

grant select on public.fleet_link_requests to authenticated;

create table if not exists public.fleet_payouts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  fleet_manager_id uuid not null references public.fleet_managers(id) on delete cascade,
  driver_id uuid not null references public.drivers(id) on delete cascade,
  amount numeric(14,2) not null check (amount > 0),
  currency text not null default 'MGA',
  payment_method text not null default 'cash'
    check (payment_method in ('cash', 'mvola', 'orange_money', 'airtel_money', 'bank_transfer')),
  reference text not null default '',
  note text not null default '',
  paid_at timestamptz not null default now(),
  status text not null default 'recorded'
    check (status in ('recorded', 'confirmed', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_fleet_payouts_manager_paid
  on public.fleet_payouts(fleet_manager_id, paid_at desc);

create index if not exists idx_fleet_payouts_driver
  on public.fleet_payouts(driver_id, paid_at desc);

drop trigger if exists trg_fleet_payouts_updated_at on public.fleet_payouts;
create trigger trg_fleet_payouts_updated_at
  before update on public.fleet_payouts
  for each row execute function public.update_updated_at_column();

alter table public.fleet_payouts enable row level security;

drop policy if exists fleet_payouts_select on public.fleet_payouts;
create policy fleet_payouts_select on public.fleet_payouts
  for select to authenticated
  using (
    fleet_manager_id = auth.uid()
    or driver_id = auth.uid()
    or public.is_super_admin()
    or (public.is_any_admin() and not public.is_user_super_admin(driver_id))
  );

grant select on public.fleet_payouts to authenticated;

-- 2. Table de localisation temps réel tous utilisateurs (Super Admin / Admin)
create table if not exists public.user_locations (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  accuracy_m double precision,
  heading double precision,
  speed_kmh double precision,
  updated_at timestamptz not null default now()
);

create index if not exists idx_user_locations_updated
  on public.user_locations(updated_at desc);

alter table public.user_locations enable row level security;

drop policy if exists user_locations_select on public.user_locations;
create policy user_locations_select on public.user_locations
  for select to authenticated
  using (
    user_id = auth.uid()
    or public.is_super_admin()
    or (public.is_any_admin() and not public.is_user_super_admin(user_id))
  );

drop policy if exists user_locations_upsert_own on public.user_locations;
create policy user_locations_upsert_own on public.user_locations
  for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists user_locations_update_own on public.user_locations;
create policy user_locations_update_own on public.user_locations
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

grant select, insert, update on public.user_locations to authenticated;

-- 3. Realtime sur les nouvelles tables
do $$
declare
  v_tbl text;
begin
  foreach v_tbl in array array['fleet_link_requests', 'fleet_payouts', 'user_locations'] loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = v_tbl
    ) then
      execute format('alter publication supabase_realtime add table public.%I', v_tbl);
    end if;
  end loop;
end $$;

-- 4. Mettre à jour handle_new_user : une clé PIN saisie à l'inscription crée une DEMANDE en attente
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_id uuid;
  v_requested_role text;
  v_role_id uuid;
  v_license text;
  v_plate text;
  v_cat_label text;
  v_cat_id uuid;
  v_veh_id uuid;
  v_fleet_key text;
  v_fleet_manager_id uuid;
  v_company_name text;
  v_driver_custom jsonb := '{}'::jsonb;
begin
  v_org_id := public.get_main_org_id();
  if v_org_id is null then
    insert into public.organizations (name)
    values ('NosyRide')
    returning id into v_org_id;
  end if;

  insert into public.profiles (id, email, first_name, last_name, phone, status)
  values (
    new.id,
    coalesce(new.email, new.id::text || '@nosyride.local'),
    left(trim(coalesce(new.raw_user_meta_data ->> 'first_name', '')), 80),
    left(trim(coalesce(new.raw_user_meta_data ->> 'last_name', '')), 80),
    nullif(left(trim(coalesce(new.raw_user_meta_data ->> 'phone', '')), 32), ''),
    'active'
  )
  on conflict (id) do nothing;

  -- Liste blanche stricte : jamais ADMIN ni SUPER_ADMIN via l'inscription publique
  v_requested_role := upper(trim(coalesce(new.raw_user_meta_data ->> 'account_type', 'CLIENT')));
  if v_requested_role not in ('CLIENT', 'DRIVER', 'FLEET_MANAGER') then
    v_requested_role := 'CLIENT';
  end if;

  select id into v_role_id from public.roles where code = v_requested_role limit 1;
  if v_role_id is null then
    select id into v_role_id from public.roles where code = 'CLIENT' limit 1;
    v_requested_role := 'CLIENT';
  end if;

  if v_role_id is not null then
    insert into public.organization_members (org_id, user_id, role_id, status)
    values (v_org_id, new.id, v_role_id, 'active')
    on conflict (org_id, user_id, role_id) do nothing;
  end if;

  if v_requested_role = 'FLEET_MANAGER' then
    v_company_name := left(trim(coalesce(new.raw_user_meta_data ->> 'company_name', '')), 120);
    insert into public.fleet_managers (id, org_id, company_name)
    values (new.id, v_org_id, v_company_name)
    on conflict (id) do nothing;
  end if;

  if v_requested_role = 'DRIVER' then
    v_license := coalesce(nullif(left(trim(coalesce(new.raw_user_meta_data ->> 'license_number', '')), 64), ''), 'À vérifier');
    v_plate := nullif(upper(left(trim(coalesce(new.raw_user_meta_data ->> 'desired_plate_number', '')), 32)), '');
    v_cat_label := nullif(left(trim(coalesce(new.raw_user_meta_data ->> 'desired_vehicle_type', '')), 64), '');
    v_fleet_key := nullif(upper(trim(coalesce(new.raw_user_meta_data ->> 'fleet_key', ''))), '');

    if v_cat_label is not null then
      v_driver_custom := v_driver_custom || jsonb_build_object('vehicule_souhaite', v_cat_label);
    end if;
    if v_plate is not null then
      v_driver_custom := v_driver_custom || jsonb_build_object('plaque_souhaitee', v_plate);
    end if;

    insert into public.drivers (id, org_id, license_number, status, is_verified, fleet_manager_id, custom_data)
    values (new.id, v_org_id, v_license, 'offline', false, null, v_driver_custom)
    on conflict (id) do nothing;

    -- Si une clé PIN de flotte est fournie : créer une demande EN ATTENTE de validation par le gestionnaire
    if v_fleet_key is not null then
      select id into v_fleet_manager_id
      from public.fleet_managers
      where upper(fleet_key) = v_fleet_key
      limit 1;

      if v_fleet_manager_id is not null then
        insert into public.fleet_link_requests (org_id, driver_id, fleet_manager_id, status)
        values (v_org_id, new.id, v_fleet_manager_id, 'pending')
        on conflict do nothing;
      end if;
    end if;

    if v_cat_label is not null then
      select id into v_cat_id
      from public.vehicle_categories
      where lower(label) = lower(v_cat_label)
         or lower(code) = lower(v_cat_label)
      limit 1;
    end if;

    if v_plate is not null and v_cat_id is not null then
      insert into public.vehicles (org_id, category_id, plate_number, status)
      values (v_org_id, v_cat_id, v_plate, 'active')
      on conflict (org_id, plate_number) do nothing
      returning id into v_veh_id;

      if v_veh_id is not null then
        insert into public.driver_vehicle_assignments (driver_id, vehicle_id, is_active)
        values (new.id, v_veh_id, true)
        on conflict do nothing;
      end if;
    end if;
  end if;

  return new;
end;
$$;

-- 5. get_driver_profile : inclure la demande en attente & le cumul de versements
create or replace function public.get_driver_profile()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_result jsonb;
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;

  select jsonb_build_object(
    'id', d.id,
    'first_name', p.first_name,
    'last_name', p.last_name,
    'email', p.email,
    'phone', p.phone,
    'avatar_url', p.avatar_url,
    'org_id', d.org_id,
    'license_number', d.license_number,
    'national_id_number', d.national_id_number,
    'rating', d.rating,
    'rating_count', d.rating_count,
    'status', d.status,
    'is_verified', d.is_verified,
    'custom_data', coalesce(d.custom_data, '{}'::jsonb),
    'category_id', vc.id,
    'category_label', vc.label,
    'category_icon', vc.icon_key,
    'fleet_manager', case
      when fm.id is not null then jsonb_build_object(
        'id', fm.id,
        'name', coalesce(nullif(trim(concat(fmp.first_name, ' ', fmp.last_name)), ''), fmp.email),
        'company_name', fm.company_name,
        'phone', fmp.phone,
        'email', fmp.email
      )
      else null
    end,
    'pending_fleet_request', (
      select jsonb_build_object(
        'id', r.id,
        'fleet_manager_id', r.fleet_manager_id,
        'company_name', rfm.company_name,
        'manager_name', coalesce(nullif(trim(concat(rfmp.first_name, ' ', rfmp.last_name)), ''), rfmp.email),
        'fleet_key', rfm.fleet_key,
        'status', r.status,
        'created_at', r.created_at
      )
      from public.fleet_link_requests r
      join public.fleet_managers rfm on rfm.id = r.fleet_manager_id
      join public.profiles rfmp on rfmp.id = rfm.id
      where r.driver_id = d.id
        and r.status = 'pending'
      order by r.created_at desc
      limit 1
    ),
    'fleet_payouts_total', coalesce((
      select sum(fp.amount)
      from public.fleet_payouts fp
      where fp.driver_id = d.id
        and fp.status <> 'cancelled'
    ), 0),
    'vehicle', case
      when v.id is not null then jsonb_build_object(
        'id', v.id,
        'brand', v.brand,
        'model', v.model,
        'color', v.color,
        'plate_number', v.plate_number
      )
      else null
    end
  )
  into v_result
  from public.drivers d
  join public.profiles p on p.id = d.id
  left join public.fleet_managers fm on fm.id = d.fleet_manager_id
  left join public.profiles fmp on fmp.id = fm.id
  left join public.driver_vehicle_assignments dva on dva.driver_id = d.id and dva.is_active = true
  left join public.vehicles v on v.id = dva.vehicle_id
  left join public.vehicle_categories vc on vc.id = v.category_id
  where d.id = v_uid;

  return v_result;
end;
$$;

-- 6. Liaison chauffeur -> gestionnaire par code PIN (EN ATTENTE de validation)
create or replace function public.driver_link_fleet_by_key(p_fleet_key text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_org_id uuid := public.get_main_org_id();
  v_clean_key text := upper(trim(coalesce(p_fleet_key, '')));
  v_driver public.drivers%rowtype;
  v_manager public.fleet_managers%rowtype;
  v_existing public.fleet_link_requests%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;
  if v_clean_key = '' then
    raise exception 'Veuillez saisir le code PIN de liaison du gestionnaire de flotte';
  end if;

  select * into v_driver from public.drivers where id = v_uid;
  if not found then
    raise exception 'Action réservée aux chauffeurs';
  end if;

  if v_driver.fleet_manager_id is not null then
    raise exception 'Vous êtes déjà lié à une flotte. Détachez-vous d''abord pour envoyer une nouvelle demande';
  end if;

  select * into v_manager
  from public.fleet_managers
  where upper(fleet_key) = v_clean_key
  limit 1;

  if not found then
    raise exception 'Code PIN introuvable. Vérifiez la saisie avec votre gestionnaire de flotte';
  end if;

  if v_manager.id = v_uid then
    raise exception 'Vous ne pouvez pas vous lier à votre propre compte';
  end if;

  select * into v_existing
  from public.fleet_link_requests
  where driver_id = v_uid and status = 'pending'
  limit 1;

  if found then
    if v_existing.fleet_manager_id = v_manager.id then
      raise exception 'Une demande de liaison est déjà en attente auprès de ce gestionnaire';
    end if;
    update public.fleet_link_requests
    set status = 'cancelled', updated_at = now()
    where id = v_existing.id;
  end if;

  insert into public.fleet_link_requests (org_id, driver_id, fleet_manager_id, status)
  values (v_org_id, v_uid, v_manager.id, 'pending');

  return public.get_driver_profile();
end;
$$;

create or replace function public.driver_cancel_fleet_request()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;

  update public.fleet_link_requests
  set status = 'cancelled', updated_at = now()
  where driver_id = v_uid
    and status = 'pending';

  return public.get_driver_profile();
end;
$$;

-- 7. Validation / refus par le gestionnaire de flotte (Recrutement)
create or replace function public.fleet_review_link_request(
  p_request_id uuid,
  p_decision text,
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_req public.fleet_link_requests%rowtype;
  v_driver public.drivers%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;
  if p_decision not in ('approved', 'rejected') then
    raise exception 'Décision invalide (approved ou rejected)';
  end if;

  select * into v_req
  from public.fleet_link_requests
  where id = p_request_id
  for update;

  if not found then
    raise exception 'Demande introuvable';
  end if;
  if v_req.fleet_manager_id <> v_uid and not public.is_super_admin() then
    raise exception 'Accès refusé';
  end if;
  if v_req.status <> 'pending' then
    raise exception 'Cette demande a déjà été traitée';
  end if;

  if p_decision = 'approved' then
    select * into v_driver from public.drivers where id = v_req.driver_id for update;
    if v_driver.fleet_manager_id is not null and v_driver.fleet_manager_id <> v_req.fleet_manager_id then
      update public.fleet_link_requests
      set status = 'rejected',
          note = 'Chauffeur déjà lié à une autre flotte',
          responded_at = now(),
          updated_at = now()
      where id = v_req.id;
      raise exception 'Ce chauffeur est déjà lié à une autre flotte';
    end if;

    update public.drivers
    set fleet_manager_id = v_req.fleet_manager_id,
        updated_at = now()
    where id = v_req.driver_id;

    update public.fleet_link_requests
    set status = 'approved',
        note = left(trim(coalesce(p_note, '')), 240),
        responded_at = now(),
        updated_at = now()
    where id = v_req.id;

    -- Annuler toute autre demande pendante éventuelle du chauffeur
    update public.fleet_link_requests
    set status = 'cancelled', updated_at = now()
    where driver_id = v_req.driver_id
      and id <> v_req.id
      and status = 'pending';
  else
    update public.fleet_link_requests
    set status = 'rejected',
        note = left(trim(coalesce(p_note, '')), 240),
        responded_at = now(),
        updated_at = now()
    where id = v_req.id;
  end if;

  return public.get_my_fleet_dashboard();
end;
$$;

-- 8. Gestion des véhicules appartenant à une flotte
create or replace function public.fleet_upsert_vehicle(
  p_id uuid default null,
  p_category_id uuid default null,
  p_plate_number text default null,
  p_brand text default '',
  p_model text default '',
  p_color text default '',
  p_status text default 'active'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_org_id uuid := public.get_main_org_id();
  v_role text;
  v_clean_plate text := upper(trim(coalesce(p_plate_number, '')));
  v_row public.vehicles%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;
  v_role := public.get_user_primary_role(v_uid);
  if v_role <> 'FLEET_MANAGER' and not public.is_super_admin() then
    raise exception 'Accès réservé aux gestionnaires de flotte';
  end if;
  if p_category_id is null then
    raise exception 'Veuillez choisir un type de véhicule';
  end if;
  if v_clean_plate = '' then
    raise exception 'La plaque d''immatriculation est obligatoire';
  end if;
  if p_status not in ('active', 'maintenance', 'inactive') then
    raise exception 'Statut véhicule invalide';
  end if;

  -- S'assurer que la fiche fleet_managers existe
  insert into public.fleet_managers (id, org_id, company_name)
  values (v_uid, v_org_id, '')
  on conflict (id) do nothing;

  if p_id is null then
    insert into public.vehicles (
      org_id, fleet_manager_id, category_id, plate_number, brand, model, color, status
    )
    values (
      v_org_id,
      v_uid,
      p_category_id,
      v_clean_plate,
      left(trim(coalesce(p_brand, '')), 60),
      left(trim(coalesce(p_model, '')), 60),
      left(trim(coalesce(p_color, '')), 40),
      p_status
    )
    returning * into v_row;
  else
    update public.vehicles
    set category_id = p_category_id,
        plate_number = v_clean_plate,
        brand = left(trim(coalesce(p_brand, '')), 60),
        model = left(trim(coalesce(p_model, '')), 60),
        color = left(trim(coalesce(p_color, '')), 40),
        status = p_status,
        updated_at = now()
    where id = p_id
      and (fleet_manager_id = v_uid or public.is_super_admin())
    returning * into v_row;

    if not found then
      raise exception 'Véhicule introuvable dans votre flotte';
    end if;
  end if;

  return to_jsonb(v_row);
end;
$$;

create or replace function public.fleet_assign_vehicle(
  p_vehicle_id uuid,
  p_driver_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_veh public.vehicles%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;

  select * into v_veh
  from public.vehicles
  where id = p_vehicle_id
    and (fleet_manager_id = v_uid or public.is_super_admin());

  if not found then
    raise exception 'Véhicule introuvable dans votre flotte';
  end if;

  if p_driver_id is not null and not exists (
    select 1 from public.drivers
    where id = p_driver_id
      and (fleet_manager_id = v_veh.fleet_manager_id or public.is_super_admin())
  ) then
    raise exception 'Ce chauffeur n''est pas lié et validé dans votre flotte';
  end if;

  -- Désactiver les anciennes affectations sur ce véhicule
  update public.driver_vehicle_assignments
  set is_active = false, ended_at = now()
  where vehicle_id = p_vehicle_id and is_active = true;

  if p_driver_id is not null then
    -- Désactiver les anciennes affectations actives du chauffeur
    update public.driver_vehicle_assignments
    set is_active = false, ended_at = now()
    where driver_id = p_driver_id and is_active = true;

    insert into public.driver_vehicle_assignments (driver_id, vehicle_id, is_active)
    values (p_driver_id, p_vehicle_id, true);
  end if;

  return public.get_my_fleet_dashboard();
end;
$$;

-- 9. Gestion des versements chauffeurs (par le gestionnaire de flotte)
create or replace function public.fleet_record_payout(
  p_driver_id uuid,
  p_amount numeric,
  p_payment_method text default 'cash',
  p_reference text default '',
  p_note text default '',
  p_status text default 'recorded'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_org_id uuid := public.get_main_org_id();
  v_driver public.drivers%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Le montant du versement doit être supérieur à 0 Ar';
  end if;
  if p_payment_method not in ('cash', 'mvola', 'orange_money', 'airtel_money', 'bank_transfer') then
    raise exception 'Mode de versement invalide';
  end if;
  if p_status not in ('recorded', 'confirmed') then
    raise exception 'Statut de versement invalide';
  end if;

  select * into v_driver
  from public.drivers
  where id = p_driver_id
    and (fleet_manager_id = v_uid or public.is_super_admin());

  if not found then
    raise exception 'Ce chauffeur n''est pas lié à votre flotte';
  end if;

  insert into public.fleet_payouts (
    org_id, fleet_manager_id, driver_id, amount, currency,
    payment_method, reference, note, status, paid_at
  )
  values (
    v_org_id,
    v_driver.fleet_manager_id,
    p_driver_id,
    round(p_amount, 2),
    'MGA',
    p_payment_method,
    left(trim(coalesce(p_reference, '')), 80),
    left(trim(coalesce(p_note, '')), 240),
    p_status,
    now()
  );

  return public.get_my_fleet_dashboard();
end;
$$;

create or replace function public.fleet_update_payout_status(
  p_payout_id uuid,
  p_status text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;
  if p_status not in ('recorded', 'confirmed', 'cancelled') then
    raise exception 'Statut de versement invalide';
  end if;

  update public.fleet_payouts
  set status = p_status, updated_at = now()
  where id = p_payout_id
    and (fleet_manager_id = v_uid or public.is_super_admin());

  if not found then
    raise exception 'Versement introuvable';
  end if;

  return public.get_my_fleet_dashboard();
end;
$$;

-- 10. Dashboard complet Gestionnaire de flotte (Recrutement, Chauffeurs, Véhicules, Versements, Carte)
create or replace function public.get_my_fleet_dashboard()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_org_id uuid := public.get_main_org_id();
  v_role text;
  v_manager public.fleet_managers%rowtype;
  v_drivers jsonb;
  v_pending jsonb;
  v_vehicles jsonb;
  v_payouts jsonb;
  v_stats jsonb;
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;

  v_role := public.get_user_primary_role(v_uid);
  if v_role not in ('FLEET_MANAGER', 'SUPER_ADMIN') then
    raise exception 'Accès réservé aux gestionnaires de flotte';
  end if;

  select * into v_manager from public.fleet_managers where id = v_uid;
  if not found then
    insert into public.fleet_managers (id, org_id, company_name)
    values (v_uid, v_org_id, '')
    returning * into v_manager;
  end if;

  -- Chauffeurs VALIDÉS uniquement
  select coalesce(
    jsonb_agg(row_to_json(q) order by
      case q.status when 'busy' then 1 when 'online' then 2 when 'offline' then 3 else 4 end asc,
      q.name asc
    ),
    '[]'::jsonb
  )
  into v_drivers
  from (
    select
      d.id,
      coalesce(nullif(trim(concat(p.first_name, ' ', p.last_name)), ''), p.email) as name,
      p.first_name,
      p.last_name,
      p.email,
      p.phone,
      p.avatar_url,
      d.license_number,
      d.rating,
      d.rating_count,
      d.status,
      d.is_verified,
      vc.label as category_label,
      vc.icon_key as category_icon,
      trim(concat(v.brand, ' ', v.model)) as vehicle_label,
      v.plate_number as vehicle_plate,
      (select count(*) from public.bookings b where b.driver_id = d.id and b.status = 'completed') as completed_rides,
      (select count(*) from public.bookings b where b.driver_id = d.id and b.status = 'completed' and b.completed_at >= date_trunc('day', now())) as today_rides,
      coalesce((select sum(t.amount) from public.transactions t join public.bookings b on b.id = t.booking_id where b.driver_id = d.id and t.type = 'payment'), 0) as gross_revenue,
      coalesce((select sum(t.net_amount) from public.transactions t join public.bookings b on b.id = t.booking_id where b.driver_id = d.id and t.type = 'payment'), 0) as net_earnings,
      coalesce((select sum(fp.amount) from public.fleet_payouts fp where fp.driver_id = d.id and fp.fleet_manager_id = v_manager.id and fp.status <> 'cancelled'), 0) as total_payouts,
      coalesce(dl.lat, ul.lat) as lat,
      coalesce(dl.lng, ul.lng) as lng,
      coalesce(dl.is_available, false) as is_available,
      greatest(dl.updated_at, ul.updated_at) as location_updated_at
    from public.drivers d
    join public.profiles p on p.id = d.id
    left join public.driver_vehicle_assignments dva on dva.driver_id = d.id and dva.is_active = true
    left join public.vehicles v on v.id = dva.vehicle_id
    left join public.vehicle_categories vc on vc.id = v.category_id
    left join public.driver_locations dl on dl.driver_id = d.id
    left join public.user_locations ul on ul.user_id = d.id
    where d.fleet_manager_id = v_manager.id
  ) q;

  -- Demandes de liaison en attente de validation (Recrutement)
  select coalesce(jsonb_agg(row_to_json(rq) order by rq.created_at desc), '[]'::jsonb)
  into v_pending
  from (
    select
      r.id,
      r.driver_id,
      coalesce(nullif(trim(concat(p.first_name, ' ', p.last_name)), ''), p.email) as driver_name,
      p.email,
      p.phone,
      p.avatar_url,
      d.license_number,
      d.is_verified,
      r.status,
      r.note,
      r.created_at
    from public.fleet_link_requests r
    join public.drivers d on d.id = r.driver_id
    join public.profiles p on p.id = d.id
    where r.fleet_manager_id = v_manager.id
      and r.status = 'pending'
  ) rq;

  -- Véhicules appartenant à cette flotte
  select coalesce(jsonb_agg(row_to_json(vq) order by vq.created_at desc), '[]'::jsonb)
  into v_vehicles
  from (
    select
      v.id,
      v.category_id,
      vc.label as category_label,
      vc.icon_key as category_icon,
      v.plate_number,
      v.brand,
      v.model,
      v.color,
      v.status,
      dva.driver_id,
      case when dp.id is not null
        then coalesce(nullif(trim(concat(dp.first_name, ' ', dp.last_name)), ''), dp.email)
        else null
      end as driver_name,
      v.created_at
    from public.vehicles v
    join public.vehicle_categories vc on vc.id = v.category_id
    left join public.driver_vehicle_assignments dva on dva.vehicle_id = v.id and dva.is_active = true
    left join public.profiles dp on dp.id = dva.driver_id
    where v.fleet_manager_id = v_manager.id
  ) vq;

  -- Versements récents
  select coalesce(jsonb_agg(row_to_json(pq) order by pq.paid_at desc), '[]'::jsonb)
  into v_payouts
  from (
    select
      fp.id,
      fp.driver_id,
      coalesce(nullif(trim(concat(dp.first_name, ' ', dp.last_name)), ''), dp.email) as driver_name,
      fp.amount,
      fp.currency,
      fp.payment_method,
      fp.reference,
      fp.note,
      fp.status,
      fp.paid_at,
      fp.created_at
    from public.fleet_payouts fp
    join public.profiles dp on dp.id = fp.driver_id
    where fp.fleet_manager_id = v_manager.id
    order by fp.paid_at desc
    limit 100
  ) pq;

  select jsonb_build_object(
    'total_drivers', (select count(*) from public.drivers where fleet_manager_id = v_manager.id),
    'online_drivers', (select count(*) from public.drivers where fleet_manager_id = v_manager.id and status = 'online'),
    'busy_drivers', (select count(*) from public.drivers where fleet_manager_id = v_manager.id and status = 'busy'),
    'offline_drivers', (select count(*) from public.drivers where fleet_manager_id = v_manager.id and status in ('offline', 'suspended')),
    'pending_requests_count', (select count(*) from public.fleet_link_requests where fleet_manager_id = v_manager.id and status = 'pending'),
    'vehicles_count', (select count(*) from public.vehicles where fleet_manager_id = v_manager.id),
    'total_rides', coalesce((
      select count(*) from public.bookings b
      join public.drivers d on d.id = b.driver_id
      where d.fleet_manager_id = v_manager.id and b.status = 'completed'
    ), 0),
    'today_rides', coalesce((
      select count(*) from public.bookings b
      join public.drivers d on d.id = b.driver_id
      where d.fleet_manager_id = v_manager.id
        and b.status = 'completed'
        and b.completed_at >= date_trunc('day', now())
    ), 0),
    'gross_revenue', coalesce((
      select sum(t.amount) from public.transactions t
      join public.bookings b on b.id = t.booking_id
      join public.drivers d on d.id = b.driver_id
      where d.fleet_manager_id = v_manager.id and t.type = 'payment'
    ), 0),
    'net_earnings', coalesce((
      select sum(t.net_amount) from public.transactions t
      join public.bookings b on b.id = t.booking_id
      join public.drivers d on d.id = b.driver_id
      where d.fleet_manager_id = v_manager.id and t.type = 'payment'
    ), 0),
    'total_payouts', coalesce((
      select sum(fp.amount) from public.fleet_payouts fp
      where fp.fleet_manager_id = v_manager.id and fp.status <> 'cancelled'
    ), 0)
  ) into v_stats;

  return jsonb_build_object(
    'manager', jsonb_build_object(
      'id', v_manager.id,
      'company_name', v_manager.company_name,
      'fleet_key', v_manager.fleet_key,
      'created_at', v_manager.created_at
    ),
    'stats', v_stats,
    'drivers', v_drivers,
    'pending_requests', v_pending,
    'vehicles', v_vehicles,
    'payouts', v_payouts
  );
end;
$$;

-- 11. Activité complète d'un chauffeur lié (courses + versements)
create or replace function public.fleet_get_driver_activity(p_driver_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_rides jsonb;
  v_payouts jsonb;
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;

  if not exists (
    select 1 from public.drivers
    where id = p_driver_id
      and (fleet_manager_id = v_uid or public.is_super_admin())
  ) then
    raise exception 'Vous n''êtes pas autorisé à consulter l''activité de ce chauffeur';
  end if;

  select coalesce(jsonb_agg(row_to_json(q) order by q.created_at desc), '[]'::jsonb)
  into v_rides
  from (
    select
      b.id,
      b.status,
      b.pickup_address,
      b.dropoff_address,
      b.distance_km,
      coalesce(b.final_price, b.estimated_price) as price,
      b.currency,
      b.payment_method,
      b.payment_status,
      vc.label as category_label,
      b.created_at,
      b.completed_at
    from public.bookings b
    join public.vehicle_categories vc on vc.id = b.category_id
    where b.driver_id = p_driver_id
    order by b.created_at desc
    limit 100
  ) q;

  select coalesce(jsonb_agg(row_to_json(pq) order by pq.paid_at desc), '[]'::jsonb)
  into v_payouts
  from (
    select
      fp.id,
      fp.amount,
      fp.currency,
      fp.payment_method,
      fp.reference,
      fp.note,
      fp.status,
      fp.paid_at,
      fp.created_at
    from public.fleet_payouts fp
    where fp.driver_id = p_driver_id
      and (fp.fleet_manager_id = v_uid or public.is_super_admin())
    order by fp.paid_at desc
    limit 100
  ) pq;

  return jsonb_build_object(
    'rides', v_rides,
    'payouts', v_payouts
  );
end;
$$;

-- 12. Mise à jour de la position GPS temps réel de tout utilisateur connecté
create or replace function public.update_my_live_location(
  p_lat double precision,
  p_lng double precision,
  p_accuracy_m double precision default null,
  p_heading double precision default null,
  p_speed_kmh double precision default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_org_id uuid := public.get_main_org_id();
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;
  if p_lat is null or p_lng is null or p_lat < -90 or p_lat > 90 or p_lng < -180 or p_lng > 180 then
    raise exception 'Coordonnées GPS invalides';
  end if;

  insert into public.user_locations (user_id, org_id, lat, lng, accuracy_m, heading, speed_kmh, updated_at)
  values (v_uid, v_org_id, p_lat, p_lng, p_accuracy_m, p_heading, p_speed_kmh, now())
  on conflict (user_id) do update
    set lat = excluded.lat,
        lng = excluded.lng,
        accuracy_m = excluded.accuracy_m,
        heading = excluded.heading,
        speed_kmh = excluded.speed_kmh,
        updated_at = now();
end;
$$;

-- 13. Carte temps réel Super Admin (Admins + Flottes + Chauffeurs + Clients)
--     et Administrateur (Flottes + Chauffeurs + Clients uniquement — jamais Super Admin ni autres Admins)
create or replace function public.admin_get_live_locations()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_is_sa boolean := public.is_super_admin();
  v_result jsonb;
begin
  if v_uid is null or not public.is_any_admin() then
    raise exception 'Non autorisé';
  end if;

  select coalesce(jsonb_agg(row_to_json(q) order by q.updated_at desc nulls last), '[]'::jsonb)
  into v_result
  from (
    select
      p.id,
      coalesce(nullif(trim(concat(p.first_name, ' ', p.last_name)), ''), p.email) as name,
      p.first_name,
      p.last_name,
      p.email,
      p.phone,
      p.avatar_url,
      public.get_user_primary_role(p.id) as role,
      p.status as profile_status,
      d.status as driver_status,
      vc.label as vehicle_type,
      v.plate_number as vehicle_plate,
      coalesce(dl.lat, ul.lat) as lat,
      coalesce(dl.lng, ul.lng) as lng,
      ul.accuracy_m,
      ul.speed_kmh,
      greatest(dl.updated_at, ul.updated_at) as updated_at
    from public.profiles p
    left join public.user_locations ul on ul.user_id = p.id
    left join public.drivers d on d.id = p.id
    left join public.driver_locations dl on dl.driver_id = p.id
    left join public.driver_vehicle_assignments dva on dva.driver_id = d.id and dva.is_active = true
    left join public.vehicles v on v.id = dva.vehicle_id
    left join public.vehicle_categories vc on vc.id = v.category_id
    where coalesce(dl.lat, ul.lat) is not null
      and coalesce(dl.lng, ul.lng) is not null
      and (
        v_is_sa
        or (
          not public.is_user_super_admin(p.id)
          and public.get_user_primary_role(p.id) in ('CLIENT', 'DRIVER', 'FLEET_MANAGER')
        )
      )
  ) q;

  return v_result;
end;
$$;

-- 14. Droits d'exécution stricts
revoke all on function public.driver_link_fleet_by_key(text) from public;
revoke all on function public.driver_cancel_fleet_request() from public;
revoke all on function public.fleet_review_link_request(uuid, text, text) from public;
revoke all on function public.fleet_upsert_vehicle(uuid, uuid, text, text, text, text, text) from public;
revoke all on function public.fleet_assign_vehicle(uuid, uuid) from public;
revoke all on function public.fleet_record_payout(uuid, numeric, text, text, text, text) from public;
revoke all on function public.fleet_update_payout_status(uuid, text) from public;
revoke all on function public.fleet_get_driver_activity(uuid) from public;
revoke all on function public.update_my_live_location(double precision, double precision, double precision, double precision, double precision) from public;
revoke all on function public.admin_get_live_locations() from public;

grant execute on function public.driver_link_fleet_by_key(text) to authenticated;
grant execute on function public.driver_cancel_fleet_request() to authenticated;
grant execute on function public.fleet_review_link_request(uuid, text, text) to authenticated;
grant execute on function public.fleet_upsert_vehicle(uuid, uuid, text, text, text, text, text) to authenticated;
grant execute on function public.fleet_assign_vehicle(uuid, uuid) to authenticated;
grant execute on function public.fleet_record_payout(uuid, numeric, text, text, text, text) to authenticated;
grant execute on function public.fleet_update_payout_status(uuid, text) to authenticated;
grant execute on function public.fleet_get_driver_activity(uuid) to authenticated;
grant execute on function public.update_my_live_location(double precision, double precision, double precision, double precision, double precision) to authenticated;
grant execute on function public.admin_get_live_locations() to authenticated;
-- <<< END MIGRATION: 20261231000019_fleet_workflow_live_map.sql

-- >>> BEGIN MIGRATION: 20261231000020_driver_own_vehicle.sql
-- =============================================================================
-- Migration 0020 : Déclaration du véhicule propre par le chauffeur
-- Les chauffeurs disposent de leur propre véhicule (Bajaja, Taxi, Moto, etc.).
-- L'administrateur vérifie et contrôle sans attribuer de véhicule.
-- =============================================================================

create or replace function public.driver_upsert_own_vehicle(
  p_category_id uuid,
  p_plate_number text,
  p_brand text default '',
  p_model text default '',
  p_color text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_org_id uuid := public.get_main_org_id();
  v_driver public.drivers%rowtype;
  v_clean_plate text := upper(trim(coalesce(p_plate_number, '')));
  v_existing_veh_id uuid;
  v_veh public.vehicles%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;

  select * into v_driver
  from public.drivers
  where id = v_uid;

  if not found then
    raise exception 'Action réservée aux comptes chauffeurs';
  end if;

  if p_category_id is null or not exists (
    select 1 from public.vehicle_categories where id = p_category_id and is_active = true
  ) then
    raise exception 'Veuillez choisir un type de véhicule valide (Bajaja, Taxi, Moto…)';
  end if;

  if v_clean_plate = '' then
    raise exception 'La plaque d''immatriculation est obligatoire';
  end if;

  v_org_id := coalesce(v_driver.org_id, v_org_id);

  -- Véhicule actuellement lié à ce chauffeur
  select dva.vehicle_id into v_existing_veh_id
  from public.driver_vehicle_assignments dva
  where dva.driver_id = v_uid
    and dva.is_active = true
  limit 1;

  if v_existing_veh_id is not null then
    select * into v_veh
    from public.vehicles
    where id = v_existing_veh_id;

    -- Empêcher un chauffeur de modifier un véhicule appartenant à une autre flotte
    if v_veh.fleet_manager_id is not null
       and (v_driver.fleet_manager_id is null or v_veh.fleet_manager_id <> v_driver.fleet_manager_id) then
      raise exception 'Ce véhicule appartient à un gestionnaire de flotte. Seul le gestionnaire peut le modifier.';
    end if;

    if exists (
      select 1 from public.vehicles
      where org_id = v_org_id
        and upper(plate_number) = v_clean_plate
        and id <> v_existing_veh_id
    ) then
      raise exception 'Cette plaque d''immatriculation est déjà utilisée par un autre véhicule.';
    end if;

    update public.vehicles
    set category_id = p_category_id,
        plate_number = v_clean_plate,
        brand = left(trim(coalesce(p_brand, '')), 60),
        model = left(trim(coalesce(p_model, '')), 60),
        color = left(trim(coalesce(p_color, '')), 40),
        updated_at = now()
    where id = v_existing_veh_id;
  else
    -- Vérifier si cette plaque existe déjà
    select * into v_veh
    from public.vehicles
    where org_id = v_org_id
      and upper(plate_number) = v_clean_plate
    limit 1;

    if found then
      -- Bloquer si le véhicule est déjà attribué à un autre chauffeur
      if exists (
        select 1 from public.driver_vehicle_assignments
        where vehicle_id = v_veh.id
          and is_active = true
          and driver_id <> v_uid
      ) then
        raise exception 'Cette plaque est déjà déclarée par un autre chauffeur.';
      end if;

      -- Bloquer si le véhicule appartient à un autre gestionnaire de flotte
      if v_veh.fleet_manager_id is not null
         and (v_driver.fleet_manager_id is null or v_veh.fleet_manager_id <> v_driver.fleet_manager_id) then
        raise exception 'Ce véhicule appartient à une autre flotte.';
      end if;

      update public.vehicles
      set category_id = p_category_id,
          brand = left(trim(coalesce(p_brand, '')), 60),
          model = left(trim(coalesce(p_model, '')), 60),
          color = left(trim(coalesce(p_color, '')), 40),
          status = 'active',
          updated_at = now()
      where id = v_veh.id;

      v_existing_veh_id := v_veh.id;
    else
      insert into public.vehicles (
        org_id, fleet_manager_id, category_id, plate_number, brand, model, color, status
      )
      values (
        v_org_id,
        v_driver.fleet_manager_id,
        p_category_id,
        v_clean_plate,
        left(trim(coalesce(p_brand, '')), 60),
        left(trim(coalesce(p_model, '')), 60),
        left(trim(coalesce(p_color, '')), 40),
        'active'
      )
      returning id into v_existing_veh_id;
    end if;

    insert into public.driver_vehicle_assignments (driver_id, vehicle_id, is_active)
    values (v_uid, v_existing_veh_id, true)
    on conflict do nothing;
  end if;

  return public.get_driver_profile();
end;
$$;

revoke all on function public.driver_upsert_own_vehicle(uuid, text, text, text, text) from public;
grant execute on function public.driver_upsert_own_vehicle(uuid, text, text, text, text) to authenticated;
-- <<< END MIGRATION: 20261231000020_driver_own_vehicle.sql

