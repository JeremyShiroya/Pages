-- App stats (Settings → Developer → App stats).
--
-- One row per install per day it was opened. device_id is a random id made on
-- the phone the first time Pages runs; user_id is set only when someone is
-- signed in. Nothing else about the person or their library is sent.
create table if not exists public.app_activity (
  device_id uuid not null,
  day date not null default ((now() at time zone 'utc')::date),
  user_id uuid references auth.users (id) on delete set null,
  app_version text,
  platform text,
  primary key (device_id, day)
);

create index if not exists app_activity_day_idx on public.app_activity (day);

-- Closed to clients: rows are written and read only through the functions below.
alter table public.app_activity enable row level security;
revoke all on public.app_activity from anon, authenticated;

create or replace function public.record_app_activity(p_device uuid, p_version text default null, p_platform text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_device is null then
    return;
  end if;
  insert into public.app_activity (device_id, day, user_id, app_version, platform)
  values (
    p_device,
    (now() at time zone 'utc')::date,
    auth.uid(),
    left(p_version, 32),
    left(p_platform, 16)
  )
  on conflict (device_id, day) do update
    set user_id = coalesce(excluded.user_id, public.app_activity.user_id),
        app_version = coalesce(excluded.app_version, public.app_activity.app_version),
        platform = coalesce(excluded.platform, public.app_activity.platform);
end;
$$;

-- Totals only: counts of devices and signed-in accounts per window.
create or replace function public.app_stats()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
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
  );
$$;

revoke all on function public.record_app_activity(uuid, text, text) from public;
revoke all on function public.app_stats() from public;
grant execute on function public.record_app_activity(uuid, text, text) to anon, authenticated;
grant execute on function public.app_stats() to anon, authenticated;
