-- Sulyap: free (no-AI) grouping helpers used by the newsroom job.
-- Calibrated on real feeds 2026-12-09: headline similarity >= 0.45 = same event;
-- 0.30-0.45 = often the same event, sometimes only the same topic (Claude confirms those).
-- The % operator uses pg_trgm's default threshold, 0.30.

-- Pairs of unassigned items from DIFFERENT outlets whose headlines look alike.
create or replace function candidate_pairs(since timestamptz, min_sim real default 0.30)
returns table (a_id bigint, b_id bigint, sim real)
language sql stable set search_path = public as $$
  select a.id, b.id, similarity(a.title, b.title)
  from articles a
  join articles b on a.id < b.id and a.source_id <> b.source_id
  where a.story_id is null and b.story_id is null
    and a.fetched_at >= since and b.fetched_at >= since
    and a.title % b.title
    and similarity(a.title, b.title) >= min_sim;
$$;

-- Unassigned items that clearly match an item already in a recent story (attached for free).
create or replace function attach_matches(since timestamptz, story_since timestamptz, min_sim real default 0.45)
returns table (article_id bigint, story_id bigint, sim real)
language sql stable set search_path = public as $$
  select distinct on (n.id) n.id, s.id, similarity(n.title, o.title)
  from articles n
  join articles o on o.story_id is not null and o.source_id <> n.source_id and n.title % o.title
  join stories s on s.id = o.story_id and s.status in ('review', 'published') and s.created_at >= story_since
  where n.story_id is null and n.fetched_at >= since
    and similarity(n.title, o.title) >= min_sim
  order by n.id, similarity(n.title, o.title) desc;
$$;

revoke execute on function candidate_pairs(timestamptz, real) from public, anon, authenticated;
revoke execute on function attach_matches(timestamptz, timestamptz, real) from public, anon, authenticated;
grant execute on function candidate_pairs(timestamptz, real) to service_role;
grant execute on function attach_matches(timestamptz, timestamptz, real) to service_role;

-- Groups Claude already judged "not one event", so the same group is never paid for twice.
create table if not exists skipped_groups (
  sig text primary key,             -- sorted article ids
  created_at timestamptz not null default now()
);
alter table skipped_groups enable row level security;
grant all on skipped_groups to service_role;
