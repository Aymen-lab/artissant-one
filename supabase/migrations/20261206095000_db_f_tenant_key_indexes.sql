-- Database hardening F: indexes aligned with the composite tenant keys.
--
-- Hardening B made every business relationship a composite key (x_id, company_id). Under RLS every child
-- lookup is `x_id = ? and company_id = current_company_id()`, so the existing single-column (or company-first)
-- indexes are rebuilt in key order (x_id, company_id[, sort column]). This replaces indexes instead of adding
-- parallel ones; the total index count stays flat.
--
-- Deliberately not indexed (tiny or never-deleted parents): quotes.current/accepted_revision_id,
-- invoices.source_amendment_id / original_invoice_id, quote_acceptances.revision_id / root_quote_id (one row per
-- accepted revision, revision_id is unique), invoice_advance_allocations.payment_id (unique on payment_id),
-- profiles (id is the primary key), and the audit columns referencing auth.users.

-- profiles: the membership key (id, company_id) is served by the primary key on id; hardening A's extra
-- company_id index is never used.
drop index if exists public.profiles_company_id_idx;

-- payments
drop index if exists public.idx_payments_quote_id;
drop index if exists public.idx_payments_invoice_id_paid_at;
drop index if exists public.payments_replacement_of_idx;
drop index if exists public.payments_reversal_of_idx;
create index if not exists payments_quote_idx on public.payments (quote_id, company_id);
create index if not exists payments_invoice_idx on public.payments (invoice_id, company_id, paid_at desc);
create index if not exists payments_replacement_of_idx on public.payments (replacement_of_payment_id, company_id)
  where replacement_of_payment_id is not null;
create index if not exists payments_reversal_of_idx on public.payments (reversal_of_payment_id, company_id)
  where reversal_of_payment_id is not null;

-- invoices
drop index if exists public.idx_invoices_quote_id;
create index if not exists invoices_quote_idx on public.invoices (quote_id, company_id);
drop index if exists public.idx_invoices_company_customer_created_at;
create index if not exists invoices_customer_idx on public.invoices (customer_id, company_id, created_at desc);

-- invoice_lines
drop index if exists public.invoice_lines_invoice_idx;
drop index if exists public.invoice_lines_company_idx;
create index if not exists invoice_lines_invoice_idx on public.invoice_lines (invoice_id, company_id, position);

-- quotes
drop index if exists public.quotes_customer_id_idx;
drop index if exists public.idx_quotes_company_customer_created_at;
create index if not exists quotes_customer_idx on public.quotes (customer_id, company_id, created_at desc);
drop index if exists public.idx_quotes_parent_quote_id_quote_type;
create index if not exists quotes_parent_idx on public.quotes (parent_quote_id, company_id, quote_type)
  where parent_quote_id is not null;

-- quote_revisions, quote_acceptances, quote_fulfilments
drop index if exists public.quote_revisions_company_quote_idx;
drop index if exists public.quote_revisions_root_idx;
create index if not exists quote_revisions_root_idx on public.quote_revisions (root_quote_id, company_id);
drop index if exists public.quote_acceptances_company_quote_idx;
create index if not exists quote_acceptances_quote_idx on public.quote_acceptances (quote_id, company_id);
create index if not exists quote_fulfilments_root_idx on public.quote_fulfilments (root_quote_id, company_id);
-- quote_revisions (quote_id, revision_no) is unique; its leading column serves the quote_id key, and a
-- (quote_id, company_id) index would duplicate it.

-- delivery_notes
drop index if exists public.idx_delivery_notes_quote_id;
drop index if exists public.idx_delivery_notes_invoice_id;
drop index if exists public.idx_delivery_notes_customer_id;
create index if not exists delivery_notes_quote_idx on public.delivery_notes (quote_id, company_id);
create index if not exists delivery_notes_invoice_idx on public.delivery_notes (invoice_id, company_id)
  where invoice_id is not null;
create index if not exists delivery_notes_customer_idx on public.delivery_notes (customer_id, company_id);

-- follow_ups
drop index if exists public.idx_follow_ups_customer;
drop index if exists public.idx_follow_ups_invoice_id;
drop index if exists public.idx_follow_ups_quote_id;
create index if not exists follow_ups_customer_idx on public.follow_ups (customer_id, company_id, created_at desc);
create index if not exists follow_ups_invoice_idx on public.follow_ups (invoice_id, company_id) where invoice_id is not null;
create index if not exists follow_ups_quote_idx on public.follow_ups (quote_id, company_id) where quote_id is not null;

-- payment history tables
drop index if exists public.payment_collection_reversals_payment_idx;
create index if not exists payment_collection_reversals_payment_idx
  on public.payment_collection_reversals (payment_id, company_id);
drop index if exists public.payment_corrections_payment_idx;
drop index if exists public.payment_corrections_replacement_idx;
create index if not exists payment_corrections_payment_idx on public.payment_corrections (payment_id, company_id);
create index if not exists payment_corrections_replacement_idx
  on public.payment_corrections (replacement_payment_id, company_id) where replacement_payment_id is not null;
