-- More sports: section feeds of outlets already followed, and the Daily Tribune's sports desk.
update sources set extra_feeds = array['https://www.bworldonline.com/sports/feed/'] where name = 'BusinessWorld';
update sources set extra_feeds = array['https://www.mindanews.com/category/sports/feed/'] where name = 'MindaNews';
update sources set extra_feeds = array['https://www.panaynews.net/category/sports/feed/'] where name = 'Panay News';
insert into sources (name, homepage, feed_url, region)
values ('Daily Tribune', 'https://tribune.net.ph', 'https://tribune.net.ph/rss/sports', 'National')
on conflict (name) do nothing;
