-- Sulyap members: every reader account (email, Google or Facebook) gets a profile.
-- Membership is the base for member features: reader notes now, voting later.
create table if not exists members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 60),
  created_at timestamptz not null default now(),
  banned boolean not null default false    -- an editor can block a member from every member feature
);
alter table members enable row level security;
drop policy if exists "members read own profile" on members;
create policy "members read own profile" on members for select to authenticated using (user_id = auth.uid() or is_editor());
drop policy if exists "members rename themselves" on members;
create policy "members rename themselves" on members for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "editors manage members" on members;
create policy "editors manage members" on members for update to authenticated using (is_editor()) with check (is_editor());
grant select on members to authenticated;
grant update (display_name) on members to authenticated;
grant update (banned) on members to authenticated;  -- the editor policy above is what allows it

-- every new account becomes a member; the public name is first name + last initial
create or replace function members_on_signup() returns trigger language plpgsql security definer set search_path = public as $$
declare fname text := btrim(coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', split_part(new.email, '@', 1), 'Reader'));
        parts text[] := regexp_split_to_array(fname, '\s+');
begin
  insert into members (user_id, display_name)
  values (new.id, left(case when array_length(parts, 1) > 1 then parts[1] || ' ' || left(parts[array_length(parts, 1)], 1) || '.' else fname end, 60))
  on conflict (user_id) do nothing;
  return new;
end $$;
drop trigger if exists members_on_signup on auth.users;
create trigger members_on_signup after insert on auth.users for each row execute function members_on_signup();
revoke execute on function members_on_signup() from public, anon, authenticated;

-- a member in good standing: verified email (Google and Facebook arrive verified) and not banned
create or replace function member_ok() returns boolean language sql stable security definer set search_path = public, auth as $$
  select exists (select 1 from auth.users u join members m on m.user_id = u.id
                 where u.id = auth.uid() and u.email_confirmed_at is not null and not m.banned)
$$;
revoke execute on function member_ok() from public, anon;
grant execute on function member_ok() to authenticated;

-- notes: posted by members in good standing, under their member name
drop policy if exists "readers post notes" on reader_notes;
drop policy if exists "members post notes" on reader_notes;
create policy "members post notes" on reader_notes for insert to authenticated
  with check (user_id = auth.uid() and status = 'pending' and member_ok()
              and exists (select 1 from stories s where s.id = story_id and s.status = 'published'));
create or replace function reader_notes_name() returns trigger language plpgsql security definer set search_path = public as $$
begin
  select display_name into new.name from members where user_id = new.user_id;
  return new;
end $$;
drop trigger if exists reader_notes_name on reader_notes;
create trigger reader_notes_name before insert on reader_notes for each row execute function reader_notes_name();
revoke execute on function reader_notes_name() from public, anon, authenticated;

-- accounts created before membership existed (editors) become members too
insert into members (user_id, display_name)
select id, left(coalesce(raw_user_meta_data->>'full_name', split_part(email, '@', 1), 'Reader'), 60) from auth.users
on conflict (user_id) do nothing;
