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
