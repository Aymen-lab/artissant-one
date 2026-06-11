-- Prevent more than one invoice per quote at the database level.
--
-- A partial unique index on invoices(quote_id) WHERE quote_id IS NOT NULL
-- enforces "at most one invoice per quote" while still allowing any number of
-- manual invoices that have quote_id = NULL.
--
-- Safety: if duplicate quote_id values already exist, this migration reports
-- them and skips the unique index instead of deleting anything or aborting the
-- whole migration chain. The offending quotes must be reconciled manually
-- before rerunning an index creation migration.

do $$
declare
  dup_count integer;
  dup_list text;
begin
  select count(*), string_agg(quote_id::text || ' (' || cnt::text || ' invoices)', ', ')
    into dup_count, dup_list
  from (
    select quote_id, count(*) as cnt
    from public.invoices
    where quote_id is not null
    group by quote_id
    having count(*) > 1
  ) duplicates;

  if coalesce(dup_count, 0) > 0 then
    raise warning
      'Skipped invoices_quote_id_unique: % quote(s) already have multiple invoices. Reconcile these rows before adding the unique index. quote_id values: %',
      dup_count, dup_list;
  elsif not exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'invoices_quote_id_unique'
      and c.relkind = 'i'
  ) then
    create unique index invoices_quote_id_unique
      on public.invoices(quote_id)
      where quote_id is not null;
  end if;
end;
$$;
