-- Sulyap: archive backfill (real past articles, drafted day by day like the live job).
-- Archive articles are stored with fetched_at = their own published_at, so the live 2-hourly job
-- (which looks at the last 36 hours of fetched_at) never mixes a month of old items together.

-- Like candidate_pairs, but only inside one time window (one news day).
create or replace function candidate_pairs_window(since timestamptz, until timestamptz, min_sim real default 0.30)
returns table (a_id bigint, b_id bigint, sim real)
language sql stable set search_path = public as $$
  select a.id, b.id, similarity(a.title, b.title)
  from articles a
  join articles b on a.id < b.id and a.source_id <> b.source_id
  where a.story_id is null and b.story_id is null
    and a.fetched_at >= since and a.fetched_at < until
    and b.fetched_at >= since and b.fetched_at < until
    and a.title % b.title
    and similarity(a.title, b.title) >= min_sim;
$$;
revoke execute on function candidate_pairs_window(timestamptz, timestamptz, real) from public, anon, authenticated;
grant execute on function candidate_pairs_window(timestamptz, timestamptz, real) to service_role;

alter table stories add column if not exists archive boolean not null default false;
