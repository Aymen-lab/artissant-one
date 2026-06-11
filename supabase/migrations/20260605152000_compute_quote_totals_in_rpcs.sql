drop function if exists public.create_quote_with_lines(
  uuid, uuid, text, text, text, numeric, numeric, numeric, numeric, numeric, numeric, numeric, uuid, text, uuid, jsonb
);

drop function if exists public.update_quote_with_lines(
  uuid, uuid, text, text, text, numeric, numeric, numeric, numeric, numeric, numeric, numeric, jsonb
);

create or replace function public.quote_line_total_from_jsonb(p_line jsonb)
returns numeric
language sql
immutable
as $$
  select (
    case coalesce(p_line->>'unit', 'piece')
      when 'm2' then
        coalesce((p_line->>'width')::numeric, 0) * coalesce((p_line->>'height')::numeric, 0)
      when 'ml' then
        coalesce((p_line->>'width')::numeric, 0)
      else
        1
    end
  ) * coalesce((p_line->>'quantity')::numeric, 0) * coalesce((p_line->>'unit_price')::numeric, 0)
$$;

create or replace function public.create_quote_with_lines(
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
  p_lines jsonb
)
returns public.quotes
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_quote public.quotes;
  v_discount numeric := coalesce(p_discount, 0);
  v_transport numeric := coalesce(p_transport, 0);
  v_installation numeric := coalesce(p_installation, 0);
  v_tax_rate numeric := coalesce(p_tax_rate, 0);
  v_subtotal numeric;
  v_base numeric;
  v_tax_amount numeric;
  v_total numeric;
begin
  v_company_id := public.current_company_id();
  if v_company_id is null or v_company_id <> p_company_id then
    raise exception 'Not allowed to create quote for this company'
      using errcode = '42501';
  end if;

  if p_quote_type not in ('initial', 'amendment', 'duplicate') then
    raise exception 'Invalid quote type: %', p_quote_type
      using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.customers
    where id = p_customer_id
      and company_id = v_company_id
  ) then
    raise exception 'Customer not found for current company'
      using errcode = '42501';
  end if;

  if p_parent_quote_id is not null and not exists (
    select 1 from public.quotes
    where id = p_parent_quote_id
      and company_id = v_company_id
  ) then
    raise exception 'Parent quote not found for current company'
      using errcode = '42501';
  end if;

  select coalesce(sum(public.quote_line_total_from_jsonb(line.value)), 0)
    into v_subtotal
  from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) as line(value);

  v_base := v_subtotal - v_discount + v_transport + v_installation;
  v_tax_amount := v_base * (v_tax_rate / 100);
  v_total := v_base + v_tax_amount;

  insert into public.quotes (
    company_id,
    customer_id,
    quote_number,
    project_name,
    subtotal,
    discount,
    transport,
    installation,
    tax_rate,
    tax_amount,
    total,
    notes,
    conditions,
    created_by,
    quote_type,
    parent_quote_id
  )
  values (
    p_company_id,
    p_customer_id,
    public.next_document_number('quote'),
    p_project_name,
    v_subtotal,
    v_discount,
    v_transport,
    v_installation,
    v_tax_rate,
    v_tax_amount,
    v_total,
    p_notes,
    p_conditions,
    p_created_by,
    p_quote_type,
    p_parent_quote_id
  )
  returning * into v_quote;

  insert into public.quote_lines (
    quote_id,
    category,
    product_type,
    description,
    width,
    height,
    quantity,
    unit,
    unit_price,
    total,
    position
  )
  select
    v_quote.id,
    line.value->>'category',
    coalesce(line.value->>'product_type', 'autre')::public.product_type,
    line.value->>'description',
    coalesce((line.value->>'width')::numeric, 0),
    coalesce((line.value->>'height')::numeric, 0),
    coalesce((line.value->>'quantity')::numeric, 1),
    coalesce(line.value->>'unit', 'piece')::public.pricing_unit,
    coalesce((line.value->>'unit_price')::numeric, 0),
    public.quote_line_total_from_jsonb(line.value),
    (line.ordinality - 1)::integer
  from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) with ordinality as line(value, ordinality);

  return v_quote;
end;
$$;

create or replace function public.update_quote_with_lines(
  p_quote_id uuid,
  p_customer_id uuid,
  p_project_name text,
  p_notes text,
  p_conditions text,
  p_discount numeric,
  p_transport numeric,
  p_installation numeric,
  p_tax_rate numeric,
  p_lines jsonb
)
returns public.quotes
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid;
  v_quote public.quotes;
  v_discount numeric := coalesce(p_discount, 0);
  v_transport numeric := coalesce(p_transport, 0);
  v_installation numeric := coalesce(p_installation, 0);
  v_tax_rate numeric := coalesce(p_tax_rate, 0);
  v_subtotal numeric;
  v_base numeric;
  v_tax_amount numeric;
  v_total numeric;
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

  if exists (
    select 1 from public.invoices
    where quote_id = p_quote_id
  ) then
    raise exception 'Cannot update a quote that already has an invoice'
      using errcode = '55000';
  end if;

  if not exists (
    select 1 from public.customers
    where id = p_customer_id
      and company_id = v_company_id
  ) then
    raise exception 'Customer not found for current company'
      using errcode = '42501';
  end if;

  if v_quote.parent_quote_id is not null and not exists (
    select 1 from public.quotes
    where id = v_quote.parent_quote_id
      and company_id = v_company_id
  ) then
    raise exception 'Parent quote not found for current company'
      using errcode = '42501';
  end if;

  select coalesce(sum(public.quote_line_total_from_jsonb(line.value)), 0)
    into v_subtotal
  from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) as line(value);

  v_base := v_subtotal - v_discount + v_transport + v_installation;
  v_tax_amount := v_base * (v_tax_rate / 100);
  v_total := v_base + v_tax_amount;

  update public.quotes
  set customer_id = p_customer_id,
      project_name = p_project_name,
      subtotal = v_subtotal,
      discount = v_discount,
      transport = v_transport,
      installation = v_installation,
      tax_rate = v_tax_rate,
      tax_amount = v_tax_amount,
      total = v_total,
      notes = p_notes,
      conditions = p_conditions
  where id = p_quote_id
  returning * into v_quote;

  delete from public.quote_lines
  where quote_id = p_quote_id;

  insert into public.quote_lines (
    quote_id,
    category,
    product_type,
    description,
    width,
    height,
    quantity,
    unit,
    unit_price,
    total,
    position
  )
  select
    p_quote_id,
    line.value->>'category',
    coalesce(line.value->>'product_type', 'autre')::public.product_type,
    line.value->>'description',
    coalesce((line.value->>'width')::numeric, 0),
    coalesce((line.value->>'height')::numeric, 0),
    coalesce((line.value->>'quantity')::numeric, 1),
    coalesce(line.value->>'unit', 'piece')::public.pricing_unit,
    coalesce((line.value->>'unit_price')::numeric, 0),
    public.quote_line_total_from_jsonb(line.value),
    (line.ordinality - 1)::integer
  from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) with ordinality as line(value, ordinality);

  return v_quote;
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

grant execute on function public.create_quote_with_lines(
  uuid, uuid, text, text, text, numeric, numeric, numeric, numeric, uuid, text, uuid, jsonb
) to authenticated;

grant execute on function public.update_quote_with_lines(
  uuid, uuid, text, text, text, numeric, numeric, numeric, numeric, jsonb
) to authenticated;

grant execute on function public.create_invoice_from_quote(uuid, date) to authenticated;
