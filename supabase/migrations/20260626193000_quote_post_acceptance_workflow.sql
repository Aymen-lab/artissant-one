-- Flexible post-acceptance workflow for accepted quotes.

alter table public.quotes
  add column if not exists work_status text not null default 'not_started',
  add column if not exists planned_installation_date date;

alter table public.quotes
  drop constraint if exists quotes_work_status_check,
  add constraint quotes_work_status_check
    check (work_status in (
      'not_started',
      'materials_purchase',
      'in_production',
      'ready',
      'installation_scheduled'
    ));

create index if not exists idx_quotes_company_work_status
  on public.quotes(company_id, work_status)
  where archived_at is null;

create or replace function public.set_quote_work_status(
  p_quote_id uuid,
  p_work_status text,
  p_planned_installation_date date default null
)
returns public.quotes
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_quote public.quotes;
  v_status text := coalesce(nullif(trim(coalesce(p_work_status, '')), ''), 'not_started');
begin
  v_company_id := public.current_company_id();
  if v_company_id is null then
    raise exception 'No company is associated with the current user'
      using errcode = '42501';
  end if;

  if v_status not in (
    'not_started',
    'materials_purchase',
    'in_production',
    'ready',
    'installation_scheduled'
  ) then
    raise exception 'Invalid quote work status: %', v_status
      using errcode = '22023';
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
    raise exception 'Quote must be accepted before updating work status'
      using errcode = '55000';
  end if;

  if v_quote.archived_at is not null then
    raise exception 'Cannot update work status on an archived quote'
      using errcode = '55000';
  end if;

  update public.quotes
  set work_status = v_status,
      planned_installation_date = p_planned_installation_date
  where id = p_quote_id
  returning * into v_quote;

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
    'quote',
    p_quote_id,
    'work_status_updated',
    auth.uid(),
    jsonb_build_object(
      'work_status', v_status,
      'planned_installation_date', p_planned_installation_date
    )
  );

  return v_quote;
end;
$$;

grant execute on function public.set_quote_work_status(uuid, text, date) to authenticated;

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

  if exists (
    select 1 from public.invoices
    where quote_id = p_quote_id
      and cancelled_at is null
  ) then
    raise exception 'Record new payments on the active invoice for this quote'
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

create or replace function public.get_quote_delivery_candidates(p_quote_id uuid)
returns table (
  source_quote_line_id uuid,
  description text,
  product_type text,
  width numeric,
  height numeric,
  ordered_quantity numeric,
  already_delivered_quantity numeric,
  reserved_quantity numeric,
  confirmed_delivered_quantity numeric,
  draft_reserved_quantity numeric,
  remaining_quantity numeric,
  remaining_available_quantity numeric,
  unit text,
  sort_order int
)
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
    and company_id = v_company_id;

  if not found then
    raise exception 'Quote not found'
      using errcode = 'P0002';
  end if;

  if v_quote.status <> 'accepted' then
    raise exception 'Quote must be accepted before creating a delivery note'
      using errcode = '55000';
  end if;

  if v_quote.archived_at is not null then
    raise exception 'Cannot create delivery notes for an archived quote'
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
    coalesce(sum(dnl.quantity) filter (where dn.status = 'delivered'), 0),
    coalesce(sum(dnl.quantity) filter (where dn.status <> 'cancelled'), 0),
    coalesce(sum(dnl.quantity) filter (where dn.status = 'delivered'), 0),
    coalesce(sum(dnl.quantity) filter (where dn.status = 'draft'), 0),
    greatest(ql.quantity - coalesce(sum(dnl.quantity) filter (where dn.status <> 'cancelled'), 0), 0),
    greatest(ql.quantity - coalesce(sum(dnl.quantity) filter (where dn.status <> 'cancelled'), 0), 0),
    ql.unit::text,
    ql.position
  from public.quote_lines ql
  left join public.delivery_note_lines dnl on dnl.source_quote_line_id = ql.id
  left join public.delivery_notes dn on dn.id = dnl.delivery_note_id
  where ql.quote_id = v_quote.id
  group by ql.id, ql.description, ql.product_type, ql.width, ql.height, ql.quantity, ql.unit, ql.position
  order by ql.position;
end;
$$;

grant execute on function public.get_quote_delivery_candidates(uuid) to authenticated;

drop function if exists public.get_invoice_delivery_candidates(uuid);

create function public.get_invoice_delivery_candidates(p_invoice_id uuid)
returns table (
  source_quote_line_id uuid,
  description text,
  product_type text,
  width numeric,
  height numeric,
  ordered_quantity numeric,
  already_delivered_quantity numeric,
  reserved_quantity numeric,
  confirmed_delivered_quantity numeric,
  draft_reserved_quantity numeric,
  remaining_quantity numeric,
  remaining_available_quantity numeric,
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

  if v_invoice.quote_id is null then
    raise exception 'Invoice is not linked to a quote'
      using errcode = '55000';
  end if;

  return query
  select
    c.source_quote_line_id,
    c.description,
    c.product_type,
    c.width,
    c.height,
    c.ordered_quantity,
    c.already_delivered_quantity,
    c.reserved_quantity,
    c.confirmed_delivered_quantity,
    c.draft_reserved_quantity,
    c.remaining_quantity,
    c.remaining_available_quantity,
    c.unit,
    c.sort_order
  from public.get_quote_delivery_candidates(v_invoice.quote_id) c;
end;
$$;

revoke all on function public.get_invoice_delivery_candidates(uuid) from public;
grant execute on function public.get_invoice_delivery_candidates(uuid) to authenticated;

create or replace function public.create_delivery_note_from_quote_base(
  p_quote_id uuid,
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
  v_quote public.quotes;
  v_invoice public.invoices;
  v_delivery_note public.delivery_notes;
  v_line jsonb;
  v_quote_line public.quote_lines;
  v_quantity numeric;
  v_reserved numeric;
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
    raise exception 'Quote must be accepted before creating a delivery note'
      using errcode = '55000';
  end if;

  if v_quote.archived_at is not null then
    raise exception 'Cannot create delivery notes for an archived quote'
      using errcode = '55000';
  end if;

  if p_invoice_id is not null then
    select *
      into v_invoice
    from public.invoices
    where id = p_invoice_id
      and company_id = v_company_id
      and quote_id = v_quote.id
    for update;

    if not found then
      raise exception 'Invoice not found for quote'
        using errcode = 'P0002';
    end if;

    if v_invoice.cancelled_at is not null then
      raise exception 'Cannot create delivery notes for a cancelled invoice'
        using errcode = '55000';
    end if;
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
    v_quote.company_id,
    v_quote.customer_id,
    p_invoice_id,
    v_quote.id,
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
      and quote_id = v_quote.id
    for update;

    if not found then
      raise exception 'Delivery source line not found'
        using errcode = 'P0002';
    end if;

    select coalesce(sum(dnl.quantity), 0)
      into v_reserved
    from public.delivery_note_lines dnl
    join public.delivery_notes dn on dn.id = dnl.delivery_note_id
    where dnl.source_quote_line_id = v_quote_line.id
      and dn.status <> 'cancelled';

    v_remaining := v_quote_line.quantity - v_reserved;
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
      v_reserved,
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
    jsonb_build_object('invoice_id', p_invoice_id, 'quote_id', v_quote.id)
  );

  return v_delivery_note.id;
end;
$$;

revoke execute on function public.create_delivery_note_from_quote_base(uuid, uuid, jsonb, text, text) from public;
revoke execute on function public.create_delivery_note_from_quote_base(uuid, uuid, jsonb, text, text) from authenticated;

create or replace function public.create_delivery_note_from_quote(
  p_quote_id uuid,
  p_lines jsonb,
  p_delivery_address text default null,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
begin
  return public.create_delivery_note_from_quote_base(
    p_quote_id,
    null,
    p_lines,
    p_delivery_address,
    p_notes
  );
end;
$$;

grant execute on function public.create_delivery_note_from_quote(uuid, jsonb, text, text) to authenticated;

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
    raise exception 'Cannot create delivery notes for a cancelled invoice'
      using errcode = '55000';
  end if;

  return public.create_delivery_note_from_quote_base(
    v_invoice.quote_id,
    v_invoice.id,
    p_lines,
    p_delivery_address,
    p_notes
  );
end;
$$;

grant execute on function public.create_delivery_note_from_invoice(uuid, jsonb, text, text) to authenticated;
