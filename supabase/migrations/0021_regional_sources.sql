-- More regional coverage: ten local outlets, plus the regional section feeds of outlets already followed.
-- Every feed was checked on 2026-12-11 with the newsroom job's own user agent (SulyapBot/1.0).
-- Left out because they refuse that user agent (HTTP 403): Palawan News, Baguio Herald Express, BicoldotPH, Daily Guardian.
-- Safe to run twice.

insert into sources (name, homepage, feed_url, region) values
  ('Punto Central Luzon', 'https://punto.com.ph', 'https://punto.com.ph/feed/', 'Luzon'),
  ('iOrbit News', 'https://iorbitnews.com', 'https://iorbitnews.com/feed/', 'Luzon'),
  ('Bicol Mail', 'https://www.bicolmail.net', 'https://www.bicolmail.net/blog-feed.xml', 'Luzon'),
  ('Zigzag Weekly', 'https://www.zigzagweekly.net', 'https://www.zigzagweekly.net/feed/', 'Luzon'),
  ('The Freeman', 'https://www.philstar.com/the-freeman', 'https://www.philstar.com/rss/the-freeman', 'Visayas'),
  ('Digicast Negros', 'https://digicastnegros.com', 'https://digicastnegros.com/feed/', 'Visayas'),
  ('Visayan Daily Star', 'https://visayandailystar.com', 'https://visayandailystar.com/feed/', 'Visayas'),
  ('Mindanao Times', 'https://www.mindanaotimes.com.ph', 'https://www.mindanaotimes.com.ph/feed/', 'Mindanao'),
  ('Newsline Philippines', 'https://newsline.ph', 'https://newsline.ph/feed/', 'Mindanao'),
  ('Davao Today', 'https://davaotoday.com', 'https://davaotoday.com/feed/', 'Mindanao')
on conflict (name) do nothing;

-- Regional sections. These count as the same outlet, so "covered by 2 outlets" stays honest.
update sources s
set extra_feeds = s.extra_feeds || array(select f from unnest(n.feeds) f where f <> all (s.extra_feeds))
from (values
  ('Philippine Daily Inquirer', array['https://newsinfo.inquirer.net/category/regions/feed']),
  ('GMA News', array['https://data.gmanetwork.com/gno/rss/news/regions/feed.xml']),
  ('Philstar', array['https://www.philstar.com/rss/nation']),
  ('Rappler', array['https://www.rappler.com/philippines/luzon/feed/', 'https://www.rappler.com/philippines/visayas/feed/', 'https://www.rappler.com/philippines/mindanao/feed/']),
  ('SunStar', array['https://www.sunstar.com.ph/api/v1/collections/local-news.rss'])
) as n(name, feeds)
where s.name = n.name;
