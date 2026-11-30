-- Deposits and delivery notes.
-- Adds quote deposits through payments and Bon de livraison / pose support.

alter table public.payments
  add column if not exists company_id uuid references public.companies(id),
  add column if not exists customer_id uuid references public.customers(id),
  add column if not exists quote_id uuid references public.quotes(id),
  add column if not exists payment_type text not null default 'invoice_payment';

update public.payments p
set company_id = coalesce(p.company_id, i.company_id),
    customer_id = coalesce(p.customer_id, i.customer_id),
    quote_id = coalesce(p.quote_id, i.quote_id),
    payment_type = coalesce(p.payment_type, 'invoice_payment')
from public.invoices i
where p.invoice_id = i.id;

alter table public.payments
  alter column invoice_id drop not null,
  alter column company_id set not null,
  alter column customer_id set not null,
  drop constraint if exists payments_payment_type_check,
  add constraint payments_payment_type_check
    check (payment_type in ('deposit', 'invoice_payment')),
  drop constraint if exists payments_link_check,
  add constraint payments_link_check
    check (
      (payment_type = 'deposit' and quote_id is not null and invoice_id is null)
      or (payment_type = 'invoice_payment' and invoice_id is not null)
    );

create index if not exists idx_payments_company_id on public.payments(company_id);
create index if not exists idx_payments_invoice_id on public.payments(invoice_id);
create index if not exists idx_payments_quote_id on public.payments(quote_id);
create index if not exists idx_payments_payment_type on public.payments(payment_type);
create index if not exists idx_payments_voided_at_only on public.payments(voided_at);

alter table public.document_events
  drop constraint if exists document_events_document_type_check,
  add constraint document_events_document_type_check
    check (document_type in ('quote', 'invoice', 'payment', 'follow_up', 'customer', 'delivery_note'));

alter table public.document_number_counters
  drop constraint if exists document_number_counters_document_type_check,
  add constraint document_number_counters_document_type_check
    check (document_type in ('quote', 'invoice', 'delivery_note'));

create or replace function public.next_document_number(p_document_type text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_year integer := extract(year from current_date)::integer;
  v_offset integer;
  v_prefix text;
  v_last_number integer;
  v_public_sequence integer;
begin
  if p_document_type not in ('quote', 'invoice', 'delivery_note') then
    raise exception 'Invalid document type: %', p_document_type
      using errcode = '22023';
  end if;

  v_company_id := public.current_company_id();
  if v_company_id is null then
    raise exception 'No company is associated with the current user'
      using errcode = '42501';
  end if;

  if p_document_type = 'quote' then
    v_prefix := 'DEV';
    v_offset := case
      when v_year = 2026 then 7400
      else 7000 + ((v_year * 37) % 900)
    end;
  elsif p_document_type = 'invoice' then
    v_prefix := 'FAC';
    v_offset := case
      when v_year = 2026 then 3100
      else 3000 + ((v_year * 53) % 900)
    end;
  else
    v_prefix := 'BL';
    v_offset := case
      when v_year = 2026 then 5100
      else 5000 + ((v_year * 41) % 900)
    end;
  end if;

  insert into public.document_number_counters (
    company_id,
    document_type,
    year,
    last_number,
    offset_value
  )
  values (
    v_company_id,
    p_document_type,
    v_year,
    0,
    v_offset
  )
  on conflict (company_id, document_type, year) do nothing;

  select last_number
    into v_last_number
  from public.document_number_counters
  where company_id = v_company_id
    and document_type = p_document_type
    and year = v_year
  for update;

  if not found then
    raise exception 'Unable to lock document number counter'
      using errcode = '55000';
  end if;

  v_last_number := v_last_number + 1;

  update public.document_number_counters
  set last_number = v_last_number,
      offset_value = v_offset
  where company_id = v_company_id
    and document_type = p_document_type
    and year = v_year;

  v_public_sequence := v_last_number + v_offset;

  return format('%s-%s-%s', v_prefix, to_char(make_date(v_year, 1, 1), 'YY'), v_public_sequence);
end;
$$;

grant execute on function public.next_document_number(text) to authenticated;

drop policy if exists "company read payments" on public.payments;
create policy "company read payments" on public.payments
  for select to authenticated
  using (company_id = public.current_company_id());

drop policy if exists "company write payments" on public.payments;
drop policy if exists "company update payments" on public.payments;
drop policy if exists "company delete payments" on public.payments;

create or replace function public.sync_invoice_totals(p_invoice_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invoice public.invoices;
  v_paid numeric;
begin
  if p_invoice_id is null then
    return;
  end if;

  select *
    into v_invoice
  from public.invoices
  where id = p_invoice_id
  for update;

  if not found or v_invoice.cancelled_at is not null then
    return;
  end if;

  select coalesce(sum(amount), 0)
    into v_paid
  from public.payments
  where voided_at is null
    and (
      (payment_type = 'invoice_payment' and invoice_id = p_invoice_id)
      or (payment_type = 'deposit' and quote_id = v_invoice.quote_id)
    );

  update public.invoices
  set paid = v_paid,
      balance = greatest(total - v_paid, 0),
      status = case
        when v_paid >= total then 'paid'::public.invoice_status
        when v_paid > 0 then 'partial'::public.invoice_status
        when due_date is not null and due_date < current_date then 'overdue'::public.invoice_status
        else 'unpaid'::public.invoice_status
      end
  where id = p_invoice_id;
end;
$$;

create or replace function public.recalc_invoice()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invoice_id uuid;
  v_quote_id uuid;
begin
  perform public.sync_invoice_totals(coalesce(new.invoice_id, old.invoice_id));

  v_quote_id := coalesce(new.quote_id, old.quote_id);
  if v_quote_id is not null then
    for v_invoice_id in
      select id from public.invoices
      where quote_id = v_quote_id
        and cancelled_at is null
    loop
      perform public.sync_invoice_totals(v_invoice_id);
    end loop;
  end if;

  return null;
end;
$$;

create or replace function public.validate_payment_not_overpay()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_invoice public.invoices;
  v_other_paid numeric;
begin
  if tg_op = 'UPDATE'
     and new.voided_at is not null then
    return new;
  end if;

  if new.amount is null or new.amount <= 0 then
    raise exception 'Payment amount must be positive'
      using errcode = '22023';
  end if;

  if new.company_id is null or new.customer_id is null then
    raise exception 'Payment company and customer are required'
      using errcode = '23502';
  end if;

  if new.payment_type = 'deposit' then
    select coalesce(sum(p.amount), 0)
      into v_other_paid
    from public.payments p
    where p.quote_id = new.quote_id
      and p.payment_type = 'deposit'
      and p.voided_at is null
      and p.id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid);

    if not exists (
      select 1 from public.quotes q
      where q.id = new.quote_id
        and q.company_id = new.company_id
        and q.customer_id = new.customer_id
        and v_other_paid + new.amount <= q.total
    ) then
      raise exception 'Deposit quote does not belong to the payment company/customer'
        using errcode = '42501';
    end if;
    return new;
  end if;

  select *
    into v_invoice
  from public.invoices
  where id = new.invoice_id
  for update;

  if not found then
    raise exception 'Invoice not found for payment'
      using errcode = 'P0002';
  end if;

  if v_invoice.company_id <> new.company_id or v_invoice.customer_id <> new.customer_id then
    raise exception 'Invoice payment company/customer mismatch'
      using errcode = '42501';
  end if;

  if v_invoice.cancelled_at is not null then
    raise exception 'Cannot add or update payments on a cancelled invoice'
      using errcode = '55000';
  end if;

  select coalesce(sum(amount), 0)
    into v_other_paid
  from public.payments
  where voided_at is null
    and id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid)
    and (
      (payment_type = 'invoice_payment' and invoice_id = new.invoice_id)
      or (payment_type = 'deposit' and quote_id = v_invoice.quote_id)
    );

  if v_other_paid + new.amount > v_invoice.total then
    raise exception 'Payment would exceed invoice total. Existing active payments: %, new amount: %, invoice total: %',
      v_other_paid, new.amount, v_invoice.total
      using errcode = '22023';
  end if;

  return new;
end;
$$;

create or replace function public.record_quote_deposit(
  p_quote_id uuid,
  p_amount numeric,
  p_paid_at date,
  p_method text,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_quote public.quotes;
  v_payment public.payments;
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

  if v_quote.status <> 'accepted' then
    raise exception 'Quote must be accepted before recording a deposit'
      using errcode = '55000';
  end if;

  if v_quote.archived_at is not null then
    raise exception 'Cannot record a deposit on an archived quote'
      using errcode = '55000';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'Deposit amount must be positive'
      using errcode = '22023';
  end if;

  insert into public.payments (
    company_id,
    customer_id,
    quote_id,
    invoice_id,
    payment_type,
    amount,
    paid_at,
    method,
    notes
  )
  values (
    v_quote.company_id,
    v_quote.customer_id,
    v_quote.id,
    null,
    'deposit',
    p_amount,
    coalesce(p_paid_at, current_date),
    nullif(trim(coalesce(p_method, '')), ''),
    nullif(trim(coalesce(p_notes, '')), '')
  )
  returning * into v_payment;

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
    'payment',
    v_payment.id,
    'deposit_recorded',
    auth.uid(),
    jsonb_build_object('quote_id', p_quote_id, 'amount', p_amount)
  );

  return v_payment.id;
end;
$$;

grant execute on function public.record_quote_deposit(uuid, numeric, date, text, text) to authenticated;

create or replace function public.create_payment(
  p_invoice_id uuid,
  p_amount numeric,
  p_paid_at date,
  p_method text default null,
  p_notes text default null
)
returns public.payments
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_invoice public.invoices;
  v_payment public.payments;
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
    raise exception 'Cannot add payment to a cancelled invoice'
      using errcode = '55000';
  end if;

  insert into public.payments (
    company_id,
    customer_id,
    invoice_id,
    quote_id,
    payment_type,
    amount,
    paid_at,
    method,
    notes
  )
  values (
    v_invoice.company_id,
    v_invoice.customer_id,
    p_invoice_id,
    v_invoice.quote_id,
    'invoice_payment',
    p_amount,
    coalesce(p_paid_at, current_date),
    nullif(trim(coalesce(p_method, '')), ''),
    nullif(trim(coalesce(p_notes, '')), '')
  )
  returning * into v_payment;

  return v_payment;
end;
$$;

grant execute on function public.create_payment(uuid, numeric, date, text, text) to authenticated;

create or replace function public.update_payment(
  p_payment_id uuid,
  p_amount numeric,
  p_paid_at date,
  p_method text default null,
  p_notes text default null
)
returns public.payments
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_payment public.payments;
begin
  v_company_id := public.current_company_id();
  if v_company_id is null then
    raise exception 'No company is associated with the current user'
      using errcode = '42501';
  end if;

  select *
    into v_payment
  from public.payments
  where id = p_payment_id
    and company_id = v_company_id
  for update;

  if not found then
    raise exception 'Payment not found'
      using errcode = 'P0002';
  end if;

  if v_payment.payment_type <> 'invoice_payment' then
    raise exception 'Only invoice payments can be edited here'
      using errcode = '55000';
  end if;

  if v_payment.voided_at is not null then
    raise exception 'Cannot update a voided payment'
      using errcode = '55000';
  end if;

  update public.payments
  set amount = p_amount,
      paid_at = coalesce(p_paid_at, paid_at),
      method = nullif(trim(coalesce(p_method, '')), ''),
      notes = nullif(trim(coalesce(p_notes, '')), '')
  where id = p_payment_id
  returning * into v_payment;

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
    'payment',
    p_payment_id,
    'updated',
    auth.uid(),
    jsonb_build_object(
      'invoice_id', v_payment.invoice_id,
      'quote_id', v_payment.quote_id,
      'amount', v_payment.amount,
      'paid_at', v_payment.paid_at,
      'method', v_payment.method
    )
  );

  return v_payment;
end;
$$;

grant execute on function public.update_payment(uuid, numeric, date, text, text) to authenticated;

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
begin
  v_company_id := public.current_company_id();
  if v_company_id is null then
    raise exception 'No company is associated with the current user'
      using errcode = '42501';
  end if;

  select *
    into v_payment
  from public.payments
  where id = p_payment_id
    and company_id = v_company_id
  for update;

  if not found then
    raise exception 'Payment not found'
      using errcode = 'P0002';
  end if;

  if v_payment.voided_at is not null then
    raise exception 'Payment is already voided'
      using errcode = '55000';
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
    metadata
  )
  values (
    v_company_id,
    'payment',
    p_payment_id,
    'payment_voided',
    auth.uid(),
    jsonb_build_object(
      'invoice_id', v_payment.invoice_id,
      'quote_id', v_payment.quote_id,
      'payment_type', v_payment.payment_type,
      'amount', v_payment.amount,
      'reason', nullif(trim(coalesce(p_reason, '')), '')
    )
  );

  return v_payment;
end;
$$;

grant execute on function public.void_payment(uuid, text) to authenticated;

create or replace function public.audit_payment_creation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invoice public.invoices;
  v_company_id uuid;
begin
  if new.payment_type = 'deposit' then
    return new;
  end if;

  select *
    into v_invoice
  from public.invoices
  where id = new.invoice_id;

  v_company_id := coalesce(new.company_id, v_invoice.company_id);
  if v_company_id is null then
    raise exception 'Cannot audit payment creation without company context'
      using errcode = '23502';
  end if;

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
    'payment',
    new.id,
    'created',
    auth.uid(),
    jsonb_build_object(
      'invoice_id', new.invoice_id,
      'quote_id', new.quote_id,
      'payment_type', new.payment_type,
      'amount', new.amount,
      'method', new.method,
      'paid_at', new.paid_at
    )
  );

  return new;
end;
$$;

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
  v_paid numeric;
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

  if exists (
    select 1 from public.invoices
    where quote_id = p_quote_id
      and cancelled_at is null
  ) then
    raise exception 'An active invoice already exists for this quote'
      using errcode = '55000';
  end if;

  select coalesce(sum(amount), 0)
    into v_paid
  from public.payments
  where quote_id = p_quote_id
    and payment_type = 'deposit'
    and voided_at is null;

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
    greatest(v_quote.total - v_paid, 0),
    v_paid,
    case
      when v_paid >= v_quote.total then 'paid'::public.invoice_status
      when v_paid > 0 then 'partial'::public.invoice_status
      when p_due_date is not null and p_due_date < current_date then 'overdue'::public.invoice_status
      else 'unpaid'::public.invoice_status
    end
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
      'total', v_invoice.total,
      'deposit_paid', v_paid
    )
  );

  return v_invoice;
end;
$$;

grant execute on function public.create_invoice_from_quote(uuid, date) to authenticated;

create table if not exists public.delivery_notes (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id),
  customer_id uuid not null references public.customers(id),
  invoice_id uuid references public.invoices(id),
  quote_id uuid references public.quotes(id),
  delivery_number text not null,
  delivery_date date not null default current_date,
  status text not null default 'draft',
  delivery_address text,
  notes text,
  received_by text,
  delivered_at timestamptz,
  delivered_by uuid references auth.users(id),
  cancelled_at timestamptz,
  cancelled_by uuid references auth.users(id),
  cancel_reason text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint delivery_notes_status_check check (status in ('draft', 'delivered', 'cancelled')),
  constraint delivery_notes_company_number_unique unique(company_id, delivery_number)
);

create table if not exists public.delivery_note_lines (
  id uuid primary key default gen_random_uuid(),
  delivery_note_id uuid not null references public.delivery_notes(id) on delete cascade,
  source_quote_line_id uuid references public.quote_lines(id),
  source_invoice_line_id uuid,
  description text not null,
  product_type text,
  width numeric,
  height numeric,
  ordered_quantity numeric,
  already_delivered_quantity numeric,
  quantity numeric not null default 1,
  unit text,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  constraint delivery_note_lines_positive_quantity_check check (quantity > 0)
);

create index if not exists idx_delivery_notes_company_id on public.delivery_notes(company_id);
create index if not exists idx_delivery_notes_customer_id on public.delivery_notes(customer_id);
create index if not exists idx_delivery_notes_invoice_id on public.delivery_notes(invoice_id);
create index if not exists idx_delivery_notes_quote_id on public.delivery_notes(quote_id);
create index if not exists idx_delivery_notes_status on public.delivery_notes(status);
create index if not exists idx_delivery_note_lines_note_id on public.delivery_note_lines(delivery_note_id);
create index if not exists idx_delivery_note_lines_quote_line_id on public.delivery_note_lines(source_quote_line_id);

drop trigger if exists trg_delivery_notes_updated on public.delivery_notes;
create trigger trg_delivery_notes_updated
  before update on public.delivery_notes
  for each row execute function public.set_updated_at();

alter table public.delivery_notes enable row level security;
alter table public.delivery_note_lines enable row level security;

grant select on public.delivery_notes to authenticated;
grant select on public.delivery_note_lines to authenticated;
grant all on public.delivery_notes to service_role;
grant all on public.delivery_note_lines to service_role;

drop policy if exists "company read delivery_notes" on public.delivery_notes;
create policy "company read delivery_notes" on public.delivery_notes
  for select to authenticated
  using (company_id = public.current_company_id());

drop policy if exists "company read delivery_note_lines" on public.delivery_note_lines;
create policy "company read delivery_note_lines" on public.delivery_note_lines
  for select to authenticated
  using (
    exists (
      select 1 from public.delivery_notes dn
      where dn.id = delivery_note_id
        and dn.company_id = public.current_company_id()
    )
  );

create or replace function public.get_invoice_delivery_candidates(p_invoice_id uuid)
returns table (
  source_quote_line_id uuid,
  description text,
  product_type text,
  width numeric,
  height numeric,
  ordered_quantity numeric,
  already_delivered_quantity numeric,
  remaining_quantity numeric,
  unit text,
  sort_order int
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_invoice public.invoices;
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
    and company_id = v_company_id;

  if not found then
    raise exception 'Invoice not found'
      using errcode = 'P0002';
  end if;

  if v_invoice.cancelled_at is not null then
    raise exception 'Cannot create delivery notes for a cancelled invoice'
      using errcode = '55000';
  end if;

  return query
  select
    ql.id,
    coalesce(nullif(ql.description, ''), ql.product_type::text),
    ql.product_type::text,
    ql.width,
    ql.height,
    ql.quantity,
    coalesce(sum(dnl.quantity) filter (where dn.status <> 'cancelled'), 0),
    greatest(ql.quantity - coalesce(sum(dnl.quantity) filter (where dn.status <> 'cancelled'), 0), 0),
    ql.unit::text,
    ql.position
  from public.quote_lines ql
  left join public.delivery_note_lines dnl on dnl.source_quote_line_id = ql.id
  left join public.delivery_notes dn on dn.id = dnl.delivery_note_id
  where ql.quote_id = v_invoice.quote_id
  group by ql.id, ql.description, ql.product_type, ql.width, ql.height, ql.quantity, ql.unit, ql.position
  order by ql.position;
end;
$$;

grant execute on function public.get_invoice_delivery_candidates(uuid) to authenticated;

create or replace function public.create_delivery_note_from_invoice(
  p_invoice_id uuid,
  p_lines jsonb,
  p_delivery_address text default null,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_invoice public.invoices;
  v_delivery_note public.delivery_notes;
  v_line jsonb;
  v_quote_line public.quote_lines;
  v_quantity numeric;
  v_already numeric;
  v_remaining numeric;
begin
  v_company_id := public.current_company_id();
  if v_company_id is null then
    raise exception 'No company is associated with the current user'
      using errcode = '42501';
  end if;

  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'At least one delivery line is required'
      using errcode = '22023';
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
    raise exception 'Cannot create delivery notes for a cancelled invoice'
      using errcode = '55000';
  end if;

  insert into public.delivery_notes (
    company_id,
    customer_id,
    invoice_id,
    quote_id,
    delivery_number,
    delivery_address,
    notes,
    created_by
  )
  values (
    v_invoice.company_id,
    v_invoice.customer_id,
    v_invoice.id,
    v_invoice.quote_id,
    public.next_document_number('delivery_note'),
    nullif(trim(coalesce(p_delivery_address, '')), ''),
    nullif(trim(coalesce(p_notes, '')), ''),
    auth.uid()
  )
  returning * into v_delivery_note;

  for v_line in select * from jsonb_array_elements(p_lines)
  loop
    v_quantity := nullif(v_line->>'quantity', '')::numeric;
    if v_quantity is null or v_quantity <= 0 then
      raise exception 'Delivery quantity must be positive'
        using errcode = '22023';
    end if;

    select *
      into v_quote_line
    from public.quote_lines
    where id = nullif(v_line->>'source_quote_line_id', '')::uuid
      and quote_id = v_invoice.quote_id
    for update;

    if not found then
      raise exception 'Delivery source line not found'
        using errcode = 'P0002';
    end if;

    select coalesce(sum(dnl.quantity), 0)
      into v_already
    from public.delivery_note_lines dnl
    join public.delivery_notes dn on dn.id = dnl.delivery_note_id
    where dnl.source_quote_line_id = v_quote_line.id
      and dn.status <> 'cancelled';

    v_remaining := v_quote_line.quantity - v_already;
    if v_quantity > v_remaining then
      raise exception 'Delivery quantity exceeds remaining quantity for line %. Remaining: %, requested: %',
        v_quote_line.id, v_remaining, v_quantity
        using errcode = '22023';
    end if;

    insert into public.delivery_note_lines (
      delivery_note_id,
      source_quote_line_id,
      description,
      product_type,
      width,
      height,
      ordered_quantity,
      already_delivered_quantity,
      quantity,
      unit,
      sort_order
    )
    values (
      v_delivery_note.id,
      v_quote_line.id,
      coalesce(nullif(v_quote_line.description, ''), v_quote_line.product_type::text),
      v_quote_line.product_type::text,
      v_quote_line.width,
      v_quote_line.height,
      v_quote_line.quantity,
      v_already,
      v_quantity,
      v_quote_line.unit::text,
      v_quote_line.position
    );
  end loop;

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
    'delivery_note',
    v_delivery_note.id,
    'delivery_note_created',
    auth.uid(),
    jsonb_build_object('invoice_id', p_invoice_id, 'quote_id', v_invoice.quote_id)
  );

  return v_delivery_note.id;
end;
$$;

grant execute on function public.create_delivery_note_from_invoice(uuid, jsonb, text, text) to authenticated;

create or replace function public.mark_delivery_note_delivered(
  p_delivery_note_id uuid,
  p_received_by text
)
returns public.delivery_notes
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_note public.delivery_notes;
begin
  v_company_id := public.current_company_id();
  if v_company_id is null then
    raise exception 'No company is associated with the current user'
      using errcode = '42501';
  end if;

  select *
    into v_note
  from public.delivery_notes
  where id = p_delivery_note_id
    and company_id = v_company_id
  for update;

  if not found then
    raise exception 'Delivery note not found'
      using errcode = 'P0002';
  end if;

  if v_note.status <> 'draft' then
    raise exception 'Only draft delivery notes can be marked delivered'
      using errcode = '55000';
  end if;

  update public.delivery_notes
  set status = 'delivered',
      delivered_at = now(),
      delivered_by = auth.uid(),
      received_by = nullif(trim(coalesce(p_received_by, '')), '')
  where id = p_delivery_note_id
  returning * into v_note;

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
    'delivery_note',
    p_delivery_note_id,
    'delivery_note_delivered',
    auth.uid(),
    jsonb_build_object('received_by', v_note.received_by)
  );

  return v_note;
end;
$$;

grant execute on function public.mark_delivery_note_delivered(uuid, text) to authenticated;

create or replace function public.cancel_delivery_note(
  p_delivery_note_id uuid,
  p_reason text
)
returns public.delivery_notes
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_note public.delivery_notes;
begin
  v_company_id := public.current_company_id();
  if v_company_id is null then
    raise exception 'No company is associated with the current user'
      using errcode = '42501';
  end if;

  select *
    into v_note
  from public.delivery_notes
  where id = p_delivery_note_id
    and company_id = v_company_id
  for update;

  if not found then
    raise exception 'Delivery note not found'
      using errcode = 'P0002';
  end if;

  if v_note.status = 'cancelled' then
    raise exception 'Delivery note is already cancelled'
      using errcode = '55000';
  end if;

  update public.delivery_notes
  set status = 'cancelled',
      cancelled_at = now(),
      cancelled_by = auth.uid(),
      cancel_reason = nullif(trim(coalesce(p_reason, '')), '')
  where id = p_delivery_note_id
  returning * into v_note;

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
    'delivery_note',
    p_delivery_note_id,
    'delivery_note_cancelled',
    auth.uid(),
    jsonb_build_object('reason', v_note.cancel_reason)
  );

  return v_note;
end;
$$;

grant execute on function public.cancel_delivery_note(uuid, text) to authenticated;
