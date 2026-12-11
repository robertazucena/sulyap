-- Match new headlines against recent stories only.
-- The old versions (0003) looked each headline up in every article ever saved, so they slowed down as the archive
-- grew, and from 2026-12-11 18:00 (Manila) each run passed the 8-second limit and no stories were drafted.
-- Same inputs, same results: these pick the recent rows first and compare only those.

-- Pairs of recent, unassigned items from DIFFERENT outlets whose headlines look alike.
create or replace function candidate_pairs(since timestamptz, min_sim real default 0.30)
returns table (a_id bigint, b_id bigint, sim real)
language sql stable set search_path = public as $$
  with n as materialized (
    select id, source_id, title from articles where story_id is null and fetched_at >= since
  )
  select a.id, b.id, similarity(a.title, b.title)
  from n a join n b on a.id < b.id and a.source_id <> b.source_id
  where similarity(a.title, b.title) >= min_sim;
$$;

-- Recent, unassigned items that clearly match an item already in a recent story (attached for free).
create or replace function attach_matches(since timestamptz, story_since timestamptz, min_sim real default 0.45)
returns table (article_id bigint, story_id bigint, sim real)
language sql stable set search_path = public as $$
  with n as materialized (
    select a.id, a.source_id, a.title from articles a where a.story_id is null and a.fetched_at >= since
  ), o as materialized (
    select a.story_id, a.source_id, a.title
    from stories s join articles a on a.story_id = s.id
    where s.status in ('review', 'published') and s.created_at >= story_since
  )
  select distinct on (n.id) n.id, o.story_id, similarity(n.title, o.title)
  from n join o on o.source_id <> n.source_id
  where similarity(n.title, o.title) >= min_sim
  order by n.id, similarity(n.title, o.title) desc;
$$;

revoke execute on function candidate_pairs(timestamptz, real) from public, anon, authenticated;
revoke execute on function attach_matches(timestamptz, timestamptz, real) from public, anon, authenticated;
grant execute on function candidate_pairs(timestamptz, real) to service_role;
grant execute on function attach_matches(timestamptz, timestamptz, real) to service_role;
