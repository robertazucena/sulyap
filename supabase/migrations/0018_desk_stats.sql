-- Editor desk "Stats" tab: sign-up and activity counts (editors only; counts, no personal data).
create or replace function desk_stats() returns json
language plpgsql stable security definer set search_path = public, auth as $$
declare d timestamptz := date_trunc('day', now() at time zone 'Asia/Manila') at time zone 'Asia/Manila';
begin
  if not is_editor() then raise exception 'editors only' using errcode = '42501'; end if;
  return json_build_object(
    'members_total',     (select count(*) from members),
    'members_today',     (select count(*) from members where created_at >= d),
    'members_week',      (select count(*) from members where created_at >= d - interval '6 days'),
    'members_verified',  (select count(*) from auth.users u join members m on m.user_id = u.id where u.email_confirmed_at is not null),
    'voters',            (select count(distinct user_id) from poll_votes),
    'notes_total',       (select count(*) from reader_notes),
    'briefing_total',    (select count(*) from subscribers where confirmed),
    'briefing_week',     (select count(*) from subscribers where confirmed and created_at >= d - interval '6 days'),
    'daily', (select coalesce(json_agg(json_build_object('day', g::date, 'n',
               (select count(*) from members where created_at >= g and created_at < g + interval '1 day')) order by g), '[]')
              from generate_series(d - interval '13 days', d, interval '1 day') g)
  );
end $$;
revoke execute on function desk_stats() from public, anon;
grant execute on function desk_stats() to authenticated;
