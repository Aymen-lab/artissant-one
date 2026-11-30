-- Read-only snapshot of what the test project contains (used before and after seeding).
select
  (select count(*) from auth.users) as users,
  (select count(*) from auth.users where email like '%@demo.artissant.test') as demo_users,
  (select count(*) from public.companies) as companies,
  (select count(*) from public.user_roles) as roles,
  (select count(*) from public.customers) as customers,
  (select count(*) from public.products) as products,
  (select count(*) from public.quotes) as quotes,
  (select count(*) from public.invoices) as invoices,
  (select count(*) from public.payments) as payments,
  (select count(*) from public.follow_ups) as follow_ups,
  (select count(*) from public.delivery_notes) as delivery_notes,
  (select count(*) from pg_extension where extname = 'pgcrypto') as pgcrypto,
  (select count(*) from pg_extension where extname = 'pgtap') as pgtap;
