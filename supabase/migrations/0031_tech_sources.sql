-- Technology section (2026-12-16): worldwide tech news so Filipinos know the latest.
-- Tech-only outlets (TECH_OUTLETS in functions/newsroom: every item counts as section 'tech'). All feeds tested OK.
-- Left out: 9to5Mac, 9to5Google, Android Authority, Gizmochina (single-brand, rumour-heavy).
insert into sources (name, homepage, feed_url, region) values
  ('The Verge', 'https://www.theverge.com', 'https://www.theverge.com/rss/index.xml', 'National'),
  ('TechCrunch', 'https://techcrunch.com', 'https://techcrunch.com/feed/', 'National'),
  ('Engadget', 'https://www.engadget.com', 'https://www.engadget.com/rss.xml', 'National'),
  ('Ars Technica', 'https://arstechnica.com', 'https://feeds.arstechnica.com/arstechnica/index', 'National'),
  ('Wired', 'https://www.wired.com', 'https://www.wired.com/feed/rss', 'National'),
  ('BBC Technology', 'https://www.bbc.com/news/technology', 'https://feeds.bbci.co.uk/news/technology/rss.xml', 'National'),
  ('Guardian Technology', 'https://www.theguardian.com/technology', 'https://www.theguardian.com/uk/technology/rss', 'National'),
  ('CNET', 'https://www.cnet.com', 'https://www.cnet.com/rss/news/', 'National'),
  ('YugaTech', 'https://www.yugatech.com', 'https://www.yugatech.com/feed/', 'National')
on conflict (feed_url) do nothing;

-- Technology section feeds of outlets already followed (the URL marks their items as section 'tech').
update sources set extra_feeds = extra_feeds || array['https://technology.inquirer.net/feed']
  where name = 'Philippine Daily Inquirer' and not ('https://technology.inquirer.net/feed' = any(extra_feeds));
update sources set extra_feeds = extra_feeds || array['https://data.gmanetwork.com/gno/rss/scitech/feed.xml']
  where name = 'GMA News' and not ('https://data.gmanetwork.com/gno/rss/scitech/feed.xml' = any(extra_feeds));
update sources set extra_feeds = extra_feeds || array['https://www.rappler.com/technology/feed/']
  where name = 'Rappler' and not ('https://www.rappler.com/technology/feed/' = any(extra_feeds));
update sources set extra_feeds = extra_feeds || array['https://www.philstar.com/rss/business/technology']
  where name = 'Philstar' and not ('https://www.philstar.com/rss/business/technology' = any(extra_feeds));
update sources set extra_feeds = extra_feeds || array['https://mb.com.ph/rss/technews']
  where name = 'Manila Bulletin' and not ('https://mb.com.ph/rss/technews' = any(extra_feeds));
