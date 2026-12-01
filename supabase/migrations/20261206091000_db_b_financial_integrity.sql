-- Database hardening B: financial integrity.
--
-- 1. Tenant consistency is a database invariant. Every business relationship is a composite foreign key
--    (child_id, company_id) -> parent (id, company_id), so a quote, invoice, payment, allocation, correction,
--    revision, acceptance, fulfilment, delivery note or follow-up can never reference a row of another company,
--    whatever code writes it. This replaces the single-column keys (and validates the three NOT VALID
--    follow_ups keys).
-- 2. Financial and legal history cannot be deleted by cascade: payments no longer cascade from invoices,
--    invoices no longer lose their quote, and companies cannot be deleted while documents exist (RESTRICT).
--    Invoices and quotes are never deleted (abandon / archive); document_events is append-only.
-- 3. Issued invoices are immutable at the row level: only the derived paid / balance / status columns may
--    change after issue, and the lines of an issued invoice are frozen. The guard replaces
--    freeze_invoice_document_layout (same trigger, wider scope). validate_invoice_amounts becomes a CHECK.
-- 4. One lock order for money movements, quote -> invoice -> payment (issue_invoice, lock_company_payment),
--    so concurrent operations on one job serialise instead of deadlocking. Payment rows are locked FOR NO KEY
--    UPDATE so allocation and correction foreign-key checks do not wait on them.
-- 5. Retried requests cannot duplicate money: create_payment and record_quote_deposit accept an optional
--    p_request_id, unique per company; a replay returns the recorded payment, a replay with different data
--    is refused (idempotency_conflict).
--
-- Rollback note: restore the single-column foreign keys from the earlier migrations, drop the *_tenant_fkey
-- constraints and the (id, company_id) keys, restore issue_invoice / lock_company_payment /
-- insert_payment_instrument / create_payment / record_quote_deposit / freeze_invoice_document_layout /
-- validate_invoice_amounts from 20261204091000 and 20261205090000, drop payments.client_request_id.

-- ---------------------------------------------------------------------------------------------------------
-- 1. Composite tenant keys.

alter table public.customers add constraint customers_id_company_key unique (id, company_id);
alter table public.quotes add constraint quotes_id_company_key unique (id, company_id);
alter table public.quote_revisions add constraint quote_revisions_id_company_key unique (id, company_id);
alter table public.invoices add constraint invoices_id_company_key unique (id, company_id);
alter table public.payments add constraint payments_id_company_key unique (id, company_id);
alter table public.delivery_notes add constraint delivery_notes_id_company_key unique (id, company_id);

do $$
declare
  r record;
begin
  -- (table, old constraint, column, parent, on delete)
  for r in
    select * from (values
      ('quotes', 'quotes_customer_id_fkey', 'customer_id', 'customers', 'restrict'),
      ('quotes', 'quotes_parent_quote_id_fkey', 'parent_quote_id', 'quotes', 'set null (parent_quote_id)'),
      ('quotes', 'quotes_current_revision_id_fkey', 'current_revision_id', 'quote_revisions', 'no action'),
      ('quotes', 'quotes_accepted_revision_id_fkey', 'accepted_revision_id', 'quote_revisions', 'no action'),
      ('quote_revisions', 'quote_revisions_quote_id_fkey', 'quote_id', 'quotes', 'restrict'),
      ('quote_revisions', 'quote_revisions_root_quote_id_fkey', 'root_quote_id', 'quotes', 'restrict'),
      ('quote_acceptances', 'quote_acceptances_quote_id_fkey', 'quote_id', 'quotes', 'restrict'),
      ('quote_acceptances', 'quote_acceptances_root_quote_id_fkey', 'root_quote_id', 'quotes', 'restrict'),
      ('quote_acceptances', 'quote_acceptances_revision_id_fkey', 'revision_id', 'quote_revisions', 'restrict'),
      ('quote_fulfilments', 'quote_fulfilments_root_quote_id_fkey', 'root_quote_id', 'quotes', 'restrict'),
      ('invoices', 'invoices_customer_id_fkey', 'customer_id', 'customers', 'restrict'),
      ('invoices', 'invoices_quote_id_fkey', 'quote_id', 'quotes', 'restrict'),
      ('invoices', 'invoices_source_amendment_id_fkey', 'source_amendment_id', 'quotes', 'restrict'),
      ('invoices', 'invoices_original_invoice_id_fkey', 'original_invoice_id', 'invoices', 'restrict'),
      ('invoice_lines', 'invoice_lines_invoice_id_fkey', 'invoice_id', 'invoices', 'cascade'),
      ('payments', 'payments_customer_id_fkey', 'customer_id', 'customers', 'restrict'),
      ('payments', 'payments_quote_id_fkey', 'quote_id', 'quotes', 'restrict'),
      ('payments', 'payments_invoice_id_fkey', 'invoice_id', 'invoices', 'restrict'),
      ('payments', 'payments_replacement_of_payment_id_fkey', 'replacement_of_payment_id', 'payments', 'restrict'),
      ('payments', 'payments_reversal_of_payment_id_fkey', 'reversal_of_payment_id', 'payments', 'restrict'),
      ('invoice_advance_allocations', 'invoice_advance_allocations_invoice_id_fkey', 'invoice_id', 'invoices', 'restrict'),
      ('invoice_advance_allocations', 'invoice_advance_allocations_payment_id_fkey', 'payment_id', 'payments', 'restrict'),
      ('payment_corrections', 'payment_corrections_payment_id_fkey', 'payment_id', 'payments', 'restrict'),
      ('payment_corrections', 'payment_corrections_replacement_payment_id_fkey', 'replacement_payment_id', 'payments', 'restrict'),
      ('payment_collection_reversals', 'payment_collection_reversals_payment_id_fkey', 'payment_id', 'payments', 'restrict'),
      ('follow_ups', 'follow_ups_customer_id_fkey', 'customer_id', 'customers', 'cascade'),
      ('follow_ups', 'follow_ups_invoice_id_fkey', 'invoice_id', 'invoices', 'set null (invoice_id)'),
      ('follow_ups', 'follow_ups_quote_id_fkey', 'quote_id', 'quotes', 'set null (quote_id)'),
      ('delivery_notes', 'delivery_notes_customer_id_fkey', 'customer_id', 'customers', 'restrict'),
      ('delivery_notes', 'delivery_notes_quote_id_fkey', 'quote_id', 'quotes', 'restrict'),
      ('delivery_notes', 'delivery_notes_invoice_id_fkey', 'invoice_id', 'invoices', 'restrict')
    ) as t(tbl, old_name, col, parent, on_delete)
  loop
    execute format('alter table public.%I drop constraint if exists %I', r.tbl, r.old_name);
    execute format('alter table public.%I add constraint %I foreign key (%I, company_id) '
                   'references public.%I (id, company_id) on delete %s',
                   r.tbl, replace(r.old_name, '_fkey', '_tenant_fkey'), r.col, r.parent, r.on_delete);
  end loop;
end $$;

-- follow_ups.created_by was NOT VALID; existing rows reference real users.
alter table public.follow_ups validate constraint follow_ups_created_by_fkey;

-- ---------------------------------------------------------------------------------------------------------
-- 2. No cascading loss of legal or financial history.

do $$
declare
  r record;
begin
  for r in
    select * from (values
      ('customers'), ('quotes'), ('quote_revisions'), ('quote_acceptances'), ('quote_fulfilments'),
      ('invoices'), ('invoice_lines'), ('invoice_advance_allocations'), ('document_events')
    ) as t(tbl)
  loop
    execute format('alter table public.%I drop constraint if exists %I', r.tbl, r.tbl || '_company_id_fkey');
    execute format('alter table public.%I add constraint %I foreign key (company_id) '
                   'references public.companies (id) on delete restrict', r.tbl, r.tbl || '_company_id_fkey');
  end loop;
end $$;

create or replace function public.prevent_document_delete()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  raise exception 'Les % ne se suppriment pas : archivez ou abandonnez-les.', tg_table_name
    using errcode = '55000', detail = 'issued_document_immutable';
end;
$$;
drop trigger if exists trg_prevent_invoice_delete on public.invoices;
create trigger trg_prevent_invoice_delete before delete on public.invoices
  for each row execute function public.prevent_document_delete();
drop trigger if exists trg_prevent_quote_delete on public.quotes;
create trigger trg_prevent_quote_delete before delete on public.quotes
  for each row execute function public.prevent_document_delete();

create or replace function public.prevent_event_change()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  raise exception 'Le journal des événements est en ajout seul.' using errcode = '55000', detail = 'invalid_state';
end;
$$;
drop trigger if exists trg_document_events_append_only on public.document_events;
create trigger trg_document_events_append_only before update or delete on public.document_events
  for each row execute function public.prevent_event_change();

-- ---------------------------------------------------------------------------------------------------------
-- 3. Issued invoices are immutable.

drop trigger if exists trg_validate_invoice_amounts on public.invoices;
drop function if exists public.validate_invoice_amounts();
alter table public.invoices drop constraint if exists invoices_valid_amounts_check;
alter table public.invoices add constraint invoices_valid_amounts_check
  check (total >= 0 and paid >= 0 and paid <= total and balance = total - paid);

-- Same trigger as before (trg_invoice_document_layout); the layout snapshot is now one of the frozen fields.
create or replace function public.freeze_invoice_document_layout()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if old.issue_state = 'draft' and new.issue_state = 'issued' then
    new.issuer_snapshot := coalesce(new.issuer_snapshot, '{}'::jsonb)
      || jsonb_build_object('doc', public.company_doc_snapshot(new.company_id));
  elsif old.issue_state = 'issued'
        and (row(new.company_id, new.customer_id, new.quote_id, new.source_amendment_id, new.original_invoice_id,
                 new.document_type, new.invoice_number, new.issue_state, new.issued_at, new.issued_by, new.total,
                 new.due_date, new.cancelled_at, new.issuer_snapshot, new.customer_snapshot, new.chantier_snapshot,
                 new.contract_revision_ids, new.rule_set_version, new.rounding_contract_version,
                 new.early_invoicing_confirmed, new.created_at)
             is distinct from
             row(old.company_id, old.customer_id, old.quote_id, old.source_amendment_id, old.original_invoice_id,
                 old.document_type, old.invoice_number, old.issue_state, old.issued_at, old.issued_by, old.total,
                 old.due_date, old.cancelled_at, old.issuer_snapshot, old.customer_snapshot, old.chantier_snapshot,
                 old.contract_revision_ids, old.rule_set_version, old.rounding_contract_version,
                 old.early_invoicing_confirmed, old.created_at)) then
    raise exception 'Une facture émise ne se modifie plus.' using errcode = 'P0001', detail = 'issued_document_immutable';
  end if;
  return new;
end;
$$;

create or replace function public.freeze_issued_invoice_lines()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if exists (select 1 from public.invoices i
             where i.id = coalesce(new.invoice_id, old.invoice_id) and i.issue_state = 'issued') then
    raise exception 'Les lignes d''une facture émise ne se modifient plus.'
      using errcode = 'P0001', detail = 'issued_document_immutable';
  end if;
  return coalesce(new, old);
end;
$$;
drop trigger if exists trg_freeze_issued_invoice_lines on public.invoice_lines;
create trigger trg_freeze_issued_invoice_lines before insert or update or delete on public.invoice_lines
  for each row execute function public.freeze_issued_invoice_lines();

-- ---------------------------------------------------------------------------------------------------------
-- 4. One lock order.

CREATE OR REPLACE FUNCTION public.issue_invoice(p_invoice_id uuid, p_early_invoicing_confirmed boolean DEFAULT false)
 RETURNS invoices
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_company_id uuid;
  v_invoice public.invoices;
  v_root public.quotes;
  v_scope public.quotes;
  v_company public.companies;
  v_customer public.customers;
  v_missing text[];
  v_collected numeric;
  v_total numeric;
begin
  perform public.assert_company_role(variadic array['owner','admin']::public.app_role[]);
  v_company_id := public.current_company_id();

  -- Canonical lock order quote -> invoice -> payment (same as the payment RPCs and the amendment trigger).
  perform 1 from public.quotes q
  where q.id = (select i.quote_id from public.invoices i where i.id = p_invoice_id and i.company_id = v_company_id)
  for update;
  select * into v_invoice from public.invoices where id = p_invoice_id and company_id = v_company_id for update;
  if not found then
    raise exception 'Facture introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  if v_invoice.cancelled_at is not null or v_invoice.issue_state <> 'draft' then
    raise exception 'Seul un brouillon de facture peut être émis.' using errcode = 'P0001', detail = 'invalid_state';
  end if;

  select * into v_root from public.quotes where id = v_invoice.quote_id;
  if exists (select 1 from public.quotes a where a.parent_quote_id = v_root.id and a.quote_type = 'amendment'
             and a.archived_at is null and a.status in ('draft', 'sent')) then
    raise exception 'Un avenant est en cours : acceptez-le, refusez-le ou retirez-le avant d''émettre.'
      using errcode = 'P0001', detail = 'amendment_unresolved';
  end if;

  v_missing := public.check_fiscal_readiness(v_invoice.customer_id);
  if cardinality(v_missing) > 0 then
    raise exception 'Informations manquantes pour émettre la facture : %', array_to_string(v_missing, ', ')
      using errcode = 'P0001', detail = 'fiscal_readiness_incomplete', hint = array_to_string(v_missing, ',');
  end if;

  if not coalesce(p_early_invoicing_confirmed, false)
     and not exists (select 1 from public.quote_fulfilments f where f.root_quote_id = v_root.id and f.voided_at is null) then
    raise exception 'Le travail n''est pas encore réalisé : confirmez la facturation anticipée.'
      using errcode = 'P0001', detail = 'early_invoicing_requires_confirmation';
  end if;

  select * into v_scope from public.quotes where id = public.current_scope_quote_id(v_root.id);
  v_total := coalesce(v_root.current_contract_amount, v_root.total);

  select coalesce(sum(amount), 0) into v_collected from public.payments
  where status = 'collected'
    and ((payment_type = 'deposit' and quote_id = v_root.id)
         or (payment_type = 'invoice_payment' and invoice_id = v_invoice.id));
  if v_collected > v_total then
    raise exception 'Les acomptes encaissés dépassent le contrat : traitez le trop-perçu avant d''émettre.'
      using errcode = 'P0001', detail = 'overpayment_unresolved';
  end if;

  select * into v_company from public.companies where id = v_company_id;
  select * into v_customer from public.customers where id = v_invoice.customer_id;

  perform public.rebuild_invoice_lines(v_invoice.id, v_scope.id);

  update public.invoices set
    invoice_number = public.next_document_number('invoice'),
    issue_state = 'issued',
    issued_at = now(),
    issued_by = auth.uid(),
    source_amendment_id = nullif(v_scope.id, v_root.id),
    total = v_total,
    early_invoicing_confirmed = coalesce(p_early_invoicing_confirmed, false),
    rule_set_version = 'provisional-1',
    rounding_contract_version = v_scope.rounding_contract_version,
    contract_revision_ids = (select array_agg(q.accepted_revision_id order by q.created_at)
                             from public.quotes q
                             where (q.id = v_root.id or (q.parent_quote_id = v_root.id and q.quote_type = 'amendment'
                                                         and q.status = 'accepted'))
                               and q.accepted_revision_id is not null),
    issuer_snapshot = jsonb_build_object('name', v_company.name, 'legal_name', v_company.legal_name,
      'tax_id', v_company.tax_id, 'address', v_company.address, 'phone', v_company.phone,
      'email', v_company.email, 'vat_status', v_company.vat_status, 'currency', v_company.currency),
    customer_snapshot = jsonb_build_object('customer_type', v_customer.customer_type, 'name', v_customer.name,
      'legal_name', v_customer.legal_name, 'tax_id', v_customer.tax_id,
      'address', coalesce(v_customer.billing_address, v_customer.address), 'phone', v_customer.phone),
    chantier_snapshot = jsonb_build_object('project_label', v_scope.project_label,
      'installation_address', v_scope.installation_address, 'site_contact_name', v_scope.site_contact_name)
  where id = v_invoice.id;

  -- Collected advances are applied exactly once; pending/rejected/voided/reversed are not.
  insert into public.invoice_advance_allocations (company_id, invoice_id, payment_id, amount)
  select v_company_id, v_invoice.id, p.id, p.amount
  from public.payments p
  where p.quote_id = v_root.id and p.payment_type = 'deposit' and p.status = 'collected'
  on conflict (payment_id) do nothing;

  perform public.sync_invoice_totals(v_invoice.id);
  select * into v_invoice from public.invoices where id = v_invoice.id;

  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, metadata)
  values (v_company_id, 'invoice', v_invoice.id, 'issued', auth.uid(),
          jsonb_build_object('invoice_number', v_invoice.invoice_number, 'total', v_invoice.total,
                             'advances_applied', v_collected, 'early', coalesce(p_early_invoicing_confirmed, false)));
  return v_invoice;
end;
$function$;

CREATE OR REPLACE FUNCTION public.lock_company_payment(p_payment_id uuid)
 RETURNS payments
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_payment public.payments;
begin
  select * into v_payment from public.payments
  where id = p_payment_id and company_id = public.current_company_id();
  if not found then
    raise exception 'Paiement introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  -- Canonical lock order quote -> invoice -> payment: every money movement on one job is serialised and two
  -- operations can never wait on each other in opposite orders. NO KEY UPDATE leaves foreign-key checks
  -- (allocations, corrections) free to proceed.
  perform 1 from public.quotes where id = v_payment.quote_id for update;
  perform 1 from public.invoices where id = v_payment.invoice_id for update;
  select * into v_payment from public.payments where id = p_payment_id for no key update;
  return v_payment;
end;
$function$;

-- ---------------------------------------------------------------------------------------------------------
-- 5. Idempotent money recording.

alter table public.payments add column if not exists client_request_id uuid;
create unique index if not exists payments_company_request_key
  on public.payments (company_id, client_request_id) where client_request_id is not null;

-- Returns the payment already recorded for this request (null row when there is none). Callers hold the
-- quote or invoice lock, so a concurrent replay waits and then sees the first one.
create or replace function public.replayed_payment(
  p_company_id uuid, p_request_id uuid, p_payment_type text, p_target_id uuid, p_amount numeric
)
returns public.payments
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_payment public.payments;
begin
  if p_request_id is null then
    return v_payment;
  end if;
  select * into v_payment from public.payments where company_id = p_company_id and client_request_id = p_request_id;
  if found and (v_payment.payment_type <> p_payment_type or v_payment.amount <> p_amount
                or (case when p_payment_type = 'deposit' then v_payment.quote_id else v_payment.invoice_id end)
                   is distinct from p_target_id) then
    raise exception 'Cette demande a déjà été enregistrée avec d''autres données.'
      using errcode = 'P0001', detail = 'idempotency_conflict';
  end if;
  return v_payment;
end;
$$;

drop function if exists public.insert_payment_instrument(uuid, uuid, uuid, uuid, text, numeric, date, text, text, text, text, date, uuid);
drop function if exists public.create_payment(uuid, numeric, date, text, text, text, text, date);
drop function if exists public.record_quote_deposit(uuid, numeric, date, text, text, text, text, date);

CREATE OR REPLACE FUNCTION public.insert_payment_instrument(p_company_id uuid, p_customer_id uuid, p_quote_id uuid, p_invoice_id uuid, p_payment_type text, p_amount numeric, p_paid_at date, p_method text, p_notes text, p_reference text, p_bank_name text, p_expected_collection_date date, p_replacement_of uuid DEFAULT NULL::uuid, p_request_id uuid DEFAULT NULL::uuid)
 RETURNS payments
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_method text := public.normalize_payment_method(p_method);
  v_status text := public.initial_payment_status(p_method);
  v_paid_at date := coalesce(p_paid_at, current_date);
  v_payment public.payments;
begin
  if v_status = 'pending' and p_expected_collection_date is null then
    raise exception 'Indiquez la date d''encaissement prévue du chèque ou de la traite.'
      using errcode = 'P0001', detail = 'invalid_state';
  end if;
  insert into public.payments (
    company_id, customer_id, quote_id, invoice_id, payment_type, amount, paid_at, method,
    notes, reference, bank_name, expected_collection_date, status, collected_at, replacement_of_payment_id,
    recorded_by, recorded_at, client_request_id
  ) values (
    p_company_id, p_customer_id, p_quote_id, p_invoice_id, p_payment_type, p_amount, v_paid_at, v_method,
    nullif(btrim(coalesce(p_notes, '')), ''),
    nullif(btrim(coalesce(p_reference, '')), ''), nullif(btrim(coalesce(p_bank_name, '')), ''),
    case when v_status = 'pending' then p_expected_collection_date end,
    v_status, case when v_status = 'collected' then v_paid_at end, p_replacement_of, auth.uid(), now(), p_request_id
  )
  returning * into v_payment;
  return v_payment;
end;
$function$;

CREATE OR REPLACE FUNCTION public.create_payment(p_invoice_id uuid, p_amount numeric, p_paid_at date, p_method text DEFAULT NULL::text, p_notes text DEFAULT NULL::text, p_reference text DEFAULT NULL::text, p_bank_name text DEFAULT NULL::text, p_expected_collection_date date DEFAULT NULL::date, p_request_id uuid DEFAULT NULL::uuid)
 RETURNS payments
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_invoice public.invoices;
  v_payment public.payments;
begin
  perform public.assert_company_role(variadic array['owner','admin']::public.app_role[]);
  select * into v_invoice from public.invoices
  where id = p_invoice_id and company_id = public.current_company_id()
  for update;
  if not found then
    raise exception 'Facture introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  -- A retried request (same client request id) returns the payment it already recorded.
  v_payment := public.replayed_payment(v_invoice.company_id, p_request_id, 'invoice_payment', p_invoice_id, p_amount);
  if v_payment.id is not null then
    return v_payment;
  end if;
  if v_invoice.cancelled_at is not null then
    raise exception 'Impossible d''enregistrer un paiement sur une facture annulée.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  v_payment := public.insert_payment_instrument(
    v_invoice.company_id, v_invoice.customer_id, v_invoice.quote_id, p_invoice_id, 'invoice_payment',
    p_amount, p_paid_at, p_method, p_notes, p_reference, p_bank_name, p_expected_collection_date, null, p_request_id);
  perform public.log_payment_event(v_payment, 'created');
  return v_payment;
end;
$function$;

CREATE OR REPLACE FUNCTION public.record_quote_deposit(p_quote_id uuid, p_amount numeric, p_paid_at date, p_method text, p_notes text DEFAULT NULL::text, p_reference text DEFAULT NULL::text, p_bank_name text DEFAULT NULL::text, p_expected_collection_date date DEFAULT NULL::date, p_request_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_quote public.quotes;
  v_payment public.payments;
begin
  perform public.assert_company_role(variadic array['owner','admin']::public.app_role[]);
  select * into v_quote from public.quotes
  where id = p_quote_id and company_id = public.current_company_id()
  for update;
  if not found then
    raise exception 'Devis introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  -- A retried request (same client request id) returns the advance it already recorded.
  v_payment := public.replayed_payment(v_quote.company_id, p_request_id, 'deposit', p_quote_id, p_amount);
  if v_payment.id is not null then
    return v_payment.id;
  end if;
  if v_quote.status <> 'accepted' or v_quote.accepted_revision_id is null or v_quote.archived_at is not null then
    raise exception 'Un acompte ne peut être enregistré que sur un devis accepté.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  if exists (select 1 from public.invoices where quote_id = p_quote_id and cancelled_at is null) then
    raise exception 'Une facture existe : enregistrez le paiement sur la facture.' using errcode = 'P0001', detail = 'invoice_exists';
  end if;
  v_payment := public.insert_payment_instrument(
    v_quote.company_id, v_quote.customer_id, v_quote.id, null, 'deposit',
    p_amount, p_paid_at, p_method, p_notes, p_reference, p_bank_name, p_expected_collection_date, null, p_request_id);
  perform public.log_payment_event(v_payment, 'deposit_recorded');
  return v_payment.id;
end;
$function$;

revoke all on function public.insert_payment_instrument(uuid, uuid, uuid, uuid, text, numeric, date, text, text, text, text, date, uuid, uuid) from public, anon, authenticated;
revoke all on function public.replayed_payment(uuid, uuid, text, uuid, numeric) from public, anon, authenticated;
grant execute on function public.create_payment(uuid, numeric, date, text, text, text, text, date, uuid) to authenticated;
grant execute on function public.record_quote_deposit(uuid, numeric, date, text, text, text, text, date, uuid) to authenticated;
