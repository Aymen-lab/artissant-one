-- Read-only Beta checks (scripts/supabase-beta.mjs verify). Expected on a fresh Beta: no users or workshops,
-- invitation mode, one settings row and the plans created by the migrations.
select
  (select count(*) from auth.users) as auth_users,
  (select count(*) from public.companies) as workshops,
  (select count(*) from public.customers) as customers,
  (select count(*) from public.quotes) as quotes,
  (select count(*) from public.invoices) as invoices,
  (select registration_mode from public.subscription_settings where id) as registration_mode,
  (select count(*) from public.subscription_plans) as plans,
  (select count(*) from public.beta_admissions) as admissions,
  (select count(*) from public.platform_admins) as platform_admins,
  (select count(*) from supabase_migrations.schema_migrations) as migrations,
  (select count(*) from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
     and not c.relrowsecurity) as tables_without_rls,
  current_setting('server_version') as postgres;
