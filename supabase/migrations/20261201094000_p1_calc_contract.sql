-- Phase 1 (Integrity foundation), T021: calculation contract `provisional-1`
-- (contracts/calculation-contract.md, research R-02). One authoritative SQL implementation, mirrored by
-- src/shared/lib/money.ts and checked against the same golden fixtures. ⛔G-FIS-03 decides the verified
-- rounding rule later as a new version; this one is never rewritten.

create or replace function public.round_tnd(p_value numeric, p_contract_version text default 'provisional-1')
returns numeric
language plpgsql
immutable
as $$
begin
  if p_contract_version is distinct from 'provisional-1' then
    raise exception 'Unknown rounding contract %', p_contract_version using errcode = 'P0001', detail = 'invalid_state';
  end if;
  -- numeric round() rounds half away from zero.
  return round(p_value, 3);
end;
$$;

-- Physical dimensions in millimetres. m2: w·h/1e6; ml: length (legacy: width) /1000; piece and the
-- legacy forfait: 1. The measure is exact; only the line total is rounded.
create or replace function public.calc_line_total(
  p_unit text,
  p_width_mm numeric,
  p_height_mm numeric,
  p_length_mm numeric,
  p_quantity numeric,
  p_unit_price numeric,
  p_contract_version text default 'provisional-1'
)
returns numeric
language sql
immutable
as $$
  select public.round_tnd(
    (case coalesce(p_unit, 'piece')
       when 'm2' then coalesce(p_width_mm, 0) * coalesce(p_height_mm, 0) / 1000000
       when 'ml' then coalesce(p_length_mm, p_width_mm, 0) / 1000
       else 1
     end) * coalesce(p_quantity, 1) * coalesce(p_unit_price, 0),
    p_contract_version)
$$;

-- Accepts lines in millimetres (width_mm/height_mm/length_mm) or the current metre fields (width/height).
create or replace function public.quote_line_total_from_jsonb(p_line jsonb)
returns numeric
language sql
immutable
as $$
  select public.calc_line_total(
    p_line->>'unit',
    coalesce(nullif(p_line->>'width_mm', '')::numeric, nullif(p_line->>'width', '')::numeric * 1000),
    coalesce(nullif(p_line->>'height_mm', '')::numeric, nullif(p_line->>'height', '')::numeric * 1000),
    nullif(p_line->>'length_mm', '')::numeric,
    coalesce(nullif(p_line->>'quantity', '')::numeric, 1),
    coalesce(nullif(p_line->>'unit_price', '')::numeric, 0))
$$;

create or replace function public.assert_valid_tax_rate(p_tax_rate numeric)
returns void
language plpgsql
immutable
as $$
begin
  if p_tax_rate is null or p_tax_rate < 0 or p_tax_rate > 100 then
    raise exception 'Le taux de TVA doit être renseigné et compris entre 0 et 100.'
      using errcode = 'P0001', detail = 'invalid_vat_rate';
  end if;
end;
$$;

create or replace function public.calc_quote_totals(
  p_lines jsonb,
  p_discount numeric,
  p_transport numeric,
  p_installation numeric,
  p_tax_rate numeric,
  p_contract_version text default 'provisional-1'
)
returns jsonb
language plpgsql
immutable
as $$
declare
  v_subtotal numeric;
  v_base numeric;
  v_tax numeric;
begin
  perform public.assert_valid_tax_rate(p_tax_rate);
  select coalesce(sum(public.quote_line_total_from_jsonb(line.value)), 0)
    into v_subtotal
  from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) as line(value);

  v_base := v_subtotal - coalesce(p_discount, 0) + coalesce(p_transport, 0) + coalesce(p_installation, 0);
  if v_base < 0 then
    raise exception 'La remise dépasse le montant du devis.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  v_tax := public.round_tnd(v_base * p_tax_rate / 100, p_contract_version);
  return jsonb_build_object(
    'subtotal', v_subtotal,
    'tax_base', v_base,
    'tax_amount', v_tax,
    'total', v_base + v_tax,
    'contract_version', p_contract_version
  );
end;
$$;

-- Money columns to numeric(14,3), with no value change: abort if any stored amount would move by more
-- than half a millime.
do $$
declare
  v_drift bigint;
begin
  select count(*) into v_drift from (
    select subtotal as v from public.quotes union all select discount from public.quotes
    union all select transport from public.quotes union all select installation from public.quotes
    union all select tax_amount from public.quotes union all select total from public.quotes
    union all select unit_price from public.quote_lines union all select total from public.quote_lines
    union all select total from public.invoices union all select paid from public.invoices
    union all select balance from public.invoices union all select amount from public.payments
  ) amounts
  where abs(v - round(v, 3)) > 0.0005;
  if v_drift > 0 then
    raise exception 'Money column migration aborted: % stored amount(s) have more than 3 decimals', v_drift;
  end if;
end;
$$;

alter table public.quotes
  alter column subtotal type numeric(14,3),
  alter column discount type numeric(14,3),
  alter column transport type numeric(14,3),
  alter column installation type numeric(14,3),
  alter column tax_amount type numeric(14,3),
  alter column total type numeric(14,3);
alter table public.quote_lines
  alter column unit_price type numeric(14,3),
  alter column total type numeric(14,3);
alter table public.invoices
  alter column total type numeric(14,3),
  alter column paid type numeric(14,3),
  alter column balance type numeric(14,3);
alter table public.payments
  alter column amount type numeric(14,3);

grant execute on function public.round_tnd(numeric, text) to authenticated;
grant execute on function public.calc_line_total(text, numeric, numeric, numeric, numeric, numeric, text) to authenticated;
grant execute on function public.calc_quote_totals(jsonb, numeric, numeric, numeric, numeric, text) to authenticated;

-- Quote RPCs below: generated from the live definitions plus the T018 role assertion, with these changes:
--   * totals come from calc_quote_totals (contract provisional-1); a null VAT rate is rejected;
--   * created_by is auth.uid(), never the client-supplied p_created_by (T020);
--   * each call writes exactly one document_events row (FR-084).

CREATE OR REPLACE FUNCTION public.create_quote_with_lines(p_company_id uuid, p_customer_id uuid, p_project_name text, p_notes text, p_conditions text, p_discount numeric, p_transport numeric, p_installation numeric, p_tax_rate numeric, p_created_by uuid, p_quote_type text, p_parent_quote_id uuid, p_lines jsonb)
 RETURNS quotes
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_company_id uuid;
  v_quote public.quotes;
  v_discount numeric := coalesce(p_discount, 0);
  v_transport numeric := coalesce(p_transport, 0);
  v_installation numeric := coalesce(p_installation, 0);
  v_tax_rate numeric := p_tax_rate;
  v_totals jsonb;
  v_subtotal numeric;
  v_base numeric;
  v_tax_amount numeric;
  v_total numeric;
begin
  perform public.assert_company_role(variadic array['owner','admin','sales']::public.app_role[]);
  v_company_id := public.current_company_id();
  if v_company_id is null or v_company_id <> p_company_id then
    raise exception 'Invalid company context' using errcode = 'P0002', detail = 'not_found';
  end if;

  if not exists (select 1 from public.customers where id = p_customer_id and company_id = v_company_id) then
    raise exception 'Customer not found for current company' using errcode = 'P0002', detail = 'not_found';
  end if;

  if p_parent_quote_id is not null and not exists (
    select 1 from public.quotes
    where id = p_parent_quote_id
      and company_id = v_company_id
  ) then
    raise exception 'Parent quote not found for current company' using errcode = 'P0002', detail = 'not_found';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) as line(value)
    where line.value ? 'product_id'
      and nullif(line.value->>'product_id', '') is not null
      and not exists (
        select 1 from public.products p
        where p.id = (line.value->>'product_id')::uuid
          and p.company_id = v_company_id
      )
  ) then
    raise exception 'Product not found for current company' using errcode = 'P0002', detail = 'not_found';
  end if;

  v_totals := public.calc_quote_totals(p_lines, v_discount, v_transport, v_installation, v_tax_rate);
  v_subtotal := (v_totals->>'subtotal')::numeric;
  v_base := (v_totals->>'tax_base')::numeric;
  v_tax_amount := (v_totals->>'tax_amount')::numeric;
  v_total := (v_totals->>'total')::numeric;

  insert into public.quotes (
    company_id, customer_id, quote_number, project_name, subtotal, discount,
    transport, installation, tax_rate, tax_amount, total, notes, conditions,
    created_by, quote_type, parent_quote_id
  )
  values (
    p_company_id, p_customer_id, public.next_document_number('quote'), p_project_name,
    v_subtotal, v_discount, v_transport, v_installation, v_tax_rate, v_tax_amount,
    v_total, p_notes, p_conditions, auth.uid(), p_quote_type, p_parent_quote_id
  )
  returning * into v_quote;

  insert into public.quote_lines (
    quote_id, product_id, category, product_type, description, width, height,
    quantity, unit, unit_price, total, position
  )
  select
    v_quote.id,
    nullif(line.value->>'product_id', '')::uuid,
    line.value->>'category',
    coalesce(line.value->>'product_type', 'autre')::public.product_type,
    line.value->>'description',
    coalesce((line.value->>'width')::numeric, 0),
    coalesce((line.value->>'height')::numeric, 0),
    coalesce((line.value->>'quantity')::numeric, 1),
    coalesce(line.value->>'unit', 'piece')::public.pricing_unit,
    coalesce((line.value->>'unit_price')::numeric, 0),
    public.quote_line_total_from_jsonb(line.value),
    (line.ordinality - 1)::integer
  from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) with ordinality as line(value, ordinality);

  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, metadata)
  values (v_company_id, 'quote', v_quote.id, 'created', auth.uid(),
          jsonb_build_object('total', v_total, 'contract_version', 'provisional-1'));

  return v_quote;
end;
$function$;

CREATE OR REPLACE FUNCTION public.update_quote_with_lines(p_quote_id uuid, p_customer_id uuid, p_project_name text, p_notes text, p_conditions text, p_discount numeric, p_transport numeric, p_installation numeric, p_tax_rate numeric, p_lines jsonb)
 RETURNS quotes
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_company_id uuid;
  v_quote public.quotes;
  v_discount numeric := coalesce(p_discount, 0);
  v_transport numeric := coalesce(p_transport, 0);
  v_installation numeric := coalesce(p_installation, 0);
  v_tax_rate numeric := p_tax_rate;
  v_totals jsonb;
  v_subtotal numeric;
  v_base numeric;
  v_tax_amount numeric;
  v_total numeric;
begin
  perform public.assert_company_role(variadic array['owner','admin','sales']::public.app_role[]);
  v_company_id := public.current_company_id();
  if v_company_id is null then
    raise exception 'No company is associated with the current user' using errcode = '42501';
  end if;

  select * into v_quote
  from public.quotes
  where id = p_quote_id and company_id = v_company_id
  for update;

  if not found then
    raise exception 'Quote not found' using errcode = 'P0002';
  end if;

  if exists (select 1 from public.invoices where quote_id = p_quote_id and cancelled_at is null) then
    raise exception 'Cannot update a quote that already has an invoice' using errcode = '55000';
  end if;

  if not exists (
    select 1 from public.customers
    where id = p_customer_id
      and company_id = v_company_id
  ) then
    raise exception 'Customer not found for current company' using errcode = 'P0002', detail = 'not_found';
  end if;

  if v_quote.parent_quote_id is not null and not exists (
    select 1 from public.quotes
    where id = v_quote.parent_quote_id
      and company_id = v_company_id
  ) then
    raise exception 'Parent quote not found for current company' using errcode = 'P0002', detail = 'not_found';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) as line(value)
    where line.value ? 'product_id'
      and nullif(line.value->>'product_id', '') is not null
      and not exists (
        select 1 from public.products p
        where p.id = (line.value->>'product_id')::uuid
          and p.company_id = v_company_id
      )
  ) then
    raise exception 'Product not found for current company' using errcode = 'P0002', detail = 'not_found';
  end if;

  v_totals := public.calc_quote_totals(p_lines, v_discount, v_transport, v_installation, v_tax_rate);
  v_subtotal := (v_totals->>'subtotal')::numeric;
  v_base := (v_totals->>'tax_base')::numeric;
  v_tax_amount := (v_totals->>'tax_amount')::numeric;
  v_total := (v_totals->>'total')::numeric;

  update public.quotes
  set customer_id = p_customer_id,
      project_name = p_project_name,
      subtotal = v_subtotal,
      discount = v_discount,
      transport = v_transport,
      installation = v_installation,
      tax_rate = v_tax_rate,
      tax_amount = v_tax_amount,
      total = v_total,
      notes = p_notes,
      conditions = p_conditions
  where id = p_quote_id
  returning * into v_quote;

  delete from public.quote_lines where quote_id = p_quote_id;

  insert into public.quote_lines (
    quote_id, product_id, category, product_type, description, width, height,
    quantity, unit, unit_price, total, position
  )
  select
    p_quote_id,
    nullif(line.value->>'product_id', '')::uuid,
    line.value->>'category',
    coalesce(line.value->>'product_type', 'autre')::public.product_type,
    line.value->>'description',
    coalesce((line.value->>'width')::numeric, 0),
    coalesce((line.value->>'height')::numeric, 0),
    coalesce((line.value->>'quantity')::numeric, 1),
    coalesce(line.value->>'unit', 'piece')::public.pricing_unit,
    coalesce((line.value->>'unit_price')::numeric, 0),
    public.quote_line_total_from_jsonb(line.value),
    (line.ordinality - 1)::integer
  from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) with ordinality as line(value, ordinality);

  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, metadata)
  values (v_company_id, 'quote', p_quote_id, 'updated', auth.uid(),
          jsonb_build_object('total', v_total, 'contract_version', 'provisional-1'));

  return v_quote;
end;
$function$;
