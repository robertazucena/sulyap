-- Sulyap: the site's contact form has four kinds; allow them all.
alter table messages drop constraint if exists messages_kind_check;
alter table messages add constraint messages_kind_check
  check (kind in ('tip', 'correction', 'feedback', 'source', 'contact'));
