-- 2028 reader poll: explicit consent before a member's first vote, and a way to withdraw it.
-- A member's picks reveal political opinions (sensitive personal information under the Data Privacy Act),
-- so the poll asks for a specific "I agree" before the first ballot is stored, records when it was given,
-- and lets the member remove every pick (and the consent) in one step from the poll page.

create table if not exists poll_consents (
  user_id uuid primary key references members (user_id) on delete cascade,
  agreed_at timestamptz not null default now(),
  notice text not null default '2026-12-13'   -- which wording of the notice the member agreed to
);
alter table poll_consents enable row level security;
drop policy if exists "members read own poll consent" on poll_consents;
create policy "members read own poll consent" on poll_consents for select to authenticated using (user_id = auth.uid());
grant select on poll_consents to authenticated;   -- writes go through poll_cast() and poll_forget() only
grant all on poll_consents to service_role;

-- Members who voted before this notice existed consented under the earlier policy ("by casting your vote").
-- Record that, dated to their first ballot, so they aren't locked out; the poll page still shows them the notice.
insert into poll_consents (user_id, agreed_at, notice)
select user_id, min(created_at), 'before-2026-12-13' from poll_votes group by user_id
on conflict (user_id) do nothing;

-- poll_cast with consent: p_consent true records the member's agreement (from the checkbox) before the vote.
create or replace function poll_cast(p_position text, p_candidates bigint[], p_consent boolean)
returns void language plpgsql security definer set search_path = public as $$
declare pos poll_positions; picks bigint[] := array(select distinct unnest(coalesce(p_candidates, '{}')));
begin
  if auth.uid() is null or not member_ok() then raise exception 'Verify your email before voting.'; end if;
  if p_consent then
    insert into poll_consents (user_id) values (auth.uid()) on conflict (user_id) do nothing;
  end if;
  -- removing picks never needs consent; storing them does
  if cardinality(picks) > 0 and not exists (select 1 from poll_consents where user_id = auth.uid()) then
    raise exception 'CONSENT: Tick the box to agree before you vote.';
  end if;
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
revoke execute on function poll_cast(text, bigint[], boolean) from public, anon;
grant execute on function poll_cast(text, bigint[], boolean) to authenticated;

-- The old two-argument form (pages still open from before this change) now goes through the consent check too.
create or replace function poll_cast(p_position text, p_candidates bigint[]) returns void
language sql security definer set search_path = public as $$ select poll_cast(p_position, p_candidates, false) $$;
revoke execute on function poll_cast(text, bigint[]) from public, anon;
grant execute on function poll_cast(text, bigint[]) to authenticated;

-- Withdraw consent: delete every pick in every race, and the consent record. The account stays.
create or replace function poll_forget() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  delete from poll_votes where user_id = auth.uid();
  delete from poll_consents where user_id = auth.uid();
end $$;
revoke execute on function poll_forget() from public, anon;
grant execute on function poll_forget() to authenticated;

notify pgrst, 'reload schema';
