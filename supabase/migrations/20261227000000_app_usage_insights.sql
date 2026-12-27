-- App stats, in detail: what every screen of the app is used for, day by day,
-- and what goes wrong on people's devices.
--
-- Phones send totals per device, day and screen (composables/useUsageTracker.js).
-- Screens are route patterns such as "/book/:id"; nothing about a person's
-- books, searches or notes is ever sent. Sending a day again raises its totals
-- instead of adding to them, so a retry cannot count twice.
alter table public.app_activity
  add column if not exists sessions integer not null default 0,
  add column if not exists seconds integer not null default 0,
  add column if not exists hours integer[],
  add column if not exists os text,
  add column if not exists model text;

create table if not exists public.app_page_usage (
  device_id uuid not null,
  day date not null,
  page text not null,
  opens integer not null default 0,
  seconds integer not null default 0,
  exits integer not null default 0,
  load_ms integer not null default 0,
  loads integer not null default 0,
  primary key (device_id, day, page)
);
create index if not exists app_page_usage_day_idx on public.app_page_usage (day);

create table if not exists public.app_actions (
  device_id uuid not null,
  day date not null,
  page text not null,
  action text not null,
  count integer not null default 0,
  primary key (device_id, day, page, action)
);
create index if not exists app_actions_day_idx on public.app_actions (day);

create table if not exists public.app_crashes (
  id uuid primary key,
  device_id uuid not null,
  day date not null,
  happened_at timestamptz not null,
  kind text not null,
  page text not null,
  message text,
  stack text,
  app_version text,
  platform text,
  os text,
  model text
);
create index if not exists app_crashes_day_idx on public.app_crashes (day);
create index if not exists app_crashes_device_idx on public.app_crashes (device_id, day);

-- Closed to clients: written and read only through the functions below.
alter table public.app_page_usage enable row level security;
alter table public.app_actions enable row level security;
alter table public.app_crashes enable row level security;
revoke all on public.app_page_usage, public.app_actions, public.app_crashes from anon, authenticated;

create or replace function public.record_app_usage(p_device uuid, p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'utc')::date;
  v_version text := left(p_payload->>'version', 32);
  v_platform text := left(p_payload->>'platform', 16);
  v_os text := left(p_payload->>'os', 40);
  v_model text := left(p_payload->>'model', 60);
  entry jsonb;
  d date;
begin
  if p_device is null or jsonb_typeof(p_payload) is distinct from 'object' or length(p_payload::text) > 400000 then
    return;
  end if;

  for entry in
    select value from jsonb_array_elements(case when jsonb_typeof(p_payload->'days') = 'array' then p_payload->'days' else '[]'::jsonb end) limit 20
  loop
    if coalesce(entry->>'day', '') !~ '^\d{4}-\d{2}-\d{2}$' then continue; end if;
    d := (entry->>'day')::date;
    if d < today - 15 or d > today + 1 then continue; end if;

    insert into public.app_activity as a (device_id, day, user_id, app_version, platform, sessions, seconds, hours, os, model)
    values (
      p_device, d, auth.uid(), v_version, v_platform,
      least(greatest(coalesce((entry->>'sessions')::numeric, 0), 0), 1000)::int,
      least(greatest(coalesce((entry->>'seconds')::numeric, 0), 0), 86400)::int,
      (select array_agg(least(greatest(h.value::numeric, 0), 3600)::int order by h.ordinality)
         from jsonb_array_elements_text(case when jsonb_typeof(entry->'hours') = 'array' then entry->'hours' else '[]'::jsonb end) with ordinality h
         where h.ordinality <= 24),
      v_os, v_model
    )
    on conflict (device_id, day) do update set
      user_id = coalesce(excluded.user_id, a.user_id),
      app_version = coalesce(excluded.app_version, a.app_version),
      platform = coalesce(excluded.platform, a.platform),
      sessions = greatest(a.sessions, excluded.sessions),
      seconds = greatest(a.seconds, excluded.seconds),
      hours = case when excluded.seconds >= a.seconds then coalesce(excluded.hours, a.hours) else a.hours end,
      os = coalesce(excluded.os, a.os),
      model = coalesce(excluded.model, a.model);

    insert into public.app_page_usage as u (device_id, day, page, opens, seconds, exits, load_ms, loads)
    select p_device, d, p.page,
      max(least(greatest(coalesce(p.opens, 0), 0), 5000))::int,
      max(least(greatest(coalesce(p.seconds, 0), 0), 86400))::int,
      max(least(greatest(coalesce(p.exits, 0), 0), 5000))::int,
      max(least(greatest(coalesce(p.load_ms, 0), 0), 100000000))::int,
      max(least(greatest(coalesce(p.loads, 0), 0), 5000))::int
    from (
      select * from jsonb_to_recordset(case when jsonb_typeof(entry->'pages') = 'array' then entry->'pages' else '[]'::jsonb end)
        as r(page text, opens numeric, seconds numeric, exits numeric, load_ms numeric, loads numeric)
      limit 100
    ) p
    where p.page ~ '^/[A-Za-z0-9:_/-]{0,80}$'
    group by p.page
    on conflict (device_id, day, page) do update set
      opens = greatest(u.opens, excluded.opens),
      seconds = greatest(u.seconds, excluded.seconds),
      exits = greatest(u.exits, excluded.exits),
      load_ms = greatest(u.load_ms, excluded.load_ms),
      loads = greatest(u.loads, excluded.loads);

    insert into public.app_actions as t (device_id, day, page, action, count)
    select p_device, d, x.page, x.action, max(least(greatest(coalesce(x.count, 0), 0), 10000))::int
    from (
      select * from jsonb_to_recordset(case when jsonb_typeof(entry->'actions') = 'array' then entry->'actions' else '[]'::jsonb end)
        as r(page text, action text, count numeric)
      limit 1500
    ) x
    where x.page ~ '^/[A-Za-z0-9:_/-]{0,80}$' and x.action ~ '^[A-Za-z][A-Za-z0-9_ -]{0,47}$'
    group by x.page, x.action
    on conflict (device_id, day, page, action) do update set count = greatest(t.count, excluded.count);
  end loop;

  insert into public.app_crashes (id, device_id, day, happened_at, kind, page, message, stack, app_version, platform, os, model)
  select c.id, p_device, (c.at at time zone 'utc')::date, c.at, c.kind,
    case when c.page ~ '^/[A-Za-z0-9:_/-]{0,80}$' then c.page else '/unknown' end,
    left(c.message, 300), left(c.stack, 1500), left(coalesce(c.version, v_version), 32), v_platform, v_os, v_model
  from (
    select * from jsonb_to_recordset(case when jsonb_typeof(p_payload->'crashes') = 'array' then p_payload->'crashes' else '[]'::jsonb end)
      as r(id uuid, kind text, page text, message text, stack text, at timestamptz, version text)
    limit 20
  ) c
  where c.id is not null
    and c.kind in ('error', 'page-crash', 'native-crash', 'frozen', 'out-of-memory')
    and c.at between now() - interval '30 days' and now() + interval '1 day'
    and (select count(*) from public.app_crashes k where k.device_id = p_device and k.day >= today - 1) < 100
  on conflict (id) do nothing;

  -- Details are kept for thirteen months; an occasional call clears older ones.
  if random() < 0.01 then
    delete from public.app_page_usage where day < today - 400;
    delete from public.app_actions where day < today - 400;
    delete from public.app_crashes where day < today - 400;
  end if;
end;
$$;

-- Everything the App stats page shows for one stretch of days.
create or replace function public.app_insights(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  result jsonb;
  span integer := p_to - p_from + 1;
begin
  if not exists (select 1 from public.app_admins where user_id = auth.uid()) then
    raise exception 'App stats are only available to the app owner.' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or span < 1 or span > 800 then
    raise exception 'Choose a stretch of up to 800 days.' using errcode = '22023';
  end if;

  with act as materialized (select * from public.app_activity where day between p_from and p_to),
  before as materialized (select * from public.app_activity where day between p_from - span and p_from - 1),
  firsts as materialized (select device_id, min(day) as day from public.app_activity group by device_id),
  crash as materialized (select * from public.app_crashes where day between p_from and p_to),
  pg as (
    select page, sum(opens) as opens, sum(seconds) as seconds, sum(exits) as exits,
      sum(load_ms) as load_ms, sum(loads) as loads, count(distinct device_id) as devices
    from public.app_page_usage where day between p_from and p_to group by page
  ),
  pg_before as (
    select page, sum(opens) as opens from public.app_page_usage
    where day between p_from - span and p_from - 1 group by page
  ),
  pg_crash as (select page, count(*) as crashes from crash group by page)
  select jsonb_build_object(
    'generated_at', now(),
    'from', p_from,
    'to', p_to,
    'tracking_since', (select min(day) from public.app_activity),
    'detail_since', (select min(day) from public.app_page_usage),
    'all_time', jsonb_build_object(
      'devices', (select count(*) from firsts),
      'users', (select count(distinct user_id) from public.app_activity where user_id is not null),
      'accounts', (select count(*) from auth.users)
    ),
    'totals', (select jsonb_build_object(
      'devices', count(distinct device_id), 'users', count(distinct user_id),
      'sessions', coalesce(sum(sessions), 0), 'seconds', coalesce(sum(seconds), 0),
      'new_devices', (select count(*) from firsts where day between p_from and p_to),
      'returning_devices', count(distinct device_id) filter (where device_id in (select device_id from before)),
      'crashes', (select count(*) from crash),
      'crashed_devices', (select count(distinct device_id) from crash)
    ) from act),
    'previous', (select jsonb_build_object(
      'devices', count(distinct device_id), 'users', count(distinct user_id),
      'sessions', coalesce(sum(sessions), 0), 'seconds', coalesce(sum(seconds), 0),
      'new_devices', (select count(*) from firsts where day between p_from - span and p_from - 1),
      'crashes', (select count(*) from public.app_crashes where day between p_from - span and p_from - 1)
    ) from before),
    'daily', coalesce((select jsonb_agg(jsonb_build_object(
        'day', d.day, 'devices', d.devices, 'users', d.users, 'sessions', d.sessions, 'seconds', d.seconds,
        'new_devices', (select count(*) from firsts f where f.day = d.day),
        'crashes', (select count(*) from public.app_crashes k where k.day = d.day)
      ) order by d.day)
      from (
        -- One extra day in front, so the first day can be compared too.
        select day, count(*) as devices, count(distinct user_id) as users, sum(sessions) as sessions, sum(seconds) as seconds
        from public.app_activity where day between p_from - 1 and p_to group by day
      ) d), '[]'::jsonb),
    'pages', coalesce((select jsonb_agg(jsonb_build_object(
        'page', pg.page, 'opens', pg.opens, 'seconds', pg.seconds, 'exits', pg.exits,
        'load_ms', case when pg.loads > 0 then round(pg.load_ms::numeric / pg.loads) end,
        'devices', pg.devices, 'crashes', coalesce(c.crashes, 0), 'opens_before', coalesce(b.opens, 0)
      ) order by pg.opens desc, pg.page)
      from pg left join pg_crash c using (page) left join pg_before b on b.page = pg.page), '[]'::jsonb),
    'actions', coalesce((select jsonb_agg(jsonb_build_object('page', t.page, 'action', t.action, 'count', t.count, 'devices', t.devices) order by t.count desc)
      from (
        select page, action, sum(count) as count, count(distinct device_id) as devices
        from public.app_actions where day between p_from and p_to
        group by page, action order by sum(count) desc limit 400
      ) t), '[]'::jsonb),
    'hours', coalesce((select jsonb_agg(h.seconds order by h.hour) from (
        select x.ordinality as hour, sum(x.value) as seconds
        from act, unnest(act.hours) with ordinality as x(value, ordinality) group by x.ordinality
      ) h), '[]'::jsonb),
    'versions', coalesce((select jsonb_agg(jsonb_build_object('name', v.name, 'devices', v.devices) order by v.devices desc) from (
        select coalesce(app_version, 'Unknown') as name, count(*) as devices
        from (select distinct on (device_id) device_id, app_version from act order by device_id, day desc) l group by 1
      ) v), '[]'::jsonb),
    'platforms', coalesce((select jsonb_agg(jsonb_build_object('name', v.name, 'devices', v.devices) order by v.devices desc) from (
        select coalesce(os, case platform when 'android' then 'Android' when 'web' then 'Web' else 'Unknown' end) as name, count(*) as devices
        from (select distinct on (device_id) device_id, os, platform from act order by device_id, day desc) l group by 1
      ) v), '[]'::jsonb),
    'models', coalesce((select jsonb_agg(jsonb_build_object('name', v.name, 'devices', v.devices) order by v.devices desc) from (
        select model as name, count(distinct device_id) as devices from act where model is not null group by 1 order by 2 desc limit 30
      ) v), '[]'::jsonb),
    -- The same fault on many phones is one line, newest first.
    'crashes', coalesce((select jsonb_agg(jsonb_build_object(
        'kind', g.kind, 'page', g.page, 'message', g.message, 'stack', g.stack, 'count', g.count, 'devices', g.devices,
        'last_at', g.last_at, 'versions', g.versions, 'models', g.models
      ) order by g.last_at desc)
      from (
        select kind, page, message, (array_agg(stack order by happened_at desc))[1] as stack,
          count(*) as count, count(distinct device_id) as devices, max(happened_at) as last_at,
          array_agg(distinct app_version) filter (where app_version is not null) as versions,
          (array_agg(distinct model) filter (where model is not null))[1:6] as models
        from crash group by kind, page, message order by max(happened_at) desc limit 100
      ) g), '[]'::jsonb)
  ) into result;
  return result;
end;
$$;

revoke all on function public.record_app_usage(uuid, jsonb) from public;
revoke all on function public.app_insights(date, date) from public, anon;
grant execute on function public.record_app_usage(uuid, jsonb) to anon, authenticated;
grant execute on function public.app_insights(date, date) to authenticated;
