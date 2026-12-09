-- Sulyap: the morning briefing email (double opt-in, one-click unsubscribe).
-- Sending happens in the `briefing` Edge Function; it does nothing until RESEND_API_KEY and BRIEFING_FROM are set.

alter table subscribers
  add column if not exists token uuid not null default gen_random_uuid(),
  add column if not exists confirm_sent_at timestamptz,
  add column if not exists confirmed_at timestamptz,
  add column if not exists last_sent_at timestamptz;
create unique index if not exists subscribers_token_key on subscribers (token);

-- Visitors may only give an email address: never a token, a confirmed flag or a send date.
revoke insert on subscribers from anon, authenticated;
grant insert (email) on subscribers to anon, authenticated;

-- One row per Manila day once that day's briefing is claimed, so it can never go out twice.
create table if not exists briefing_log (
  day date primary key,
  stories int not null default 0,
  sent int not null default 0,
  failed int not null default 0,
  at timestamptz not null default now()
);
alter table briefing_log enable row level security; -- no policies: Edge Function only
grant all on subscribers, briefing_log to service_role;

-- Every hour at :05 UTC: send pending confirmation emails; the digest itself goes once a day after 06:00 Manila.
select cron.schedule(
  'sulyap-briefing', '5 * * * *',
  $$ select net.http_post(
       url := 'https://awtbdzniyopcwolvrmuc.supabase.co/functions/v1/briefing',
       headers := '{"Content-Type": "application/json"}'::jsonb,
       body := '{}'::jsonb,
       timeout_milliseconds := 60000) $$
);
