-- Sulyap: job bookkeeping + schedules for the newsroom Edge Function.

-- Last run per job; the function refuses to run again too soon (no public access: RLS on, no policies).
create table if not exists job_runs (
  job text primary key,
  last_run timestamptz not null
);
alter table job_runs enable row level security;

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Every 2 hours (on the hour, UTC): collect feeds, then free grouping + capped drafting.
select cron.schedule(
  'sulyap-newsroom', '0 */2 * * *',
  $$ select net.http_post(
       url := 'https://awtbdzniyopcwolvrmuc.supabase.co/functions/v1/newsroom',
       headers := '{"Content-Type": "application/json"}'::jsonb,
       body := '{}'::jsonb,
       timeout_milliseconds := 150000) $$
);

-- Service role (Edge Functions) needs explicit grants: project has no auto-grants.
grant usage on schema public to service_role; grant all on all tables in schema public to service_role; grant all on all sequences in schema public to service_role; grant execute on all functions in schema public to service_role;
