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
