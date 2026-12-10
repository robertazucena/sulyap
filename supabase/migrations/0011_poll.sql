-- Sulyap 2028 reader poll: unofficial, members only, national races first.
-- Positions are fixed rows; candidates are suggested from the news (newsroom ?step=candidates)
-- or added by an editor, and appear only once an editor approves them.
-- Who voted for whom is never readable by anyone but the member; the public sees totals only.

create table if not exists poll_positions (
  id text primary key,                         -- 'president', 'vp', 'senator'
  name text not null,
  seats int not null check (seats between 1 and 24),   -- how many a voter may pick
  sort int not null default 0,
  open boolean not null default true
);
insert into poll_positions (id, name, seats, sort) values
  ('president', 'President', 1, 1),
  ('vp', 'Vice President', 1, 2),
  ('senator', 'Senator', 12, 3)
on conflict (id) do nothing;
alter table poll_positions enable row level security;
drop policy if exists "read positions" on poll_positions;
create policy "read positions" on poll_positions for select using (true);
drop policy if exists "editors manage positions" on poll_positions;
create policy "editors manage positions" on poll_positions for update to authenticated using (is_editor()) with check (is_editor());
grant select on poll_positions to anon, authenticated;
grant update (open) on poll_positions to authenticated;

create table if not exists poll_candidates (
  id bigint generated always as identity primary key,
  position_id text not null references poll_positions (id),
  name text not null check (char_length(btrim(name)) between 2 and 80),
  party text check (party is null or char_length(party) <= 80),
  person_key text,                             -- portrait key from tools/people.py (e.g. p_sara)
  note text check (note is null or char_length(note) <= 300),   -- why suggested / editor note
  story_ids bigint[] not null default '{}',    -- Sulyap stories that support it
  declared boolean not null default false,     -- false: a potential candidate (floated in the news, not filed)
  status text not null default 'suggested' check (status in ('suggested', 'approved', 'withdrawn', 'rejected')),
  suggested_by text not null default 'editor', -- 'claude' or 'editor'
  sort int not null default 0,
  created_at timestamptz not null default now()
);
create unique index if not exists poll_candidates_once on poll_candidates (position_id, lower(btrim(name)));
alter table poll_candidates enable row level security;
drop policy if exists "read approved candidates" on poll_candidates;
create policy "read approved candidates" on poll_candidates for select using (status in ('approved', 'withdrawn') or is_editor());
drop policy if exists "editors manage candidates" on poll_candidates;
create policy "editors manage candidates" on poll_candidates for all to authenticated using (is_editor()) with check (is_editor());
grant select on poll_candidates to anon, authenticated;
grant insert, update, delete on poll_candidates to authenticated;

create table if not exists poll_votes (
  user_id uuid not null references members (user_id) on delete cascade,
  position_id text not null references poll_positions (id),
  candidate_id bigint not null references poll_candidates (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, candidate_id)
);
create index if not exists poll_votes_pos on poll_votes (position_id, candidate_id);
alter table poll_votes enable row level security;
drop policy if exists "members read own votes" on poll_votes;
create policy "members read own votes" on poll_votes for select to authenticated using (user_id = auth.uid());
grant select on poll_votes to authenticated;   -- writes go through poll_cast() only

-- Replace the member's picks for one position, all or nothing.
create or replace function poll_cast(p_position text, p_candidates bigint[]) returns void
language plpgsql security definer set search_path = public as $$
declare pos poll_positions; picks bigint[] := array(select distinct unnest(coalesce(p_candidates, '{}')));
begin
  if auth.uid() is null or not member_ok() then raise exception 'Verify your email before voting.'; end if;
  select * into pos from poll_positions where id = p_position;
  if not found then raise exception 'Unknown position.'; end if;
  if not pos.open then raise exception 'Voting for % is closed.', pos.name; end if;
  if cardinality(picks) > pos.seats then raise exception 'Pick at most % for %.', pos.seats, pos.name; end if;
  if exists (select 1 from unnest(picks) c where not exists (
       select 1 from poll_candidates k where k.id = c and k.position_id = p_position and k.status = 'approved'))
  then raise exception 'That candidate is not on the ballot.'; end if;
  delete from poll_votes where user_id = auth.uid() and position_id = p_position;
  insert into poll_votes (user_id, position_id, candidate_id) select auth.uid(), p_position, unnest(picks);
end $$;
revoke execute on function poll_cast(text, bigint[]) from public, anon;
grant execute on function poll_cast(text, bigint[]) to authenticated;

-- Totals only: votes per candidate and ballots per position (banned members don't count).
create or replace function poll_results() returns table (position_id text, candidate_id bigint, votes bigint, ballots bigint)
language sql stable security definer set search_path = public as $$
  with v as (select v.* from poll_votes v join members m on m.user_id = v.user_id and not m.banned),
       b as (select position_id, count(distinct user_id) n from v group by position_id)
  select k.position_id, k.id, count(v.user_id), coalesce(max(b.n), 0)
  from poll_candidates k left join v on v.candidate_id = k.id left join b on b.position_id = k.position_id
  where k.status in ('approved', 'withdrawn')
  group by k.position_id, k.id
$$;
revoke execute on function poll_results() from public;
grant execute on function poll_results() to anon, authenticated;

grant all on poll_positions, poll_candidates, poll_votes to service_role;
