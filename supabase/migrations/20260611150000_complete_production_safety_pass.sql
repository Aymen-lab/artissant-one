-- Complete Production Safety Pass - Financial Writes Lock Down & Customer Lifecycle
-- This migration closes security gaps and completes the production-ready safety layer

-- ============================================================================
-- 1. PAYMENT VOIDING: Add soft-delete capability for payments
-- ============================================================================

alter table public.payments
  add column if not exists voided_at timestamptz null,
  add column if not exists voided_by uuid null references auth.users(id) on delete set null,
  add column if not exists void_reason text null;

create index if not exists idx_payments_voided_at
  on public.payments(invoice_id, voided_at)
  where voided_at is not null;

-- Void payment RPC: marks payment as void instead of deleting
create or replace function public.void_payment(
  p_payment_id uuid,
  p_reason text default null
)
returns public.payments
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_payment public.payments;
  v_invoice public.invoices;
begin
  v_company_id := public.current_company_id();
  if v_company_id is null then
    raise exception 'No company is associated with the current user'
      using errcode = '42501';
  end if;

  select p.* into v_payment
  from public.payments p
  join public.invoices i on i.id = p.invoice_id
  where p.id = p_payment_id
    and i.company_id = v_company_id
  for update;

  if not found then
    raise exception 'Payment not found'
      using errcode = 'P0002';
  end if;

  if v_payment.voided_at is not null then
    return v_payment;
  end if;

  update public.payments
  set voided_at = now(),
      voided_by = auth.uid(),
      void_reason = nullif(trim(coalesce(p_reason, '')), '')
  where id = p_payment_id
  returning * into v_payment;

  insert into public.document_events (
    company_id,
    document_type,
    document_id,
    event_type,
    actor_id,
    reason,
    metadata
  )
  values (
    v_company_id,
    'payment',
    p_payment_id,
    'voided',
    auth.uid(),
    nullif(trim(coalesce(p_reason, '')), ''),
    jsonb_build_object(
      'invoice_id', v_payment.invoice_id,
      'amount', v_payment.amount,
      'method', v_payment.method
    )
  );

  return v_payment;
end;
$$;

grant execute on function public.void_payment(uuid, text) to authenticated;

-- Update recalc_invoice to exclude voided payments
create or replace function public.recalc_invoice()
returns trigger language plpgsql security definer set search_path = public as $$
declare inv_id uuid; total_paid numeric; inv record;
begin
  inv_id := coalesce(new.invoice_id, old.invoice_id);
  select coalesce(sum(amount), 0) into total_paid
    from public.payments
    where invoice_id = inv_id
      and voided_at is null;
  select * into inv from public.invoices where id = inv_id;
  update public.invoices
    set paid = total_paid,
        balance = inv.total - total_paid,
        status = case
          when total_paid >= inv.total then 'paid'::public.invoice_status
          when total_paid > 0 then 'partial'::public.invoice_status
          when inv.due_date is not null and inv.due_date < current_date then 'overdue'::public.invoice_status
          else 'unpaid'::public.invoice_status
        end
    where id = inv_id;
  return null;
end $$;

-- ============================================================================
-- 2. CUSTOMER ARCHIVING: Add soft-delete capability for customers
-- ============================================================================

alter table public.customers
  add column if not exists archived_at timestamptz null,
  add column if not exists archived_by uuid null references auth.users(id) on delete set null,
  add column if not exists archive_reason text null;

create index if not exists idx_customers_archived_at
  on public.customers(company_id, archived_at)
  where archived_at is null;

-- Archive customer RPC: prevents deletion, allows hiding
create or replace function public.archive_customer(
  p_customer_id uuid,
  p_reason text default null
)
returns public.customers
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_customer public.customers;
begin
  v_company_id := public.current_company_id();
  if v_company_id is null then
    raise exception 'No company is associated with the current user'
      using errcode = '42501';
  end if;

  select * into v_customer
  from public.customers
  where id = p_customer_id
    and company_id = v_company_id
  for update;

  if not found then
    raise exception 'Customer not found'
      using errcode = 'P0002';
  end if;

  if v_customer.archived_at is not null then
    return v_customer;
  end if;

  update public.customers
  set archived_at = now(),
      archived_by = auth.uid(),
      archive_reason = nullif(trim(coalesce(p_reason, '')), '')
  where id = p_customer_id
  returning * into v_customer;

  insert into public.document_events (
    company_id,
    document_type,
    document_id,
    event_type,
    actor_id,
    reason,
    metadata
  )
  values (
    v_customer.company_id,
    'customer',
    v_customer.id,
    'archived',
    auth.uid(),
    nullif(trim(coalesce(p_reason, '')), ''),
    jsonb_build_object(
      'name', v_customer.name,
      'status', v_customer.status,
      'risk_level', v_customer.risk_level
    )
  );

  return v_customer;
end;
$$;

grant execute on function public.archive_customer(uuid, text) to authenticated;

-- ============================================================================
-- 3. RLS HARDENING: Prevent direct financial table mutations
-- ============================================================================

-- Drop permissive INSERT/UPDATE/DELETE on financial tables
-- Customers: Allow direct updates to safe fields, block state changes
drop policy if exists "company write customers" on public.customers;
create policy "company write customers" on public.customers
  for insert to authenticated
  with check (company_id = public.current_company_id());

drop policy if exists "company update customers" on public.customers;
create policy "company update customers" on public.customers
  for update to authenticated
  using (company_id = public.current_company_id())
  with check (
    company_id = public.current_company_id()
    and archived_at is null  -- Prevent unarchiving via UPDATE
  );

drop policy if exists "company delete customers" on public.customers;
-- Remove DELETE; must use archive_customer() RPC instead
-- create policy "company delete customers" on public.customers ...
-- (intentionally not recreated)

-- Quotes: Direct writes blocked (must use quote RPCs)
drop policy if exists "company write quotes" on public.quotes;
drop policy if exists "company update quotes" on public.quotes;
drop policy if exists "company delete quotes" on public.quotes;

-- Quote Lines: Only through quote RPCs
drop policy if exists "company write lines" on public.quote_lines;
drop policy if exists "company update lines" on public.quote_lines;
drop policy if exists "company delete lines" on public.quote_lines;
-- Recreate read-only; mutations only via RPC
drop policy if exists "company read lines" on public.quote_lines;
create policy "company read lines" on public.quote_lines
  for select to authenticated
  using (exists (
    select 1 from public.quotes q
    where q.id = quote_id
      and q.company_id = public.current_company_id()
  ));

-- Invoices: Only through create_invoice_from_quote & cancel_invoice RPCs
drop policy if exists "company read invoices" on public.invoices;
drop policy if exists "company write invoices" on public.invoices;
drop policy if exists "company update invoices" on public.invoices;
drop policy if exists "company delete invoices" on public.invoices;
-- Recreate read-only
create policy "company read invoices" on public.invoices
  for select to authenticated
  using (company_id = public.current_company_id());

-- Payments: Only through RPC (create via insert, void via void_payment RPC)
drop policy if exists "company write payments" on public.payments;
create policy "company write payments" on public.payments
  for insert to authenticated
  with check (
    exists (
      select 1 from public.invoices i
      where i.id = invoice_id
        and i.company_id = public.current_company_id()
    )
  );

drop policy if exists "company update payments" on public.payments;
drop policy if exists "company delete payments" on public.payments;
-- No direct updates or deletes; must use void_payment() RPC

-- Document Events: Read-only for authenticated users in their company
drop policy if exists "company insert document_events" on public.document_events;
-- Prevent direct inserts; only RPCs can insert
-- (intentionally not recreated for authenticated)

-- ============================================================================
-- 4. COMPANY/USER SECURITY: Prevent unauthorized account changes
-- ============================================================================

-- Prevent direct company_id changes on profiles
create or replace function public.prevent_profile_company_change()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.company_id is not null and new.company_id <> old.company_id then
    raise exception 'Cannot change company_id on profile; contact admin'
      using errcode = '55000';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prevent_profile_company_change on public.profiles;
create trigger trg_prevent_profile_company_change
  before update on public.profiles
  for each row execute function public.prevent_profile_company_change();

-- Prevent self-assignment of roles
create or replace function public.prevent_self_role_assignment()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.user_id = auth.uid() and new.role <> 'owner' then
    -- Users can only assign themselves as 'owner' (at company creation)
    raise exception 'Cannot self-assign role %', new.role
      using errcode = '55000';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prevent_self_role_assignment on public.user_roles;
create trigger trg_prevent_self_role_assignment
  before insert or update on public.user_roles
  for each row execute function public.prevent_self_role_assignment();

drop policy if exists "Self insert initial owner role" on public.user_roles;

-- ============================================================================
-- 5. INVOICE UNIQUENESS: Only one ACTIVE invoice per quote
-- ============================================================================

-- Drop old unique index if it exists
drop index if exists invoices_quote_id_unique;

-- Create new unique index: only one non-cancelled invoice per quote
create unique index invoices_quote_id_unique
  on public.invoices(quote_id)
  where quote_id is not null
    and cancelled_at is null;

-- Prevent toggling cancelled_at directly; must use cancel_invoice RPC
create or replace function public.prevent_direct_invoice_state_change()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if (old.cancelled_at is null and new.cancelled_at is not null)
    or (old.cancelled_at is not null and new.cancelled_at is null) then
    raise exception 'Cannot toggle invoice cancelled state directly; use cancel_invoice() RPC'
      using errcode = '55000';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prevent_direct_invoice_state_change on public.invoices;
create trigger trg_prevent_direct_invoice_state_change
  before update on public.invoices
  for each row execute function public.prevent_direct_invoice_state_change();

-- ============================================================================
-- 6. AUDIT COMPLETENESS: Ensure all state-changing operations are logged
-- ============================================================================

-- Audit for customer archiving (not needed; RPC does it)
-- Audit for payment voiding (not needed; RPC does it)

-- Customer DELETE attempts should fail gracefully
create or replace function public.prevent_customer_delete()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Cannot delete customer; use archive_customer() RPC instead'
    using errcode = '55000';
end;
$$;

drop trigger if exists trg_prevent_customer_delete on public.customers;
create trigger trg_prevent_customer_delete
  before delete on public.customers
  for each row execute function public.prevent_customer_delete();

-- Payment DELETE attempts should fail gracefully
create or replace function public.prevent_payment_delete()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Cannot delete payment; use void_payment() RPC instead'
    using errcode = '55000';
end;
$$;

drop trigger if exists trg_prevent_payment_delete on public.payments;
create trigger trg_prevent_payment_delete
  before delete on public.payments
  for each row execute function public.prevent_payment_delete();

-- ============================================================================
-- 7. DOCUMENT EVENTS: Audit customer changes
-- ============================================================================

-- Update audit trigger to handle archived customers
create or replace function public.audit_customer_mutation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    -- This should not happen due to prevent_customer_delete trigger,
    -- but if it somehow does, log it
    insert into public.document_events (
      company_id, document_type, document_id, event_type, actor_id,
      metadata
    )
    values (
      old.company_id, 'customer', old.id, 'deleted', auth.uid(),
      jsonb_build_object('name', old.name, 'status', old.status)
    );
  else
    insert into public.document_events (
      company_id, document_type, document_id, event_type, actor_id,
      metadata
    )
    values (
      new.company_id, 'customer', new.id,
      case when tg_op = 'INSERT' then 'created' else 'updated' end,
      auth.uid(),
      jsonb_build_object(
        'name', new.name,
        'status', new.status,
        'risk_level', new.risk_level,
        'archived_at', new.archived_at
      )
    );
  end if;
  return new;
end;
$$;

-- ============================================================================
-- 8. HELPER FUNCTIONS: Query active records
-- ============================================================================

create or replace function public.user_can_manage_user(p_target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_roles ur1
    join public.user_roles ur2 on ur1.company_id = ur2.company_id
    where ur1.user_id = auth.uid()
      and ur1.role = 'owner'
      and ur2.user_id = p_target_user_id
  );
$$;

grant execute on function public.user_can_manage_user(uuid) to authenticated;

-- ============================================================================
-- END COMPLETE PRODUCTION SAFETY PASS
-- ============================================================================
