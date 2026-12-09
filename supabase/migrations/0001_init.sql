-- Sulyap: live news platform, first schema.
-- Flow: sources -> articles (raw feed items) -> stories (Claude draft -> editor review -> published).
-- Shapes match the prototype's story objects: title, dek, brief[], facts[], updates, outlets.

create extension if not exists pg_trgm;

-- ---------- Types ----------
create type story_status as enum ('draft', 'review', 'published', 'rejected');
create type region_name as enum ('National', 'Luzon', 'Visayas', 'Mindanao');

-- ---------- Editors ----------
-- Anyone in this table (by Supabase Auth user id) can review and publish.
create table editors (
  user_id uuid primary key references auth.users (id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);

create or replace function is_editor() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from editors where user_id = auth.uid());
$$;

-- ---------- Sources (publishers + their RSS feeds) ----------
create table sources (
  id bigint generated always as identity primary key,
  name text not null unique,
  homepage text not null,
  feed_url text not null unique,
  region region_name not null default 'National',
  active boolean not null default true,
  last_fetched_at timestamptz,
  last_error text
);

-- ---------- Stories ----------
create table stories (
  id bigint generated always as identity primary key,
  status story_status not null default 'draft',
  topic text not null default 'nation',          -- nation, business, weather, sports, world, culture...
  region region_name not null default 'National',
  place text,                                     -- e.g. Bicol, Cebu, Davao
  scene text,                                     -- illustration key used by the front end
  title text not null,
  dek text,
  brief text[] not null default '{}',             -- 2-4 short paragraphs
  facts text[] not null default '{}',
  drafted_by text not null default 'claude',      -- 'claude' or 'editor'
  draft_model text,
  draft_notes text,                               -- Claude's flags for the editor (conflicts, gaps)
  reviewed_by uuid references editors (user_id),
  reviewed_at timestamptz,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index stories_feed_idx on stories (status, published_at desc);
create index stories_title_trgm on stories using gin (title gin_trgm_ops);

-- ---------- Articles (raw feed items; never full text) ----------
create table articles (
  id bigint generated always as identity primary key,
  source_id bigint not null references sources (id) on delete cascade,
  story_id bigint references stories (id) on delete set null,
  url text not null unique,
  title text not null,
  summary text,                                   -- the feed's own short description only
  published_at timestamptz,
  fetched_at timestamptz not null default now()
);
create index articles_unassigned_idx on articles (fetched_at desc) where story_id is null;
create index articles_story_idx on articles (story_id);
create index articles_title_trgm on articles using gin (title gin_trgm_ops);

-- ---------- Story updates (the "what changed" timeline) ----------
create table story_updates (
  id bigint generated always as identity primary key,
  story_id bigint not null references stories (id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);

-- ---------- Reader submissions ----------
create table subscribers (
  id bigint generated always as identity primary key,
  email text not null unique check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  confirmed boolean not null default false,
  created_at timestamptz not null default now()
);

create table messages (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('tip', 'correction', 'contact')),
  story_id bigint references stories (id) on delete set null,
  name text,
  email text,
  body text not null check (char_length(body) between 1 and 5000),
  handled boolean not null default false,
  created_at timestamptz not null default now()
);

-- ---------- Keep updated_at / published_at honest ----------
create or replace function touch_story() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  if new.status = 'published' and (old.status is distinct from 'published') then
    new.published_at := coalesce(new.published_at, now());
  end if;
  return new;
end $$;
create trigger stories_touch before update on stories for each row execute function touch_story();

-- ---------- Public view: published stories with their outlets ----------
create view public_stories with (security_invoker = true) as
select
  s.id, s.topic, s.region, s.place, s.scene, s.title, s.dek, s.brief, s.facts,
  s.published_at, s.updated_at,
  coalesce((
    select jsonb_agg(jsonb_build_object('outlet', src.name, 'url', a.url, 'at', a.published_at)
                     order by a.published_at)
    from articles a join sources src on src.id = a.source_id
    where a.story_id = s.id), '[]'::jsonb) as outlets,
  coalesce((
    select jsonb_agg(jsonb_build_object('body', u.body, 'at', u.created_at) order by u.created_at desc)
    from story_updates u where u.story_id = s.id), '[]'::jsonb) as updates
from stories s
where s.status = 'published';

-- ---------- Row Level Security ----------
alter table editors enable row level security;
alter table sources enable row level security;
alter table stories enable row level security;
alter table articles enable row level security;
alter table story_updates enable row level security;
alter table subscribers enable row level security;
alter table messages enable row level security;

-- Readers: published content only.
create policy "read published stories" on stories for select using (status = 'published' or is_editor());
create policy "read sources" on sources for select using (true);
create policy "read articles of published stories" on articles for select
  using (is_editor() or exists (select 1 from stories s where s.id = story_id and s.status = 'published'));
create policy "read updates of published stories" on story_updates for select
  using (is_editor() or exists (select 1 from stories s where s.id = story_id and s.status = 'published'));

-- Readers can sign up and send tips/corrections, but never read them back.
create policy "anyone can subscribe" on subscribers for insert with check (confirmed = false);
create policy "anyone can send a message" on messages for insert with check (handled = false);

-- Editors: full control of the newsroom tables.
create policy "editors manage stories" on stories for all using (is_editor()) with check (is_editor());
create policy "editors manage articles" on articles for all using (is_editor()) with check (is_editor());
create policy "editors manage updates" on story_updates for all using (is_editor()) with check (is_editor());
create policy "editors manage sources" on sources for all using (is_editor()) with check (is_editor());
create policy "editors read subscribers" on subscribers for select using (is_editor());
create policy "editors manage messages" on messages for all using (is_editor()) with check (is_editor());
create policy "editors see editors" on editors for select using (is_editor());
-- Feed collection and drafting run as the service role (bypasses RLS) inside Edge Functions.

-- ---------- Data API access (project was created without auto-grants) ----------
grant usage on schema public to anon, authenticated;
grant select on sources, stories, articles, story_updates, public_stories to anon, authenticated;
grant insert on subscribers, messages to anon, authenticated;
grant select, insert, update, delete on stories, articles, story_updates, sources, messages to authenticated;
grant select on subscribers, editors to authenticated;
grant usage on all sequences in schema public to anon, authenticated;
grant execute on function is_editor() to anon, authenticated;

-- ---------- Seed: feeds checked 2026-12-09 (all returned valid RSS) ----------
insert into sources (name, homepage, feed_url, region) values
  ('Philippine Daily Inquirer', 'https://www.inquirer.net', 'https://www.inquirer.net/fullfeed', 'National'),
  ('Rappler', 'https://www.rappler.com', 'https://www.rappler.com/feed/', 'National'),
  ('GMA News', 'https://www.gmanetwork.com/news', 'https://data.gmanetwork.com/gno/rss/news/feed.xml', 'National'),
  ('Philstar', 'https://www.philstar.com', 'https://www.philstar.com/rss/headlines', 'National'),
  ('Manila Bulletin', 'https://mb.com.ph', 'https://mb.com.ph/rss/news', 'National'),
  ('The Manila Times', 'https://www.manilatimes.net', 'https://www.manilatimes.net/news/feed/', 'National'),
  ('BusinessWorld', 'https://www.bworldonline.com', 'https://www.bworldonline.com/feed/', 'National'),
  ('SunStar', 'https://www.sunstar.com.ph', 'https://www.sunstar.com.ph/api/v1/collections/home.rss', 'Visayas'),
  ('Cebu Daily News', 'https://cebudailynews.inquirer.net', 'https://cebudailynews.inquirer.net/feed', 'Visayas'),
  ('Panay News', 'https://www.panaynews.net', 'https://www.panaynews.net/feed/', 'Visayas'),
  ('MindaNews', 'https://www.mindanews.com', 'https://www.mindanews.com/feed/', 'Mindanao');
