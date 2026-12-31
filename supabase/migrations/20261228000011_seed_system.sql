-- Migration 0011 : Données système NosyRide (organisation, rôles, permissions, catégories, grille MGA, commission 10 %)

-- Organisation principale NosyRide (Nosy Be)
insert into public.organizations (id, name, country_code, status, timezone, settings)
values (
  '11111111-1111-4111-8111-111111111111',
  'NosyRide',
  'MG',
  'active',
  'Indian/Antananarivo',
  jsonb_build_object('currency', 'MGA', 'center', jsonb_build_object('lat', -13.3159, 'lng', 48.2667))
)
on conflict (id) do update
  set name = excluded.name,
      country_code = excluded.country_code,
      timezone = excluded.timezone,
      settings = excluded.settings;

-- Rôles RBAC
insert into public.roles (code, label, rank)
values
  ('CLIENT', 'Client', 10),
  ('DRIVER', 'Chauffeur', 20),
  ('ADMIN', 'Administrateur', 80),
  ('SUPER_ADMIN', 'Super Administrateur', 100)
on conflict (code) do update
  set label = excluded.label,
      rank = excluded.rank;

-- Permissions
insert into public.permissions (code, description)
values
  ('bookings.create', 'Créer une réservation de course'),
  ('bookings.accept', 'Accepter une course en attente'),
  ('bookings.manage', 'Gérer toutes les courses'),
  ('drivers.verify', 'Vérifier ou suspendre des chauffeurs'),
  ('finance.refund', 'Enregistrer un remboursement'),
  ('settings.update', 'Modifier les paramètres de la plateforme')
on conflict (code) do nothing;

-- Liaison rôles <-> permissions
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
cross join public.permissions p
where r.code = 'SUPER_ADMIN'
on conflict do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.code in ('bookings.manage', 'drivers.verify', 'finance.refund', 'settings.update')
where r.code = 'ADMIN'
on conflict do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.code in ('bookings.create', 'bookings.accept')
where r.code = 'DRIVER'
on conflict do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.code in ('bookings.create')
where r.code = 'CLIENT'
on conflict do nothing;

-- Catégories de véhicules
insert into public.vehicle_categories (code, label, base_capacity, sort_order, is_active)
values
  ('STANDARD', 'Standard', 4, 1, true),
  ('COMFORT', 'Confort', 4, 2, true),
  ('VAN', 'Van', 8, 3, true)
on conflict (code) do update
  set label = excluded.label,
      base_capacity = excluded.base_capacity,
      sort_order = excluded.sort_order,
      is_active = excluded.is_active;

-- Grille tarifaire active en Ariary (MGA)
insert into public.pricing_rules (org_id, category_id, base_fare, per_km_rate, minimum_fare, currency)
select '11111111-1111-4111-8111-111111111111'::uuid, vc.id, v.base_fare, v.per_km_rate, v.minimum_fare, 'MGA'
from (values
  ('STANDARD', 3000::numeric, 1500::numeric, 5000::numeric),
  ('COMFORT', 5000::numeric, 2500::numeric, 8000::numeric),
  ('VAN', 8000::numeric, 3500::numeric, 12000::numeric)
) as v(code, base_fare, per_km_rate, minimum_fare)
join public.vehicle_categories vc on vc.code = v.code
where not exists (
  select 1 from public.pricing_rules pr
  where pr.org_id = '11111111-1111-4111-8111-111111111111'::uuid
    and pr.category_id = vc.id
    and pr.valid_to is null
);

-- Commission plateforme par défaut : 10 %
insert into public.platform_settings (key, value)
values ('commission_rate', jsonb_build_object('rate', 0.10))
on conflict (key) do nothing;
