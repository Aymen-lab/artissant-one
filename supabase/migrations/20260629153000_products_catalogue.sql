-- Product catalogue for reusable quote inputs. Quote lines keep historical snapshots.

alter type public.pricing_unit add value if not exists 'forfait';

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null,
  product_type text not null,
  unit text not null,
  base_price numeric(13,3) not null default 0,
  is_active boolean not null default true,
  created_by uuid null references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint products_name_not_blank check (length(trim(name)) > 0),
  constraint products_type_not_blank check (length(trim(product_type)) > 0),
  constraint products_unit_check check (unit in ('m2', 'ml', 'piece', 'forfait')),
  constraint products_base_price_check check (base_price >= 0)
);

create index if not exists products_company_id_idx on public.products(company_id);
create index if not exists products_company_active_idx on public.products(company_id, is_active);
create index if not exists products_company_name_idx on public.products(company_id, name);
create index if not exists products_company_type_idx on public.products(company_id, product_type);

drop trigger if exists trg_products_updated_at on public.products;
create trigger trg_products_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

alter table public.products enable row level security;

grant select, insert, update on public.products to authenticated;
grant all on public.products to service_role;

drop policy if exists "company read products" on public.products;
create policy "company read products"
  on public.products
  for select
  to authenticated
  using (
    company_id = public.current_company_id()
    and (
      is_active
      or public.has_role(auth.uid(), company_id, 'owner'::public.app_role)
      or public.has_role(auth.uid(), company_id, 'admin'::public.app_role)
    )
  );

drop policy if exists "owner admin insert products" on public.products;
create policy "owner admin insert products"
  on public.products
  for insert
  to authenticated
  with check (
    company_id = public.current_company_id()
    and (
      public.has_role(auth.uid(), company_id, 'owner'::public.app_role)
      or public.has_role(auth.uid(), company_id, 'admin'::public.app_role)
    )
  );

drop policy if exists "owner admin update products" on public.products;
create policy "owner admin update products"
  on public.products
  for update
  to authenticated
  using (
    company_id = public.current_company_id()
    and (
      public.has_role(auth.uid(), company_id, 'owner'::public.app_role)
      or public.has_role(auth.uid(), company_id, 'admin'::public.app_role)
    )
  )
  with check (
    company_id = public.current_company_id()
    and (
      public.has_role(auth.uid(), company_id, 'owner'::public.app_role)
      or public.has_role(auth.uid(), company_id, 'admin'::public.app_role)
    )
  );

alter table public.quote_lines
  add column if not exists product_id uuid null references public.products(id) on delete set null;

create index if not exists quote_lines_product_id_idx on public.quote_lines(product_id);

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
    raise exception 'Invalid company context' using errcode = '42501';
  end if;

  if not exists (select 1 from public.customers where id = p_customer_id and company_id = v_company_id) then
    raise exception 'Customer not found for current company' using errcode = '42501';
  end if;

  if p_parent_quote_id is not null and not exists (
    select 1 from public.quotes
    where id = p_parent_quote_id
      and company_id = v_company_id
  ) then
    raise exception 'Parent quote not found for current company' using errcode = '42501';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) as line(value)
    where line.value ? 'product_id'
      and nullif(line.value->>'product_id', '') is not null
      and not exists (
        select 1 from public.products p
        where p.id = (line.value->>'product_id')::uuid
          and p.company_id = v_company_id
      )
  ) then
    raise exception 'Product not found for current company' using errcode = '42501';
  end if;

  select coalesce(sum(public.quote_line_total_from_jsonb(line.value)), 0)
    into v_subtotal
  from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) as line(value);

  v_base := v_subtotal - v_discount + v_transport + v_installation;
  v_tax_amount := v_base * (v_tax_rate / 100);
  v_total := v_base + v_tax_amount;

  insert into public.quotes (
    company_id, customer_id, quote_number, project_name, subtotal, discount,
    transport, installation, tax_rate, tax_amount, total, notes, conditions,
    created_by, quote_type, parent_quote_id
  )
  values (
    p_company_id, p_customer_id, public.next_document_number('quote'), p_project_name,
    v_subtotal, v_discount, v_transport, v_installation, v_tax_rate, v_tax_amount,
    v_total, p_notes, p_conditions, p_created_by, p_quote_type, p_parent_quote_id
  )
  returning * into v_quote;

  insert into public.quote_lines (
    quote_id, product_id, category, product_type, description, width, height,
    quantity, unit, unit_price, total, position
  )
  select
    v_quote.id,
    nullif(line.value->>'product_id', '')::uuid,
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
    raise exception 'No company is associated with the current user' using errcode = '42501';
  end if;

  select * into v_quote
  from public.quotes
  where id = p_quote_id and company_id = v_company_id
  for update;

  if not found then
    raise exception 'Quote not found' using errcode = 'P0002';
  end if;

  if exists (select 1 from public.invoices where quote_id = p_quote_id and cancelled_at is null) then
    raise exception 'Cannot update a quote that already has an invoice' using errcode = '55000';
  end if;

  if not exists (
    select 1 from public.customers
    where id = p_customer_id
      and company_id = v_company_id
  ) then
    raise exception 'Customer not found for current company' using errcode = '42501';
  end if;

  if v_quote.parent_quote_id is not null and not exists (
    select 1 from public.quotes
    where id = v_quote.parent_quote_id
      and company_id = v_company_id
  ) then
    raise exception 'Parent quote not found for current company' using errcode = '42501';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) as line(value)
    where line.value ? 'product_id'
      and nullif(line.value->>'product_id', '') is not null
      and not exists (
        select 1 from public.products p
        where p.id = (line.value->>'product_id')::uuid
          and p.company_id = v_company_id
      )
  ) then
    raise exception 'Product not found for current company' using errcode = '42501';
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

  delete from public.quote_lines where quote_id = p_quote_id;

  insert into public.quote_lines (
    quote_id, product_id, category, product_type, description, width, height,
    quantity, unit, unit_price, total, position
  )
  select
    p_quote_id,
    nullif(line.value->>'product_id', '')::uuid,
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
