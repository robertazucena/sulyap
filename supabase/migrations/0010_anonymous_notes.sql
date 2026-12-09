-- Until membership launches, anyone can leave a reader note through the `say` function
-- (captcha + per-visitor limit); every note still waits for an editor.
alter table reader_notes alter column user_id drop not null;
alter table reader_notes add column if not exists ip_hash text;
create index if not exists reader_notes_ip on reader_notes (ip_hash, created_at);
-- member notes take the member name; anonymous notes keep the name they gave
create or replace function reader_notes_name() returns trigger language plpgsql security definer set search_path = public as $$
declare n text;
begin
  if new.user_id is not null then
    select display_name into n from members where user_id = new.user_id;
    if n is not null then new.name := n; end if;
  end if;
  return new;
end $$;
