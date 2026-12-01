-- Database hardening E: keep the public foreign-key names.
--
-- Hardening B replaced the single-column business keys with composite tenant keys named *_tenant_fkey. The
-- constraint name is part of the Data API contract: the app disambiguates embeds with it
-- (invoices!invoices_quote_id_fkey, quote_revisions!quote_revisions_quote_id_fkey). The composite keys take
-- the original names back, so every existing embed keeps resolving and the API surface is unchanged.

do $$
declare
  r record;
begin
  for r in
    select c.conrelid::regclass as tbl, c.conname
    from pg_constraint c
    where c.connamespace = 'public'::regnamespace and c.contype = 'f' and c.conname like '%\_tenant\_fkey'
  loop
    execute format('alter table %s rename constraint %I to %I', r.tbl, r.conname,
                   replace(r.conname, '_tenant_fkey', '_fkey'));
  end loop;
end $$;
