-- =============================================================================
-- Migration 0020 : Déclaration du véhicule propre par le chauffeur
-- Les chauffeurs disposent de leur propre véhicule (Bajaja, Taxi, Moto, etc.).
-- L'administrateur vérifie et contrôle sans attribuer de véhicule.
-- =============================================================================

create or replace function public.driver_upsert_own_vehicle(
  p_category_id uuid,
  p_plate_number text,
  p_brand text default '',
  p_model text default '',
  p_color text default ''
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
  v_clean_plate text := upper(trim(coalesce(p_plate_number, '')));
  v_existing_veh_id uuid;
  v_veh public.vehicles%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;

  select * into v_driver
  from public.drivers
  where id = v_uid;

  if not found then
    raise exception 'Action réservée aux comptes chauffeurs';
  end if;

  if p_category_id is null or not exists (
    select 1 from public.vehicle_categories where id = p_category_id and is_active = true
  ) then
    raise exception 'Veuillez choisir un type de véhicule valide (Bajaja, Taxi, Moto…)';
  end if;

  if v_clean_plate = '' then
    raise exception 'La plaque d''immatriculation est obligatoire';
  end if;

  v_org_id := coalesce(v_driver.org_id, v_org_id);

  -- Véhicule actuellement lié à ce chauffeur
  select dva.vehicle_id into v_existing_veh_id
  from public.driver_vehicle_assignments dva
  where dva.driver_id = v_uid
    and dva.is_active = true
  limit 1;

  if v_existing_veh_id is not null then
    select * into v_veh
    from public.vehicles
    where id = v_existing_veh_id;

    -- Empêcher un chauffeur de modifier un véhicule appartenant à une autre flotte
    if v_veh.fleet_manager_id is not null
       and (v_driver.fleet_manager_id is null or v_veh.fleet_manager_id <> v_driver.fleet_manager_id) then
      raise exception 'Ce véhicule appartient à un gestionnaire de flotte. Seul le gestionnaire peut le modifier.';
    end if;

    if exists (
      select 1 from public.vehicles
      where org_id = v_org_id
        and upper(plate_number) = v_clean_plate
        and id <> v_existing_veh_id
    ) then
      raise exception 'Cette plaque d''immatriculation est déjà utilisée par un autre véhicule.';
    end if;

    update public.vehicles
    set category_id = p_category_id,
        plate_number = v_clean_plate,
        brand = left(trim(coalesce(p_brand, '')), 60),
        model = left(trim(coalesce(p_model, '')), 60),
        color = left(trim(coalesce(p_color, '')), 40),
        updated_at = now()
    where id = v_existing_veh_id;
  else
    -- Vérifier si cette plaque existe déjà
    select * into v_veh
    from public.vehicles
    where org_id = v_org_id
      and upper(plate_number) = v_clean_plate
    limit 1;

    if found then
      -- Bloquer si le véhicule est déjà attribué à un autre chauffeur
      if exists (
        select 1 from public.driver_vehicle_assignments
        where vehicle_id = v_veh.id
          and is_active = true
          and driver_id <> v_uid
      ) then
        raise exception 'Cette plaque est déjà déclarée par un autre chauffeur.';
      end if;

      -- Bloquer si le véhicule appartient à un autre gestionnaire de flotte
      if v_veh.fleet_manager_id is not null
         and (v_driver.fleet_manager_id is null or v_veh.fleet_manager_id <> v_driver.fleet_manager_id) then
        raise exception 'Ce véhicule appartient à une autre flotte.';
      end if;

      update public.vehicles
      set category_id = p_category_id,
          brand = left(trim(coalesce(p_brand, '')), 60),
          model = left(trim(coalesce(p_model, '')), 60),
          color = left(trim(coalesce(p_color, '')), 40),
          status = 'active',
          updated_at = now()
      where id = v_veh.id;

      v_existing_veh_id := v_veh.id;
    else
      insert into public.vehicles (
        org_id, fleet_manager_id, category_id, plate_number, brand, model, color, status
      )
      values (
        v_org_id,
        v_driver.fleet_manager_id,
        p_category_id,
        v_clean_plate,
        left(trim(coalesce(p_brand, '')), 60),
        left(trim(coalesce(p_model, '')), 60),
        left(trim(coalesce(p_color, '')), 40),
        'active'
      )
      returning id into v_existing_veh_id;
    end if;

    insert into public.driver_vehicle_assignments (driver_id, vehicle_id, is_active)
    values (v_uid, v_existing_veh_id, true)
    on conflict do nothing;
  end if;

  return public.get_driver_profile();
end;
$$;

revoke all on function public.driver_upsert_own_vehicle(uuid, text, text, text, text) from public;
grant execute on function public.driver_upsert_own_vehicle(uuid, text, text, text, text) to authenticated;
