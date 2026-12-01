-- Database hardening A: tenant authorization is derived from membership, never from profile state;
-- anon has no surface; authenticated reaches only the RPC allowlist; removed members lose access at once.
select plan(35);

-- Attacker: a fresh account with no company and no profile row.
select tests.new_user('attacker', 'attacker@x.fixture.artissant.test', 'Attacker');
delete from public.profiles where id = tests.id('attacker');
select tests.authenticate_as('attacker@x.fixture.artissant.test');
select is(tests.attempt($$ insert into public.profiles (id, company_id) values (auth.uid(), tests.id('company_a')) $$),
          'error:42501', 'a user cannot insert a profile pointing at another company');
select is(tests.attempt($$ update public.profiles set company_id = tests.id('company_a') where id = auth.uid() $$),
          'error:42501', 'a user cannot update its profile company');
select is(public.current_company_id(), null, 'no membership: no tenant');
select is((select count(*)::int from public.customers), 0, 'no membership: no tenant rows');
select is((select count(*)::int from public.companies), 0, 'no membership: no company row');
select is(tests.attempt($$ select public.get_company_members() $$), 'forbidden', 'no membership: member RPCs refuse');
select is(tests.attempt($$ select public.create_quote_with_lines(tests.id('company_a'), tests.id('customer_a'), 'x', null, null,
            0, 0, 0, 19, auth.uid(), 'initial', null, '[]'::jsonb) $$), 'forbidden',
          'a client-supplied company id grants nothing');
-- Onboarding is idempotent and grants ownership only of the new company.
select isnt(public.create_company_with_owner('Atelier X (fixture)'), tests.id('company_a'), 'onboarding creates a new company');
select is(public.create_company_with_owner('Atelier X bis (fixture)'), public.current_company_id(), 'a retry returns the same company');
select is((select count(*)::int from public.companies where name like 'Atelier X%'), 1, 'only one company was created');
select is(public.current_member_role()::text, 'owner', 'the creator owns it');
select tests.clear_authentication();
select is((select count(*)::int from public.user_roles where user_id = tests.id('attacker')), 1,
          'the creator holds exactly one membership');

-- Profile state can never point outside a membership, even for the database owner.
select throws_ok($$ update public.profiles set company_id = tests.id('company_b') where id = tests.id('sales_a') $$,
                 '23503', null, 'profiles.company_id must match a membership');

-- A member of company A cannot gain ownership of company A by onboarding again.
select tests.authenticate_as('sales@a.fixture.artissant.test');
select is(public.create_company_with_owner('Takeover'), tests.id('company_a'), 'a member keeps its company');
select is(public.current_member_role()::text, 'sales', 'and its role: onboarding grants nothing');
select is((select count(*)::int from public.user_roles), 1, 'a member sees only its own membership row');
select is(tests.attempt($$ select public.set_member_role(auth.uid(), 'admin') $$), 'forbidden', 'sales cannot promote itself');
select is(tests.attempt($$ select public.invite_member('friend@x.fixture.artissant.test', 'admin') $$), 'forbidden',
          'sales cannot invite');
select tests.clear_authentication();

-- Removal ends access immediately, with the same session.
select tests.authenticate_as('owner@a.fixture.artissant.test');
select lives_ok($$ select public.remove_member(tests.id('sales_a')) $$, 'the owner removes sales@a');
select tests.clear_authentication();
select is((select company_id from public.profiles where id = tests.id('sales_a')), null, 'the profile company is cleared');
select tests.authenticate_as('sales@a.fixture.artissant.test');
select is(public.current_company_id(), null, 'a removed member has no tenant');
select is((select count(*)::int from public.quotes), 0, 'a removed member reads nothing');
select is(tests.attempt($$ select public.archive_customer(tests.id('customer_a'), 'x') $$), 'forbidden',
          'a removed member cannot call business RPCs');
select is(public.accept_member_invitation(), null, 'a removed member cannot rejoin without an invitation');
select tests.clear_authentication();

-- Invitations are claimed only by a confirmed address.
select tests.authenticate_as('owner@b.fixture.artissant.test');
select lives_ok($$ select public.invite_member('unconfirmed@b.fixture.artissant.test', 'admin') $$, 'owner B invites');
select tests.clear_authentication();
select tests.new_user('unconfirmed_b', 'unconfirmed@b.fixture.artissant.test', 'Unconfirmed');
update auth.users set email_confirmed_at = null where id = tests.id('unconfirmed_b');
select tests.authenticate_as('unconfirmed@b.fixture.artissant.test');
select is(public.accept_member_invitation(), null, 'an unconfirmed address cannot claim the invitation');
select tests.clear_authentication();

-- The catalogue author is always the caller.
select tests.authenticate_as('owner@a.fixture.artissant.test');
insert into public.products (company_id, name, product_type, unit, base_price, created_by)
values (tests.id('company_a'), 'Produit (fixture)', 'fenetres', 'piece', 10, tests.id('owner_b'));
select is((select created_by from public.products where name = 'Produit (fixture)'), tests.id('owner_a'),
          'created_by cannot be spoofed');
select is(tests.attempt($$ insert into public.products (company_id, name, product_type, unit) values (tests.id('company_b'), 'x', 'x', 'piece') $$),
          'error:42501', 'a product cannot be written into another company');
select tests.clear_authentication();

-- The externally reachable surface.
select is((select count(*)::int from pg_proc p where p.pronamespace = 'public'::regnamespace
           and has_function_privilege('anon', p.oid, 'execute')), 0, 'anon can execute no public function');
select is((select count(*)::int from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v')
           and (has_table_privilege('anon', c.oid, 'select') or has_table_privilege('anon', c.oid, 'insert'))), 0,
          'anon can read or write no public table');
select is((select count(*)::int from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
           and (has_table_privilege('authenticated', c.oid, 'truncate') or has_table_privilege('authenticated', c.oid, 'trigger')
                or has_table_privilege('authenticated', c.oid, 'references'))), 0,
          'authenticated has no TRUNCATE, TRIGGER or REFERENCES');
select is((select count(*)::int from pg_proc p where p.pronamespace = 'public'::regnamespace
           and p.proname in ('has_role', 'is_company_member', 'user_can_manage_user', 'user_company_roles',
                             'assert_same_company', 'set_profile_company_id')), 0, 'obsolete authorization helpers are gone');
select is((select count(*)::int from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
           and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')), 0,
          'every public function has a fixed search_path');

-- Default privileges: new objects are private until granted.
create table public.tmp_privilege_probe (id int);
create function public.tmp_privilege_probe_fn() returns int language sql as 'select 1';
select ok(not has_table_privilege('authenticated', 'public.tmp_privilege_probe', 'select')
          and not has_table_privilege('anon', 'public.tmp_privilege_probe', 'select'), 'a new table is not exposed');
select ok(not has_function_privilege('authenticated', 'public.tmp_privilege_probe_fn()', 'execute')
          and not has_function_privilege('anon', 'public.tmp_privilege_probe_fn()', 'execute'), 'a new function is not exposed');

select * from finish();
