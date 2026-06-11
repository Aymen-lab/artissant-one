create table public.document_number_counters (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  document_type text not null check (document_type in ('quote', 'invoice')),
  year integer not null,
  last_number integer not null default 0,
  offset_value integer not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, document_type, year)
);

create trigger trg_document_number_counters_updated before update on public.document_number_counters
  for each row execute function public.set_updated_at();

alter table public.document_number_counters enable row level security;

create policy "company read document counters" on public.document_number_counters
  for select to authenticated using (company_id = public.current_company_id());

grant select on public.document_number_counters to authenticated;
grant all on public.document_number_counters to service_role;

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
  if p_document_type not in ('quote', 'invoice') then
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
  else
    v_prefix := 'FAC';
    v_offset := case
      when v_year = 2026 then 3100
      else 3000 + ((v_year * 53) % 900)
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
