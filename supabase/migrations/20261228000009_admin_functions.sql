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
