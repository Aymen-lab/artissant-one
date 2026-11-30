-- Phase 2 (US1), T035: typed customers (FR-002–FR-006, data-model §2, contracts/rpc-contracts.md Phase 2).
--   * customer_type: null for historical rows (confirmed later, D01.3.1), 'particulier' for new ones.
--   * Entreprise fields, stored as entered; required only by the later fiscal-readiness check (FR-003).
--   * phone_normalized / tax_id_normalized, generated and indexed per company, drive the duplicate warning.
--   * create_customer / update_customer return {id} or {duplicates:[...]} (no write) unless allow_duplicate.
--   * restore_customer, delete_unused_customer (only a never-used record may be deleted, FR-006).
-- Rollback note: drop the new functions, restore the Phase 1 create_customer(jsonb)/update_customer(uuid, jsonb)
-- from 20261201092000, and drop the added columns; no existing value is modified by this migration.

-- 1. Normalization helpers (immutable: used by generated columns).
-- Phone: digits only; a Tunisian +216 / 00216 prefix in front of 8 digits is removed.
create or replace function public.normalize_phone(p_phone text)
returns text
language sql
immutable
parallel safe
as $$
  select nullif(regexp_replace(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g'), '^(00)?216([0-9]{8})$', '\2'), '')
$$;

-- Tax identifier (matricule fiscal): upper-case letters and digits only.
create or replace function public.normalize_tax_id(p_tax_id text)
returns text
language sql
immutable
parallel safe
as $$
  select nullif(upper(regexp_replace(coalesce(p_tax_id, ''), '[^0-9A-Za-z]', '', 'g')), '')
$$;

-- 2. Columns. customer_type is added without a default so existing rows stay null.
alter table public.customers
  add column if not exists customer_type text,
  add column if not exists legal_name text,
  add column if not exists tax_id text,
  add column if not exists billing_address text,
  add column if not exists contact_person text,
  add column if not exists email text;

alter table public.customers
  drop constraint if exists customers_customer_type_check,
  add constraint customers_customer_type_check check (customer_type in ('particulier', 'entreprise'));
alter table public.customers alter column customer_type set default 'particulier';

alter table public.customers
  add column if not exists phone_normalized text generated always as (public.normalize_phone(phone)) stored,
  add column if not exists tax_id_normalized text generated always as (public.normalize_tax_id(tax_id)) stored;

create index if not exists customers_company_phone_normalized_idx
  on public.customers (company_id, phone_normalized) where phone_normalized is not null;
create index if not exists customers_company_tax_id_normalized_idx
  on public.customers (company_id, tax_id_normalized) where tax_id_normalized is not null;

-- 3. A direct delete stays refused; only delete_unused_customer lifts the guard, for its own statement.
create or replace function public.prevent_customer_delete()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_setting('app.allow_customer_delete', true) is distinct from old.id::text then
    raise exception 'Cannot delete customer; use archive_customer() RPC instead'
      using errcode = '55000';
  end if;
  return old;
end;
$$;

-- 4. Shared validation and duplicate lookup.
create or replace function public.customer_validated_fields(p_payload jsonb, p_existing public.customers)
returns public.customers
language plpgsql
stable
set search_path = public
as $$
declare
  v public.customers := p_existing;
  v_key text;
begin
  -- Key-presence semantics: a key absent from the payload keeps the current value.
  foreach v_key in array array['name','phone','whatsapp','address','notes','legal_name','tax_id',
                               'billing_address','contact_person','email'] loop
    if p_payload ? v_key then
      v := jsonb_populate_record(v, jsonb_build_object(v_key, public.customer_payload_text(p_payload, v_key)));
    end if;
  end loop;
  if public.customer_payload_text(p_payload, 'customer_type') is not null then
    v.customer_type := public.customer_payload_text(p_payload, 'customer_type');
  end if;
  if public.customer_payload_text(p_payload, 'status') is not null then
    v.status := public.customer_payload_text(p_payload, 'status')::public.customer_status;
  end if;
  if public.customer_payload_text(p_payload, 'risk_level') is not null then
    v.risk_level := public.customer_payload_text(p_payload, 'risk_level')::public.risk_level;
  end if;

  if v.customer_type is not null and v.customer_type not in ('particulier', 'entreprise') then
    raise exception 'Type de client invalide : choisissez Particulier ou Entreprise.'
      using errcode = 'P0001', detail = 'invalid_state';
  end if;
  v.name := coalesce(v.name, v.legal_name);
  if v.name is null then
    raise exception 'Le nom du client est obligatoire.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  if v.email is not null and v.email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'L''adresse e-mail du client n''est pas valide.' using errcode = 'P0001', detail = 'invalid_state';
  end if;
  return v;
end;
$$;

-- Likely duplicates in the caller's company (archived ones included, so they can be restored instead).
create or replace function public.customer_duplicates(p_phone text, p_tax_id text, p_exclude_id uuid)
returns jsonb
language sql
stable
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', c.id,
           'name', c.name,
           'customer_type', c.customer_type,
           'phone', c.phone,
           'tax_id', c.tax_id,
           'archived', c.archived_at is not null,
           'matched_on', to_jsonb(array_remove(array[
              case when c.phone_normalized = public.normalize_phone(p_phone) then 'phone' end,
              case when c.tax_id_normalized = public.normalize_tax_id(p_tax_id) then 'tax_id' end], null)))
         order by c.name), '[]'::jsonb)
  from public.customers c
  where c.company_id = public.current_company_id()
    and c.id is distinct from p_exclude_id
    and (c.phone_normalized = public.normalize_phone(p_phone)
         or c.tax_id_normalized = public.normalize_tax_id(p_tax_id))
$$;

-- 5. RPCs. The return type changes (uuid -> jsonb), so the Phase 1 versions are dropped first.
drop function if exists public.create_customer(jsonb);
drop function if exists public.update_customer(uuid, jsonb);

create function public.create_customer(p_payload jsonb, p_allow_duplicate boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v public.customers;
  v_duplicates jsonb;
begin
  perform public.assert_company_role(variadic array['owner','admin','sales']::public.app_role[]);
  v_company_id := public.current_company_id();

  v.status := 'lead';
  v.risk_level := 'low';
  v.customer_type := 'particulier';
  v := public.customer_validated_fields(coalesce(p_payload, '{}'::jsonb), v);

  if not coalesce(p_allow_duplicate, false) then
    v_duplicates := public.customer_duplicates(v.phone, v.tax_id, null);
    if jsonb_array_length(v_duplicates) > 0 then
      return jsonb_build_object('duplicates', v_duplicates);
    end if;
  end if;

  insert into public.customers (company_id, customer_type, name, phone, whatsapp, address, notes, legal_name,
                                tax_id, billing_address, contact_person, email, status, risk_level)
  values (v_company_id, v.customer_type, v.name, v.phone, v.whatsapp, v.address, v.notes, v.legal_name,
          v.tax_id, v.billing_address, v.contact_person, v.email, v.status, v.risk_level)
  returning id into v.id;

  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, metadata)
  values (v_company_id, 'customer', v.id, 'created', auth.uid(),
          jsonb_build_object('name', v.name, 'customer_type', v.customer_type,
                             'duplicate_override', coalesce(p_allow_duplicate, false)));
  return jsonb_build_object('id', v.id);
end;
$$;

create function public.update_customer(p_customer_id uuid, p_payload jsonb, p_allow_duplicate boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_customer public.customers;
  v public.customers;
  v_duplicates jsonb;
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

  v := public.customer_validated_fields(coalesce(p_payload, '{}'::jsonb), v_customer);

  -- Only a changed identifier can create a new likely duplicate.
  if not coalesce(p_allow_duplicate, false)
     and (public.normalize_phone(v.phone) is distinct from v_customer.phone_normalized
          or public.normalize_tax_id(v.tax_id) is distinct from v_customer.tax_id_normalized) then
    v_duplicates := public.customer_duplicates(v.phone, v.tax_id, p_customer_id);
    if jsonb_array_length(v_duplicates) > 0 then
      return jsonb_build_object('duplicates', v_duplicates);
    end if;
  end if;

  update public.customers set
    customer_type = v.customer_type,
    name = v.name,
    phone = v.phone,
    whatsapp = v.whatsapp,
    address = v.address,
    notes = v.notes,
    legal_name = v.legal_name,
    tax_id = v.tax_id,
    billing_address = v.billing_address,
    contact_person = v.contact_person,
    email = v.email,
    status = v.status,
    risk_level = v.risk_level
  where id = p_customer_id;

  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, metadata)
  values (v_company_id, 'customer', p_customer_id, 'updated', auth.uid(),
          jsonb_build_object('name', v.name, 'customer_type', v.customer_type,
                             'duplicate_override', coalesce(p_allow_duplicate, false)));
  return jsonb_build_object('id', p_customer_id);
end;
$$;

create or replace function public.restore_customer(p_customer_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_customer public.customers;
begin
  perform public.assert_company_role(variadic array['owner','admin','sales']::public.app_role[]);
  v_company_id := public.current_company_id();

  select * into v_customer from public.customers
  where id = p_customer_id and company_id = v_company_id
  for update;
  if not found then
    raise exception 'Client introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;
  if v_customer.archived_at is null then
    raise exception 'Ce client n''est pas archivé.' using errcode = 'P0001', detail = 'invalid_state';
  end if;

  update public.customers
  set archived_at = null, archived_by = null, archive_reason = null
  where id = p_customer_id;

  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, metadata)
  values (v_company_id, 'customer', p_customer_id, 'restored', auth.uid(),
          jsonb_build_object('name', v_customer.name, 'archive_reason', v_customer.archive_reason));
  return p_customer_id;
end;
$$;

create or replace function public.delete_unused_customer(p_customer_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_customer public.customers;
begin
  perform public.assert_company_role(variadic array['owner','admin','sales']::public.app_role[]);
  v_company_id := public.current_company_id();

  select * into v_customer from public.customers
  where id = p_customer_id and company_id = v_company_id
  for update;
  if not found then
    raise exception 'Client introuvable.' using errcode = 'P0002', detail = 'not_found';
  end if;

  -- Any commercial or financial reference, archived or cancelled included, protects the record (FR-006).
  if exists (select 1 from public.quotes where customer_id = p_customer_id)
     or exists (select 1 from public.invoices where customer_id = p_customer_id)
     or exists (select 1 from public.payments where customer_id = p_customer_id)
     or exists (select 1 from public.follow_ups where customer_id = p_customer_id)
     or exists (select 1 from public.delivery_notes where customer_id = p_customer_id) then
    raise exception 'Ce client a un historique (devis, factures, paiements ou relances) : archivez-le au lieu de le supprimer.'
      using errcode = 'P0001', detail = 'invalid_state';
  end if;

  perform set_config('app.allow_customer_delete', p_customer_id::text, true);
  delete from public.customers where id = p_customer_id;
  perform set_config('app.allow_customer_delete', '', true);

  insert into public.document_events (company_id, document_type, document_id, event_type, actor_id, metadata)
  values (v_company_id, 'customer', p_customer_id, 'deleted', auth.uid(),
          jsonb_build_object('name', v_customer.name, 'customer_type', v_customer.customer_type));
  return p_customer_id;
end;
$$;

-- 6. Privileges: RPCs for authenticated only; helpers stay internal.
revoke execute on function public.customer_validated_fields(jsonb, public.customers) from public, anon, authenticated;
revoke execute on function public.customer_duplicates(text, text, uuid) from public, anon, authenticated;
revoke execute on function public.create_customer(jsonb, boolean) from public, anon;
revoke execute on function public.update_customer(uuid, jsonb, boolean) from public, anon;
revoke execute on function public.restore_customer(uuid) from public, anon;
revoke execute on function public.delete_unused_customer(uuid) from public, anon;
grant execute on function public.create_customer(jsonb, boolean) to authenticated;
grant execute on function public.update_customer(uuid, jsonb, boolean) to authenticated;
grant execute on function public.restore_customer(uuid) to authenticated;
grant execute on function public.delete_unused_customer(uuid) to authenticated;
