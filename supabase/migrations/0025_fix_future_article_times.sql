-- Correct article times that were stored in the future (found 2026-12-12).
-- Some Cebu Daily News and Philippine Daily Inquirer feed items give Manila time labelled as UTC,
-- so they were saved up to 8 hours ahead of when we fetched them. That made old stories look brand new
-- on the front page. The newsroom function now fixes these as it reads the feed; this fixes the rows already saved:
--   shift back 8 hours when that lands at or before the fetch time, otherwise use the fetch time.
-- Safe to run twice (a corrected row is no longer ahead of its fetch time).

update articles
set published_at = case
  when published_at - interval '8 hours' <= fetched_at + interval '5 minutes' then published_at - interval '8 hours'
  else fetched_at
end
where published_at > fetched_at + interval '5 minutes';
