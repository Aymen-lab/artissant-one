-- Quote and Invoice State Machine Hardening
-- Enforces strict business rules for document lifecycle transitions

-- ============================================================================
-- 1. QUOTE STATE VALIDATION: Cannot change status or invoice accepted quotes
-- ============================================================================

create or replace function public.validate_quote_status_transition(
  p_old_status quote_status,
  p_new_status quote_status
)
returns boolean
language plpgsql
immutable
as $$
begin
  -- Valid transitions for quote status
  -- draft -> sent, rejected, archived
  -- sent -> follow_up, accepted, rejected, archived
  -- follow_up -> accepted, rejected, archived
  -- accepted -> archived (only via archive_quote RPC with checks)
  -- rejected -> archived (only via archive_quote RPC)
  -- archived -> (no changes allowed)

  if p_old_status = 'draft' then
    return p_new_status in ('sent', 'rejected', 'draft');
  elsif p_old_status = 'sent' then
    return p_new_status in ('follow_up', 'accepted', 'rejected', 'sent');
  elsif p_old_status = 'follow_up' then
    return p_new_status in ('accepted', 'rejected', 'follow_up');
  elsif p_old_status = 'accepted' then
    return p_new_status = 'accepted'; -- Locked; use archive_quote RPC
  elsif p_old_status = 'rejected' then
    return p_new_status = 'rejected'; -- Locked; use archive_quote RPC
  else
    return false; -- Unknown status
  end if;
end;
$$;

-- Enforce quote status transitions
create or replace function public.enforce_quote_transitions()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.status <> old.status then
    if not public.validate_quote_status_transition(old.status, new.status) then
      raise exception 'Invalid quote status transition from % to %',
        old.status, new.status
        using errcode = '55000';
    end if;

    -- Once accepted, a quote cannot be edited except via RPCs
    if old.status = 'accepted' then
      raise exception 'Cannot change status of an accepted quote; use archive_quote RPC instead'
        using errcode = '55000';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enforce_quote_transitions on public.quotes;
create trigger trg_enforce_quote_transitions
  before update on public.quotes
  for each row execute function public.enforce_quote_transitions();

-- ============================================================================
-- 2. INVOICE STATE VALIDATION: Prevent editing of paid/cancelled invoices
-- ============================================================================

create or replace function public.prevent_edit_locked_invoice()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.cancelled_at is not null then
    raise exception 'Cannot modify a cancelled invoice'
      using errcode = '55000';
  end if;

  if old.status = 'paid' or (old.paid > 0 and old.balance = 0) then
    raise exception 'Cannot modify a fully paid invoice'
      using errcode = '55000';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_prevent_edit_locked_invoice on public.invoices;
create trigger trg_prevent_edit_locked_invoice
  before update on public.invoices
  for each row execute function public.prevent_edit_locked_invoice();

-- ============================================================================
-- 3. CUSTOMER SAFETY: Prevent cascade delete unless archived first
-- ============================================================================

-- Customer can only be deleted if they have no active documents
create or replace function public.prevent_delete_active_customer()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  active_docs integer;
begin
  select count(*) into active_docs
  from (
    select customer_id from public.quotes
    where customer_id = old.id and archived_at is null
    union all
    select customer_id from public.invoices
    where customer_id = old.id and cancelled_at is null
    union all
    select customer_id from public.follow_ups
    where customer_id = old.id
  ) t;

  if active_docs > 0 then
    raise exception 'Cannot delete customer with active quotes, invoices, or follow-ups. Archive or cancel them first.'
      using errcode = '55000';
  end if;

  return old;
end;
$$;

drop trigger if exists trg_prevent_delete_active_customer on public.customers;
create trigger trg_prevent_delete_active_customer
  before delete on public.customers
  for each row execute function public.prevent_delete_active_customer();

-- ============================================================================
-- 4. INVOICE AMOUNT INTEGRITY: Paid cannot exceed total
-- ============================================================================

create or replace function public.validate_invoice_amounts()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.paid > new.total then
    raise exception 'Invoice paid amount (%) cannot exceed total (%)',
      new.paid, new.total
      using errcode = '55000';
  end if;

  if new.balance <> (new.total - new.paid) then
    raise exception 'Invoice balance must equal total - paid. Got: %, expected: %',
      new.balance, (new.total - new.paid)
      using errcode = '55000';
  end if;

  if new.total < 0 or new.paid < 0 or new.balance < 0 then
    raise exception 'Invoice amounts must be non-negative'
      using errcode = '55000';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_validate_invoice_amounts on public.invoices;
create trigger trg_validate_invoice_amounts
  before insert or update on public.invoices
  for each row execute function public.validate_invoice_amounts();

-- ============================================================================
-- 5. INPUT SANITIZATION: Strip whitespace and null out empty strings
-- ============================================================================

create or replace function public.sanitize_text_fields()
returns trigger
language plpgsql
as $$
begin
  if tg_table_name = 'customers' then
    new.name = trim(new.name);
    new.phone = nullif(trim(coalesce(new.phone, '')), '');
    new.whatsapp = nullif(trim(coalesce(new.whatsapp, '')), '');
    new.address = nullif(trim(coalesce(new.address, '')), '');
    new.notes = nullif(trim(coalesce(new.notes, '')), '');
  elsif tg_table_name = 'quotes' then
    new.project_name = nullif(trim(coalesce(new.project_name, '')), '');
    new.notes = nullif(trim(coalesce(new.notes, '')), '');
    new.conditions = nullif(trim(coalesce(new.conditions, '')), '');
  elsif tg_table_name = 'invoices' then
    -- No text fields requiring sanitization beyond checksquare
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
$$;

-- Apply sanitization to all table mutations
do $$
declare
  tables text[] := array['customers', 'quotes', 'invoices', 'companies', 'follow_ups'];
  tbl text;
begin
  foreach tbl in array tables loop
    execute format(
      'drop trigger if exists trg_sanitize_%s on public.%s',
      tbl, tbl
    );
    execute format(
      'create trigger trg_sanitize_%s
       before insert or update on public.%s
       for each row execute function public.sanitize_text_fields()',
      tbl, tbl
    );
  end loop;
end;
$$;

-- ============================================================================
-- 6. QUOTE-TO-INVOICE VALIDATION: Prevent duplicate invoices with tight rules
-- ============================================================================

-- Enhanced create_invoice_from_quote with state validation
create or replace function public.create_invoice_from_quote(
  p_quote_id uuid,
  p_due_date date
)
returns public.invoices
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_quote public.quotes;
  v_invoice public.invoices;
begin
  v_company_id := public.current_company_id();
  if v_company_id is null then
    raise exception 'No company is associated with the current user'
      using errcode = '42501';
  end if;

  select *
    into v_quote
  from public.quotes
  where id = p_quote_id
    and company_id = v_company_id
  for update;

  if not found then
    raise exception 'Quote not found'
      using errcode = 'P0002';
  end if;

  if v_quote.archived_at is not null then
    raise exception 'Cannot create an invoice from an archived quote'
      using errcode = '55000';
  end if;

  if v_quote.status <> 'accepted' then
    raise exception 'Quote must be accepted before creating an invoice. Current status: %',
      v_quote.status
      using errcode = '55000';
  end if;

  if exists (select 1 from public.invoices where quote_id = p_quote_id) then
    raise exception 'An invoice already exists for this quote'
      using errcode = '55000';
  end if;

  if v_quote.total <= 0 then
    raise exception 'Quote total must be positive (current: %)', v_quote.total
      using errcode = '55000';
  end if;

  if p_due_date is not null and p_due_date < current_date then
    raise warning 'Invoice due date (%) is in the past', p_due_date;
  end if;

  insert into public.invoices (
    company_id,
    quote_id,
    customer_id,
    invoice_number,
    due_date,
    total,
    balance,
    paid,
    status
  )
  values (
    v_quote.company_id,
    v_quote.id,
    v_quote.customer_id,
    public.next_document_number('invoice'),
    p_due_date,
    v_quote.total,
    v_quote.total,
    0,
    'unpaid'::public.invoice_status
  )
  returning * into v_invoice;

  insert into public.document_events (
    company_id,
    document_type,
    document_id,
    event_type,
    actor_id,
    metadata
  )
  values (
    v_company_id,
    'invoice',
    v_invoice.id,
    'created_from_quote',
    auth.uid(),
    jsonb_build_object(
      'quote_id', p_quote_id,
      'quote_number', v_quote.quote_number,
      'customer_id', v_quote.customer_id,
      'total', v_invoice.total
    )
  );

  return v_invoice;
end;
$$;

grant execute on function public.create_invoice_from_quote(uuid, date) to authenticated;

-- ============================================================================
-- 7. ENHANCED ARCHIVE/CANCEL WITH STATE MACHINE
-- ============================================================================

-- Enhanced archive_quote with state validation
create or replace function public.archive_quote(
  p_quote_id uuid,
  p_reason text default null
)
returns public.quotes
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_quote public.quotes;
begin
  v_company_id := public.current_company_id();
  if v_company_id is null then
    raise exception 'No company is associated with the current user'
      using errcode = '42501';
  end if;

  select *
    into v_quote
  from public.quotes
  where id = p_quote_id
      and company_id = v_company_id
  for update;

  if not found then
    raise exception 'Quote not found'
      using errcode = 'P0002';
  end if;

  if v_quote.archived_at is not null then
    return v_quote;
  end if;

  -- If accepted, cannot archive (must have been invoiced or explicitly cancelled)
  if v_quote.status = 'accepted' then
    if exists (select 1 from public.invoices where quote_id = p_quote_id) then
      raise exception 'Cannot archive an accepted quote that has been invoiced. Invoice status must be paid/cancelled first.'
        using errcode = '55000';
    else
      raise exception 'An accepted quote must be invoiced before archiving'
        using errcode = '55000';
    end if;
  end if;

  -- Can archive any non-invoiced quote in draft, sent, follow_up, or rejected state
  if exists (select 1 from public.invoices where quote_id = p_quote_id) then
    raise exception 'Cannot archive a quote that has an invoice'
      using errcode = '55000';
  end if;

  update public.quotes
  set archived_at = now(),
      archived_by = auth.uid(),
      archive_reason = nullif(trim(coalesce(p_reason, '')), '')
  where id = p_quote_id
  returning * into v_quote;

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
    v_quote.company_id,
    'quote',
    v_quote.id,
    'archived',
    auth.uid(),
    nullif(trim(coalesce(p_reason, '')), ''),
    jsonb_build_object(
      'quote_number', v_quote.quote_number,
      'status', v_quote.status,
      'total', v_quote.total
    )
  );

  return v_quote;
end;
$$;

-- Enhanced cancel_invoice with state validation
create or replace function public.cancel_invoice(
  p_invoice_id uuid,
  p_reason text default null
)
returns public.invoices
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_invoice public.invoices;
  v_payment_count integer;
begin
  v_company_id := public.current_company_id();
  if v_company_id is null then
    raise exception 'No company is associated with the current user'
      using errcode = '42501';
  end if;

  select *
    into v_invoice
  from public.invoices
  where id = p_invoice_id
    and company_id = v_company_id
  for update;

  if not found then
    raise exception 'Invoice not found'
      using errcode = 'P0002';
  end if;

  if v_invoice.cancelled_at is not null then
    return v_invoice;
  end if;

  select count(*)
    into v_payment_count
  from public.payments
  where invoice_id = p_invoice_id;

  if coalesce(v_invoice.paid, 0) <> 0
     or v_invoice.status <> 'unpaid'::public.invoice_status
     or v_payment_count > 0 then
    raise exception 'Cannot cancel an invoice that is paid, partial, or has payments. Current status: %, paid: %, payment count: %',
      v_invoice.status, v_invoice.paid, v_payment_count
      using errcode = '55000';
  end if;

  update public.invoices
  set cancelled_at = now(),
      cancelled_by = auth.uid(),
      cancellation_reason = nullif(trim(coalesce(p_reason, '')), '')
  where id = p_invoice_id
  returning * into v_invoice;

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
    v_invoice.company_id,
    'invoice',
    v_invoice.id,
    'cancelled',
    auth.uid(),
    nullif(trim(coalesce(p_reason, '')), ''),
    jsonb_build_object(
      'invoice_number', v_invoice.invoice_number,
      'status', v_invoice.status,
      'total', v_invoice.total,
      'paid', v_invoice.paid
    )
  );

  return v_invoice;
end;
$$;

grant execute on function public.archive_quote(uuid, text) to authenticated;
grant execute on function public.cancel_invoice(uuid, text) to authenticated;

-- ============================================================================
-- 8. PAYMENT AUDIT: Track payment creation in document_events
-- ============================================================================

create or replace function public.audit_payment_creation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invoice public.invoices;
begin
  select * into v_invoice from public.invoices where id = new.invoice_id;

  insert into public.document_events (
    company_id,
    document_type,
    document_id,
    event_type,
    actor_id,
    metadata
  )
  values (
    v_invoice.company_id,
    'payment',
    new.id,
    'created',
    auth.uid(),
    jsonb_build_object(
      'invoice_id', new.invoice_id,
      'amount', new.amount,
      'method', new.method,
      'paid_at', new.paid_at
    )
  );

  return new;
end;
$$;

drop trigger if exists trg_audit_payment_creation on public.payments;
create trigger trg_audit_payment_creation
  after insert on public.payments
  for each row execute function public.audit_payment_creation();

-- ============================================================================
-- END STATE MACHINE HARDENING
-- ============================================================================
