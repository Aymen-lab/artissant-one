-- Regression fix for production-safety pass.
-- Preserve tenant isolation while restoring customer audit writes and replay safety.

alter table public.document_events
  drop constraint if exists document_events_document_type_check,
  add constraint document_events_document_type_check
    check (document_type in ('quote', 'invoice', 'payment', 'follow_up', 'customer'));

drop policy if exists "company read customers" on public.customers;
create policy "company read customers" on public.customers
  for select to authenticated
  using (company_id = public.current_company_id());

drop policy if exists "company read lines" on public.quote_lines;
create policy "company read lines" on public.quote_lines
  for select to authenticated
  using (exists (
    select 1 from public.quotes q
    where q.id = quote_id
      and q.company_id = public.current_company_id()
  ));

drop policy if exists "company read invoices" on public.invoices;
create policy "company read invoices" on public.invoices
  for select to authenticated
  using (company_id = public.current_company_id());

drop policy if exists "company read payments" on public.payments;
create policy "company read payments" on public.payments
  for select to authenticated
  using (exists (
    select 1 from public.invoices i
    where i.id = invoice_id
      and i.company_id = public.current_company_id()
  ));
