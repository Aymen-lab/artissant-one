-- Phase 3 (US4), T062: optional advance request on the quote (FR-021–FR-023, D01.1, calculation contract
-- step 7). Disabled by default; fixed TND or percentage of the total TTC. A percentage recalculates with the
-- draft total; a fixed amount is kept and revalidated against it. The request is a payment condition only:
-- it has no cash, balance or KPI effect (FR-023). The revision snapshot (T055) freezes it with the terms.
-- Rollback note: drop the three columns and restore create/update_quote_with_lines and
-- prevent_locked_quote_content_change from 20261202091000.

alter table public.quotes
  add column if not exists advance_request_mode text not null default 'none',
  add column if not exists advance_request_value numeric(14,3),
  add column if not exists advance_request_amount numeric(14,3);
alter table public.quotes
  drop constraint if exists quotes_advance_request_mode_check,
  add constraint quotes_advance_request_mode_check check (advance_request_mode in ('none', 'fixed', 'percent')),
  drop constraint if exists quotes_advance_request_consistency_check,
  add constraint quotes_advance_request_consistency_check check (
    (advance_request_mode = 'none' and advance_request_value is null and advance_request_amount is null)
    or (advance_request_mode <> 'none' and advance_request_value > 0 and advance_request_amount >= 0));

-- Requested amount for a mode/value against a total TTC (null when there is no request).
create or replace function public.calc_advance_request(
  p_mode text,
  p_value numeric,
  p_total numeric,
  p_contract_version text default 'provisional-1'
)
returns numeric
language plpgsql
immutable
set search_path = public
as $$
begin
  if p_mode is null or p_mode = 'none' then
    return null;
  end if;
  if p_mode not in ('fixed', 'percent') then
    raise exception 'Mode d''acompte invalide : choisissez un montant fixe ou un pourcentage.'
      using errcode = 'P0001', detail = 'invalid_state';
  end if;
  if p_value is null or p_value <= 0 then
    raise exception 'Le montant ou le pourcentage d''acompte demandé doit être supérieur à zéro.'
      using errcode = 'P0001', detail = 'invalid_state';
  end if;
  if p_mode = 'percent' then
    if p_value > 100 then
      raise exception 'Le pourcentage d''acompte ne peut pas dépasser 100 %%.'
        using errcode = 'P0001', detail = 'invalid_state';
    end if;
    return public.round_tnd(coalesce(p_total, 0) * p_value / 100, p_contract_version);
  end if;
  if p_value <> round(p_value, 3) then
    raise exception 'L''acompte demandé ne peut pas avoir plus de 3 décimales.'
      using errcode = 'P0001', detail = 'invalid_state';
  end if;
  if p_value > coalesce(p_total, 0) then
    raise exception 'L''acompte demandé dépasse le total TTC du devis.'
      using errcode = 'P0001', detail = 'invalid_state';
  end if;
  return p_value;
end;
$$;

grant execute on function public.calc_advance_request(text, numeric, numeric, text) to authenticated;

-- The advance request is a customer-facing term: locked outside drafts like the rest of the content.
create or replace function public.prevent_locked_quote_content_change()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_content_changed boolean;
begin
  v_content_changed :=
    new.customer_id is distinct from old.customer_id
    or new.project_name is distinct from old.project_name
    or new.project_label is distinct from old.project_label
    or new.installation_address is distinct from old.installation_address
    or new.site_contact_name is distinct from old.site_contact_name
    or new.site_contact_phone is distinct from old.site_contact_phone
    or new.customer_notes is distinct from old.customer_notes
    or new.notes is distinct from old.notes
    or new.conditions is distinct from old.conditions
    or new.valid_until is distinct from old.valid_until
    or new.subtotal is distinct from old.subtotal
    or new.discount is distinct from old.discount
    or new.transport is distinct from old.transport
    or new.installation is distinct from old.installation
    or new.tax_rate is distinct from old.tax_rate
    or new.tax_base is distinct from old.tax_base
    or new.tax_amount is distinct from old.tax_amount
    or new.total is distinct from old.total
    or new.rounding_contract_version is distinct from old.rounding_contract_version
    or new.advance_request_mode is distinct from old.advance_request_mode
    or new.advance_request_value is distinct from old.advance_request_value
    or new.advance_request_amount is distinct from old.advance_request_amount;

  if v_content_changed
     and (
       old.archived_at is not null
       or old.status <> 'draft'::public.quote_status
       or exists (
         select 1 from public.invoices i
         where i.quote_id = old.id
           and i.cancelled_at is null
       )
     ) then
    raise exception 'Seul un devis en brouillon peut être modifié.'
      using errcode = 'P0001', detail = 'invalid_state';
  end if;

  return new;
end;
$$;

-- Quote RPCs, from the live definitions (20261202091000) plus the advance request. Same signatures.
-- p_details keys added: advance_request_mode ('none' | 'fixed' | 'percent') and advance_request_value
-- (TND for fixed, % for percent). Absent on create: no request. Absent on update: the stored mode and
-- value are kept and the amount is recomputed from the new total (percent) or revalidated (fixed).
create or replace function public.create_quote_with_lines(
  p_company_id uuid,
  p_customer_id uuid,
  p_project_name text,
  p_notes text,
  p_conditions text,
  p_discount numeric,
  p_transport numeric,
  p_installation numeric,
  p_tax_rate numeric,
  p_created_by uuid,
  p_quote_type text,
  p_parent_quote_id uuid,
  p_lines jsonb,
  p_details jsonb default '{}'::jsonb
)
returns public.quotes
language plpgsql
security definer
set search_path = public
as $$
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
  v_advance_mode := coalesce(public.customer_payload_text(v_details, 'advance_request_mode'), 'none');
  v_advance_value := case when v_advance_mode = 'none' then null
                          else nullif(v_details->>'advance_request_value', '')::numeric end;

  insert into public.quotes (
    company_id, customer_id, quote_number, project_name, project_label,
    installation_address, site_contact_name, site_contact_phone,
    internal_notes, internal_site_notes, customer_notes, notes, conditions, valid_until,
    subtotal, discount, transport, installation, tax_rate, tax_base, tax_amount, total,
    rounding_contract_version, created_by, quote_type, parent_quote_id,
    advance_request_mode, advance_request_value, advance_request_amount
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
    null,
    p_conditions,
    coalesce(nullif(v_details->>'valid_until', '')::date, current_date + v_company.default_quote_validity_days),
    (v_totals->>'subtotal')::numeric, v_discount, v_transport, v_installation, v_tax_rate,
    (v_totals->>'tax_base')::numeric, (v_totals->>'tax_amount')::numeric, (v_totals->>'total')::numeric,
    v_totals->>'contract_version', auth.uid(), p_quote_type, p_parent_quote_id,
    v_advance_mode, v_advance_value,
    public.calc_advance_request(v_advance_mode, v_advance_value, (v_totals->>'total')::numeric)
  )
  returning * into v_quote;

  perform public.insert_normalized_quote_lines(v_quote.id, v_lines);

  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, metadata)
  values (v_company_id, 'quote', v_quote.id, 'created', auth.uid(),
          jsonb_build_object('total', v_quote.total, 'tax_rate', v_tax_rate,
                             'contract_version', v_quote.rounding_contract_version));

  return v_quote;
end;
$$;

create or replace function public.update_quote_with_lines(
  p_quote_id uuid,
  p_customer_id uuid,
  p_project_name text,
  p_notes text,
  p_conditions text,
  p_discount numeric,
  p_transport numeric,
  p_installation numeric,
  p_tax_rate numeric,
  p_lines jsonb,
  p_details jsonb default '{}'::jsonb
)
returns public.quotes
language plpgsql
security definer
set search_path = public
as $$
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
      notes = null,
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
                                                           (v_totals->>'total')::numeric)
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
$$;
