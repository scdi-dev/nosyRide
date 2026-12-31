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
