-- Story photos found once by the newsroom (supabase/functions/newsroom/photos.ts) and saved on the story, so
-- readers' browsers no longer ask Wikipedia themselves (Wikimedia refused those bursts and sports stories fell
-- back to venue photos). Sports order: player, game, moment, team; entertainment: the person or group.
--   photo             the chosen photo with its source page, photographer, licence, credit line,
--                     commercial-use permission and retrieval date; null when nothing fitted
--   photo_checked_at  when the newsroom last looked; null = not yet (the photo step takes these first)
alter table stories add column if not exists photo jsonb;
alter table stories add column if not exists photo_checked_at timestamptz;
create index if not exists stories_photo_todo on stories (published_at desc) where photo_checked_at is null and status = 'published';

-- Same view as 0014, with the photo added at the end.
create or replace view public_stories with (security_invoker = true) as
select s.id, s.topic, s.region, s.place, s.scene, s.title, s.dek, s.brief, s.facts, s.published_at, s.updated_at,
  coalesce((select jsonb_agg(jsonb_build_object('outlet', src.name, 'url', a.url, 'at', a.published_at) order by a.published_at)
            from articles a join sources src on src.id = a.source_id where a.story_id = s.id), '[]'::jsonb) as outlets,
  coalesce((select jsonb_agg(jsonb_build_object('body', u.body, 'at', u.created_at) order by u.created_at desc)
            from story_updates u where u.story_id = s.id), '[]'::jsonb) as updates,
  s.reviewed_at is not null as reviewed,
  s.photo,
  s.photo_checked_at is not null as photo_checked
from stories s
where s.status = 'published';
grant select on public_stories to anon, authenticated;

-- Every 15 minutes: the photo step alone, a few stories at a time, until every published story has been checked.
select cron.schedule(
  'sulyap-photos', '7,22,37,52 * * * *',
  $$ select net.http_post(
       url := 'https://awtbdzniyopcwolvrmuc.supabase.co/functions/v1/newsroom?step=photos',
       headers := '{"Content-Type": "application/json"}'::jsonb,
       body := '{}'::jsonb,
       timeout_milliseconds := 150000) $$
);
