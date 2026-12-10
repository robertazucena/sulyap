-- Poll reference data: each candidate's role and their figure in the published survey the list
-- came from (shown beside, never mixed into, the reader tallies).
alter table poll_candidates add column if not exists role text check (role is null or char_length(role) <= 80);
alter table poll_candidates add column if not exists ref_pct numeric(4,1) check (ref_pct is null or ref_pct between 0 and 100);
alter table poll_positions add column if not exists ref_label text;
alter table poll_positions add column if not exists ref_url text;
-- the preview placeholder for Bam Aquino sat under President; Pulse Asia lists him for Vice President
delete from poll_votes where candidate_id in (select id from poll_candidates where position_id = 'president' and name = 'Bam Aquino');
delete from poll_candidates where position_id = 'president' and name = 'Bam Aquino';
