-- Migration 0010 : Trigger handle_new_user, rattrapage comptes existants et RPC get_my_context

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_id uuid := public.get_main_org_id();
  v_client_role_id uuid;
begin
  insert into public.profiles (id, email, first_name, last_name, phone, status)
  values (
    new.id,
    coalesce(new.email, new.id::text || '@nosyride.local'),
    coalesce(new.raw_user_meta_data->>'first_name', ''),
    coalesce(new.raw_user_meta_data->>'last_name', ''),
    nullif(trim(coalesce(new.raw_user_meta_data->>'phone', '')), ''),
    'active'
  )
  on conflict (id) do nothing;

  if v_org_id is not null then
    select id into v_client_role_id from public.roles where code = 'CLIENT';
    if v_client_role_id is not null then
      insert into public.organization_members (org_id, user_id, role_id, status)
      values (v_org_id, new.id, v_client_role_id, 'active')
      on conflict (org_id, user_id, role_id) do nothing;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Rattrapage des comptes auth.users créés avant la migration
insert into public.profiles (id, email, first_name, last_name, phone, status)
select
  u.id,
  coalesce(u.email, u.id::text || '@nosyride.local'),
  coalesce(u.raw_user_meta_data->>'first_name', ''),
  coalesce(u.raw_user_meta_data->>'last_name', ''),
  nullif(trim(coalesce(u.raw_user_meta_data->>'phone', '')), ''),
  'active'
from auth.users u
on conflict (id) do nothing;

create or replace function public.get_my_context()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles%rowtype;
  v_role text := 'CLIENT';
  v_org_id uuid;
  v_driver public.drivers%rowtype;
  v_is_driver boolean := false;
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;

  select * into v_profile from public.profiles where id = v_uid;

  select r.code, om.org_id into v_role, v_org_id
  from public.organization_members om
  join public.roles r on r.id = om.role_id
  where om.user_id = v_uid and om.status = 'active'
  order by r.rank desc
  limit 1;

  v_role := coalesce(v_role, 'CLIENT');
  v_org_id := coalesce(v_org_id, public.get_main_org_id());

  select * into v_driver from public.drivers where id = v_uid;
  v_is_driver := found;

  return jsonb_build_object(
    'profile', to_jsonb(v_profile),
    'role', v_role,
    'org_id', v_org_id,
    'is_driver', v_is_driver,
    'driver_status', case when v_is_driver then v_driver.status else null end,
    'driver_verified', case when v_is_driver then v_driver.is_verified else false end,
    'is_admin', v_role in ('ADMIN', 'SUPER_ADMIN'),
    'is_super_admin', v_role = 'SUPER_ADMIN'
  );
end;
$$;

revoke all on function public.get_my_context() from public;
grant execute on function public.get_my_context() to authenticated;
