-- One-off clean-up: ten events that were published as more than one story (the newsroom now checks for this itself).
-- The outlets of each duplicate move to the story that stays; the duplicate is set to 'rejected' (hidden, not
-- deleted), with a note saying where it went. Safe to run twice.
do $$
declare m record;
begin
  for m in select * from (values
    (247, 244), (280, 244),             -- Hataw Pilipinas 35-0 Vietnam
    (253, 236),                         -- TNT sweeps Ginebra
    (255, 216),                         -- Spurs beat Grizzlies, NBA Cup
    (246, 233), (279, 233),             -- Eala v Tjen exhibition
    (215, 210), (219, 210), (221, 210), -- Supreme Court, impeachment vote threshold
    (230, 206),                         -- Raffy Lerma testimony
    (270, 224),                         -- Philippines-Vietnam logistics pact
    (284, 232),                         -- Senate passes 2027 budget
    (195, 188),                         -- Marcoleta bail denied
    (177, 171)                          -- Guevarra surrenders
  ) as v(dup, keep)
  loop
    -- only while the story that stays is still published
    continue when not exists (select 1 from stories where id = m.keep and status = 'published');
    -- story 215 had also picked up a different ruling (Jinggoy Estrada's plea): those items are let go, not moved
    update articles set story_id = case when title ilike '%jinggoy%' then null else m.keep end where story_id = m.dup;
    insert into member_saved (user_id, story_id, saved_at)
      select user_id, m.keep, saved_at from member_saved where story_id = m.dup on conflict do nothing;
    update stories set status = 'rejected', draft_notes = concat_ws(' ', draft_notes, 'Duplicate: merged into story ' || m.keep || '.')
      where id = m.dup and status <> 'rejected';
  end loop;
end $$;
