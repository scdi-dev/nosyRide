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
