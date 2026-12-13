-- Editor's desk: the story's image is reviewed with the story.
--   photo_ok_at   the editor looked at the image and kept it ("Keep image")
--   held_at       the editor put the story on hold to discuss it with Claude in a Claude Code session;
--   hold_note     what they want to discuss. A held story is never on the site: holding a published story
--                 takes it down, and publishing clears the hold (so a note is never readable by readers).
alter table stories add column if not exists photo_ok_at timestamptz;
alter table stories add column if not exists held_at timestamptz;
alter table stories add column if not exists hold_note text check (hold_note is null or char_length(hold_note) <= 2000);
alter table stories drop constraint if exists stories_held_not_published;
alter table stories add constraint stories_held_not_published check (held_at is null or status <> 'published');
