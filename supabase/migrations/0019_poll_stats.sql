-- Owner dashboard: poll participation (counts only; never who chose whom).
create or replace function desk_poll_stats() returns json
language plpgsql stable security definer set search_path = public as $$
declare d timestamptz := date_trunc('day', now() at time zone 'Asia/Manila') at time zone 'Asia/Manila';
begin
  if not is_editor() then raise exception 'editors only' using errcode = '42501'; end if;
  return json_build_object(
    'voters',        (select count(distinct user_id) from poll_votes),
    'voters_today',  (select count(distinct user_id) from poll_votes where created_at >= d),
    'voters_week',   (select count(distinct user_id) from poll_votes where created_at >= d - interval '6 days'),
    'races', (select coalesce(json_agg(json_build_object('name', p.name, 'voters',
                (select count(distinct v.user_id) from poll_votes v where v.position_id = p.id)) order by p.sort), '[]')
              from poll_positions p),
    'daily', (select coalesce(json_agg(json_build_object('day', g::date, 'n',
               (select count(distinct user_id) from poll_votes where created_at >= g and created_at < g + interval '1 day')) order by g), '[]')
              from generate_series(d - interval '13 days', d, interval '1 day') g)
  );
end $$;
revoke execute on function desk_poll_stats() from public, anon;
grant execute on function desk_poll_stats() to authenticated;
