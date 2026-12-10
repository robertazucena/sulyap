-- Sports and entertainment drafts are published without waiting for an editor (newsroom AUTO_TOPICS),
-- for now, while those sections are thin. Readers must be told which briefs no editor has checked yet:
-- the public view adds `reviewed` (an editor approved it) so the site can label the others.
create or replace view public_stories with (security_invoker = true) as
select s.id, s.topic, s.region, s.place, s.scene, s.title, s.dek, s.brief, s.facts, s.published_at, s.updated_at,
  coalesce((select jsonb_agg(jsonb_build_object('outlet', src.name, 'url', a.url, 'at', a.published_at) order by a.published_at)
            from articles a join sources src on src.id = a.source_id where a.story_id = s.id), '[]'::jsonb) as outlets,
  coalesce((select jsonb_agg(jsonb_build_object('body', u.body, 'at', u.created_at) order by u.created_at desc)
            from story_updates u where u.story_id = s.id), '[]'::jsonb) as updates,
  s.reviewed_at is not null as reviewed
from stories s
where s.status = 'published';
grant select on public_stories to anon, authenticated;
