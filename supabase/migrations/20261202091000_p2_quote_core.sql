-- Phase 2 (US2), T040: quote core (FR-009–FR-020, FR-024, data-model §1 and §3, research R-02).
--   * companies: legal_name, vat_status, default_quote_validity_days, fiscal_profile_confirmed_at (null for
--     every existing company: a stored 19 that only came from the old default must be confirmed by
--     Owner/Admin before the next offer; enforced in Phase 3). The hard default 19 is dropped (FR-020).
--   * quotes: chantier fields, internal/customer notes split, valid_until, tax_base, rounding_contract_version.
--     Existing quotes.notes moves to internal_notes (A-02 / D11.7, privacy first); the column is retired.
--   * quote_lines: width_mm/height_mm/length_mm, dimension_source, location_label. Historical rows keep their
--     metres and are marked legacy_m (the conversion is T114, gated). New mm lines also fill the legacy metre
--     columns exactly (mm / 1000; for ml, `width` carries the length as today) for the current readers.
--   * create/update_quote_with_lines gain a trailing p_details jsonb; the content lock covers every
--     non-draft status (FR-026 groundwork).
-- ⛔ Not implemented here: VAT rate list (G-FIS-02, T048), advance request (Phase 3), fiscal enforcement.
-- Rollback note: data moves are one-way by design (notes -> internal_notes). To roll back, copy
-- internal_notes back into notes after dropping quotes_notes_retired, then restore the Phase 1 RPC and
-- trigger definitions from 20261201094000 / 20260611180000.

-- 1. Companies.
alter table public.companies
  add column if not exists legal_name text,
  add column if not exists vat_status text,
  add column if not exists default_quote_validity_days integer not null default 30,
  add column if not exists fiscal_profile_confirmed_at timestamptz;
alter table public.companies
  drop constraint if exists companies_vat_status_check,
  add constraint companies_vat_status_check check (vat_status in ('subject')),
  drop constraint if exists companies_default_quote_validity_days_check,
  add constraint companies_default_quote_validity_days_check check (default_quote_validity_days between 1 and 365);
alter table public.companies
  alter column default_tax drop default,
  alter column default_tax drop not null;

-- 2. Quotes.
alter table public.quotes
  add column if not exists project_label text,
  add column if not exists installation_address text,
  add column if not exists site_contact_name text,
  add column if not exists site_contact_phone text,
  add column if not exists internal_notes text,
  add column if not exists internal_site_notes text,
  add column if not exists customer_notes text,
  add column if not exists valid_until date,
  add column if not exists tax_base numeric(14,3),
  add column if not exists rounding_contract_version text;
alter table public.quotes alter column tax_rate drop default;

-- 3. Quote lines. Existing rows are historical metres; the default fills them without firing row triggers.
alter table public.quote_lines
  add column if not exists width_mm numeric(12,3),
  add column if not exists height_mm numeric(12,3),
  add column if not exists length_mm numeric(12,3),
  add column if not exists dimension_source text not null default 'legacy_m',
  add column if not exists location_label text;
alter table public.quote_lines alter column dimension_source drop default;
alter table public.quote_lines
  drop constraint if exists quote_lines_dimension_source_check,
  add constraint quote_lines_dimension_source_check
    check (dimension_source in ('mm_entry', 'migrated_from_m', 'legacy_m')),
  drop constraint if exists quote_lines_mm_non_negative_check,
  add constraint quote_lines_mm_non_negative_check
    check (coalesce(width_mm, 0) >= 0 and coalesce(height_mm, 0) >= 0 and coalesce(length_mm, 0) >= 0);

-- 4. Historical quote data. The content lock and updated_at triggers are bypassed for this one-off move so
-- accepted/invoiced quotes keep their timestamps; no amount changes (tax_base is the exact derived base).
alter table public.quotes disable trigger trg_prevent_locked_quote_content_change;
alter table public.quotes disable trigger trg_quotes_updated;
update public.quotes
set project_label = coalesce(project_label, project_name),
    internal_notes = case
      when notes is null then internal_notes
      when internal_notes is null then notes
      else internal_notes || E'\n\n' || notes
    end,
    notes = null,
    tax_base = coalesce(tax_base, subtotal - discount + transport + installation);
alter table public.quotes enable trigger trg_quotes_updated;
alter table public.quotes enable trigger trg_prevent_locked_quote_content_change;

-- quotes.notes is retired: it was rendered on customer documents and must never carry text again (FR-012).
alter table public.quotes
  drop constraint if exists quotes_notes_retired,
  add constraint quotes_notes_retired check (notes is null);

-- 5. Content lock: only a draft may change content (data-model §3 invariants). Internal notes are private
-- and not part of the offered content.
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
    or new.rounding_contract_version is distinct from old.rounding_contract_version;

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

create or replace function public.prevent_locked_quote_line_change()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_quote_id uuid;
begin
  if tg_op = 'DELETE' then
    v_quote_id := old.quote_id;
  else
    v_quote_id := new.quote_id;
  end if;

  if exists (
    select 1
    from public.quotes q
    where q.id = v_quote_id
      and (
        q.archived_at is not null
        or q.status <> 'draft'::public.quote_status
        or exists (
          select 1 from public.invoices i
          where i.quote_id = q.id
            and i.cancelled_at is null
        )
      )
  ) then
    raise exception 'Les lignes d''un devis ne sont modifiables qu''en brouillon.'
      using errcode = 'P0001', detail = 'invalid_state';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

-- 6. Line validation and normalization, mirrored by src/features/quotes/quote-line-validation.ts (T042).
-- Input per line: unit, width_mm/height_mm/length_mm (new) or width/height in metres (current client),
-- quantity, unit_price, description, category, product_type, product_id, location_label.
-- Output: one object per line keyed by quote_lines column, totals from calc_line_total (provisional-1).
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
    width_mm, height_mm, length_mm, dimension_source, location_label, quantity, unit_price, total, position
  )
  select p_quote_id, l.product_id, l.category, l.product_type, l.description, l.unit, l.width, l.height,
         l.width_mm, l.height_mm, l.length_mm, l.dimension_source, l.location_label, l.quantity, l.unit_price,
         l.total, l.position
  from jsonb_populate_recordset(null::public.quote_lines, p_lines) l
$$;

-- 7. Quote RPCs, from the live Phase 1 definitions. The signature gains p_details, so the old ones are dropped;
-- the positional arguments are unchanged for the current client.
-- p_details keys (all optional): project_label, installation_address, site_contact_name, site_contact_phone,
-- internal_notes, internal_site_notes, customer_notes, valid_until (date). A key that is present wins, even
-- when null; an absent key defaults (create) or keeps the stored value (update).
-- p_notes is the internal note (A-02) unless p_details.internal_notes is present.
-- p_tax_rate null defaults from companies.default_tax; a null result is refused (invalid_vat_rate).
drop function if exists public.create_quote_with_lines(uuid, uuid, text, text, text, numeric, numeric, numeric, numeric, uuid, text, uuid, jsonb);
drop function if exists public.update_quote_with_lines(uuid, uuid, text, text, text, numeric, numeric, numeric, numeric, jsonb);

create function public.create_quote_with_lines(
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

  insert into public.quotes (
    company_id, customer_id, quote_number, project_name, project_label,
    installation_address, site_contact_name, site_contact_phone,
    internal_notes, internal_site_notes, customer_notes, notes, conditions, valid_until,
    subtotal, discount, transport, installation, tax_rate, tax_base, tax_amount, total,
    rounding_contract_version, created_by, quote_type, parent_quote_id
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
    v_totals->>'contract_version', auth.uid(), p_quote_type, p_parent_quote_id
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

create function public.update_quote_with_lines(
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
      rounding_contract_version = v_totals->>'contract_version'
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

-- 8. Privileges.
revoke execute on function public.normalize_quote_lines(jsonb) from public, anon, authenticated;
revoke execute on function public.insert_normalized_quote_lines(uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.create_quote_with_lines(uuid, uuid, text, text, text, numeric, numeric, numeric, numeric, uuid, text, uuid, jsonb, jsonb) from public, anon;
revoke execute on function public.update_quote_with_lines(uuid, uuid, text, text, text, numeric, numeric, numeric, numeric, jsonb, jsonb) from public, anon;
grant execute on function public.create_quote_with_lines(uuid, uuid, text, text, text, numeric, numeric, numeric, numeric, uuid, text, uuid, jsonb, jsonb) to authenticated;
grant execute on function public.update_quote_with_lines(uuid, uuid, text, text, text, numeric, numeric, numeric, numeric, jsonb, jsonb) to authenticated;
