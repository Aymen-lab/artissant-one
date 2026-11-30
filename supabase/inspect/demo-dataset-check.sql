-- Read-only check that the demo dataset matches supabase/seed.sql.
select 'role' as kind, c.name as company, u.email as item, r.role::text as state, null::numeric as amount
  from public.user_roles r
  join public.companies c on c.id = r.company_id
  join auth.users u on u.id = r.user_id
  join public.profiles p on p.id = r.user_id and p.company_id = r.company_id
union all
select 'quote', c.name, q.quote_number || ' ' || coalesce(q.project_name, ''), q.status::text || ' / ' || q.work_status, q.total
  from public.quotes q join public.companies c on c.id = q.company_id
union all
select 'invoice', c.name, i.invoice_number, i.status::text || ' paid=' || i.paid || ' bal=' || i.balance, i.total
  from public.invoices i join public.companies c on c.id = i.company_id
union all
select 'seed_file', null, path, hash, null
  from supabase_migrations.seed_files
order by 1, 2, 3;
