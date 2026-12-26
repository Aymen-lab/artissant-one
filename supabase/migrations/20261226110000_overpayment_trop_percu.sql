-- Trop-perçu: an accepted amendment may lower the contract below the money already collected.
--
-- Owner decision (2026-12-26). The excess is a customer liability ("trop-perçu"): not revenue, not a discount,
-- not taxable. Historical payments are untouched (no automatic refund, credit note or reversal).
-- * invoices.paid is the amount applied to the invoice: least(collected, total); balance = total - paid (0 when
--   over). The excess (collected - total) is derived, never stored on invoice rows; paid <= total still holds.
-- * apply_accepted_amendment: no longer skips a draft invoice when collected > new total; the draft follows the
--   new contract (paid capped). Still refused once the final invoice is issued (issued rows are not modified).
--   An 'overpayment_recorded' event is logged on the root quote when the new contract leaves an excess.
-- * issue_invoice: the overpayment_unresolved gate is removed; advance allocations are capped at the invoice
--   total (oldest collected first); the 'issued' event carries the overpayment amount.
-- * create_invoice_from_quote is unchanged: it delegates paid to sync_invoice_totals, which now caps.
-- * The payment cap trigger is unchanged: nothing can be added while the job is covered (or over).
--
-- Rollback note: restore sync_invoice_totals from 20261203090000, apply_accepted_amendment from 20261204090000
-- and issue_invoice from 20261206091000.

-- ---------------------------------------------------------------------------------------------------------
create or replace function public.sync_invoice_totals(p_invoice_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_invoice public.invoices;
  v_collected numeric;
  v_paid numeric;
begin
  if p_invoice_id is null then
    return;
  end if;
  select * into v_invoice from public.invoices where id = p_invoice_id for update;
  if not found or v_invoice.cancelled_at is not null then
    return;
  end if;

  select coalesce(sum(amount), 0) into v_collected
  from public.payments
  where status = 'collected'
    and ((payment_type = 'invoice_payment' and invoice_id = p_invoice_id)
         or (payment_type = 'deposit' and quote_id = v_invoice.quote_id));
  -- Money above the total is a trop-perçu, not an invoice payment.
  v_paid := least(v_collected, v_invoice.total);

  update public.invoices
  set paid = v_paid,
      balance = total - v_paid,
      status = case
        when v_paid >= total then 'paid'::public.invoice_status
        when v_paid > 0 then 'partial'::public.invoice_status
        when due_date is not null and due_date < current_date then 'overdue'::public.invoice_status
        else 'unpaid'::public.invoice_status
      end
  where id = p_invoice_id;
end;
$$;
revoke execute on function public.sync_invoice_totals(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------
create or replace function public.apply_accepted_amendment()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_collected numeric;
  v_invoice_id uuid;
begin
  if new.quote_type = 'amendment' and new.parent_quote_id is not null
     and new.status = 'accepted' and old.status is distinct from 'accepted' then
    if exists (select 1 from public.invoices i where i.quote_id = new.parent_quote_id and i.cancelled_at is null
               and i.issue_state = 'issued') then
      raise exception 'La facture finale est émise : l''avenant ne peut plus être accepté.'
        using errcode = 'P0001', detail = 'final_invoice_issued';
    end if;
    update public.quotes set current_contract_amount = new.total where id = new.parent_quote_id;
    -- An open draft invoice follows the new agreed scope, also below the money collected (paid is capped).
    update public.invoices
    set total = new.total, paid = least(paid, new.total), balance = new.total - least(paid, new.total),
        source_amendment_id = new.id
    where quote_id = new.parent_quote_id and issue_state = 'draft' and cancelled_at is null
    returning id into v_invoice_id;
    perform public.rebuild_invoice_lines(v_invoice_id, new.id) where v_invoice_id is not null;
    perform public.sync_invoice_totals(v_invoice_id);

    select coalesce(sum(p.amount), 0) into v_collected from public.payments p
    where p.status = 'collected'
      and ((p.payment_type = 'deposit' and p.quote_id = new.parent_quote_id)
           or (p.payment_type = 'invoice_payment' and p.invoice_id = v_invoice_id));
    if v_collected > new.total then
      insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, metadata)
      values (new.company_id, 'quote', new.parent_quote_id, 'overpayment_recorded', auth.uid(),
              jsonb_build_object('overpayment', v_collected - new.total, 'collected', v_collected,
                                 'contract', new.total, 'amendment_id', new.id));
    end if;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------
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

  -- Collected money above the contract is a trop-perçu (customer liability): issuance is allowed.
  select coalesce(sum(amount), 0) into v_collected from public.payments
  where status = 'collected'
    and ((payment_type = 'deposit' and quote_id = v_root.id)
         or (payment_type = 'invoice_payment' and invoice_id = v_invoice.id));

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
    paid = least(paid, v_total),
    balance = v_total - least(paid, v_total),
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

  -- Collected advances are applied exactly once, oldest first, never beyond the invoice total;
  -- pending/rejected/voided/reversed are not.
  insert into public.invoice_advance_allocations (company_id, invoice_id, payment_id, amount)
  select v_company_id, v_invoice.id, x.id, x.applied
  from (
    select p.id,
           least(p.amount, greatest(v_total - coalesce(sum(p.amount) over (
             order by p.collected_at, p.recorded_at, p.id rows between unbounded preceding and 1 preceding), 0), 0)) as applied
    from public.payments p
    where p.quote_id = v_root.id and p.payment_type = 'deposit' and p.status = 'collected'
  ) x
  where x.applied > 0
  on conflict (payment_id) do nothing;

  perform public.sync_invoice_totals(v_invoice.id);
  select * into v_invoice from public.invoices where id = v_invoice.id;

  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, metadata)
  values (v_company_id, 'invoice', v_invoice.id, 'issued', auth.uid(),
          jsonb_build_object('invoice_number', v_invoice.invoice_number, 'total', v_invoice.total,
                             'advances_applied', least(v_collected, v_total),
                             'overpayment', greatest(v_collected - v_total, 0),
                             'early', coalesce(p_early_invoicing_confirmed, false)));
  return v_invoice;
end;
$function$;
