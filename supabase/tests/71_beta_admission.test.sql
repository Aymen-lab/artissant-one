-- Controlled beta access: in 'invitation' mode only an admitted, confirmed address may create a workshop.
-- Invited members, existing workshops and retries are unaffected. The allowlist is administered only through
-- the platform RPCs (administrator + MFA, reason, audit).
select plan(22);

create function tests.authenticate_platform(p_email text, p_aal text) returns uuid language plpgsql as $$
declare v_id uuid;
begin
  select id into v_id from auth.users where email = p_email;
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_id, 'role', 'authenticated', 'email', p_email, 'aal', p_aal)::text, true);
  perform set_config('request.jwt.claim.sub', v_id::text, true);
  execute 'set local role authenticated';
  return v_id;
end $$;
grant execute on function tests.authenticate_platform(text, text) to authenticated;

select tests.new_user('operator', 'operator@platform.fixture.artissant.test', 'Opérateur');
insert into public.platform_admins (user_id, note) values (tests.id('operator'), 'fixture');
select tests.new_user('guest', 'guest@beta.fixture.artissant.test', 'Invité bêta');
select tests.new_user('stranger', 'stranger@beta.fixture.artissant.test', 'Inconnu');
select tests.new_user('unconfirmed', 'unconfirmed@beta.fixture.artissant.test', 'Non confirmé');
update auth.users set email_confirmed_at = null where id = tests.id('unconfirmed');

-- A fresh database starts closed; installations that already had workshops were opened by the migration.
select is((select column_default from information_schema.columns
           where table_schema = 'public' and table_name = 'subscription_settings' and column_name = 'registration_mode'),
          '''invitation''::text', 'a fresh database starts in invitation mode');
select ok((select relrowsecurity from pg_class where oid = 'public.beta_admissions'::regclass), 'beta_admissions has RLS');
select is((select count(*)::int from pg_policy where polrelid = 'public.beta_admissions'::regclass), 0,
          'beta_admissions has no policy');

-- Open mode: anyone confirmed may create a workshop (QA behaviour).
select tests.new_user('free', 'free@beta.fixture.artissant.test', 'Libre');
update public.subscription_settings set registration_mode = 'open';
select tests.authenticate_as('free@beta.fixture.artissant.test');
select is(tests.error_detail($$ select public.create_company_with_owner('Atelier libre (fixture)') $$), 'ok',
          'open mode: a new account creates a workshop');
select tests.clear_authentication();

-- Invitation mode.
update public.subscription_settings set registration_mode = 'invitation';
select tests.authenticate_as('stranger@beta.fixture.artissant.test');
select is(tests.error_detail($$ select public.create_company_with_owner('Atelier refusé (fixture)') $$), 'admission_required',
          'invitation mode: an address that is not admitted is refused');
select is(tests.attempt($$ select * from public.beta_admissions $$), 'error:42501', 'clients cannot read the allowlist');
select is(tests.attempt($$ insert into public.beta_admissions (email) values ('stranger@beta.fixture.artissant.test') $$),
          'error:42501', 'clients cannot admit themselves');
select is(tests.attempt($$ select public.platform_add_admission('stranger@beta.fixture.artissant.test', null, 'moi') $$),
          'forbidden', 'a non-administrator cannot use the admission RPCs');
select tests.clear_authentication();
select tests.authenticate_as('owner@a.fixture.artissant.test');
select is(public.create_company_with_owner('Autre atelier'), tests.id('company_a'), 'an existing workshop owner keeps their workshop');
select tests.clear_authentication();

select tests.authenticate_platform('operator@platform.fixture.artissant.test', 'aal1');
select is(tests.error_detail($$ select public.platform_add_admission('guest@beta.fixture.artissant.test', null, 'Pilote') $$),
          'mfa_required', 'admissions require an MFA session');
select tests.clear_authentication();
select tests.authenticate_platform('operator@platform.fixture.artissant.test', 'aal2');
select is(tests.error_detail($$ select public.platform_add_admission('guest@beta.fixture.artissant.test', null, '') $$),
          'reason_required', 'an admission requires a reason');
select is(tests.error_detail($$ select public.platform_add_admission('pas-une-adresse', null, 'Pilote') $$),
          'invalid_state', 'an invalid address is refused');
select public.platform_add_admission('  Guest@Beta.Fixture.Artissant.Test ', 'Démonstration', 'Pilote synthétique');
select public.platform_add_admission('unconfirmed@beta.fixture.artissant.test', null, 'Pilote synthétique');
select public.platform_add_admission('guest@beta.fixture.artissant.test', null, 'Doublon');
select ok(public.platform_list_admissions() -> 'admissions' @> '[{"email": "guest@beta.fixture.artissant.test"}]',
          'addresses are stored normalised');
select is(jsonb_array_length(public.platform_list_admissions() -> 'admissions'), 2, 'adding an address twice keeps one entry');
select tests.clear_authentication();
select is((select count(*)::int from public.platform_audit_events where action = 'admission.added'), 2,
          'each new admission is audited once');

select tests.authenticate_as('guest@beta.fixture.artissant.test');
select ok(public.create_company_with_owner('Atelier Test Synthétique (fixture)') is not null, 'an admitted address creates a workshop');
select is(public.create_company_with_owner('Atelier Test Synthétique (fixture)'), public.current_company_id(),
          'a retry returns the same workshop');
select tests.clear_authentication();
select is((select used_at is not null from public.beta_admissions where email = 'guest@beta.fixture.artissant.test'), true,
          'the admission is marked as used');

select tests.authenticate_as('unconfirmed@beta.fixture.artissant.test');
select is(tests.error_detail($$ select public.create_company_with_owner('Atelier non confirmé (fixture)') $$), 'admission_required',
          'an admitted but unconfirmed address is refused');
select tests.clear_authentication();

-- Removal blocks future workshops only; the mode itself is a platform setting with an audit trail.
select tests.authenticate_platform('operator@platform.fixture.artissant.test', 'aal2');
select public.platform_remove_admission('guest@beta.fixture.artissant.test', 'Fin du pilote');
select is(public.platform_update_settings('{"registration_mode": "open"}', 'Ouverture') ->> 'registration_mode', 'open',
          'the platform switches the registration mode');
select is(tests.error_detail($$ select public.platform_update_settings('{"registration_mode": "libre"}', 'Test') $$),
          'invalid_state', 'an unknown mode is refused');
select tests.clear_authentication();
select is((select count(*)::int from public.companies where name = 'Atelier Test Synthétique (fixture)'), 1,
          'removing an admission keeps the existing workshop');

select * from finish();
