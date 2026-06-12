-- Production Safety Hardening Migration
-- Fixes schema gaps, validates constraints, adds RPCs for follow-ups, and improves audit logging

-- ============================================================================
-- 1. SCHEMA FIXES: Add missing owner_id to companies
-- ============================================================================

alter table public.companies
  add column if not exists owner_id uuid references auth.users(id) on delete set null;

-- Update existing companies: set owner_id from first owner in user_roles
-- This safely backtracks to associate companies with their original owner
do $$
declare
  company_record record;
  owner_id_val uuid;
begin
  for company_record in select id from public.companies where owner_id is null loop
    select user_id into owner_id_val
    from public.user_roles
    where company_id = company_record.id
      and role = 'owner'::public.app_role
    order by user_id
    limit 1;

    if owner_id_val is not null then
      update public.companies
      set owner_id = owner_id_val
      where id = company_record.id;
    end if;
  end loop;
end;
$$;

-- Create index on owner_id for company lookups by user
create index if not exists idx_companies_owner_id
  on public.companies(owner_id)
  where owner_id is not null;

-- ============================================================================
-- 2. CONSTRAINT VALIDATION: Enforce NOT VALID constraints
-- ============================================================================

-- Validate quotes check constraints where possible
-- Only validates rows that pass; rejects new inserts/updates that violate
do $$
begin
  alter table public.quotes validate constraint quotes_non_negative_amounts_check;
exception when others then
  raise warning 'quotes_non_negative_amounts_check: Some legacy rows violate constraint. Fix before production. Error: %', SQLERRM;
end;
$$;

-- Validate quote_lines check constraints
do $$
begin
  alter table public.quote_lines validate constraint quote_lines_valid_numbers_check;
exception when others then
  raise warning 'quote_lines_valid_numbers_check: Some legacy rows violate constraint. Error: %', SQLERRM;
end;
$$;

-- Validate invoices check constraints
do $$
begin
  alter table public.invoices validate constraint invoices_valid_amounts_check;
exception when others then
  raise warning 'invoices_valid_amounts_check: Some legacy rows violate constraint. Error: %', SQLERRM;
end;
$$;

-- Validate payments check constraints
do $$
begin
  alter table public.payments validate constraint payments_positive_amount_check;
exception when others then
  raise warning 'payments_positive_amount_check: Some legacy rows violate constraint. Error: %', SQLERRM;
end;
$$;

-- Validate document_number_counters check constraints
do $$
begin
  alter table public.document_number_counters validate constraint document_number_counters_valid_numbers_check;
exception when others then
  raise warning 'document_number_counters_valid_numbers_check: Some legacy rows violate constraint. Error: %', SQLERRM;
end;
$$;

-- Validate foreign keys for follow_ups (these are NOT VALID for legacy data)
do $$
begin
  alter table public.follow_ups validate constraint follow_ups_company_id_fkey;
exception when others then
  raise warning 'follow_ups_company_id_fkey: Some legacy rows violate FK. Fix before production. Error: %', SQLERRM;
end;
$$;

do $$
begin
  alter table public.follow_ups validate constraint follow_ups_customer_id_fkey;
exception when others then
  raise warning 'follow_ups_customer_id_fkey: Some legacy rows violate FK. Fix before production. Error: %', SQLERRM;
end;
$$;

-- ============================================================================
-- 3. FOLLOW-UPS RPC MUTATIONS: Add secure server-side functions
-- ============================================================================

create or replace function public.create_follow_up(
  p_company_id uuid,
  p_customer_id uuid,
  p_status text default 'new',
  p_priority text default 'medium',
  p_channel text default 'whatsapp',
  p_message text default null,
  p_note text default null,
  p_promised_date date default null,
  p_next_action_date date default null,
  p_invoice_id uuid default null,
  p_quote_id uuid default null,
  p_language text default null,
  p_tone text default null
)
returns public.follow_ups
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_followup public.follow_ups;
begin
  v_company_id := public.current_company_id();
  if v_company_id is null or v_company_id <> p_company_id then
    raise exception 'Not allowed to create follow-up for this company'
      using errcode = '42501';
  end if;

  -- Validate customer belongs to company
  if not exists (
    select 1 from public.customers
    where id = p_customer_id and company_id = v_company_id
  ) then
    raise exception 'Customer not found for current company'
      using errcode = '42501';
  end if;

  -- Validate invoice if provided
  if p_invoice_id is not null and not exists (
    select 1 from public.invoices
    where id = p_invoice_id and company_id = v_company_id
  ) then
    raise exception 'Invoice not found for current company'
      using errcode = '42501';
  end if;

  -- Validate quote if provided
  if p_quote_id is not null and not exists (
    select 1 from public.quotes
    where id = p_quote_id and company_id = v_company_id
  ) then
    raise exception 'Quote not found for current company'
      using errcode = '42501';
  end if;

  insert into public.follow_ups (
    company_id,
    customer_id,
    status,
    priority,
    channel,
    message,
    note,
    promised_date,
    next_action_date,
    invoice_id,
    quote_id,
    language,
    tone,
    created_by
  )
  values (
    v_company_id,
    p_customer_id,
    p_status::public.followup_status,
    p_priority::public.followup_priority,
    p_channel,
    p_message,
    p_note,
    p_promised_date,
    p_next_action_date,
    p_invoice_id,
    p_quote_id,
    p_language,
    p_tone,
    auth.uid()
  )
  returning * into v_followup;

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
    'follow_up',
    v_followup.id,
    'created',
    auth.uid(),
    jsonb_build_object(
      'customer_id', p_customer_id,
      'status', p_status,
      'priority', p_priority,
      'channel', p_channel
    )
  );

  return v_followup;
end;
$$;

create or replace function public.update_follow_up(
  p_followup_id uuid,
  p_status text default null,
  p_priority text default null,
  p_message text default null,
  p_note text default null,
  p_promised_date date default null,
  p_next_action_date date default null,
  p_sent_at timestamptz default null
)
returns public.follow_ups
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_followup public.follow_ups;
  v_old_status text;
begin
  v_company_id := public.current_company_id();
  if v_company_id is null then
    raise exception 'No company is associated with the current user'
      using errcode = '42501';
  end if;

  select * into v_followup
  from public.follow_ups
  where id = p_followup_id and company_id = v_company_id
  for update;

  if not found then
    raise exception 'Follow-up not found'
      using errcode = 'P0002';
  end if;

  v_old_status := v_followup.status;

  update public.follow_ups
  set status = coalesce(p_status::public.followup_status, status),
      priority = coalesce(p_priority::public.followup_priority, priority),
      message = coalesce(p_message, message),
      note = coalesce(p_note, note),
      promised_date = coalesce(p_promised_date, promised_date),
      next_action_date = coalesce(p_next_action_date, next_action_date),
      sent_at = coalesce(p_sent_at, sent_at)
  where id = p_followup_id
  returning * into v_followup;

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
    'follow_up',
    p_followup_id,
    'updated',
    auth.uid(),
    jsonb_build_object(
      'status_changed', v_old_status <> coalesce(p_status, v_old_status),
      'old_status', v_old_status,
      'new_status', coalesce(p_status, v_old_status)
    )
  );

  return v_followup;
end;
$$;

create or replace function public.delete_follow_up(p_followup_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_followup public.follow_ups;
begin
  v_company_id := public.current_company_id();
  if v_company_id is null then
    raise exception 'No company is associated with the current user'
      using errcode = '42501';
  end if;

  select * into v_followup
  from public.follow_ups
  where id = p_followup_id and company_id = v_company_id
  for update;

  if not found then
    raise exception 'Follow-up not found'
      using errcode = 'P0002';
  end if;

  delete from public.follow_ups where id = p_followup_id;

  insert into public.document_events (
    company_id,
    document_type,
    document_id,
    event_type,
    actor_id
  )
  values (
    v_company_id,
    'follow_up',
    p_followup_id,
    'deleted',
    auth.uid()
  );
end;
$$;

-- Grant follow-ups mutations to authenticated users
grant execute on function public.create_follow_up(
  uuid, uuid, text, text, text, text, text, date, date, uuid, uuid, text, text
) to authenticated;

grant execute on function public.update_follow_up(
  uuid, text, text, text, text, date, date, timestamptz
) to authenticated;

grant execute on function public.delete_follow_up(uuid) to authenticated;

-- ============================================================================
-- 4. AUDIT LOGGING ENHANCEMENTS: Track all document mutations
-- ============================================================================

-- Ensure document_events table has proper indexes and permissions
alter table public.document_events enable row level security;

-- Keep audit event types aligned with every document_events writer.
alter table public.document_events
  drop constraint if exists document_events_document_type_check,
  add constraint document_events_document_type_check
    check (document_type in ('quote', 'invoice', 'payment', 'follow_up', 'customer'));

-- RLS policies for document_events
drop policy if exists "company read document_events" on public.document_events;
create policy "company read document_events" on public.document_events
  for select to authenticated
  using (company_id = public.current_company_id());

drop policy if exists "company insert document_events" on public.document_events;
create policy "company insert document_events" on public.document_events
  for insert to authenticated
  with check (
    company_id = public.current_company_id()
    and actor_id = auth.uid()
  );

grant select, insert on public.document_events to authenticated;
grant all on public.document_events to service_role;

-- Audit trigger for customer mutations (create the audit log entries)
create or replace function public.audit_customer_mutation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.document_events (
    company_id,
    document_type,
    document_id,
    event_type,
    actor_id,
    metadata
  )
  values (
    new.company_id,
    'customer',
    new.id,
    case
      when tg_op = 'INSERT' then 'created'
      when tg_op = 'UPDATE' then 'updated'
      when tg_op = 'DELETE' then 'deleted'
    end,
    auth.uid(),
    jsonb_build_object(
      'name', new.name,
      'status', new.status,
      'risk_level', new.risk_level
    )
  );
  return new;
end;
$$;

drop trigger if exists trg_audit_customer on public.customers;
create trigger trg_audit_customer
  after insert or update or delete on public.customers
  for each row execute function public.audit_customer_mutation();

-- ============================================================================
-- 5. RLS POLICY IMPROVEMENTS: Ensure all tables have complete policies
-- ============================================================================

-- Re-enable RLS on all critical tables if disabled
alter table public.companies enable row level security;
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.customers enable row level security;
alter table public.quotes enable row level security;
alter table public.quote_lines enable row level security;
alter table public.invoices enable row level security;
alter table public.payments enable row level security;
alter table public.follow_ups enable row level security;
alter table public.document_number_counters enable row level security;
alter table public.document_events enable row level security;

-- ============================================================================
-- 6. UTILITY FUNCTION: Check company ownership and access
-- ============================================================================

create or replace function public.is_company_member()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select current_company_id() is not null;
$$;

create or replace function public.user_company_roles(p_company_id uuid)
returns setof app_role
language sql
stable
security definer
set search_path = public
as $$
  select distinct role
  from public.user_roles
  where user_id = auth.uid()
    and company_id = p_company_id;
$$;

grant execute on function public.is_company_member() to authenticated;
grant execute on function public.user_company_roles(uuid) to authenticated;

-- ============================================================================
-- 7. INDEXES FOR PRODUCTION PERFORMANCE
-- ============================================================================

-- Indexes for common business queries
create index if not exists idx_user_roles_company_id
  on public.user_roles(company_id);

create index if not exists idx_customers_company_created_at
  on public.customers(company_id, created_at desc);

create index if not exists idx_quotes_company_customer_status
  on public.quotes(company_id, customer_id, status);

create index if not exists idx_invoices_company_status
  on public.invoices(company_id, status);

create index if not exists idx_payments_invoice_created_at
  on public.payments(invoice_id, created_at desc);

create index if not exists idx_follow_ups_company_status
  on public.follow_ups(company_id, status, created_at desc);

-- ============================================================================
-- END PRODUCTION SAFETY HARDENING
-- ============================================================================
