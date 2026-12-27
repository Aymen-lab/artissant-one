-- FODEC (Fonds de développement de la compétitivité industrielle, 1 %) — D18.
-- Additive only. Every existing company, devis, avenant and invoice keeps rate 0 and its stored amounts;
-- nothing is recomputed. Fiscal rules applied (to be confirmed by the workshop's accountant):
--   * FODEC = 1 % of the HT price of the locally manufactured goods sold (after their share of the
--     discount). Services — pose and transport (header amounts) and lines marked "hors FODEC" — are
--     not in the base.
--   * FODEC is part of the TVA base: TVA = (HT after discount + FODEC) × TVA rate.
--   * TTC = HT after discount + FODEC + TVA. Same TND rounding (3 decimals, half away from zero) as
--     calculation contract provisional-1, which is unchanged when the rate is 0.

-- 1. Columns (defaults keep the current behaviour).
alter table public.companies
  add column if not exists default_fodec_rate numeric(5,2) not null default 0;
alter table public.companies drop constraint if exists companies_default_fodec_rate_check;
alter table public.companies
  add constraint companies_default_fodec_rate_check check (default_fodec_rate in (0, 1));

alter table public.quotes
  add column if not exists fodec_rate numeric(5,2) not null default 0,
  add column if not exists fodec_base numeric(14,3) not null default 0,
  add column if not exists fodec_amount numeric(14,3) not null default 0;
alter table public.quotes drop constraint if exists quotes_fodec_rate_check;
alter table public.quotes
  add constraint quotes_fodec_rate_check check (fodec_rate in (0, 1) and fodec_base >= 0 and fodec_amount >= 0);

alter table public.quote_lines
  add column if not exists fodec_applicable boolean not null default true;

comment on column public.quotes.fodec_base is
  'FODEC base: HT of the lines subject to FODEC, less their pro-rata share of the discount.';
comment on column public.quote_lines.fodec_applicable is
  'Line counted in the FODEC base (goods manufactured by the workshop). False for services.';

-- 2. Totals: the contract function gains an optional FODEC rate (default 0 = previous results).
drop function if exists public.calc_quote_totals(jsonb, numeric, numeric, numeric, numeric, text);
create or replace function public.calc_quote_totals(
  p_lines jsonb,
  p_discount numeric,
  p_transport numeric,
  p_installation numeric,
  p_tax_rate numeric,
  p_fodec_rate numeric default 0,
  p_contract_version text default 'provisional-1'
)
returns jsonb
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_subtotal numeric;
  v_fodec_lines numeric;
  v_base numeric;
  v_discount numeric := coalesce(p_discount, 0);
  v_rate numeric := coalesce(p_fodec_rate, 0);
  v_fodec_base numeric := 0;
  v_fodec numeric := 0;
  v_tax numeric;
begin
  perform public.assert_valid_tax_rate(p_tax_rate);
  if v_rate not in (0, 1) then
    raise exception 'Le taux FODEC doit être 0 %% ou 1 %%.' using errcode = 'P0001', detail = 'invalid_fodec_rate';
  end if;
  select coalesce(sum(t.total), 0), coalesce(sum(t.total) filter (where t.applicable), 0)
    into v_subtotal, v_fodec_lines
  from (
    select public.quote_line_total_from_jsonb(line.value) as total,
           coalesce(nullif(line.value->>'fodec_applicable', '')::boolean, true) as applicable
    from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) as line(value)
  ) t;

  v_base := v_subtotal - v_discount + coalesce(p_transport, 0) + coalesce(p_installation, 0);
  if v_base < 0 then
    raise exception 'La remise dépasse le montant du devis.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  if v_rate > 0 and v_fodec_lines > 0 then
    -- The discount applies to the lines: the FODEC lines bear their pro-rata share of it.
    v_fodec_base := case when v_discount = 0 then v_fodec_lines
                         else public.round_tnd(greatest(v_fodec_lines - v_discount * v_fodec_lines / v_subtotal, 0),
                                               p_contract_version) end;
    v_fodec := public.round_tnd(v_fodec_base * v_rate / 100, p_contract_version);
  end if;
  v_tax := public.round_tnd((v_base + v_fodec) * p_tax_rate / 100, p_contract_version);
  return jsonb_build_object(
    'subtotal', v_subtotal,
    'tax_base', v_base,
    'fodec_rate', v_rate,
    'fodec_base', v_fodec_base,
    'fodec_amount', v_fodec,
    'tax_amount', v_tax,
    'total', v_base + v_fodec + v_tax,
    'contract_version', p_contract_version
  );
end;
$$;


-- 3. Quote lines carry the FODEC flag (normalised, stored, copied into avenants).

create or replace function public.normalize_quote_lines(p_lines jsonb)
returns jsonb
language plpgsql
immutable
set search_path = public
as $$
declare
  v_line jsonb;
  v_position integer := 0;
  v_unit public.pricing_unit;
  v_has_mm boolean;
  v_w numeric;
  v_h numeric;
  v_l numeric;
  v_qty numeric;
  v_price numeric;
  v_result jsonb := '[]'::jsonb;
begin
  if jsonb_typeof(coalesce(p_lines, '[]'::jsonb)) <> 'array' then
    raise exception 'Les lignes du devis sont invalides.' using errcode = 'P0001', detail = 'invalid_state';
  end if;

  for v_line in select value from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) loop
    v_unit := coalesce(nullif(v_line->>'unit', ''), 'piece')::public.pricing_unit;
    v_has_mm := coalesce(nullif(v_line->>'width_mm', ''), nullif(v_line->>'height_mm', ''),
                         nullif(v_line->>'length_mm', '')) is not null;
    if v_has_mm then
      v_w := nullif(v_line->>'width_mm', '')::numeric;
      v_h := nullif(v_line->>'height_mm', '')::numeric;
      v_l := nullif(v_line->>'length_mm', '')::numeric;
    else
      -- Current client: metres, and the ml length travels in `width`.
      v_w := nullif(v_line->>'width', '')::numeric * 1000;
      v_h := nullif(v_line->>'height', '')::numeric * 1000;
      v_l := case when v_unit = 'ml' then v_w end;
    end if;
    v_qty := coalesce(nullif(v_line->>'quantity', '')::numeric, 1);
    v_price := coalesce(nullif(v_line->>'unit_price', '')::numeric, 0);

    if coalesce(v_w, 0) < 0 or coalesce(v_h, 0) < 0 or coalesce(v_l, 0) < 0 then
      raise exception 'Ligne %: les dimensions ne peuvent pas être négatives.', v_position + 1
        using errcode = 'P0001', detail = 'invalid_dimensions';
    end if;
    if v_unit = 'm2' and not (coalesce(v_w, 0) > 0 and coalesce(v_h, 0) > 0) then
      raise exception 'Ligne %: une ligne au m² exige une largeur et une hauteur en mm.', v_position + 1
        using errcode = 'P0001', detail = 'invalid_dimensions';
    end if;
    if v_unit = 'ml' and not coalesce(v_l, 0) > 0 then
      raise exception 'Ligne %: une ligne au mètre linéaire exige une longueur en mm.', v_position + 1
        using errcode = 'P0001', detail = 'invalid_dimensions';
    end if;
    if v_qty <= 0 then
      raise exception 'Ligne %: la quantité doit être supérieure à zéro.', v_position + 1
        using errcode = 'P0001', detail = 'invalid_state';
    end if;
    if v_price < 0 then
      raise exception 'Ligne %: le prix unitaire ne peut pas être négatif.', v_position + 1
        using errcode = 'P0001', detail = 'invalid_state';
    end if;

    v_result := v_result || jsonb_build_array(jsonb_build_object(
      'product_id', nullif(v_line->>'product_id', ''),
      'source_line_id', nullif(v_line->>'source_line_id', ''),
      'category', v_line->>'category',
      'product_type', coalesce(nullif(v_line->>'product_type', ''), 'autre'),
      'description', v_line->>'description',
      'unit', v_unit,
      'width', case when v_has_mm
                 then trim_scale(coalesce(case when v_unit = 'ml' then v_l else v_w end, 0) / 1000)
                 else coalesce(nullif(v_line->>'width', '')::numeric, 0) end,
      'height', case when v_has_mm
                  then trim_scale(coalesce(case when v_unit = 'ml' then 0 else v_h end, 0) / 1000)
                  else coalesce(nullif(v_line->>'height', '')::numeric, 0) end,
      'width_mm', case when v_has_mm then v_w end,
      'height_mm', case when v_has_mm then v_h end,
      'length_mm', case when v_has_mm then v_l end,
      'dimension_source', case
                            when not v_has_mm then 'legacy_m'
                            when v_line->>'dimension_source' = 'migrated_from_m' then 'migrated_from_m'
                            else 'mm_entry'
                          end,
      'location_label', nullif(btrim(v_line->>'location_label'), ''),
      'quantity', v_qty,
      'unit_price', v_price,
      'fodec_applicable', coalesce(nullif(v_line->>'fodec_applicable', '')::boolean, true),
      'total', public.calc_line_total(v_unit::text, v_w, v_h, v_l, v_qty, v_price),
      'position', v_position));
    v_position := v_position + 1;
  end loop;
  return v_result;
end;
$$;

create or replace function public.insert_normalized_quote_lines(p_quote_id uuid, p_lines jsonb)
returns void
language sql
set search_path = public
as $$
  insert into public.quote_lines (
    quote_id, product_id, category, product_type, description, unit, width, height,
    width_mm, height_mm, length_mm, dimension_source, location_label, quantity, unit_price, total, position,
    source_line_id, fodec_applicable
  )
  select p_quote_id, l.product_id, l.category, l.product_type, l.description, l.unit, l.width, l.height,
         l.width_mm, l.height_mm, l.length_mm, l.dimension_source, l.location_label, l.quantity, l.unit_price,
         l.total, l.position, l.source_line_id, l.fodec_applicable
  from jsonb_populate_recordset(null::public.quote_lines, p_lines) l
$$;

-- 4. Quote creation / edition: the rate travels in p_details.fodec_rate (company default on creation,
-- the stored rate on edition). Bodies are the D17 definitions with only the FODEC lines added.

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
  v_fodec_rate numeric;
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
  v_fodec_rate := coalesce(nullif(v_details->>'fodec_rate', '')::numeric, v_company.default_fodec_rate, 0);
  v_totals := public.calc_quote_totals(v_lines, v_discount, v_transport, v_installation, v_tax_rate, v_fodec_rate);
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
    subtotal, discount, transport, installation, tax_rate, tax_base, tax_amount, total, fodec_rate, fodec_base, fodec_amount,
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
    v_fodec_rate, (v_totals->>'fodec_base')::numeric, (v_totals->>'fodec_amount')::numeric,
    v_totals->>'contract_version', auth.uid(), p_quote_type, p_parent_quote_id,
    v_advance_mode, v_advance_value,
    public.calc_advance_request(v_advance_mode, v_advance_value, (v_totals->>'total')::numeric),
    nullif(v_details->>'advance_due_date', '')::date, nullif(v_details->>'balance_due_date', '')::date
  )
  returning * into v_quote;

  perform public.insert_normalized_quote_lines(v_quote.id, v_lines);

  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, metadata)
  values (v_company_id, 'quote', v_quote.id, 'created', auth.uid(),
          jsonb_build_object('total', v_quote.total, 'tax_rate', v_tax_rate, 'fodec_rate', v_fodec_rate,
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
  v_fodec_rate numeric;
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
  v_fodec_rate := case when v_details ? 'fodec_rate'
                        then coalesce(nullif(v_details->>'fodec_rate', '')::numeric, 0)
                        else v_quote.fodec_rate end;
  v_totals := public.calc_quote_totals(v_lines, v_discount, v_transport, v_installation, v_tax_rate, v_fodec_rate);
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
      fodec_rate = v_fodec_rate,
      fodec_base = (v_totals->>'fodec_base')::numeric,
      fodec_amount = (v_totals->>'fodec_amount')::numeric,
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
          jsonb_build_object('total', v_quote.total, 'tax_rate', v_tax_rate, 'fodec_rate', v_fodec_rate,
                             'contract_version', v_quote.rounding_contract_version));

  return v_quote;
end;
$function$;

-- 5. An avenant keeps the agreed FODEC rate and line flags (never the current company setting).

create or replace function public.create_amendment(p_root_quote_id uuid)
returns public.quotes
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_root public.quotes;
  v_scope public.quotes;
  v_new public.quotes;
  v_lines jsonb;
begin
  perform public.assert_company_role(variadic array['owner','admin','sales']::public.app_role[]);
  v_company_id := public.current_company_id();

  select * into v_root from public.quotes
  where id = p_root_quote_id and company_id = v_company_id
  for update;
  if not found then
    raise exception 'Devis introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  if v_root.quote_type = 'amendment' then
    raise exception 'Un avenant se crée depuis le devis d''origine.' using errcode = 'P0001', detail = 'not_root_quote';
  end if;
  if v_root.status <> 'accepted' or v_root.archived_at is not null then
    raise exception 'Seul un devis accepté peut recevoir un avenant.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  if exists (select 1 from public.invoices i where i.quote_id = v_root.id and i.cancelled_at is null
             and i.issue_state = 'issued') then
    raise exception 'La facture finale est émise : plus d''avenant possible.' using errcode = 'P0001', detail = 'final_invoice_issued';
  end if;
  if exists (select 1 from public.quotes a where a.parent_quote_id = v_root.id and a.quote_type = 'amendment'
             and a.archived_at is null and a.status in ('draft', 'sent')) then
    raise exception 'Un avenant est déjà en cours pour ce devis.' using errcode = 'P0001', detail = 'amendment_unresolved';
  end if;

  select * into v_scope from public.quotes where id = public.current_scope_quote_id(v_root.id);

  select coalesce(jsonb_agg(jsonb_build_object(
           'product_id', l.product_id, 'category', l.category, 'product_type', l.product_type,
           'description', l.description, 'width', l.width, 'height', l.height,
           'width_mm', l.width_mm, 'height_mm', l.height_mm, 'length_mm', l.length_mm,
           'location_label', l.location_label, 'quantity', l.quantity, 'unit', l.unit,
           'unit_price', l.unit_price, 'fodec_applicable', l.fodec_applicable) order by l.position), '[]'::jsonb)
    into v_lines
  from public.quote_lines l where l.quote_id = v_scope.id;

  v_new := public.create_quote_with_lines(
    v_company_id, v_root.customer_id, v_scope.project_name, v_scope.internal_notes, v_scope.conditions,
    v_scope.discount, v_scope.transport, v_scope.installation, v_scope.tax_rate, auth.uid(),
    'amendment', v_root.id, v_lines,
    jsonb_build_object(
      'project_label', v_scope.project_label,
      'installation_address', v_scope.installation_address,
      'site_contact_name', v_scope.site_contact_name,
      'site_contact_phone', v_scope.site_contact_phone,
      'internal_site_notes', v_scope.internal_site_notes,
      'customer_notes', v_scope.customer_notes,
      'advance_request_mode', 'none',
      'fodec_rate', v_scope.fodec_rate));

  -- Link each copied line to its source (same positions, same order).
  update public.quote_lines n
  set source_line_id = s.id
  from public.quote_lines s
  where n.quote_id = v_new.id and s.quote_id = v_scope.id and s.position = n.position;

  return v_new;
end;
$$;

-- 6. Revision snapshot: FODEC keys only when a rate applies, so the terms of every devis offered before
-- this migration (and of every devis without FODEC) are byte-identical and can still be accepted.

CREATE OR REPLACE FUNCTION public.quote_revision_snapshot(p_quote_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select jsonb_build_object(
    'schema_version', 1,
    'quote_id', q.id,
    'quote_number', q.quote_number,
    'quote_type', q.quote_type,
    'rounding_contract_version', q.rounding_contract_version,
    'issuer', jsonb_build_object(
      'company_id', co.id, 'name', co.name, 'legal_name', co.legal_name, 'tax_id', co.tax_id,
      'address', co.address, 'phone', co.phone, 'email', co.email,
      'currency', co.currency, 'vat_status', co.vat_status),
    'customer', jsonb_build_object(
      'customer_id', c.id, 'customer_type', c.customer_type, 'name', c.name, 'legal_name', c.legal_name,
      'tax_id', c.tax_id, 'phone', c.phone, 'whatsapp', c.whatsapp, 'email', c.email, 'address', c.address,
      'billing_address', c.billing_address, 'contact_person', c.contact_person),
    'terms', jsonb_build_object(
      'customer_id', q.customer_id,
      'chantier', jsonb_build_object(
        'project_label', q.project_label, 'installation_address', q.installation_address,
        'site_contact_name', q.site_contact_name, 'site_contact_phone', q.site_contact_phone),
      'lines', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'position', l.position, 'description', l.description, 'product_type', l.product_type,
                 'category', l.category, 'location_label', l.location_label, 'unit', l.unit,
                 'width_mm', l.width_mm, 'height_mm', l.height_mm, 'length_mm', l.length_mm,
                 'width', l.width, 'height', l.height, 'dimension_source', l.dimension_source,
                 'quantity', l.quantity, 'unit_price', l.unit_price, 'total', l.total)
                 || case when q.fodec_rate > 0 then jsonb_build_object('fodec_applicable', l.fodec_applicable)
                         else '{}'::jsonb end
               order by l.position)
        from public.quote_lines l where l.quote_id = q.id), '[]'::jsonb),
      'totals', jsonb_build_object(
        'subtotal', q.subtotal, 'discount', q.discount, 'transport', q.transport,
        'installation', q.installation, 'tax_rate', q.tax_rate, 'tax_base', q.tax_base,
        'tax_amount', q.tax_amount, 'total', q.total)
        || case when q.fodec_rate > 0 then jsonb_build_object('fodec_rate', q.fodec_rate,
                  'fodec_base', q.fodec_base, 'fodec_amount', q.fodec_amount) else '{}'::jsonb end,
      'advance_request', jsonb_build_object(
        'mode', q.advance_request_mode, 'value', q.advance_request_value, 'amount', q.advance_request_amount),
      'customer_notes', q.customer_notes,
      'conditions', q.conditions,
      'valid_until', q.valid_until))
  from public.quotes q
  join public.companies co on co.id = q.company_id
  join public.customers c on c.id = q.customer_id
  where q.id = p_quote_id
$function$;

-- 7. Company default FODEC rate (Paramètres).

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
  v_fodec numeric;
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
  if p_payload ? 'default_fodec_rate' then
    v_fodec := nullif(p_payload->>'default_fodec_rate', '')::numeric;
    if v_fodec is null or v_fodec not in (0, 1) then
      raise exception 'Le taux FODEC doit être 0 %% ou 1 %%.' using errcode = 'P0001', detail = 'invalid_fodec_rate';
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
    default_fodec_rate = case when p_payload ? 'default_fodec_rate' then v_fodec else default_fodec_rate end,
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

grant execute on function public.calc_quote_totals(jsonb, numeric, numeric, numeric, numeric, numeric, text) to authenticated;
