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
