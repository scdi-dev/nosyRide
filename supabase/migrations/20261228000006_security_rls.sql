-- Migration 0006 : Sécurité, fonctions d'aide RBAC, RLS sur les 23 tables, GRANT minimaux et triggers d'audit

-- Fonctions d'aide RBAC (SECURITY DEFINER + search_path fixé)
create or replace function public.get_active_orgs()
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select distinct om.org_id
  from public.organization_members om
  where om.user_id = auth.uid()
    and om.status = 'active';
$$;

create or replace function public.is_super_admin()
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
    where om.user_id = auth.uid()
      and om.status = 'active'
      and r.code = 'SUPER_ADMIN'
  );
$$;

create or replace function public.is_any_admin()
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
    where om.user_id = auth.uid()
      and om.status = 'active'
      and r.code in ('SUPER_ADMIN', 'ADMIN')
  );
$$;

create or replace function public.is_admin_of_org(p_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_super_admin() or exists (
    select 1
    from public.organization_members om
    join public.roles r on r.id = om.role_id
    where om.user_id = auth.uid()
      and om.org_id = p_org_id
      and om.status = 'active'
      and r.code in ('SUPER_ADMIN', 'ADMIN')
  );
$$;

create or replace function public.is_org_member(p_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.organization_members om
    where om.user_id = auth.uid()
      and om.org_id = p_org_id
      and om.status = 'active'
  );
$$;

create or replace function public.is_org_driver(p_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.drivers d
    where d.id = auth.uid()
      and d.org_id = p_org_id
  );
$$;

create or replace function public.is_booking_participant(p_booking_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.bookings b
    where b.id = p_booking_id
      and (
        b.customer_id = auth.uid()
        or b.driver_id = auth.uid()
        or public.is_admin_of_org(b.org_id)
      )
  );
$$;

create or replace function public.can_view_profile(p_profile_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_profile_id = auth.uid()
    or public.is_any_admin()
    or exists (
      select 1
      from public.bookings b
      where (b.customer_id = auth.uid() and b.driver_id = p_profile_id)
         or (b.driver_id = auth.uid() and b.customer_id = p_profile_id)
    );
$$;

-- Trigger protection des champs sensibles de profiles (non-admin ne peut modifier ni status ni email)
create or replace function public.protect_profile_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_any_admin() then
    if new.status is distinct from old.status then
      raise exception 'Modification du statut interdite';
    end if;
    if new.email is distinct from old.email then
      raise exception 'Modification de l''email interdite';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_profile_fields on public.profiles;
create trigger trg_protect_profile_fields
  before update on public.profiles
  for each row execute function public.protect_profile_fields();

-- Trigger historique automatique des statuts de course
create or replace function public.log_booking_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.booking_status_history (booking_id, old_status, new_status, changed_by)
    values (
      new.id,
      case when tg_op = 'INSERT' then null else old.status end,
      new.status,
      auth.uid()
    );
  end if;
  return new;
end;
$$;

drop trigger if exists trg_log_booking_status on public.bookings;
create trigger trg_log_booking_status
  after insert or update of status on public.bookings
  for each row execute function public.log_booking_status();

-- Trigger audit append-only
create or replace function public.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_id uuid;
  v_record_id text;
  v_old jsonb;
  v_new jsonb;
begin
  v_old := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) else null end;
  v_new := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) else null end;
  v_record_id := coalesce(v_new->>'id', v_old->>'id', '');
  begin
    v_org_id := coalesce(nullif(v_new->>'org_id', ''), nullif(v_old->>'org_id', ''))::uuid;
  exception when others then
    v_org_id := null;
  end;

  insert into public.audit_logs (org_id, actor_id, table_name, record_id, action, old_data, new_data)
  values (v_org_id, auth.uid(), tg_table_name, v_record_id, tg_op, v_old, v_new);

  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_audit_bookings on public.bookings;
create trigger trg_audit_bookings
  after insert or update or delete on public.bookings
  for each row execute function public.audit_row_change();

drop trigger if exists trg_audit_drivers on public.drivers;
create trigger trg_audit_drivers
  after insert or update or delete on public.drivers
  for each row execute function public.audit_row_change();

drop trigger if exists trg_audit_payment_intents on public.payment_intents;
create trigger trg_audit_payment_intents
  after insert or update or delete on public.payment_intents
  for each row execute function public.audit_row_change();

drop trigger if exists trg_audit_organization_members on public.organization_members;
create trigger trg_audit_organization_members
  after insert or update or delete on public.organization_members
  for each row execute function public.audit_row_change();

-- Activation RLS sur les 23 tables métier
alter table public.organizations enable row level security;
alter table public.profiles enable row level security;
alter table public.roles enable row level security;
alter table public.permissions enable row level security;
alter table public.role_permissions enable row level security;
alter table public.organization_members enable row level security;
alter table public.audit_logs enable row level security;
alter table public.vehicle_categories enable row level security;
alter table public.vehicles enable row level security;
alter table public.drivers enable row level security;
alter table public.driver_vehicle_assignments enable row level security;
alter table public.bookings enable row level security;
alter table public.booking_offers enable row level security;
alter table public.booking_status_history enable row level security;
alter table public.booking_messages enable row level security;
alter table public.booking_ratings enable row level security;
alter table public.pricing_rules enable row level security;
alter table public.payment_intents enable row level security;
alter table public.transactions enable row level security;
alter table public.platform_settings enable row level security;
alter table public.driver_locations enable row level security;
alter table public.gps_traces enable row level security;
alter table public.gps_deduplication_log enable row level security;

-- Politiques RLS
-- organizations
drop policy if exists organizations_select on public.organizations;
create policy organizations_select on public.organizations for select to authenticated using (true);
drop policy if exists organizations_write on public.organizations;
create policy organizations_write on public.organizations for update to authenticated
  using (public.is_admin_of_org(id)) with check (public.is_admin_of_org(id));
drop policy if exists organizations_insert on public.organizations;
create policy organizations_insert on public.organizations for insert to authenticated
  with check (public.is_super_admin());
drop policy if exists organizations_delete on public.organizations;
create policy organizations_delete on public.organizations for delete to authenticated
  using (public.is_super_admin());

-- profiles
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (public.can_view_profile(id));
drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles for insert to authenticated
  with check (id = auth.uid());
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_any_admin())
  with check (id = auth.uid() or public.is_any_admin());

-- roles, permissions, role_permissions
drop policy if exists roles_select on public.roles;
create policy roles_select on public.roles for select to authenticated using (true);
drop policy if exists permissions_select on public.permissions;
create policy permissions_select on public.permissions for select to authenticated using (true);
drop policy if exists role_permissions_select on public.role_permissions;
create policy role_permissions_select on public.role_permissions for select to authenticated using (true);

-- organization_members
drop policy if exists org_members_select on public.organization_members;
create policy org_members_select on public.organization_members for select to authenticated
  using (user_id = auth.uid() or public.is_any_admin());

-- audit_logs
drop policy if exists audit_logs_select on public.audit_logs;
create policy audit_logs_select on public.audit_logs for select to authenticated
  using (public.is_super_admin());

-- vehicle_categories (public read)
drop policy if exists vehicle_categories_select on public.vehicle_categories;
create policy vehicle_categories_select on public.vehicle_categories for select to anon, authenticated using (true);
drop policy if exists vehicle_categories_all on public.vehicle_categories;
create policy vehicle_categories_all on public.vehicle_categories for all to authenticated
  using (public.is_any_admin()) with check (public.is_any_admin());

-- vehicles
drop policy if exists vehicles_select on public.vehicles;
create policy vehicles_select on public.vehicles for select to authenticated using (true);
drop policy if exists vehicles_all on public.vehicles;
create policy vehicles_all on public.vehicles for all to authenticated
  using (public.is_admin_of_org(org_id)) with check (public.is_admin_of_org(org_id));

-- drivers, driver_vehicle_assignments
drop policy if exists drivers_select on public.drivers;
create policy drivers_select on public.drivers for select to authenticated using (true);
drop policy if exists dva_select on public.driver_vehicle_assignments;
create policy dva_select on public.driver_vehicle_assignments for select to authenticated using (true);

-- bookings
drop policy if exists bookings_select on public.bookings;
create policy bookings_select on public.bookings for select to authenticated
  using (
    customer_id = auth.uid()
    or driver_id = auth.uid()
    or public.is_admin_of_org(org_id)
    or (
      driver_id is null
      and status in ('requested', 'offered')
      and public.is_org_driver(org_id)
    )
  );

-- booking_offers
drop policy if exists booking_offers_select on public.booking_offers;
create policy booking_offers_select on public.booking_offers for select to authenticated
  using (driver_id = auth.uid() or public.is_booking_participant(booking_id));

-- booking_status_history
drop policy if exists booking_status_history_select on public.booking_status_history;
create policy booking_status_history_select on public.booking_status_history for select to authenticated
  using (public.is_booking_participant(booking_id));

-- booking_messages
drop policy if exists booking_messages_select on public.booking_messages;
create policy booking_messages_select on public.booking_messages for select to authenticated
  using (public.is_booking_participant(booking_id));
drop policy if exists booking_messages_insert on public.booking_messages;
create policy booking_messages_insert on public.booking_messages for insert to authenticated
  with check (sender_id = auth.uid() and public.is_booking_participant(booking_id));
drop policy if exists booking_messages_update on public.booking_messages;
create policy booking_messages_update on public.booking_messages for update to authenticated
  using (public.is_booking_participant(booking_id))
  with check (public.is_booking_participant(booking_id));

-- booking_ratings
drop policy if exists booking_ratings_select on public.booking_ratings;
create policy booking_ratings_select on public.booking_ratings for select to authenticated
  using (public.is_booking_participant(booking_id) or public.is_any_admin());

-- pricing_rules
drop policy if exists pricing_rules_select on public.pricing_rules;
create policy pricing_rules_select on public.pricing_rules for select to authenticated using (true);
drop policy if exists pricing_rules_all on public.pricing_rules;
create policy pricing_rules_all on public.pricing_rules for all to authenticated
  using (public.is_admin_of_org(org_id)) with check (public.is_admin_of_org(org_id));

-- payment_intents, transactions
drop policy if exists payment_intents_select on public.payment_intents;
create policy payment_intents_select on public.payment_intents for select to authenticated
  using (public.is_admin_of_org(org_id) or public.is_booking_participant(booking_id));
drop policy if exists transactions_select on public.transactions;
create policy transactions_select on public.transactions for select to authenticated
  using (
    public.is_admin_of_org(org_id)
    or (booking_id is not null and public.is_booking_participant(booking_id))
  );

-- platform_settings
drop policy if exists platform_settings_select on public.platform_settings;
create policy platform_settings_select on public.platform_settings for select to authenticated using (true);

-- driver_locations (coordonnées anonymisées des véhicules sur la carte)
drop policy if exists driver_locations_select on public.driver_locations;
create policy driver_locations_select on public.driver_locations for select to authenticated using (true);

-- Privilèges SQL (moindre privilège)
grant usage on schema public to anon, authenticated, service_role;
revoke all on all tables in schema public from anon, authenticated;

grant select on public.vehicle_categories to anon;
grant select on
  public.organizations,
  public.profiles,
  public.roles,
  public.permissions,
  public.role_permissions,
  public.organization_members,
  public.audit_logs,
  public.vehicle_categories,
  public.vehicles,
  public.drivers,
  public.driver_vehicle_assignments,
  public.bookings,
  public.booking_offers,
  public.booking_status_history,
  public.booking_messages,
  public.booking_ratings,
  public.pricing_rules,
  public.payment_intents,
  public.transactions,
  public.platform_settings,
  public.driver_locations
to authenticated;

grant insert, update, delete on
  public.organizations,
  public.vehicle_categories,
  public.vehicles,
  public.pricing_rules
to authenticated;

grant insert, update on public.profiles to authenticated;
grant insert (booking_id, sender_id, content) on public.booking_messages to authenticated;
grant update (read_at) on public.booking_messages to authenticated;

-- Droits d'exécution des helpers
revoke all on function public.get_active_orgs() from public;
revoke all on function public.is_super_admin() from public;
revoke all on function public.is_any_admin() from public;
revoke all on function public.is_admin_of_org(uuid) from public;
revoke all on function public.is_org_member(uuid) from public;
revoke all on function public.is_org_driver(uuid) from public;
revoke all on function public.is_booking_participant(uuid) from public;
revoke all on function public.can_view_profile(uuid) from public;

grant execute on function public.get_active_orgs() to authenticated;
grant execute on function public.is_super_admin() to authenticated;
grant execute on function public.is_any_admin() to authenticated;
grant execute on function public.is_admin_of_org(uuid) to authenticated;
grant execute on function public.is_org_member(uuid) to authenticated;
grant execute on function public.is_org_driver(uuid) to authenticated;
grant execute on function public.is_booking_participant(uuid) to authenticated;
grant execute on function public.can_view_profile(uuid) to authenticated;
