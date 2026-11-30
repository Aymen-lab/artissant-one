-- T005 smoke test: the fixtures load and current_company_id() resolves per user.
select plan(12);

select is((select count(*)::int from tests.fixture_ids where key like '%\_a' escape '\' and key in ('owner_a','admin_a','sales_a')), 3, 'company A has owner, admin and sales users');
select is((select count(*)::int from public.user_roles where company_id = tests.id('company_a')), 3, 'company A has three memberships');
select is((select count(*)::int from public.user_roles where company_id = tests.id('company_b')), 3, 'company B has three memberships');
select is((select role::text from public.user_roles where user_id = tests.id('sales_a')), 'sales', 'sales@a holds the sales role');

select set_eq(
  $$ select status::text from public.quotes where company_id = tests.id('company_a') $$,
  array['draft', 'sent', 'accepted', 'rejected'],
  'company A has a quote in every current commercial state (follow_up retired, F-05)'
);
select ok((select total > 0 from public.quotes where id = tests.id('quote_a_draft')), 'fixture quote totals are computed by the RPC');

select tests.authenticate_as('owner@a.fixture.artissant.test');
select is(public.current_company_id(), tests.id('company_a'), 'owner@a resolves to company A');
select tests.clear_authentication();
select tests.authenticate_as('sales@a.fixture.artissant.test');
select is(public.current_company_id(), tests.id('company_a'), 'sales@a resolves to company A');
select is((select count(*)::int from public.quotes where company_id = tests.id('company_b')), 0, 'sales@a sees no company B quote under RLS');
select tests.clear_authentication();
select tests.authenticate_as('admin@b.fixture.artissant.test');
select is(public.current_company_id(), tests.id('company_b'), 'admin@b resolves to company B');
select is((select count(*)::int from public.customers where company_id = tests.id('company_a')), 0, 'admin@b sees no company A customer under RLS');
select tests.clear_authentication();
select is(current_user::text, 'postgres', 'clear_authentication returns to the session role');

select * from finish();
