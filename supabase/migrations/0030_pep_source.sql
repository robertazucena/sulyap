-- PEP.ph (entertainment). No RSS feed, so the newsroom reads its Google News sitemap instead
-- (parseNewsSitemap in functions/newsroom); every PEP article counts as entertainment (ENT_OUTLETS).
insert into sources (name, homepage, feed_url, region)
values ('PEP.ph', 'https://www.pep.ph', 'https://www.pep.ph/sitemap/news.xml', 'National')
on conflict (feed_url) do nothing;
