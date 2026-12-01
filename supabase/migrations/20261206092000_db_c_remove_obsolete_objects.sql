-- Database hardening C: removal of confirmed obsolete objects.
--
-- Every object below was checked against the React application, server functions, RLS and storage policies,
-- triggers, other database functions, the pgTAP suite and supabase/seed.sql.
--
-- Functions
--   set_quote_status            stub since Phase 3: it only raised "use the revision workflow"; the revision
--                               RPCs (offer / accept / reject / start revision) own the commercial status.
--   audit_customer_mutation,    trigger functions without a trigger.
--   audit_payment_creation
--   prevent_delete_active_customer (+ trigger)  weaker duplicate of prevent_customer_delete +
--                               delete_unused_customer, now also backed by RESTRICT tenant foreign keys.
-- Triggers
--   trg_sanitize_invoices       the invoices branch of sanitize_text_fields did nothing.
-- Columns
--   quotes.notes                retired in Phase 2 (A-02): CHECK (notes is null), replaced by internal_notes /
--                               customer_notes. The constraint quotes_notes_retired goes with it.
--   companies.logo_url          never set; the logo is companies.doc_logo_path (private bucket, snapshotted).
--   payments.method_legacy      write-only copy of the raw method label; method is normalised and constrained.
--
-- Functions that referenced the columns are recreated without them; behaviour is otherwise unchanged.
-- Rollback note: re-add the columns (nullable) and restore the functions from 20261202091000,
-- 20261203092000 and 20260611150000.

drop function if exists public.set_quote_status(uuid, text, text);
drop function if exists public.audit_customer_mutation();
drop function if exists public.audit_payment_creation();
drop trigger if exists trg_prevent_delete_active_customer on public.customers;
drop function if exists public.prevent_delete_active_customer();
drop trigger if exists trg_sanitize_invoices on public.invoices;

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
  v_advance_mode := coalesce(public.customer_payload_text(v_details, 'advance_request_mode'), 'none');
  v_advance_value := case when v_advance_mode = 'none' then null
                          else nullif(v_details->>'advance_request_value', '')::numeric end;

  insert into public.quotes (
    company_id, customer_id, quote_number, project_name, project_label,
    installation_address, site_contact_name, site_contact_phone,
    internal_notes, internal_site_notes, customer_notes, conditions, valid_until,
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
$function$;

CREATE OR REPLACE FUNCTION public.prevent_locked_quote_content_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
$function$;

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
               order by l.position)
        from public.quote_lines l where l.quote_id = q.id), '[]'::jsonb),
      'totals', jsonb_build_object(
        'subtotal', q.subtotal, 'discount', q.discount, 'transport', q.transport,
        'installation', q.installation, 'tax_rate', q.tax_rate, 'tax_base', q.tax_base,
        'tax_amount', q.tax_amount, 'total', q.total),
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

CREATE OR REPLACE FUNCTION public.sanitize_text_fields()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if tg_table_name = 'customers' then
    new.name = trim(new.name);
    new.phone = nullif(trim(coalesce(new.phone, '')), '');
    new.whatsapp = nullif(trim(coalesce(new.whatsapp, '')), '');
    new.address = nullif(trim(coalesce(new.address, '')), '');
    new.notes = nullif(trim(coalesce(new.notes, '')), '');
  elsif tg_table_name = 'quotes' then
    new.project_name = nullif(trim(coalesce(new.project_name, '')), '');
    new.conditions = nullif(trim(coalesce(new.conditions, '')), '');
  elsif tg_table_name = 'companies' then
    new.name = trim(new.name);
    new.phone = nullif(trim(coalesce(new.phone, '')), '');
    new.email = nullif(trim(coalesce(new.email, '')), '');
    new.address = nullif(trim(coalesce(new.address, '')), '');
    new.tax_id = nullif(trim(coalesce(new.tax_id, '')), '');
  elsif tg_table_name = 'follow_ups' then
    new.message = nullif(trim(coalesce(new.message, '')), '');
    new.note = nullif(trim(coalesce(new.note, '')), '');
  end if;

  return new;
end;
$function$;

alter table public.quotes drop constraint if exists quotes_notes_retired;
alter table public.quotes drop column if exists notes;
alter table public.companies drop column if exists logo_url;
alter table public.payments drop column if exists method_legacy;
