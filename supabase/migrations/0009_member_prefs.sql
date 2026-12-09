-- Member settings that follow the reader across devices: saved stories, day/night theme, edition.
alter table members add column if not exists theme text check (theme in ('light', 'dark')),
                    add column if not exists skin text check (skin in ('metal', 'print'));
grant update (theme, skin) on members to authenticated;

create table if not exists member_saved (
  user_id uuid not null default auth.uid() references members (user_id) on delete cascade,
  story_id bigint not null references stories (id) on delete cascade,
  saved_at timestamptz not null default now(),
  primary key (user_id, story_id)
);
alter table member_saved enable row level security;
drop policy if exists "members manage saved" on member_saved;
create policy "members manage saved" on member_saved for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, delete on member_saved to authenticated;
