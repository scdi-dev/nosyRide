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
