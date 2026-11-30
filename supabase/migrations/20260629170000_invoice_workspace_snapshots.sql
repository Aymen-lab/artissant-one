-- Add immutable invoice-line snapshots and correction metadata for the invoice workspace.

alter table public.invoices
  add column if not exists document_type text not null default 'invoice',
  add column if not exists original_invoice_id uuid references public.invoices(id) on delete restrict,
  add column if not exists source_amendment_id uuid references public.quotes(id) on delete restrict;

alter table public.invoices
  drop constraint if exists invoices_document_type_check,
  add constraint invoices_document_type_check
    check (document_type in ('invoice', 'credit_note', 'supplementary_invoice'));

create table if not exists public.invoice_lines (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  source_quote_line_id uuid references public.quote_lines(id) on delete set null,
  designation text not null,
  product_type text,
  category text,
  dimensions text,
  quantity numeric(12,3) not null default 1,
  unit public.pricing_unit not null default 'piece',
  unit_price numeric(12,3) not null default 0,
  line_total numeric(13,3) not null default 0,
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists invoice_lines_company_idx on public.invoice_lines(company_id);
create index if not exists invoice_lines_invoice_idx on public.invoice_lines(invoice_id, position);
create index if not exists invoices_correction_links_idx
  on public.invoices(original_invoice_id, source_amendment_id)
  where original_invoice_id is not null or source_amendment_id is not null;

alter table public.invoice_lines enable row level security;

drop policy if exists "company read invoice lines" on public.invoice_lines;
create policy "company read invoice lines"
  on public.invoice_lines for select to authenticated
  using (company_id = public.current_company_id());

drop policy if exists "service manage invoice lines" on public.invoice_lines;
create policy "service manage invoice lines"
  on public.invoice_lines for all to service_role
  using (true)
  with check (true);

grant select on public.invoice_lines to authenticated;
grant all on public.invoice_lines to service_role;

insert into public.invoice_lines (
  company_id,
  invoice_id,
  source_quote_line_id,
  designation,
  product_type,
  category,
  dimensions,
  quantity,
  unit,
  unit_price,
  line_total,
  position
)
select
  i.company_id,
  i.id,
  ql.id,
  coalesce(nullif(trim(ql.description), ''), ql.product_type::text, 'Ligne facture'),
  ql.product_type::text,
  ql.category::text,
  case
    when ql.unit = 'm2' then concat(ql.width, ' x ', ql.height, ' m')
    when ql.unit = 'ml' then concat(ql.width, ' ml')
    else null
  end,
  ql.quantity,
  ql.unit,
  ql.unit_price,
  case
    when ql.unit = 'm2' then ql.width * ql.height * ql.quantity * ql.unit_price
    when ql.unit = 'ml' then ql.width * ql.quantity * ql.unit_price
    else ql.quantity * ql.unit_price
  end,
  ql.position
from public.invoices i
join public.quote_lines ql on ql.quote_id = i.quote_id
where not exists (
  select 1
  from public.invoice_lines il
  where il.invoice_id = i.id
);

create or replace function public.snapshot_invoice_lines_from_quote()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.quote_id is null then
    return new;
  end if;

  insert into public.invoice_lines (
    company_id,
    invoice_id,
    source_quote_line_id,
    designation,
    product_type,
    category,
    dimensions,
    quantity,
    unit,
    unit_price,
    line_total,
    position
  )
  select
    new.company_id,
    new.id,
    ql.id,
    coalesce(nullif(trim(ql.description), ''), ql.product_type::text, 'Ligne facture'),
    ql.product_type::text,
    ql.category::text,
    case
      when ql.unit = 'm2' then concat(ql.width, ' x ', ql.height, ' m')
      when ql.unit = 'ml' then concat(ql.width, ' ml')
      else null
    end,
    ql.quantity,
    ql.unit,
    ql.unit_price,
    case
      when ql.unit = 'm2' then ql.width * ql.height * ql.quantity * ql.unit_price
      when ql.unit = 'ml' then ql.width * ql.quantity * ql.unit_price
      else ql.quantity * ql.unit_price
    end,
    ql.position
  from public.quote_lines ql
  where ql.quote_id = new.quote_id
    and not exists (
      select 1
      from public.invoice_lines il
      where il.invoice_id = new.id
    );

  return new;
end;
$$;

drop trigger if exists trg_snapshot_invoice_lines_from_quote on public.invoices;
create trigger trg_snapshot_invoice_lines_from_quote
  after insert on public.invoices
  for each row execute function public.snapshot_invoice_lines_from_quote();
