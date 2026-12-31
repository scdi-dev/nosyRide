-- Migration 0016 : Choix du type de compte à l'inscription (Client / Chauffeur uniquement)
-- Sécurité stricte : ADMIN et SUPER_ADMIN ne sont jamais exposés ni attribuables via l'inscription publique.

RESET ROLE;

-- 1. Liste publique des rôles autorisés lors de la création de compte (jamais ADMIN ni SUPER_ADMIN)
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

-- 2. Trigger d'inscription sécurisé : accepte uniquement CLIENT ou DRIVER (liste blanche stricte)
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

  -- Liste blanche stricte : un utilisateur public ne peut jamais s'auto-attribuer ADMIN ou SUPER_ADMIN
  v_requested_role := upper(trim(coalesce(new.raw_user_meta_data->>'account_type', 'CLIENT')));
  if v_requested_role in ('CLIENT', 'DRIVER') then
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

    -- Si le compte créé est un chauffeur : créer la fiche chauffeur en attente de validation Admin
    if v_assigned_role = 'DRIVER' then
      v_license := coalesce(
        nullif(left(trim(coalesce(new.raw_user_meta_data->>'license_number', '')), 64), ''),
        'À compléter'
      );
      v_desired_type := nullif(left(trim(coalesce(new.raw_user_meta_data->>'desired_vehicle_type', '')), 64), '');
      v_desired_plate := nullif(upper(left(trim(coalesce(new.raw_user_meta_data->>'desired_plate_number', '')), 32)), '');

      if v_desired_type is not null then
        v_driver_custom := v_driver_custom || jsonb_build_object('vehicule_souhaite', v_desired_type);
      end if;
      if v_desired_plate is not null then
        v_driver_custom := v_driver_custom || jsonb_build_object('plaque_souhaitee', v_desired_plate);
      end if;

      insert into public.drivers (id, org_id, license_number, status, is_verified, custom_data)
      values (new.id, v_org_id, v_license, 'offline', false, v_driver_custom)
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
