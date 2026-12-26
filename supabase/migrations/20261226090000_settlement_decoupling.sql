-- Settlement decoupling: advances are no longer tied to "no invoice yet".
--
-- 1. quotes.advance_due_date / balance_due_date (optional payment deadlines). Set through the p_details keys
--    'advance_due_date' / 'balance_due_date' of create_quote_with_lines / update_quote_with_lines (no signature
--    change), and on an accepted root quote through the new RPC set_quote_payment_deadlines (owner/admin/sales).
--    The deadlines are not commercial content: prevent_locked_quote_content_change does not freeze them.
-- 2. A new initial quote requests a 50 % advance unless p_details says otherwise. Amendments still pass
--    advance_request_mode 'none' explicitly (create_amendment). Existing rows are not touched; the column
--    default stays 'none' (the CHECK requires a value for any other mode).
-- 3. record_quote_deposit is allowed while the only active invoice is a draft; once an invoice is issued,
--    money goes to the invoice (create_payment), as before (invoice_exists).
-- 4. A deposit that becomes collected while the job has an issued invoice is allocated to it at once
--    (AFTER trigger, idempotent on payment_id), exactly like issue_invoice allocates collected advances.
--    sync_invoice_totals counts deposits by quote_id and never reads allocations, so nothing is counted twice;
--    revert_payment_collection already refuses an advance allocated to an issued invoice.
-- 5. The advance cap (validate_payment_not_overpay) also counts pending/collected payments recorded on the
--    job's active invoices, since advances and draft-invoice payments can now coexist.
--
-- Rollback note: drop trigger trg_allocate_collected_deposit and function allocate_collected_deposit, drop
-- set_quote_payment_deadlines, restore create_quote_with_lines / update_quote_with_lines from 20261206092000,
-- record_quote_deposit from 20261206091000, validate_payment_not_overpay from 20261205090000, then drop the
-- two columns.

alter table public.quotes
  add column if not exists advance_due_date date,
  add column if not exists balance_due_date date;

-- ---------------------------------------------------------------------------------------------------------
-- 1 + 2. Quote creation / edition.

CREATE OR REPLACE FUNCTION public.create_quote_with_lines(p_company_id uuid, p_customer_id uuid, p_project_name text, p_notes text, p_conditions text, p_discount numeric, p_transport numeric, p_installation numeric, p_tax_rate numeric, p_created_by uuid, p_quote_type text, p_parent_quote_id uuid, p_lines jsonb, p_details jsonb DEFAULT '{}'::jsonb)
 RETURNS quotes
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_company_id uuid;
  v_company public.companies;
  v_customer public.customers;
  v_quote public.quotes;
  v_details jsonb := coalesce(p_details, '{}'::jsonb);
  v_discount numeric := coalesce(p_discount, 0);
  v_transport numeric := coalesce(p_transport, 0);
  v_installation numeric := coalesce(p_installation, 0);
  v_tax_rate numeric;
  v_lines jsonb;
  v_totals jsonb;
  v_label text;
  v_advance_mode text;
  v_advance_value numeric;
begin
  perform public.assert_company_role(variadic array['owner','admin','sales']::public.app_role[]);
  v_company_id := public.current_company_id();
  if v_company_id is null or v_company_id <> p_company_id then
    raise exception 'Atelier introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  select * into v_company from public.companies where id = v_company_id;

  select * into v_customer from public.customers where id = p_customer_id and company_id = v_company_id;
  if not found then
    raise exception 'Client introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;

  if p_parent_quote_id is not null and not exists (
    select 1 from public.quotes where id = p_parent_quote_id and company_id = v_company_id
  ) then
    raise exception 'Devis d''origine introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(case when jsonb_typeof(p_lines) = 'array' then p_lines else '[]'::jsonb end) as line(value)
    where nullif(line.value->>'product_id', '') is not null
      and not exists (
        select 1 from public.products p
        where p.id = (line.value->>'product_id')::uuid and p.company_id = v_company_id
      )
  ) then
    raise exception 'Produit introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;

  if jsonb_typeof(v_details) <> 'object' then
    raise exception 'Les informations du devis sont invalides.' using errcode = 'P0001', detail = 'invalid_state';
  end if;

  v_lines := public.normalize_quote_lines(p_lines);
  v_tax_rate := coalesce(p_tax_rate, v_company.default_tax);
  v_totals := public.calc_quote_totals(v_lines, v_discount, v_transport, v_installation, v_tax_rate);
  v_label := case when v_details ? 'project_label'
                  then public.customer_payload_text(v_details, 'project_label')
                  else nullif(btrim(p_project_name), '') end;
  -- A new initial quote requests a 50 % advance by default; amendments pass 'none' explicitly.
  if not (v_details ? 'advance_request_mode') and coalesce(p_quote_type, 'initial') <> 'amendment' then
    v_advance_mode := 'percent';
    v_advance_value := 50;
  else
    v_advance_mode := coalesce(public.customer_payload_text(v_details, 'advance_request_mode'), 'none');
    v_advance_value := case when v_advance_mode = 'none' then null
                            else nullif(v_details->>'advance_request_value', '')::numeric end;
  end if;

  insert into public.quotes (
    company_id, customer_id, quote_number, project_name, project_label,
    installation_address, site_contact_name, site_contact_phone,
    internal_notes, internal_site_notes, customer_notes, conditions, valid_until,
    subtotal, discount, transport, installation, tax_rate, tax_base, tax_amount, total,
    rounding_contract_version, created_by, quote_type, parent_quote_id,
    advance_request_mode, advance_request_value, advance_request_amount,
    advance_due_date, balance_due_date
  )
  values (
    p_company_id, p_customer_id, public.next_document_number('quote'), v_label, v_label,
    case when v_details ? 'installation_address'
         then public.customer_payload_text(v_details, 'installation_address') else v_customer.address end,
    case when v_details ? 'site_contact_name'
         then public.customer_payload_text(v_details, 'site_contact_name')
         else coalesce(v_customer.contact_person, v_customer.name) end,
    case when v_details ? 'site_contact_phone'
         then public.customer_payload_text(v_details, 'site_contact_phone') else v_customer.phone end,
    case when v_details ? 'internal_notes'
         then public.customer_payload_text(v_details, 'internal_notes') else nullif(btrim(p_notes), '') end,
    public.customer_payload_text(v_details, 'internal_site_notes'),
    public.customer_payload_text(v_details, 'customer_notes'),
    p_conditions,
    coalesce(nullif(v_details->>'valid_until', '')::date, current_date + v_company.default_quote_validity_days),
    (v_totals->>'subtotal')::numeric, v_discount, v_transport, v_installation, v_tax_rate,
    (v_totals->>'tax_base')::numeric, (v_totals->>'tax_amount')::numeric, (v_totals->>'total')::numeric,
    v_totals->>'contract_version', auth.uid(), p_quote_type, p_parent_quote_id,
    v_advance_mode, v_advance_value,
    public.calc_advance_request(v_advance_mode, v_advance_value, (v_totals->>'total')::numeric),
    nullif(v_details->>'advance_due_date', '')::date, nullif(v_details->>'balance_due_date', '')::date
  )
  returning * into v_quote;

  perform public.insert_normalized_quote_lines(v_quote.id, v_lines);

  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, metadata)
  values (v_company_id, 'quote', v_quote.id, 'created', auth.uid(),
          jsonb_build_object('total', v_quote.total, 'tax_rate', v_tax_rate,
                             'contract_version', v_quote.rounding_contract_version));

  return v_quote;
end;
$function$;

CREATE OR REPLACE FUNCTION public.update_quote_with_lines(p_quote_id uuid, p_customer_id uuid, p_project_name text, p_notes text, p_conditions text, p_discount numeric, p_transport numeric, p_installation numeric, p_tax_rate numeric, p_lines jsonb, p_details jsonb DEFAULT '{}'::jsonb)
 RETURNS quotes
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_company_id uuid;
  v_company public.companies;
  v_quote public.quotes;
  v_details jsonb := coalesce(p_details, '{}'::jsonb);
  v_discount numeric := coalesce(p_discount, 0);
  v_transport numeric := coalesce(p_transport, 0);
  v_installation numeric := coalesce(p_installation, 0);
  v_tax_rate numeric;
  v_lines jsonb;
  v_totals jsonb;
  v_label text;
  v_advance_mode text;
  v_advance_value numeric;
begin
  perform public.assert_company_role(variadic array['owner','admin','sales']::public.app_role[]);
  v_company_id := public.current_company_id();

  select * into v_quote
  from public.quotes
  where id = p_quote_id and company_id = v_company_id
  for update;
  if not found then
    raise exception 'Devis introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;

  -- Only a draft may be edited in place (FR-026). Offered or answered quotes are revised in Phase 3.
  if v_quote.status <> 'draft' or v_quote.archived_at is not null
     or exists (select 1 from public.invoices where quote_id = p_quote_id and cancelled_at is null) then
    raise exception 'Seul un devis en brouillon peut être modifié.' using errcode = 'P0001', detail = 'invalid_state';
  end if;

  if not exists (select 1 from public.customers where id = p_customer_id and company_id = v_company_id) then
    raise exception 'Client introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(case when jsonb_typeof(p_lines) = 'array' then p_lines else '[]'::jsonb end) as line(value)
    where nullif(line.value->>'product_id', '') is not null
      and not exists (
        select 1 from public.products p
        where p.id = (line.value->>'product_id')::uuid and p.company_id = v_company_id
      )
  ) then
    raise exception 'Produit introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;

  if jsonb_typeof(v_details) <> 'object' then
    raise exception 'Les informations du devis sont invalides.' using errcode = 'P0001', detail = 'invalid_state';
  end if;

  select * into v_company from public.companies where id = v_company_id;
  v_lines := public.normalize_quote_lines(p_lines);
  v_tax_rate := coalesce(p_tax_rate, v_company.default_tax);
  v_totals := public.calc_quote_totals(v_lines, v_discount, v_transport, v_installation, v_tax_rate);
  v_label := case when v_details ? 'project_label'
                  then public.customer_payload_text(v_details, 'project_label')
                  else nullif(btrim(p_project_name), '') end;
  v_advance_mode := case when v_details ? 'advance_request_mode'
                         then coalesce(public.customer_payload_text(v_details, 'advance_request_mode'), 'none')
                         else v_quote.advance_request_mode end;
  v_advance_value := case when v_advance_mode = 'none' then null
                          when v_details ? 'advance_request_value'
                            then nullif(v_details->>'advance_request_value', '')::numeric
                          when v_details ? 'advance_request_mode' then null
                          else v_quote.advance_request_value end;

  update public.quotes
  set customer_id = p_customer_id,
      project_name = v_label,
      project_label = v_label,
      installation_address = case when v_details ? 'installation_address'
                                  then public.customer_payload_text(v_details, 'installation_address')
                                  else installation_address end,
      site_contact_name = case when v_details ? 'site_contact_name'
                               then public.customer_payload_text(v_details, 'site_contact_name')
                               else site_contact_name end,
      site_contact_phone = case when v_details ? 'site_contact_phone'
                                then public.customer_payload_text(v_details, 'site_contact_phone')
                                else site_contact_phone end,
      internal_notes = case when v_details ? 'internal_notes'
                            then public.customer_payload_text(v_details, 'internal_notes')
                            else nullif(btrim(p_notes), '') end,
      internal_site_notes = case when v_details ? 'internal_site_notes'
                                 then public.customer_payload_text(v_details, 'internal_site_notes')
                                 else internal_site_notes end,
      customer_notes = case when v_details ? 'customer_notes'
                            then public.customer_payload_text(v_details, 'customer_notes')
                            else customer_notes end,
      conditions = p_conditions,
      valid_until = coalesce(nullif(v_details->>'valid_until', '')::date, valid_until,
                             current_date + v_company.default_quote_validity_days),
      subtotal = (v_totals->>'subtotal')::numeric,
      discount = v_discount,
      transport = v_transport,
      installation = v_installation,
      tax_rate = v_tax_rate,
      tax_base = (v_totals->>'tax_base')::numeric,
      tax_amount = (v_totals->>'tax_amount')::numeric,
      total = (v_totals->>'total')::numeric,
      rounding_contract_version = v_totals->>'contract_version',
      advance_request_mode = v_advance_mode,
      advance_request_value = v_advance_value,
      advance_request_amount = public.calc_advance_request(v_advance_mode, v_advance_value,
                                                           (v_totals->>'total')::numeric),
      advance_due_date = case when v_details ? 'advance_due_date'
                              then nullif(v_details->>'advance_due_date', '')::date else advance_due_date end,
      balance_due_date = case when v_details ? 'balance_due_date'
                              then nullif(v_details->>'balance_due_date', '')::date else balance_due_date end
  where id = p_quote_id
  returning * into v_quote;

  delete from public.quote_lines where quote_id = p_quote_id;
  perform public.insert_normalized_quote_lines(p_quote_id, v_lines);

  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, metadata)
  values (v_company_id, 'quote', p_quote_id, 'updated', auth.uid(),
          jsonb_build_object('total', v_quote.total, 'tax_rate', v_tax_rate,
                             'contract_version', v_quote.rounding_contract_version));

  return v_quote;
end;
$function$;

-- Payment deadlines of a job, settable after acceptance. Always on the root quote.
create or replace function public.set_quote_payment_deadlines(
  p_quote_id uuid, p_advance_due_date date, p_balance_due_date date
)
returns public.quotes
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_quote public.quotes;
begin
  perform public.assert_company_role(variadic array['owner','admin','sales']::public.app_role[]);
  select * into v_quote from public.quotes
  where id = p_quote_id and company_id = public.current_company_id()
  for update;
  if not found then
    raise exception 'Devis introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  if v_quote.quote_type = 'amendment' then
    raise exception 'Les échéances se fixent sur le devis d''origine.' using errcode = 'P0001', detail = 'not_root_quote';
  end if;
  if v_quote.archived_at is not null or v_quote.status = 'rejected' then
    raise exception 'Ce devis n''est plus actif.' using errcode = 'P0001', detail = 'invalid_state';
  end if;

  update public.quotes
  set advance_due_date = p_advance_due_date, balance_due_date = p_balance_due_date
  where id = v_quote.id
  returning * into v_quote;

  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, metadata)
  values (v_quote.company_id, 'quote', v_quote.id, 'payment_deadlines_set', auth.uid(),
          jsonb_build_object('advance_due_date', v_quote.advance_due_date, 'balance_due_date', v_quote.balance_due_date));
  return v_quote;
end;
$$;
revoke all on function public.set_quote_payment_deadlines(uuid, date, date) from public, anon;
grant execute on function public.set_quote_payment_deadlines(uuid, date, date) to authenticated;

-- ---------------------------------------------------------------------------------------------------------
-- 3. Advances while the invoice is still a draft.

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
  -- A draft invoice does not stop advances; an issued one takes the payments itself.
  if exists (select 1 from public.invoices where quote_id = p_quote_id and cancelled_at is null and issue_state <> 'draft') then
    raise exception 'Une facture existe : enregistrez le paiement sur la facture.' using errcode = 'P0001', detail = 'invoice_exists';
  end if;
  v_payment := public.insert_payment_instrument(
    v_quote.company_id, v_quote.customer_id, v_quote.id, null, 'deposit',
    p_amount, p_paid_at, p_method, p_notes, p_reference, p_bank_name, p_expected_collection_date, null, p_request_id);
  perform public.log_payment_event(v_payment, 'deposit_recorded');
  return v_payment.id;
end;
$function$;

-- ---------------------------------------------------------------------------------------------------------
-- 4. A collected advance on an invoiced job is deducted from the issued invoice, once.

create or replace function public.allocate_collected_deposit()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.payment_type = 'deposit' and new.status = 'collected'
     and (tg_op = 'INSERT' or old.status is distinct from 'collected') then
    insert into public.invoice_advance_allocations (company_id, invoice_id, payment_id, amount)
    select i.company_id, i.id, new.id, new.amount
    from public.invoices i
    where i.quote_id = new.quote_id and i.company_id = new.company_id
      and i.issue_state = 'issued' and i.cancelled_at is null
    order by i.issued_at
    limit 1
    on conflict (payment_id) do nothing;
  end if;
  return null;
end;
$$;
revoke all on function public.allocate_collected_deposit() from public, anon, authenticated;

drop trigger if exists trg_allocate_collected_deposit on public.payments;
create trigger trg_allocate_collected_deposit after insert or update of status on public.payments
  for each row execute function public.allocate_collected_deposit();

-- ---------------------------------------------------------------------------------------------------------
-- 5. The advance cap also counts payments recorded on the job's active invoices.

create or replace function public.validate_payment_not_overpay()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_invoice public.invoices;
  v_other numeric;
  v_quote_total numeric;
begin
  if new.status not in ('pending', 'collected') then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.amount = old.amount
     and ((new.status = 'collected' and old.status = 'pending') or (new.status = 'pending' and old.status = 'collected')) then
    return new; -- confirming or un-confirming a collection changes no promised amount
  end if;
  if new.amount is null or new.amount <= 0 then
    raise exception 'Le montant doit être positif.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  if new.company_id is null or new.customer_id is null then
    raise exception 'Payment company and customer are required' using errcode = '23502';
  end if;

  if new.payment_type = 'deposit' then
    select coalesce(q.current_contract_amount, q.total) into v_quote_total from public.quotes q
    where q.id = new.quote_id and q.company_id = new.company_id and q.customer_id = new.customer_id
    for update;
    if not found then
      raise exception 'Devis introuvable pour cet acompte.' using errcode = 'P0002', detail = 'not_found';
    end if;
    select coalesce(sum(p.amount), 0) into v_other from public.payments p
    where p.status in ('pending', 'collected')
      and p.id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid)
      and ((p.payment_type = 'deposit' and p.quote_id = new.quote_id)
           or (p.payment_type = 'invoice_payment'
               and p.invoice_id in (select i.id from public.invoices i
                                    where i.quote_id = new.quote_id and i.cancelled_at is null)));
    if v_other + new.amount > v_quote_total then
      raise exception 'Le montant dépasse le reste à couvrir (contrat %, déjà encaissé ou en attente %).', v_quote_total, v_other
        using errcode = 'P0001', detail = 'amount_exceeds_remaining';
    end if;
    return new;
  end if;

  select * into v_invoice from public.invoices where id = new.invoice_id for update;
  if not found then
    raise exception 'Facture introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  if v_invoice.company_id <> new.company_id or v_invoice.customer_id <> new.customer_id then
    raise exception 'Invoice payment company/customer mismatch' using errcode = '42501';
  end if;
  if v_invoice.cancelled_at is not null then
    raise exception 'Impossible d''enregistrer un paiement sur une facture annulée.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  select coalesce(sum(amount), 0) into v_other from public.payments
  where status in ('pending', 'collected')
    and id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid)
    and ((payment_type = 'invoice_payment' and invoice_id = new.invoice_id)
         or (payment_type = 'deposit' and quote_id = v_invoice.quote_id));
  if v_other + new.amount > v_invoice.total then
    raise exception 'Le montant dépasse le reste à couvrir (facture %, déjà encaissé ou en attente %).', v_invoice.total, v_other
      using errcode = 'P0001', detail = 'amount_exceeds_remaining';
  end if;
  return new;
end;
$$;
