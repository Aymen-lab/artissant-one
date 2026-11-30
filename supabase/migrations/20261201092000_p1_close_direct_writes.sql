-- Phase 1 (Integrity foundation), T019: close every direct client write path.
-- After this migration the browser can only change business data through SECURITY DEFINER RPCs that
-- assert the caller's role (T018) and write exactly one document_events row (FR-084).

-- 1. Direct-write policies.
drop policy if exists "company write customers" on public.customers;
drop policy if exists "company update customers" on public.customers;
drop policy if exists "Authenticated create own company" on public.companies;
drop policy if exists "Owners update company" on public.companies;
drop policy if exists "Owner manage roles" on public.user_roles;

-- 2. Table privileges (defence in depth: RLS would deny, but no client grant should remain).
revoke insert, update, delete on
  public.customers, public.companies, public.user_roles, public.quotes, public.quote_lines,
  public.invoices, public.invoice_lines, public.payments, public.delivery_notes,
  public.delivery_note_lines, public.follow_ups, public.document_events, public.document_number_counters
from authenticated, anon;

-- 3. Internal helpers are not client APIs (numbers can no longer be burned; totals cannot be resynced).
revoke execute on function public.next_document_number(text) from public, anon, authenticated;
revoke execute on function public.sync_invoice_totals(uuid) from public, anon, authenticated;
revoke execute on function public.set_profile_company_id(uuid, uuid) from public, anon, authenticated;

-- 4. Audit targets for the new RPCs.
alter table public.document_events
  drop constraint if exists document_events_document_type_check,
  add constraint document_events_document_type_check
    check (document_type in ('quote', 'invoice', 'payment', 'follow_up', 'customer', 'delivery_note', 'company', 'member'));

-- 5. Customer writes. The RPCs write the audit event, so the generic trigger would double it.
drop trigger if exists trg_audit_customer on public.customers;

create or replace function public.customer_payload_text(p_payload jsonb, p_key text)
returns text
language sql
immutable
as $$
  select nullif(btrim(p_payload->>p_key), '')
$$;

create or replace function public.create_customer(p_payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_id uuid;
  v_name text := public.customer_payload_text(p_payload, 'name');
begin
  perform public.assert_company_role(variadic array['owner','admin','sales']::public.app_role[]);
  v_company_id := public.current_company_id();
  if v_name is null then
    raise exception 'Le nom du client est obligatoire.' using errcode = 'P0001', detail = 'invalid_state';
  end if;

  insert into public.customers (company_id, name, phone, whatsapp, address, notes, status, risk_level)
  values (
    v_company_id,
    v_name,
    public.customer_payload_text(p_payload, 'phone'),
    public.customer_payload_text(p_payload, 'whatsapp'),
    public.customer_payload_text(p_payload, 'address'),
    public.customer_payload_text(p_payload, 'notes'),
    coalesce(public.customer_payload_text(p_payload, 'status'), 'lead')::public.customer_status,
    coalesce(public.customer_payload_text(p_payload, 'risk_level'), 'low')::public.risk_level
  )
  returning id into v_id;

  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, metadata)
  values (v_company_id, 'customer', v_id, 'created', auth.uid(), jsonb_build_object('name', v_name));
  return v_id;
end;
$$;

create or replace function public.update_customer(p_customer_id uuid, p_payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_customer public.customers;
  v_name text := public.customer_payload_text(p_payload, 'name');
begin
  perform public.assert_company_role(variadic array['owner','admin','sales']::public.app_role[]);
  v_company_id := public.current_company_id();

  select * into v_customer from public.customers
  where id = p_customer_id and company_id = v_company_id
  for update;
  if not found then
    raise exception 'Client introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  if v_customer.archived_at is not null then
    raise exception 'Ce client est archivé : restaurez-le avant de le modifier.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  if v_name is null then
    raise exception 'Le nom du client est obligatoire.' using errcode = 'P0001', detail = 'invalid_state';
  end if;

  update public.customers set
    name = v_name,
    phone = public.customer_payload_text(p_payload, 'phone'),
    whatsapp = public.customer_payload_text(p_payload, 'whatsapp'),
    address = public.customer_payload_text(p_payload, 'address'),
    notes = public.customer_payload_text(p_payload, 'notes'),
    status = coalesce(public.customer_payload_text(p_payload, 'status'), v_customer.status::text)::public.customer_status,
    risk_level = coalesce(public.customer_payload_text(p_payload, 'risk_level'), v_customer.risk_level::text)::public.risk_level
  where id = p_customer_id;

  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, metadata)
  values (v_company_id, 'customer', p_customer_id, 'updated', auth.uid(), jsonb_build_object('name', v_name));
  return p_customer_id;
end;
$$;

-- 6. Company profile (Owner/Admin). Fiscal fields stay here until the Phase 4 fiscal profile (T088).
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
begin
  perform public.assert_company_role(variadic array['owner','admin']::public.app_role[]);
  v_company_id := public.current_company_id();
  if v_name is null then
    raise exception 'Le nom de l''atelier est obligatoire.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  v_tax := nullif(p_payload->>'default_tax', '')::numeric;
  if v_tax is null or v_tax < 0 or v_tax > 100 then
    raise exception 'Le taux de TVA doit être compris entre 0 et 100.' using errcode = 'P0001', detail = 'invalid_vat_rate';
  end if;

  update public.companies set
    name = v_name,
    phone = public.customer_payload_text(p_payload, 'phone'),
    address = public.customer_payload_text(p_payload, 'address'),
    email = public.customer_payload_text(p_payload, 'email'),
    tax_id = public.customer_payload_text(p_payload, 'tax_id'),
    currency = coalesce(public.customer_payload_text(p_payload, 'currency'), currency),
    default_tax = v_tax,
    payment_terms = public.customer_payload_text(p_payload, 'payment_terms')
  where id = v_company_id;

  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, metadata)
  values (v_company_id, 'company', v_company_id, 'profile_updated', auth.uid(), jsonb_build_object('name', v_name));
  return v_company_id;
end;
$$;

revoke execute on function public.customer_payload_text(jsonb, text) from public, anon;
revoke execute on function public.create_customer(jsonb) from public, anon;
revoke execute on function public.update_customer(uuid, jsonb) from public, anon;
revoke execute on function public.update_company_profile(jsonb) from public, anon;
grant execute on function public.create_customer(jsonb) to authenticated;
grant execute on function public.update_customer(uuid, jsonb) to authenticated;
grant execute on function public.update_company_profile(jsonb) to authenticated;
