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
