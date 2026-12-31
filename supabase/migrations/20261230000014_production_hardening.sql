-- Migration 0014 : Durcissement production (suppression confirmation démo, encaissement espèces vérifié)

-- 1. Retirer définitivement le raccourci de confirmation de paiement côté client
revoke all on function public.confirm_payment_demo(text) from public, authenticated, anon;
drop function if exists public.confirm_payment_demo(text);

-- 2. Confirmation explicite de l'encaissement espèces par le chauffeur assigné ou un admin
create or replace function public.confirm_cash_payment(p_booking_id uuid)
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

  select * into v_booking
  from public.bookings
  where id = p_booking_id
  for update;

  if not found then
    raise exception 'Course introuvable';
  end if;

  if v_booking.driver_id <> v_uid and not public.is_admin_of_org(v_booking.org_id) then
    raise exception 'Seul le chauffeur assigné ou un administrateur peut confirmer l''encaissement en espèces';
  end if;

  if v_booking.payment_method <> 'cash' then
    raise exception 'Cette course n''est pas réglée en espèces';
  end if;

  if v_booking.status not in ('in_progress', 'completed') then
    raise exception 'La course doit être en cours ou terminée pour confirmer l''encaissement';
  end if;

  if v_booking.payment_status = 'paid' then
    select * into v_intent
    from public.payment_intents
    where booking_id = p_booking_id and status = 'captured'
    order by captured_at desc nulls last, created_at desc
    limit 1;
    if found then
      return v_intent;
    end if;
    raise exception 'Cette course est déjà marquée comme payée';
  end if;

  v_amount := coalesce(v_booking.final_price, v_booking.estimated_price);

  select * into v_intent
  from public.payment_intents
  where booking_id = p_booking_id and provider = 'cash' and status = 'pending'
  order by created_at desc
  limit 1;

  if not found then
    v_ref := 'CASH-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 14));
    insert into public.payment_intents (booking_id, org_id, amount, currency, provider, provider_reference, status)
    values (v_booking.id, v_booking.org_id, v_amount, v_booking.currency, 'cash', v_ref, 'pending')
    returning * into v_intent;
  else
    update public.payment_intents
    set amount = v_amount,
        updated_at = now()
    where id = v_intent.id
    returning * into v_intent;
  end if;

  return public._capture_payment_intent(v_intent.id);
end;
$$;

revoke all on function public.confirm_cash_payment(uuid) from public;
grant execute on function public.confirm_cash_payment(uuid) to authenticated;
