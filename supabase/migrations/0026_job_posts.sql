-- Sulyap Jobs: "Post a job". Anyone can send an opening (no sign-in); it waits for an editor, like everything else.
-- Approved posts show on the Jobs page next to the job-site listings until the apply-by date, or for 60 days.
-- The poster's email is kept apart (job_post_contacts) so only editors can ever read it.

create table if not exists job_posts (
  id bigint generated always as identity primary key,
  title text not null check (char_length(btrim(title)) between 2 and 120),
  company text not null check (char_length(btrim(company)) between 2 and 120),
  place text not null check (char_length(btrim(place)) between 2 and 120),
  type text not null check (type in ('Full time', 'Part time', 'Contract', 'Internship')),
  field text check (field is null or char_length(field) <= 60),            -- same fields as the job-site listings, for the filter
  pay text check (pay is null or char_length(pay) <= 120),
  about text check (about is null or char_length(about) <= 600),
  link text not null check (link ~* '^https?://[^\s]+$' and char_length(link) <= 500),
  deadline date,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references editors (user_id)
);
create index if not exists job_posts_queue on job_posts (status, created_at);
alter table job_posts enable row level security;

create table if not exists job_post_contacts (
  post_id bigint primary key references job_posts (id) on delete cascade,
  email text not null check (email ~* '^[^\s@]+@[^\s@]+\.[^\s@]+$' and char_length(email) <= 200),
  created_at timestamptz not null default now()
);
create index if not exists job_post_contacts_email on job_post_contacts (email, created_at);
alter table job_post_contacts enable row level security;

-- everyone sees approved posts; editors see all of them, and the contact emails
drop policy if exists "read approved job posts" on job_posts;
create policy "read approved job posts" on job_posts for select using (status = 'approved' or is_editor());
drop policy if exists "editors review job posts" on job_posts;
create policy "editors review job posts" on job_posts for update to authenticated using (is_editor()) with check (is_editor());
drop policy if exists "editors read job contacts" on job_post_contacts;
create policy "editors read job contacts" on job_post_contacts for select to authenticated using (is_editor());

grant select on job_posts to anon, authenticated;
grant update (status, reviewed_at, reviewed_by) on job_posts to authenticated;
grant select on job_post_contacts to authenticated;   -- the policy above limits it to editors
grant all on job_posts, job_post_contacts to service_role;

-- what the Jobs page reads: approved, not past the apply-by date (Manila), at most 60 days old
create or replace view public_job_posts with (security_invoker = true) as
select id, title, company, place, type, field, pay, about, link, deadline, created_at
from job_posts
where status = 'approved'
  and (deadline is null or deadline >= (now() at time zone 'Asia/Manila')::date)
  and created_at > now() - interval '60 days';
grant select on public_job_posts to anon, authenticated;

-- the only way in: one call saves the post (always pending) and its contact email.
-- At most 5 posts per email a day, and 60 posts an hour in all, so a flood can't bury the queue.
create or replace function submit_job(p jsonb) returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_id bigint;
  v_email text := lower(btrim(coalesce(p->>'email', '')));
  v_deadline date;
  t text := nullif(btrim(coalesce(p->>'deadline', '')), '');
begin
  if t is not null then
    begin v_deadline := t::date; exception when others then raise exception 'The apply-by date is not a date.' using errcode = 'P0001'; end;
    if v_deadline < (now() at time zone 'Asia/Manila')::date then
      raise exception 'The apply-by date has already passed.' using errcode = 'P0001';
    end if;
  end if;
  if (select count(*) from job_post_contacts where email = v_email and created_at > now() - interval '1 day') >= 5 then
    raise exception 'Too many posts from this email today. Try again tomorrow.' using errcode = 'P0001';
  end if;
  if (select count(*) from job_posts where created_at > now() - interval '1 hour') >= 60 then
    raise exception 'Posting is busy right now. Try again in an hour.' using errcode = 'P0001';
  end if;
  insert into job_posts (title, company, place, type, field, pay, about, link, deadline)
  values (btrim(p->>'title'), btrim(p->>'company'), btrim(p->>'place'), p->>'type', nullif(btrim(coalesce(p->>'field', '')), ''),
          nullif(btrim(coalesce(p->>'pay', '')), ''), nullif(btrim(coalesce(p->>'about', '')), ''),
          btrim(p->>'link'), v_deadline)
  returning id into v_id;
  insert into job_post_contacts (post_id, email) values (v_id, v_email);
  return v_id;
end $$;
revoke execute on function submit_job(jsonb) from public;
grant execute on function submit_job(jsonb) to anon, authenticated;
