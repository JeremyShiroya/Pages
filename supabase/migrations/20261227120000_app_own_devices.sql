-- App stats: keep the owner's own phones apart from everyone else's.
--
-- A device is the owner's when they have ever signed in on it, or when they
-- marked it themselves on the App stats page (a test build is a device of its
-- own and is often never signed in). Marking wins over signing in, both ways.
-- Only new functions and one small table: nothing recorded so far changes, and
-- apps that still call app_insights with two dates get every device as before.
create table if not exists public.app_own_devices (
  device_id uuid primary key,
  mine boolean not null,
  updated_at timestamptz not null default now()
);
alter table public.app_own_devices enable row level security;
revoke all on public.app_own_devices from anon, authenticated;

-- For the functions below only.
create or replace function public.app_owner_devices()
returns table (device_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select d.device_id from (
    select a.device_id from public.app_activity a where a.user_id in (select user_id from public.app_admins)
    union
    select o.device_id from public.app_own_devices o where o.mine
  ) d
  where not exists (select 1 from public.app_own_devices o where o.device_id = d.device_id and not o.mine);
$$;

-- Every device that ever checked in, so the owner can tell which are theirs.
-- It says whether the owner signed in on it, never who anyone else is.
create or replace function public.app_devices()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.app_admins where user_id = auth.uid()) then
    raise exception 'App stats are only available to the app owner.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(to_jsonb(d) order by d.mine desc, d.last_day desc, d.days desc, d.device_id)
    from (
      select a.device_id, min(a.day) as first_day, max(a.day) as last_day, count(*) as days,
        sum(a.sessions) as sessions, sum(a.seconds) as seconds,
        (array_agg(a.app_version order by a.day desc) filter (where a.app_version is not null))[1] as version,
        (array_agg(a.platform order by a.day desc) filter (where a.platform is not null))[1] as platform,
        (array_agg(a.os order by a.day desc) filter (where a.os is not null))[1] as os,
        (array_agg(a.model order by a.day desc) filter (where a.model is not null))[1] as model,
        a.device_id in (select o.device_id from public.app_owner_devices() o) as mine,
        coalesce(bool_or(a.user_id in (select user_id from public.app_admins)), false) as owner_signed_in
      from public.app_activity a group by a.device_id
      order by max(a.day) desc limit 1000
    ) d
  ), '[]'::jsonb);
end;
$$;

create or replace function public.app_set_own_device(p_device uuid, p_mine boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.app_admins where user_id = auth.uid()) then
    raise exception 'App stats are only available to the app owner.' using errcode = '42501';
  end if;
  if p_device is null or p_mine is null then
    raise exception 'Choose a device.' using errcode = '22023';
  end if;
  insert into public.app_own_devices (device_id, mine) values (p_device, p_mine)
  on conflict (device_id) do update set mine = excluded.mine, updated_at = now();
end;
$$;

-- app_insights gains a third argument: 'all', 'others' or 'mine'.
drop function if exists public.app_insights(date, date);
create or replace function public.app_insights(p_from date, p_to date, p_scope text default 'all')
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
  if p_scope is null or p_scope not in ('all', 'others', 'mine') then
    raise exception 'Choose all, others or mine.' using errcode = '22023';
  end if;

  -- The devices this answer is about; everything below reads only these.
  with own as materialized (select device_id from public.app_owner_devices()),
  activity as materialized (
    select a.* from public.app_activity a
    where p_scope = 'all' or (p_scope = 'mine') = (a.device_id in (select device_id from own))
  ),
  page_usage as materialized (
    select u.* from public.app_page_usage u
    where u.day between p_from - span and p_to
      and (p_scope = 'all' or (p_scope = 'mine') = (u.device_id in (select device_id from own)))
  ),
  crashes as materialized (
    select k.* from public.app_crashes k
    where k.day between p_from - span and p_to
      and (p_scope = 'all' or (p_scope = 'mine') = (k.device_id in (select device_id from own)))
  ),
  act as materialized (select * from activity where day between p_from and p_to),
  before as materialized (select * from activity where day between p_from - span and p_from - 1),
  firsts as materialized (select device_id, min(day) as day from activity group by device_id),
  crash as materialized (select * from crashes where day between p_from and p_to),
  pg as (
    select page, sum(opens) as opens, sum(seconds) as seconds, sum(exits) as exits,
      sum(load_ms) as load_ms, sum(loads) as loads, count(distinct device_id) as devices
    from page_usage where day between p_from and p_to group by page
  ),
  pg_before as (
    select page, sum(opens) as opens from page_usage
    where day between p_from - span and p_from - 1 group by page
  ),
  pg_crash as (select page, count(*) as crashes from crash group by page)
  select jsonb_build_object(
    'generated_at', now(),
    'from', p_from,
    'to', p_to,
    'scope', p_scope,
    'own_devices', (select count(*) from own),
    'tracking_since', (select min(day) from activity),
    'detail_since', (
      select min(u.day) from public.app_page_usage u
      where p_scope = 'all' or (p_scope = 'mine') = (u.device_id in (select device_id from own))
    ),
    'all_time', jsonb_build_object(
      'devices', (select count(*) from firsts),
      'users', (select count(distinct user_id) from activity where user_id is not null),
      'accounts', (
        select count(*) from auth.users a
        where p_scope = 'all' or (p_scope = 'mine') = (a.id in (select user_id from public.app_admins))
      )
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
      'crashes', (select count(*) from crashes where day between p_from - span and p_from - 1)
    ) from before),
    'daily', coalesce((select jsonb_agg(jsonb_build_object(
        'day', d.day, 'devices', d.devices, 'users', d.users, 'sessions', d.sessions, 'seconds', d.seconds,
        'new_devices', (select count(*) from firsts f where f.day = d.day),
        'crashes', (select count(*) from crashes k where k.day = d.day)
      ) order by d.day)
      from (
        -- One extra day in front, so the first day can be compared too.
        select day, count(*) as devices, count(distinct user_id) as users, sum(sessions) as sessions, sum(seconds) as seconds
        from activity where day between p_from - 1 and p_to group by day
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
        from public.app_actions x
        where day between p_from and p_to
          and (p_scope = 'all' or (p_scope = 'mine') = (x.device_id in (select device_id from own)))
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

revoke all on function public.app_owner_devices() from public, anon, authenticated;
revoke all on function public.app_devices() from public, anon;
revoke all on function public.app_set_own_device(uuid, boolean) from public, anon;
revoke all on function public.app_insights(date, date, text) from public, anon;
grant execute on function public.app_devices() to authenticated;
grant execute on function public.app_set_own_device(uuid, boolean) to authenticated;
grant execute on function public.app_insights(date, date, text) to authenticated;
