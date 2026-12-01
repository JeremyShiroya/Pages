-- App stats are for the app's owner only. Admins are listed by account; the
-- check runs inside app_stats() itself, so the totals can no longer be read
-- with the app's public (anon) key.
create table if not exists public.app_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now()
);
alter table public.app_admins enable row level security;
revoke all on table public.app_admins from anon, authenticated;

-- Admins are added directly in the database (never by email in this public
-- repository): insert into public.app_admins (user_id) values ('<account id>');

create or replace function public.is_app_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.app_admins where user_id = auth.uid());
$$;

create or replace function public.app_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  if not exists (select 1 from public.app_admins where user_id = auth.uid()) then
    raise exception 'App stats are only available to the app owner.' using errcode = '42501';
  end if;

  with today as (select (now() at time zone 'utc')::date as d),
  windows as (
    select 'last_30_days' as label, (select d from today) - 29 as since union all
    select 'last_14_days', (select d from today) - 13 union all
    select 'last_7_days', (select d from today) - 6 union all
    select 'last_3_days', (select d from today) - 2 union all
    select 'this_month', date_trunc('month', (select d from today))::date
  )
  select jsonb_build_object(
    'generated_at', now(),
    'tracking_since', (select min(day) from public.app_activity),
    'devices_all_time', (select count(distinct device_id) from public.app_activity),
    'users_all_time', (select count(distinct user_id) from public.app_activity where user_id is not null),
    'accounts', (select count(*) from auth.users),
    'windows', (
      select jsonb_object_agg(w.label, jsonb_build_object(
        'since', w.since,
        'devices', (select count(distinct a.device_id) from public.app_activity a where a.day >= w.since),
        'users', (select count(distinct a.user_id) from public.app_activity a where a.day >= w.since and a.user_id is not null)
      ))
      from windows w
    )
  ) into result;
  return result;
end;
$$;

revoke all on function public.app_stats() from public, anon;
revoke all on function public.is_app_admin() from public, anon;
grant execute on function public.app_stats() to authenticated;
grant execute on function public.is_app_admin() to authenticated;
