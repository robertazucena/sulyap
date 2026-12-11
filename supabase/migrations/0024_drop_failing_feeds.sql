-- Stop reading three feeds that kept failing from Supabase on 2026-12-11:
--   iOrbit News     HTTP 403 (refuses the newsroom job)
--   Mindanao Times  connection reset
--   BusinessWorld   request timed out
-- The rows stay (not deleted) so stories already gathered from them keep their outlet name and link.
-- To bring one back later: update sources set active = true, last_error = null where name = '...';
-- Safe to run twice.

update sources
set active = false
where name in ('iOrbit News', 'Mindanao Times', 'BusinessWorld');
