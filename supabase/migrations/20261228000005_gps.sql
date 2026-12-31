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
