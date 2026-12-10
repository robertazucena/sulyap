-- More sports and entertainment: each outlet can have extra section feeds besides its main feed.
-- They count as the same outlet (same source id), so "covered by 2 outlets" stays honest.
alter table sources add column if not exists extra_feeds text[] not null default '{}';

update sources set extra_feeds = array['https://sports.inquirer.net/feed', 'https://entertainment.inquirer.net/feed'] where name = 'Philippine Daily Inquirer';
update sources set extra_feeds = array['https://www.rappler.com/sports/feed/', 'https://www.rappler.com/entertainment/feed/'] where name = 'Rappler';
update sources set extra_feeds = array['https://data.gmanetwork.com/gno/rss/sports/feed.xml', 'https://data.gmanetwork.com/gno/rss/showbiz/feed.xml'] where name = 'GMA News';
update sources set extra_feeds = array['https://www.philstar.com/rss/sports', 'https://www.philstar.com/rss/entertainment'] where name = 'Philstar';
update sources set extra_feeds = array['https://mb.com.ph/rss/sports', 'https://mb.com.ph/rss/entertainment'] where name = 'Manila Bulletin';
update sources set extra_feeds = array['https://www.manilatimes.net/sports/feed', 'https://www.manilatimes.net/entertainment-lifestyle/feed'] where name = 'The Manila Times';
update sources set extra_feeds = array['https://www.sunstar.com.ph/api/v1/collections/sports.rss'] where name = 'SunStar';

-- a sports outlet of its own
insert into sources (name, homepage, feed_url, region)
values ('Tiebreaker Times', 'https://tiebreakertimes.com.ph', 'https://tiebreakertimes.com.ph/feed', 'National')
on conflict (name) do nothing;
