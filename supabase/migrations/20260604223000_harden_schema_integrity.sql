-- Harden schema integrity without changing application-facing behavior.
-- Existing legacy rows are not rewritten except nullable orphan follow_up references.

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Nullable orphan references can be safely cleared before adding FKs.
update public.follow_ups fu
set invoice_id = null
where invoice_id is not null
  and not exists (select 1 from public.invoices i where i.id = fu.invoice_id);

update public.follow_ups fu
set quote_id = null
where quote_id is not null
  and not exists (select 1 from public.quotes q where q.id = fu.quote_id);

update public.follow_ups fu
set created_by = null
where created_by is not null
  and not exists (select 1 from auth.users u where u.id = fu.created_by);

do $$
begin
  if exists (
    select 1
    from public.follow_ups fu
    where not exists (select 1 from public.companies c where c.id = fu.company_id)
  ) then
    raise warning 'Existing orphan follow_ups.company_id rows found; FK will be added NOT VALID and must be cleaned before validation.';
  end if;

  if exists (
    select 1
    from public.follow_ups fu
    where not exists (select 1 from public.customers c where c.id = fu.customer_id)
  ) then
    raise warning 'Existing orphan follow_ups.customer_id rows found; FK will be added NOT VALID and must be cleaned before validation.';
  end if;
end;
$$;

-- Unique constraints.
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.quotes'::regclass
      and contype = 'u'
      and conkey = (
        select array_agg(attnum order by attnum)
        from pg_attribute
        where attrelid = 'public.quotes'::regclass
          and attname in ('company_id', 'quote_number')
      )
  ) then
    alter table public.quotes
      add constraint quotes_company_id_quote_number_unique unique (company_id, quote_number);
  end if;
end;
$$;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.invoices'::regclass
      and contype = 'u'
      and conkey = (
        select array_agg(attnum order by attnum)
        from pg_attribute
        where attrelid = 'public.invoices'::regclass
          and attname in ('company_id', 'invoice_number')
      )
  ) then
    alter table public.invoices
      add constraint invoices_company_id_invoice_number_unique unique (company_id, invoice_number);
  end if;
end;
$$;

do $$
begin
  if exists (
    select 1
    from public.user_roles
    group by user_id, company_id
    having count(*) > 1
  ) then
    raise warning 'Duplicate user_roles(user_id, company_id) rows found; unique constraint was not added.';
  elsif not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.user_roles'::regclass
      and contype = 'u'
      and conkey = (
        select array_agg(attnum order by attnum)
        from pg_attribute
        where attrelid = 'public.user_roles'::regclass
          and attname in ('user_id', 'company_id')
      )
  ) then
    alter table public.user_roles
      add constraint user_roles_user_id_company_id_unique unique (user_id, company_id);
  end if;
end;
$$;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.document_number_counters'::regclass
      and contype = 'u'
      and conkey = (
        select array_agg(attnum order by attnum)
        from pg_attribute
        where attrelid = 'public.document_number_counters'::regclass
          and attname in ('company_id', 'document_type', 'year')
      )
  ) then
    alter table public.document_number_counters
      add constraint document_number_counters_company_type_year_unique
      unique (company_id, document_type, year);
  end if;
end;
$$;

-- Check constraints. NOT VALID preserves legacy rows while enforcing future writes.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.quotes'::regclass
      and conname = 'quotes_non_negative_amounts_check'
  ) then
    alter table public.quotes
      add constraint quotes_non_negative_amounts_check check (
        subtotal >= 0
        and discount >= 0
        and transport >= 0
        and installation >= 0
        and tax_rate >= 0
        and tax_amount >= 0
        and total >= 0
      ) not valid;
  end if;
end;
$$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.quote_lines'::regclass
      and conname = 'quote_lines_valid_numbers_check'
  ) then
    alter table public.quote_lines
      add constraint quote_lines_valid_numbers_check check (
        quantity > 0
        and coalesce(width, 0) >= 0
        and coalesce(height, 0) >= 0
        and unit_price >= 0
        and total >= 0
        and position >= 0
      ) not valid;
  end if;
end;
$$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.invoices'::regclass
      and conname = 'invoices_valid_amounts_check'
  ) then
    alter table public.invoices
      add constraint invoices_valid_amounts_check check (
        total >= 0
        and paid >= 0
        and balance >= 0
        and paid <= total
      ) not valid;
  end if;
end;
$$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.payments'::regclass
      and conname = 'payments_positive_amount_check'
  ) then
    alter table public.payments
      add constraint payments_positive_amount_check check (amount > 0) not valid;
  end if;
end;
$$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.document_number_counters'::regclass
      and conname = 'document_number_counters_valid_numbers_check'
  ) then
    alter table public.document_number_counters
      add constraint document_number_counters_valid_numbers_check check (
        last_number >= 0
        and offset_value between 1000 and 9000
      ) not valid;
  end if;
end;
$$;

-- Follow-up foreign keys. NOT VALID avoids breaking on legacy company/customer orphans.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.follow_ups'::regclass
      and conname = 'follow_ups_company_id_fkey'
  ) then
    alter table public.follow_ups
      add constraint follow_ups_company_id_fkey
      foreign key (company_id) references public.companies(id) on delete cascade
      not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.follow_ups'::regclass
      and conname = 'follow_ups_customer_id_fkey'
  ) then
    alter table public.follow_ups
      add constraint follow_ups_customer_id_fkey
      foreign key (customer_id) references public.customers(id) on delete cascade
      not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.follow_ups'::regclass
      and conname = 'follow_ups_invoice_id_fkey'
  ) then
    alter table public.follow_ups
      add constraint follow_ups_invoice_id_fkey
      foreign key (invoice_id) references public.invoices(id) on delete set null
      not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.follow_ups'::regclass
      and conname = 'follow_ups_quote_id_fkey'
  ) then
    alter table public.follow_ups
      add constraint follow_ups_quote_id_fkey
      foreign key (quote_id) references public.quotes(id) on delete set null
      not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.follow_ups'::regclass
      and conname = 'follow_ups_created_by_fkey'
  ) then
    alter table public.follow_ups
      add constraint follow_ups_created_by_fkey
      foreign key (created_by) references auth.users(id) on delete set null
      not valid;
  end if;
end;
$$;

-- updated_at triggers.
do $$
begin
  if not exists (
    select 1 from pg_trigger
    where tgname = 'trg_customers_updated'
      and tgrelid = 'public.customers'::regclass
  ) then
    create trigger trg_customers_updated
      before update on public.customers
      for each row execute function public.set_updated_at();
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgname = 'trg_quotes_updated'
      and tgrelid = 'public.quotes'::regclass
  ) then
    create trigger trg_quotes_updated
      before update on public.quotes
      for each row execute function public.set_updated_at();
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgname = 'trg_invoices_updated'
      and tgrelid = 'public.invoices'::regclass
  ) then
    create trigger trg_invoices_updated
      before update on public.invoices
      for each row execute function public.set_updated_at();
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgname = 'trg_follow_ups_updated'
      and tgrelid = 'public.follow_ups'::regclass
  ) then
    create trigger trg_follow_ups_updated
      before update on public.follow_ups
      for each row execute function public.set_updated_at();
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgname = 'trg_document_number_counters_updated'
      and tgrelid = 'public.document_number_counters'::regclass
  ) then
    create trigger trg_document_number_counters_updated
      before update on public.document_number_counters
      for each row execute function public.set_updated_at();
  end if;
end;
$$;

-- Useful indexes.
create index if not exists idx_customers_company_status_created_at
  on public.customers(company_id, status, created_at desc);

create index if not exists idx_customers_company_risk_updated_at
  on public.customers(company_id, risk_level, updated_at desc);

create index if not exists idx_quotes_company_customer_created_at
  on public.quotes(company_id, customer_id, created_at desc);

create index if not exists idx_quotes_company_status_created_at
  on public.quotes(company_id, status, created_at desc);

create index if not exists idx_quotes_parent_quote_id_quote_type
  on public.quotes(parent_quote_id, quote_type)
  where parent_quote_id is not null;

create index if not exists idx_quote_lines_quote_id_position
  on public.quote_lines(quote_id, position);

create index if not exists idx_invoices_company_customer_created_at
  on public.invoices(company_id, customer_id, created_at desc);

create index if not exists idx_invoices_company_status_due_date
  on public.invoices(company_id, status, due_date);

create index if not exists idx_invoices_quote_id
  on public.invoices(quote_id)
  where quote_id is not null;

create index if not exists idx_payments_invoice_id_paid_at
  on public.payments(invoice_id, paid_at desc);

create index if not exists idx_follow_ups_company_status_next_action_date
  on public.follow_ups(company_id, status, next_action_date);

create index if not exists idx_follow_ups_next_action_date_status_priority
  on public.follow_ups(next_action_date, status, priority);

create index if not exists idx_follow_ups_invoice_id
  on public.follow_ups(invoice_id)
  where invoice_id is not null;

create index if not exists idx_follow_ups_quote_id
  on public.follow_ups(quote_id)
  where quote_id is not null;

create index if not exists idx_document_number_counters_company_type_year
  on public.document_number_counters(company_id, document_type, year);
