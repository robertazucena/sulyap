-- Reader notes ("Your say"): readers sign in (email, Google or Facebook) to post; an editor approves
-- each note before other readers see it. Votes stay anonymous and on the reader's device.
create table reader_notes (
  id bigint generated always as identity primary key,
  story_id bigint not null references stories (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  body text not null check (char_length(btrim(body)) between 2 and 500),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references editors (user_id)
);
create index reader_notes_story on reader_notes (story_id, status, created_at desc);
create index reader_notes_queue on reader_notes (status, created_at);
alter table reader_notes enable row level security;

-- everyone reads approved notes; a reader also sees their own (pending ones show "awaiting review")
create policy "read approved notes" on reader_notes for select
  using (status = 'approved' or user_id = auth.uid() or is_editor());
-- signed-in readers post as themselves, always pending, only on published stories
create policy "readers post notes" on reader_notes for insert to authenticated
  with check (user_id = auth.uid() and status = 'pending'
              and exists (select 1 from stories s where s.id = story_id and s.status = 'published'));
create policy "readers delete own notes" on reader_notes for delete to authenticated using (user_id = auth.uid());
create policy "editors moderate notes" on reader_notes for update to authenticated using (is_editor()) with check (is_editor());

grant select on reader_notes to anon, authenticated;
grant insert (story_id, name, body) on reader_notes to authenticated;
grant delete on reader_notes to authenticated;
grant update (status, reviewed_at, reviewed_by) on reader_notes to authenticated;

-- at most 5 notes per reader per hour
create or replace function reader_notes_rate() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from reader_notes where user_id = new.user_id and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'Too many notes. Try again in an hour.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger reader_notes_rate before insert on reader_notes for each row execute function reader_notes_rate();
revoke execute on function reader_notes_rate() from public, anon, authenticated;

-- Only verified readers post: email sign-ups must click the confirmation link first
-- (Google and Facebook accounts arrive verified). Enforced here, whatever the dashboard setting.
create or replace function reader_verified() returns boolean language sql stable security definer set search_path = public, auth as $$
  select exists (select 1 from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null)
$$;
revoke execute on function reader_verified() from public, anon;
grant execute on function reader_verified() to authenticated;
drop policy "readers post notes" on reader_notes;
create policy "readers post notes" on reader_notes for insert to authenticated
  with check (user_id = auth.uid() and status = 'pending' and reader_verified()
              and exists (select 1 from stories s where s.id = story_id and s.status = 'published'));
