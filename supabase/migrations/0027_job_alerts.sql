-- Sulyap Jobs: job alerts. A member turns one on from the Jobs page; it keeps the filters they had set.
-- Once a day (the `briefing` Edge Function, after 07:00 Manila) each member gets one short email listing the
-- jobs that are new since their last email and match those filters. No new jobs, no email.
-- Every email has a one-click "Stop job alerts" link (token); members can also turn it off on the Jobs page.

create table if not exists job_alerts (
  user_id uuid primary key references members (user_id) on delete cascade,
  q text check (q is null or char_length(q) <= 80),                       -- search words
  open_to text not null default 'all' check (open_to in ('all', 'ph', 'any')), -- Everyone / PH-based / Worldwide
  type text check (type is null or char_length(type) <= 40),
  field text check (field is null or char_length(field) <= 60),
  token uuid not null default gen_random_uuid() unique,
  created_at timestamptz not null default now(),
  last_sent_at timestamptz
);
alter table job_alerts enable row level security;
drop policy if exists "members read own job alert" on job_alerts;
create policy "members read own job alert" on job_alerts for select to authenticated using (user_id = auth.uid());
grant select (user_id, q, open_to, type, field, created_at, last_sent_at) on job_alerts to authenticated;
grant all on job_alerts to service_role;

-- turn on or change: one alert per member, saved with the filters they had on screen
create or replace function set_job_alert(p_q text, p_open_to text, p_type text, p_field text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not member_ok() then raise exception 'Confirm your email first.' using errcode = 'P0001'; end if;
  insert into job_alerts (user_id, q, open_to, type, field)
  values (auth.uid(), nullif(left(btrim(coalesce(p_q, '')), 80), ''), coalesce(nullif(p_open_to, ''), 'all'),
          nullif(left(coalesce(p_type, ''), 40), ''), nullif(left(coalesce(p_field, ''), 60), ''))
  on conflict (user_id) do update set q = excluded.q, open_to = excluded.open_to, type = excluded.type, field = excluded.field;
end $$;
create or replace function clear_job_alert() returns void language sql security definer set search_path = public as $$
  delete from job_alerts where user_id = auth.uid();
$$;
revoke execute on function set_job_alert(text, text, text, text), clear_job_alert() from public, anon;
grant execute on function set_job_alert(text, text, text, text), clear_job_alert() to authenticated;

-- for the Edge Function only: who to email (confirmed email, not blocked) and with which filters
create or replace function job_alert_recipients() returns table (
  user_id uuid, email text, q text, open_to text, type text, field text, token uuid, since timestamptz)
language sql stable security definer set search_path = public, auth as $$
  select a.user_id, u.email::text, a.q, a.open_to, a.type, a.field, a.token, coalesce(a.last_sent_at, a.created_at)
  from job_alerts a join auth.users u on u.id = a.user_id join members m on m.user_id = a.user_id
  where u.email_confirmed_at is not null and u.email is not null and not m.banned
$$;
revoke execute on function job_alert_recipients() from public, anon, authenticated;
grant execute on function job_alert_recipients() to service_role;

-- one row per Manila day once that day's alerts are claimed, so they can never go out twice
create table if not exists job_alert_log (
  day date primary key,
  alerts int not null default 0,
  sent int not null default 0,
  failed int not null default 0,
  at timestamptz not null default now()
);
alter table job_alert_log enable row level security; -- no policies: Edge Function only
grant all on job_alert_log to service_role;
