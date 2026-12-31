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
