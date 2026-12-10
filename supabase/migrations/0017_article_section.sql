-- Which section feed an item came from (sports, ent), so the newsroom can draft sports first.
alter table articles add column if not exists section text;
-- Newsroom every hour (was every 2 hours, then paused).
select cron.alter_job((select jobid from cron.job where jobname = 'sulyap-newsroom'), schedule := '0 * * * *', active := true);
