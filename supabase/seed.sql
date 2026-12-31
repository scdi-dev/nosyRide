-- Seed de développement uniquement (NE PAS exécuter en production)
-- Crée 3 comptes auth.users (mot de passe : NosyRide2026!) et leurs profils/rôles NosyRide

do $$
declare
  v_org_id uuid := '11111111-1111-4111-8111-111111111111';
  v_admin_id uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  v_client_id uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  v_driver_id uuid := 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  v_std_cat_id uuid;
  v_super_role_id uuid;
  v_driver_role_id uuid;
  v_vehicle_id uuid;
begin
  select id into v_std_cat_id from public.vehicle_categories where code = 'STANDARD' limit 1;
  select id into v_super_role_id from public.roles where code = 'SUPER_ADMIN' limit 1;
  select id into v_driver_role_id from public.roles where code = 'DRIVER' limit 1;

  -- Comptes auth.users
  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
  )
  values
    (
      v_admin_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      'admin@nosyride.mg', crypt('NosyRide2026!', gen_salt('bf')),
      now(), '{"provider":"email","providers":["email"]}'::jsonb,
      '{"first_name":"Admin","last_name":"NosyRide","phone":"+261340000001"}'::jsonb,
      now(), now()
    ),
    (
      v_client_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      'client@nosyride.mg', crypt('NosyRide2026!', gen_salt('bf')),
      now(), '{"provider":"email","providers":["email"]}'::jsonb,
      '{"first_name":"Miora","last_name":"Rakoto","phone":"+261340000002"}'::jsonb,
      now(), now()
    ),
    (
      v_driver_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      'driver@nosyride.mg', crypt('NosyRide2026!', gen_salt('bf')),
      now(), '{"provider":"email","providers":["email"]}'::jsonb,
      '{"first_name":"Hery","last_name":"Andria","phone":"+261340000003"}'::jsonb,
      now(), now()
    )
  on conflict (id) do nothing;

  -- Rôle SUPER_ADMIN
  insert into public.organization_members (org_id, user_id, role_id, status)
  values (v_org_id, v_admin_id, v_super_role_id, 'active')
  on conflict (org_id, user_id, role_id) do nothing;

  -- Rôle DRIVER + profil chauffeur vérifié + véhicule Toyota Corolla AB-123-CD
  insert into public.organization_members (org_id, user_id, role_id, status)
  values (v_org_id, v_driver_id, v_driver_role_id, 'active')
  on conflict (org_id, user_id, role_id) do nothing;

  insert into public.drivers (id, org_id, license_number, status, is_verified)
  values (v_driver_id, v_org_id, 'MG-2026-000123', 'offline', true)
  on conflict (id) do nothing;

  insert into public.vehicles (org_id, category_id, plate_number, brand, model, color, status)
  values (v_org_id, v_std_cat_id, 'AB-123-CD', 'Toyota', 'Corolla', 'Blanc', 'active')
  on conflict (org_id, plate_number) do update set status = 'active'
  returning id into v_vehicle_id;

  insert into public.driver_vehicle_assignments (driver_id, vehicle_id, is_active)
  values (v_driver_id, v_vehicle_id, true)
  on conflict do nothing;
end;
$$;
