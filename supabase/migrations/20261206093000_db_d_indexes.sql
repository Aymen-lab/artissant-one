-- Database hardening D: indexes that match the access paths, nothing more.
--
-- Dropped (exact duplicates, prefixes of a wider index on the same leading columns, or global low-selectivity
-- indexes on a multi-tenant table where every query is tenant-scoped):
--   payments  idx_payments_invoice_id, payments_invoice_id_idx  duplicates of the prefix of idx_payments_invoice_id_paid_at
--             idx_payments_invoice_created_at                    never used; idx_payments_invoice_id_paid_at serves invoice history
--             idx_payments_voided_at                             never used
--             idx_payments_company_id                            prefix of payments_status_idx (company_id, status)
--             idx_payments_payment_type                          global, two values
--   invoices  invoices_company_id_idx, idx_invoices_company_status   prefixes of idx_invoices_company_status_due_date
--   customers customers_company_id_idx                           prefix of idx_customers_company_created_at
--             idx_customers_company_risk_updated_at, idx_customers_company_status_created_at   never used
--   quotes    quotes_company_id_idx                              prefix of the (company_id, ...) indexes
--             idx_quotes_company_archived_at                     never used; idx_quotes_company_work_status is partial on archived_at
--             quotes_parent_quote_id_idx                         prefix of idx_quotes_parent_quote_id_quote_type
--   quote_lines quote_lines_quote_id_idx                         prefix of idx_quote_lines_quote_id_position
--   products  products_company_id_idx                            prefix of the (company_id, ...) indexes
--   document_number_counters idx_document_number_counters_company_type_year   duplicate of the unique key
--   follow_ups idx_follow_ups_next_action_date_status_priority   global, never used
--             idx_follow_ups_company_status_next_action_date     never used; overlaps idx_follow_ups_company*
--   delivery_notes idx_delivery_notes_status                     global, three values
--
-- Added (lookups the RPCs and screens actually perform, and the child side of RESTRICT tenant keys that are
-- checked whenever a parent row is touched):
--   payments (customer_id, company_id)                    customer money, delete_unused_customer
--   payments (replacement_of_payment_id) / (reversal_of_payment_id) partial   correction chains
--   payment_corrections (payment_id), (replacement_payment_id) partial          revert_payment_collection
--   invoice_advance_allocations (invoice_id, company_id)                         allocations of an invoice
--   payment_collection_reversals: the existing (company_id, payment_id) index is kept.
--
-- Foreign keys to auth.users (created_by, recorded_by, archived_by, ...) stay unindexed on purpose: they are
-- audit columns, never filtered, and users are not deleted in normal operation.

drop index if exists public.idx_payments_invoice_id;
drop index if exists public.payments_invoice_id_idx;
drop index if exists public.idx_payments_invoice_created_at;
drop index if exists public.idx_payments_voided_at;
drop index if exists public.idx_payments_company_id;
drop index if exists public.idx_payments_payment_type;
drop index if exists public.invoices_company_id_idx;
drop index if exists public.idx_invoices_company_status;
drop index if exists public.customers_company_id_idx;
drop index if exists public.idx_customers_company_risk_updated_at;
drop index if exists public.idx_customers_company_status_created_at;
drop index if exists public.quotes_company_id_idx;
drop index if exists public.idx_quotes_company_archived_at;
drop index if exists public.quotes_parent_quote_id_idx;
drop index if exists public.quote_lines_quote_id_idx;
drop index if exists public.products_company_id_idx;
drop index if exists public.idx_document_number_counters_company_type_year;
drop index if exists public.idx_follow_ups_next_action_date_status_priority;
drop index if exists public.idx_follow_ups_company_status_next_action_date;
drop index if exists public.idx_delivery_notes_status;

create index if not exists payments_customer_idx on public.payments (customer_id, company_id);
create index if not exists payments_replacement_of_idx on public.payments (replacement_of_payment_id)
  where replacement_of_payment_id is not null;
create index if not exists payments_reversal_of_idx on public.payments (reversal_of_payment_id)
  where reversal_of_payment_id is not null;
create index if not exists payment_corrections_payment_idx on public.payment_corrections (payment_id);
create index if not exists payment_corrections_replacement_idx on public.payment_corrections (replacement_payment_id)
  where replacement_payment_id is not null;
create index if not exists invoice_advance_allocations_invoice_idx
  on public.invoice_advance_allocations (invoice_id, company_id);
