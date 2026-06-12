alter table public.quotes
  add column if not exists archived_at timestamptz null,
  add column if not exists archived_by uuid null references auth.users(id) on delete set null,
  add column if not exists archive_reason text null;

alter table public.invoices
  add column if not exists cancelled_at timestamptz null,
  add column if not exists cancelled_by uuid null references auth.users(id) on delete set null,
  add column if not exists cancellation_reason text null;

create table if not exists public.document_events (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  document_type text not null check (document_type in ('quote', 'invoice', 'payment', 'follow_up', 'customer')),
  document_id uuid not null,
  event_type text not null,
  actor_id uuid null references auth.users(id) on delete set null,
  reason text null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.document_events enable row level security;

grant select, insert on public.document_events to authenticated;
grant all on public.document_events to service_role;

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

create index if not exists idx_quotes_company_archived_at
  on public.quotes(company_id, archived_at);

create index if not exists idx_invoices_company_cancelled_at
  on public.invoices(company_id, cancelled_at);

create index if not exists idx_document_events_document_created
  on public.document_events(company_id, document_type, document_id, created_at);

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

  if v_quote.status = 'accepted'::public.quote_status and exists (
    select 1 from public.invoices where quote_id = p_quote_id
  ) then
    raise exception 'Cannot archive an accepted quote that already has an invoice'
      using errcode = '55000';
  end if;

  if exists (
    select 1 from public.invoices where quote_id = p_quote_id
  ) then
    raise exception 'Cannot archive an invoiced quote'
      using errcode = '55000';
  end if;

  update public.quotes
  set archived_at = now(),
      archived_by = auth.uid(),
      archive_reason = nullif(trim(p_reason), '')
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
    nullif(trim(p_reason), ''),
    jsonb_build_object(
      'quote_number', v_quote.quote_number,
      'status', v_quote.status
    )
  );

  return v_quote;
end;
$$;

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
    raise exception 'Cannot cancel an invoice that is paid, partial, or has payments'
      using errcode = '55000';
  end if;

  update public.invoices
  set cancelled_at = now(),
      cancelled_by = auth.uid(),
      cancellation_reason = nullif(trim(p_reason), '')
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
    nullif(trim(p_reason), ''),
    jsonb_build_object(
      'invoice_number', v_invoice.invoice_number,
      'status', v_invoice.status,
      'paid', v_invoice.paid
    )
  );

  return v_invoice;
end;
$$;

create or replace function public.prevent_payment_on_cancelled_invoice()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if exists (
    select 1
    from public.invoices
    where id = new.invoice_id
      and cancelled_at is not null
  ) then
    raise exception 'Cannot add or update payments on a cancelled invoice'
      using errcode = '55000';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_prevent_payment_on_cancelled_invoice on public.payments;
create trigger trg_prevent_payment_on_cancelled_invoice
  before insert or update on public.payments
  for each row execute function public.prevent_payment_on_cancelled_invoice();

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

  return v_invoice;
end;
$$;

grant execute on function public.archive_quote(uuid, text) to authenticated;
grant execute on function public.cancel_invoice(uuid, text) to authenticated;
grant execute on function public.create_invoice_from_quote(uuid, date) to authenticated;
