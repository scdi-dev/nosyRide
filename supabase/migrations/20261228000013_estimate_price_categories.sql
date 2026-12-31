-- Migration 0013 : estimate_price multi-catégories
-- Sans filtre de catégorie (p_category_id IS NULL), retourne une ligne par catégorie active triée par sort_order.
-- Avec p_category_id fourni, retourne uniquement cette catégorie (erreur explicite si introuvable).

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

  if p_category_id is not null and not exists (
    select 1 from public.vehicle_categories vc
    where vc.id = p_category_id and vc.is_active = true
  ) then
    raise exception 'Catégorie de véhicule introuvable';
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

revoke all on function public.estimate_price(double precision, double precision, double precision, double precision, uuid) from public;
grant execute on function public.estimate_price(double precision, double precision, double precision, double precision, uuid) to anon, authenticated;
