-- T020 / T028: membership is Owner only; an invitee is attached to the company with the invited role;
-- the owner cannot be demoted or removed; self-promotion stays blocked.
select plan(14);

select tests.authenticate_as('admin@a.fixture.artissant.test');
select is(tests.attempt($$ select public.invite_member('new@a.fixture.artissant.test', 'sales') $$), 'forbidden', 'admin cannot invite');
select is(tests.attempt($$ select public.get_company_members() $$), 'forbidden', 'admin cannot list members');
select tests.clear_authentication();

select tests.authenticate_as('owner@a.fixture.artissant.test');
select is(jsonb_array_length(public.get_company_members()->'members'), 3, 'owner sees the three members');
select isnt(tests.attempt($$ select public.invite_member('owner@a.fixture.artissant.test', 'admin') $$), 'ok', 'an existing member cannot be invited again');
select is(tests.attempt($$ select public.invite_member('x@a.fixture.artissant.test', 'owner') $$), 'error:P0001', 'the owner role cannot be granted by invitation');
select lives_ok($$ select public.invite_member('New.Member@A.fixture.artissant.test', 'admin') $$, 'owner invites a new admin');
select is(jsonb_array_length(public.get_company_members()->'invitations'), 1, 'the invitation is open');
select is(tests.attempt($$ select public.set_member_role(tests.id('owner_a'), 'sales') $$), 'error:P0001', 'the owner cannot be demoted');
select is(tests.attempt($$ select public.remove_member(tests.id('owner_a')) $$), 'error:P0001', 'the owner cannot be removed');
select lives_ok($$ select public.set_member_role(tests.id('sales_a'), 'admin') $$, 'owner promotes sales to admin');
select tests.clear_authentication();

-- The invitee signs up: a fresh account with no company.
select tests.new_user('invitee_a', 'new.member@a.fixture.artissant.test', 'New Member');
select tests.authenticate_as('new.member@a.fixture.artissant.test');
select is(public.accept_member_invitation(), tests.id('company_a'), 'accepting attaches the invitee to company A');
select is(public.current_member_role()::text, 'admin', 'with the invited role');
select is(tests.attempt($$ insert into public.user_roles (user_id, company_id, role) values (auth.uid(), tests.id('company_b'), 'admin') $$),
          'error:42501', 'a member still cannot grant itself a role directly');
select tests.clear_authentication();

select tests.authenticate_as('sales@b.fixture.artissant.test');
select is(public.accept_member_invitation(), tests.id('company_b'), 'a user with a company keeps it (no invitation is consumed)');
select tests.clear_authentication();

select * from finish();
