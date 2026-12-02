-- App stats: one device stays one device across "Clear data" / Reset.
--
-- Android builds now derive device_id from a salted hash of the app-scoped
-- ANDROID_ID, which survives a reset. The first check-in with that stable id
-- also sends the random id the phone used before (p_previous); its history is
-- folded into the stable id so the phone is not counted twice.
drop function if exists public.record_app_activity(uuid, text, text);

create or replace function public.record_app_activity(
  p_device uuid,
  p_version text default null,
  p_platform text default null,
  p_previous uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_device is null then
    return;
  end if;

  if p_previous is not null and p_previous <> p_device then
    -- Days already recorded under the stable id keep that row.
    update public.app_activity n
      set user_id = coalesce(n.user_id, o.user_id)
      from public.app_activity o
      where o.device_id = p_previous and n.device_id = p_device and n.day = o.day;
    delete from public.app_activity o
      where o.device_id = p_previous
        and exists (select 1 from public.app_activity n where n.device_id = p_device and n.day = o.day);
    update public.app_activity set device_id = p_device where device_id = p_previous;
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

revoke all on function public.record_app_activity(uuid, text, text, uuid) from public;
grant execute on function public.record_app_activity(uuid, text, text, uuid) to anon, authenticated;
