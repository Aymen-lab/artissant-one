-- Phase 4 (T083, T084): final invoice draft -> issue, exactly-once advance allocation, fiscal readiness.
--
-- create_invoice_from_quote now creates an unnumbered draft for the root quote. issue_invoice runs the gates
-- (draft only, no unresolved amendment, fiscal readiness, early-invoicing confirmation when nothing is
-- fulfilled), rebuilds the lines from the current agreed scope, assigns the gapless FAC number, freezes the
-- issuer/customer/chantier snapshots and allocates the collected advances once (unique payment_id).
-- Issued invoices are immutable: cancel_invoice applies to drafts only. Existing invoices become 'issued'.
-- Fiscal rules that are not verified (stamp, withholding, e-invoicing, advance documents) are NOT here.

alter table public.invoices
  add column if not exists issue_state text not null default 'issued' check (issue_state in ('draft', 'issued')),
  add column if not exists issued_at timestamptz,
  add column if not exists issued_by uuid references auth.users(id) on delete set null,
  add column if not exists issuer_snapshot jsonb,
  add column if not exists customer_snapshot jsonb,
  add column if not exists chantier_snapshot jsonb,
  add column if not exists contract_revision_ids uuid[],
  add column if not exists rule_set_version text,
  add column if not exists rounding_contract_version text,
  add column if not exists early_invoicing_confirmed boolean not null default false;
-- Existing rows keep 'issued' (the default at add time); new rows are drafts.
alter table public.invoices alter column issue_state set default 'draft';
update public.invoices set issued_at = coalesce(issued_at, created_at) where issue_state = 'issued';
alter table public.invoices alter column invoice_number drop not null;
alter table public.invoices drop constraint if exists invoices_number_when_issued;
alter table public.invoices add constraint invoices_number_when_issued
  check (issue_state = 'draft' or invoice_number is not null);

create table if not exists public.invoice_advance_allocations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  invoice_id uuid not null references public.invoices(id) on delete restrict,
  payment_id uuid not null unique references public.payments(id) on delete restrict,
  amount numeric(14,3) not null check (amount > 0),
  created_at timestamptz not null default now()
);
alter table public.invoice_advance_allocations enable row level security;
drop policy if exists "company read advance allocations" on public.invoice_advance_allocations;
create policy "company read advance allocations" on public.invoice_advance_allocations
  for select to authenticated using (company_id = public.current_company_id());
revoke insert, update, delete on public.invoice_advance_allocations from anon, authenticated;
grant select on public.invoice_advance_allocations to authenticated;

-- ---------------------------------------------------------------------------------------------------------
-- Lines come from the current agreed scope, with the rounded line totals computed by the quote RPCs.
create or replace function public.rebuild_invoice_lines(p_invoice_id uuid, p_scope_quote_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.invoice_lines where invoice_id = p_invoice_id;
  insert into public.invoice_lines (company_id, invoice_id, source_quote_line_id, designation, product_type,
                                    category, dimensions, quantity, unit, unit_price, line_total, position)
  select i.company_id, i.id, ql.id,
         coalesce(nullif(trim(ql.description), ''), ql.product_type::text, 'Ligne facture'),
         ql.product_type::text, ql.category::text,
         case
           when ql.unit = 'm2' then concat(coalesce(ql.width_mm, ql.width * 1000)::numeric(12,0), ' x ',
                                           coalesce(ql.height_mm, ql.height * 1000)::numeric(12,0), ' mm')
           when ql.unit = 'ml' then concat(coalesce(ql.length_mm, ql.width * 1000)::numeric(12,0), ' mm')
           else null
         end,
         ql.quantity, ql.unit, ql.unit_price, ql.total, ql.position
  from public.invoices i
  join public.quote_lines ql on ql.quote_id = p_scope_quote_id
  where i.id = p_invoice_id;
end;
$$;
revoke execute on function public.rebuild_invoice_lines(uuid, uuid) from public, anon, authenticated;

-- The insert trigger now builds draft lines from the current scope (not only the root).
create or replace function public.snapshot_invoice_lines_from_quote()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.quote_id is null then
    return new;
  end if;
  perform public.rebuild_invoice_lines(new.id, coalesce(new.source_amendment_id, new.quote_id));
  return new;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
-- Fiscal readiness under the provisional-1 rule set (D01.3.1/D01.3.2 fields only).
create or replace function public.check_fiscal_readiness(p_customer_id uuid)
returns text[]
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_company public.companies;
  v_customer public.customers;
  v_missing text[] := '{}';
begin
  select * into v_company from public.companies where id = public.current_company_id();
  select * into v_customer from public.customers where id = p_customer_id and company_id = v_company.id;
  if coalesce(nullif(trim(coalesce(v_company.legal_name, v_company.name)), ''), '') = '' then v_missing := array_append(v_missing, 'company.legal_name'::text); end if;
  if coalesce(trim(v_company.tax_id), '') = '' then v_missing := array_append(v_missing, 'company.tax_id'::text); end if;
  if coalesce(trim(v_company.address), '') = '' then v_missing := array_append(v_missing, 'company.address'::text); end if;
  if v_company.default_tax is null then v_missing := array_append(v_missing, 'company.default_tax'::text); end if;
  if v_customer.id is null then
    v_missing := array_append(v_missing, 'customer'::text);
  else
    if v_customer.customer_type is null then v_missing := array_append(v_missing, 'customer.customer_type'::text); end if;
    if v_customer.customer_type = 'entreprise' then
      if coalesce(trim(coalesce(v_customer.legal_name, v_customer.name)), '') = '' then v_missing := array_append(v_missing, 'customer.legal_name'::text); end if;
      if coalesce(trim(v_customer.tax_id), '') = '' then v_missing := array_append(v_missing, 'customer.tax_id'::text); end if;
      if coalesce(trim(coalesce(v_customer.billing_address, v_customer.address)), '') = '' then v_missing := array_append(v_missing, 'customer.address'::text); end if;
    end if;
  end if;
  return v_missing;
end;
$$;
revoke execute on function public.check_fiscal_readiness(uuid) from public, anon;
grant execute on function public.check_fiscal_readiness(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------------------
-- create_invoice_from_quote: unnumbered draft for the root quote, amount = current contract.
create or replace function public.create_invoice_from_quote(p_quote_id uuid, p_due_date date)
returns public.invoices
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_quote public.quotes;
  v_scope uuid;
  v_total numeric;
  v_invoice public.invoices;
begin
  perform public.assert_company_role(variadic array['owner','admin']::public.app_role[]);
  v_company_id := public.current_company_id();

  select * into v_quote from public.quotes where id = p_quote_id and company_id = v_company_id for update;
  if not found then
    raise exception 'Devis introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  if v_quote.quote_type = 'amendment' then
    raise exception 'La facture se prépare depuis le devis d''origine.' using errcode = 'P0001', detail = 'not_root_quote';
  end if;
  if v_quote.archived_at is not null or v_quote.status <> 'accepted' then
    raise exception 'Seul un devis accepté peut être facturé.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  if exists (select 1 from public.quotes a where a.parent_quote_id = v_quote.id and a.quote_type = 'amendment'
             and a.archived_at is null and a.status in ('draft', 'sent')) then
    raise exception 'Un avenant est en cours : acceptez-le, refusez-le ou retirez-le avant de facturer.'
      using errcode = 'P0001', detail = 'amendment_unresolved';
  end if;
  if exists (select 1 from public.invoices where quote_id = p_quote_id and cancelled_at is null) then
    raise exception 'Une facture existe déjà pour ce travail.' using errcode = 'P0001', detail = 'invoice_exists';
  end if;

  v_scope := public.current_scope_quote_id(v_quote.id);
  v_total := coalesce(v_quote.current_contract_amount, v_quote.total);

  insert into public.invoices (company_id, quote_id, source_amendment_id, customer_id, invoice_number, due_date,
                               total, balance, paid, status, issue_state)
  values (v_company_id, v_quote.id, nullif(v_scope, v_quote.id), v_quote.customer_id, null, p_due_date,
          v_total, v_total, 0, 'unpaid', 'draft')
  returning * into v_invoice;

  perform public.sync_invoice_totals(v_invoice.id);
  select * into v_invoice from public.invoices where id = v_invoice.id;

  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, metadata)
  values (v_company_id, 'invoice', v_invoice.id, 'draft_created', auth.uid(),
          jsonb_build_object('quote_id', v_quote.id, 'quote_number', v_quote.quote_number, 'total', v_invoice.total));
  return v_invoice;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
create or replace function public.issue_invoice(p_invoice_id uuid, p_early_invoicing_confirmed boolean default false)
returns public.invoices
language plpgsql
security definer
set search_path = public
as $$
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

  select * into v_invoice from public.invoices where id = p_invoice_id and company_id = v_company_id for update;
  if not found then
    raise exception 'Facture introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  if v_invoice.cancelled_at is not null or v_invoice.issue_state <> 'draft' then
    raise exception 'Seul un brouillon de facture peut être émis.' using errcode = 'P0001', detail = 'invalid_state';
  end if;

  select * into v_root from public.quotes where id = v_invoice.quote_id for update;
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
$$;
revoke execute on function public.issue_invoice(uuid, boolean) from public, anon;
grant execute on function public.issue_invoice(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------------------------------------
-- Drafts only; issued documents are corrected in Phase 5 (credit notes), never cancelled.
create or replace function public.cancel_invoice(p_invoice_id uuid, p_reason text default null)
returns public.invoices
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_invoice public.invoices;
begin
  perform public.assert_company_role(variadic array['owner','admin']::public.app_role[]);
  v_company_id := public.current_company_id();
  select * into v_invoice from public.invoices where id = p_invoice_id and company_id = v_company_id for update;
  if not found then
    raise exception 'Facture introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  if v_invoice.issue_state = 'issued' then
    raise exception 'Une facture émise ne peut plus être annulée.' using errcode = 'P0001', detail = 'issued_document_immutable';
  end if;
  if v_invoice.cancelled_at is not null then
    raise exception 'Ce brouillon est déjà abandonné.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  if exists (select 1 from public.payments where invoice_id = p_invoice_id and status in ('pending', 'collected')) then
    raise exception 'Ce brouillon a des paiements : il ne peut pas être abandonné.' using errcode = 'P0001', detail = 'invalid_state';
  end if;

  update public.invoices
  set cancelled_at = now(), cancelled_by = auth.uid(), cancellation_reason = nullif(trim(coalesce(p_reason, '')), '')
  where id = p_invoice_id
  returning * into v_invoice;

  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, reason, metadata)
  values (v_company_id, 'invoice', v_invoice.id, 'draft_abandoned', auth.uid(), nullif(trim(coalesce(p_reason, '')), ''),
          jsonb_build_object('total', v_invoice.total));
  return v_invoice;
end;
$$;

-- Fiscal profile fields editable from Settings (T088): legal name, VAT status, quote validity.
create or replace function public.update_company_profile(p_payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_name text := public.customer_payload_text(p_payload, 'name');
  v_tax numeric;
  v_validity integer;
begin
  perform public.assert_company_role(variadic array['owner','admin']::public.app_role[]);
  v_company_id := public.current_company_id();
  if v_name is null then
    raise exception 'Le nom de l''atelier est obligatoire.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  if p_payload ? 'default_tax' then
    v_tax := nullif(p_payload->>'default_tax', '')::numeric;
    if v_tax is null or v_tax < 0 or v_tax > 100 then
      raise exception 'Le taux de TVA doit être compris entre 0 et 100.' using errcode = 'P0001', detail = 'invalid_vat_rate';
    end if;
  end if;
  if p_payload ? 'default_quote_validity_days' then
    v_validity := nullif(p_payload->>'default_quote_validity_days', '')::integer;
    if v_validity is null or v_validity < 1 or v_validity > 365 then
      raise exception 'La validité doit être comprise entre 1 et 365 jours.' using errcode = 'P0001', detail = 'invalid_state';
    end if;
  end if;

  update public.companies set
    name = v_name,
    phone = public.customer_payload_text(p_payload, 'phone'),
    address = public.customer_payload_text(p_payload, 'address'),
    email = public.customer_payload_text(p_payload, 'email'),
    tax_id = public.customer_payload_text(p_payload, 'tax_id'),
    currency = coalesce(public.customer_payload_text(p_payload, 'currency'), currency),
    default_tax = case when p_payload ? 'default_tax' then v_tax else default_tax end,
    payment_terms = public.customer_payload_text(p_payload, 'payment_terms'),
    legal_name = case when p_payload ? 'legal_name' then public.customer_payload_text(p_payload, 'legal_name') else legal_name end,
    vat_status = case when p_payload ? 'vat_status' then public.customer_payload_text(p_payload, 'vat_status') else vat_status end,
    default_quote_validity_days = coalesce(v_validity, default_quote_validity_days)
  where id = v_company_id;

  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, metadata)
  values (v_company_id, 'company', v_company_id, 'profile_updated', auth.uid(), jsonb_build_object('name', v_name));
  return v_company_id;
end;
$$;
