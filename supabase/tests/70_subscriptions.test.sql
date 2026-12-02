-- Subscriptions (decision D15): lifecycle and boundaries, onboarding, read-only enforcement, workshop requests,
-- platform authorisation (membership + MFA), payment confirmation and corrections, promotions, metrics.
-- Fixture companies are created after the subscription migrations, so they start with the configured trial.
select plan(74);

-- MRR already contracted on the QA project before this file's payments (the assertion below is relative).
create table tests.mrr_baseline as select (select coalesce(round(sum(case when sp.billing_interval = 'year' then sp.amount / 12 else sp.amount end), 3), 0)
   from public.subscription_payments sp join public.company_subscriptions s on s.company_id = sp.company_id
   where sp.status = 'confirmed' and sp.period_start <= now() and sp.period_end > now()
     and public.subscription_status_at(s, now()) = 'active' and s.cancelled_at is null) as v;
grant select on tests.mrr_baseline to authenticated;

-- Platform session helper: JWT claims with an explicit assurance level.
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

-- Test-only readers of the private platform tables (the test asserts while impersonating API users).
create function tests.sub(p_company uuid) returns public.company_subscriptions language sql security definer as $$
  select * from public.company_subscriptions where company_id = p_company
$$;
create function tests.company(p_name text) returns uuid language sql security definer as $$
  select id from public.companies where name = p_name
$$;
create function tests.scalar(p_sql text) returns text language plpgsql security definer as $$
declare v text;
begin
  execute p_sql into v;
  return v;
end $$;
create function tests.status(p_company uuid) returns text language sql security definer as $$
  select public.subscription_status_at(s, now()) from public.company_subscriptions s where s.company_id = p_company
$$;
grant execute on function tests.sub(uuid), tests.company(text), tests.scalar(text), tests.status(uuid) to authenticated;

select tests.new_user('operator', 'operator@platform.fixture.artissant.test', 'Opérateur');
insert into public.platform_admins (user_id, note) values (tests.id('operator'), 'fixture');

-- ---------------------------------------------------------------------------------------------------------
-- Initial terms.
select is(public.subscription_status_at(tests.sub(tests.id('company_a')), now()), 'trialing', 'a new workshop starts in trial');
select is((tests.sub(tests.id('company_a'))).trial_ends_at - (tests.sub(tests.id('company_a'))).trial_started_at,
          interval '60 days', 'the trial lasts the configured 60 days');
select is(array[(tests.sub(tests.id('company_a'))).agreed_monthly_price, (tests.sub(tests.id('company_a'))).agreed_annual_price],
          array[49.000, 490.000]::numeric[], 'the agreed prices are the default plan''s');

-- Exact boundaries (pure function of the stored terms and a time).
select is(public.subscription_status_at(tests.sub(tests.id('company_a')), (tests.sub(tests.id('company_a'))).trial_ends_at - interval '1 microsecond'),
          'trialing', 'one microsecond before the trial end: trialing');
select is(public.subscription_status_at(tests.sub(tests.id('company_a')), (tests.sub(tests.id('company_a'))).trial_ends_at),
          'expired', 'at the trial end: expired (no trial grace by default)');
update public.company_subscriptions set trial_grace_days = 2 where company_id = tests.id('company_b');
select is(public.subscription_status_at(tests.sub(tests.id('company_b')), (tests.sub(tests.id('company_b'))).trial_ends_at + interval '47 hours'),
          'trialing', 'trial grace days extend the trial');
select is(public.subscription_status_at(tests.sub(tests.id('company_b')), (tests.sub(tests.id('company_b'))).trial_ends_at + interval '2 days'),
          'expired', 'and end exactly after the grace');
update public.company_subscriptions set trial_grace_days = 0, trial_started_at = now() - interval '90 days',
  trial_ends_at = now() - interval '30 days', current_period_start = now() - interval '1 month',
  paid_through = now() + interval '1 day' where company_id = tests.id('company_b');
select is(public.subscription_status_at(tests.sub(tests.id('company_b')), now() + interval '1 day' - interval '1 microsecond'),
          'active', 'paid period running: active');
select is(public.subscription_status_at(tests.sub(tests.id('company_b')), now() + interval '1 day'),
          'past_due', 'paid period ended: past due during the 7 grace days');
select is(public.subscription_status_at(tests.sub(tests.id('company_b')), now() + interval '8 days'),
          'expired', 'after the paid grace: expired');
update public.company_subscriptions set cancelled_at = now() where company_id = tests.id('company_b');
select is(public.subscription_status_at(tests.sub(tests.id('company_b')), now()), 'active', 'cancelled: the paid period continues');
select is(public.subscription_status_at(tests.sub(tests.id('company_b')), now() + interval '1 day'), 'cancelled',
          'cancelled: no grace once the period ends');
update public.company_subscriptions set cancelled_at = null, paid_through = null, current_period_start = null,
  complimentary = true, complimentary_until = now() + interval '3 days', complimentary_reason = 'test'
  where company_id = tests.id('company_b');
select is(public.subscription_status_at(tests.sub(tests.id('company_b')), now() + interval '3 days' - interval '1 microsecond'), 'complimentary',
          'complimentary access applies until its end');
select is(public.subscription_status_at(tests.sub(tests.id('company_b')), now() + interval '3 days'), 'expired',
          'then the normal terms apply again');
update public.company_subscriptions set suspended_at = now(), suspended_reason = 'test' where company_id = tests.id('company_b');
select is(public.subscription_status_at(tests.sub(tests.id('company_b')), now()), 'suspended', 'suspension overrides every status');
update public.company_subscriptions set suspended_at = null, suspended_reason = null, complimentary = false,
  complimentary_until = null, complimentary_reason = null, trial_started_at = now(), trial_ends_at = now() + interval '60 days'
  where company_id = tests.id('company_b');

-- ---------------------------------------------------------------------------------------------------------
-- Onboarding: idempotent, invitations and setting changes never touch an existing trial.
select tests.new_user('founder', 'founder@sub.fixture.artissant.test', 'Fondateur');
select tests.authenticate_as('founder@sub.fixture.artissant.test');
select public.create_company_with_owner('Atelier Essai (fixture)');
select tests.clear_authentication();
insert into tests.fixture_ids select 'company_f', company_id from public.user_roles where user_id = tests.id('founder');
select tests.authenticate_as('founder@sub.fixture.artissant.test');
select is(public.create_company_with_owner('Atelier Essai (fixture)'), tests.id('company_f'), 'a repeated onboarding returns the same workshop');
select tests.clear_authentication();
select is((select count(*)::int from public.company_subscriptions where company_id = tests.id('company_f')), 1,
          'exactly one subscription per workshop');
create temp table trial_f as select trial_ends_at from public.company_subscriptions where company_id = tests.id('company_f');
select tests.new_user('member_f', 'member@sub.fixture.artissant.test', 'Membre');
select tests.add_member(tests.id('founder'), tests.id('member_f'), tests.id('company_f'), 'sales');
update public.subscription_settings set trial_days = 30;
select is((tests.sub(tests.id('company_f'))).trial_ends_at, (select trial_ends_at from trial_f),
          'adding a member or changing the trial duration keeps the existing trial end');
insert into public.companies (name, owner_id) values ('Atelier 30 jours (fixture)', tests.id('member_f'));
select is((select trial_ends_at - trial_started_at from public.company_subscriptions s join public.companies c on c.id = s.company_id
           where c.name = 'Atelier 30 jours (fixture)'), interval '30 days', 'a new workshop gets the new duration');
insert into public.companies (name, owner_id) values ('Deuxième atelier (fixture)', tests.id('founder'));
select is((select public.subscription_status_at(s, now()) from public.company_subscriptions s join public.companies c on c.id = s.company_id
           where c.name = 'Deuxième atelier (fixture)'), 'expired', 'a user gets one trial only: the second workshop starts payment-required');
update public.subscription_settings set trial_days = 60, trial_enabled = false;
insert into public.companies (name) values ('Sans essai (fixture)');
select is((select public.subscription_status_at(s, now()) from public.company_subscriptions s join public.companies c on c.id = s.company_id
           where c.name = 'Sans essai (fixture)'), 'expired', 'trials disabled: a new workshop starts payment-required');
update public.subscription_settings set trial_enabled = true;

-- ---------------------------------------------------------------------------------------------------------
-- Read-only after expiry, enforced in the database for every path.
update public.company_subscriptions set trial_ends_at = now() - interval '1 second', trial_started_at = now() - interval '61 days'
  where company_id = tests.id('company_a');
select tests.authenticate_as('owner@a.fixture.artissant.test');
select is(tests.error_detail($$ select public.create_customer(jsonb_build_object('name', 'Nouveau client', 'customer_type', 'particulier'), true) $$),
          'subscription_inactive', 'expired: creating a customer is refused');
select is(tests.error_detail($$ select public.create_quote_with_lines(public.current_company_id(), tests.id('customer_a'), 'x', null, null,
            0, 0, 0, 19, auth.uid(), 'initial', null, '[]'::jsonb) $$), 'subscription_inactive', 'expired: creating a quote is refused');
select is(tests.error_detail($$ select public.create_follow_up(public.current_company_id(), tests.id('customer_a'), 'new', 'medium',
            'whatsapp', null, null, null, null, null, null, null, null) $$), 'subscription_inactive', 'expired: recording a follow-up is refused');
select is(tests.error_detail($$ insert into public.products (company_id, name, product_type, unit) values (public.current_company_id(), 'P', 'fenetres', 'm2') $$),
          'subscription_inactive', 'expired: a direct catalogue write is refused');
select is(tests.attempt($$ insert into storage.objects (bucket_id, name) values ('acceptance-evidence', public.current_company_id() || '/x.pdf') $$),
          'error:42501', 'expired: uploading acceptance evidence is refused');
select ok((select count(*) from public.quotes) > 0, 'expired: existing quotes stay readable');
select is(tests.attempt($$ select public.get_company_members() $$), 'ok', 'expired: members stay manageable');
select is(tests.attempt($$ select public.update_company_profile(jsonb_build_object('name', 'Atelier A (fixture)')) $$), 'ok',
          'expired: the company profile stays editable');
select is(public.get_my_subscription() ->> 'access', 'read_only', 'the workshop sees its read-only access');
select is(tests.attempt($$ update public.company_subscriptions set trial_ends_at = now() + interval '1 year' $$), 'error:42501',
          'a member cannot change the subscription directly');
select is(tests.attempt($$ select * from public.subscription_payments $$), 'error:42501', 'nor read platform tables');
select is(tests.attempt($$ select public.apply_subscription_payment(gen_random_uuid(), auth.uid(), null) $$), 'error:42501',
          'nor call the internal confirmation');
select is(tests.attempt($$ insert into public.platform_admins (user_id) values (auth.uid()) $$), 'error:42501',
          'a workshop owner cannot make itself a platform administrator');
select is(tests.attempt($$ select public.platform_dashboard() $$), 'forbidden', 'nor call platform functions');

-- Renewal stays possible while read-only.
select is(tests.attempt($$ select public.request_subscription_payment('month', 'bank_transfer', 'VIR-1', current_date,
            '00000000-0000-0000-0000-0000000000a1') $$), 'ok', 'expired: the owner declares a payment');
select is(public.request_subscription_payment('month', 'bank_transfer', 'VIR-1', current_date, '00000000-0000-0000-0000-0000000000a1') ->> 'status',
          'pending', 'a retried declaration returns the same pending payment');
select is(tests.error_detail($$ select public.request_subscription_payment('year', 'cash') $$), 'payment_request_pending',
          'only one pending declaration at a time');
select is((select (public.get_my_subscription() -> 'pending_payment' ->> 'amount')::numeric), 49.000,
          'the declared amount is the agreed monthly price, computed by the server');
select tests.clear_authentication();
insert into tests.fixture_ids select 'sub_payment_a', id from public.subscription_payments where company_id = tests.id('company_a') and status = 'pending';
select tests.authenticate_as('sales@a.fixture.artissant.test');
select is(tests.attempt($$ select public.request_subscription_payment('month', 'cash') $$), 'forbidden',
          'a sales member cannot declare a payment');
select tests.clear_authentication();
select tests.authenticate_as('owner@b.fixture.artissant.test');
select is(tests.attempt($$ select public.cancel_subscription_payment_request(tests.id('sub_payment_a')) $$), 'not_found', 'another workshop''s payment is not visible');
select is(public.get_my_subscription() ->> 'status', 'trialing', 'each workshop reads its own subscription only');
select tests.clear_authentication();

-- ---------------------------------------------------------------------------------------------------------
-- Platform authorisation: membership AND MFA.
select tests.authenticate_platform('operator@platform.fixture.artissant.test', 'aal1');
select is(tests.error_detail($$ select public.platform_dashboard() $$), 'mfa_required', 'a platform admin without MFA is refused');
select tests.clear_authentication();
select tests.authenticate_platform('owner@a.fixture.artissant.test', 'aal2');
select is(tests.attempt($$ select public.platform_dashboard() $$), 'forbidden', 'MFA alone does not make a platform admin');
select tests.clear_authentication();
select tests.authenticate_platform('operator@platform.fixture.artissant.test', 'aal2');
select is((public.platform_whoami() ->> 'is_admin')::boolean, true, 'the operator is recognised');
select is(tests.error_detail($$ select public.platform_extend_trial(tests.id('company_b'), now() + interval '90 days', '') $$),
          'reason_required', 'sensitive actions need a reason');
select ok(not exists (select 1 from public.platform_list_workshops() w, jsonb_object_keys(to_jsonb(w)) k
                      where k in ('total', 'quote_number', 'invoice_number', 'customer_id', 'notes')),
          'the workshop list carries no business data');

-- Confirmation after expiry starts a new period now; a repeated confirmation changes nothing.
select public.platform_confirm_payment(tests.id('sub_payment_a'), 'Virement reçu');
select is((tests.sub(tests.id('company_a'))).paid_through, now() + interval '1 month', 'after expiry the paid period starts at confirmation');
select public.platform_confirm_payment(tests.id('sub_payment_a'));
select is((tests.sub(tests.id('company_a'))).paid_through, now() + interval '1 month', 'a repeated confirmation does not extend twice');
select is(tests.scalar($$ select count(*) from public.platform_audit_events where action = 'payment.confirmed'
           and company_id = tests.id('company_a') and actor_id = tests.id('operator') $$), '1', 'the confirmation is audited once, with its operator');

-- Early renewal continues from the paid-through date; a retried record creates one payment.
select public.platform_record_payment(tests.id('company_a'), 'year', 490, 'cash', 'REC-7', current_date, null, '00000000-0000-0000-0000-0000000000b1');
select public.platform_record_payment(tests.id('company_a'), 'year', 490, 'cash', 'REC-7', current_date, null, '00000000-0000-0000-0000-0000000000b1');
select is((tests.sub(tests.id('company_a'))).paid_through, now() + interval '1 month' + interval '1 year',
          'an early renewal extends the existing paid-through date');
select is(tests.scalar($$ select count(*) from public.subscription_payments where company_id = tests.id('company_a')
           and status = 'confirmed' $$), '2',
          'a retried record creates one payment');
select is(tests.error_detail($$ select public.platform_record_payment(tests.id('company_a'), 'month', 30, 'cash', null, null, null, gen_random_uuid()) $$),
          'reason_required', 'an amount different from the agreed price needs a reason');

-- Payment during the trial keeps the trial days; payment within the grace continues without a gap.
select public.platform_record_payment(tests.id('company_b'), 'month', 49, 'bank_transfer', 'VIR-B', current_date, null, gen_random_uuid());
select is((tests.sub(tests.id('company_b'))).current_period_start, (tests.sub(tests.id('company_b'))).trial_ends_at,
          'paid during the trial: the period starts at the trial end');
select tests.clear_authentication();
update public.company_subscriptions set trial_started_at = null, trial_ends_at = null, trial_granted_to = null,
  current_period_start = now() - interval '32 days', paid_through = now() - interval '2 days'
  where company_id = (select c.id from public.companies c where c.name = 'Atelier 30 jours (fixture)');
select tests.authenticate_platform('operator@platform.fixture.artissant.test', 'aal2');
select public.platform_record_payment(tests.company('Atelier 30 jours (fixture)'),
  'month', 49, 'cash', null, null, null, gen_random_uuid());
select is((tests.sub(tests.company('Atelier 30 jours (fixture)'))).current_period_start, now() - interval '2 days',
          'paid within the grace: the period continues from the previous paid-through date');

-- Corrections: only the latest confirmed payment, restoring the previous date.
select is(tests.error_detail($$ select public.platform_reverse_payment(tests.id('sub_payment_a'), 'Erreur de saisie') $$),
          'invalid_state', 'an older payment cannot be reversed before the latest');
select public.platform_reverse_payment((tests.scalar($$ select id from public.subscription_payments
  where company_id = tests.id('company_a') and billing_interval = 'year' $$))::uuid, 'Doublon de saisie');
select is((tests.sub(tests.id('company_a'))).paid_through, now() + interval '1 month', 'reversing the latest restores the previous paid-through date');

-- An individual price applies to future payments only.
select public.platform_set_price(tests.id('company_a'), 39, 390, 'Remise commerciale accordée');
select is(tests.scalar($$ select amount from public.subscription_payments where id = tests.id('sub_payment_a') $$), '49.000',
          'a price change leaves confirmed payments untouched');
select is((tests.sub(tests.id('company_a'))).agreed_monthly_price, 39.000, 'and sets the agreed price of later payments');
select tests.clear_authentication();
select is(tests.attempt($$ update public.subscription_payments set amount = 1 where company_id = tests.id('company_a') $$), 'error:55000',
          'confirmed payments cannot be edited, even by the database owner');
select is(tests.attempt($$ delete from public.subscription_payments where company_id = tests.id('company_a') $$), 'error:55000',
          'nor deleted');
select is(tests.attempt($$ delete from public.platform_audit_events $$), 'error:55000', 'the platform audit journal is append-only');

-- Writes come back with an active subscription; suspension and complimentary access.
select tests.authenticate_as('owner@a.fixture.artissant.test');
select is(tests.error_detail($$ select public.create_customer(jsonb_build_object('name', 'Client après paiement', 'customer_type', 'particulier'), true) $$), 'ok',
          'after payment the workshop can write again');
select tests.clear_authentication();
select tests.authenticate_platform('operator@platform.fixture.artissant.test', 'aal2');
select public.platform_set_suspension(tests.id('company_a'), true, 'Litige de paiement');
select tests.clear_authentication();
select tests.authenticate_as('owner@a.fixture.artissant.test');
select is(tests.error_detail($$ select public.create_customer(jsonb_build_object('name', 'Client suspendu', 'customer_type', 'particulier'), true) $$),
          'subscription_suspended', 'suspended: writes are refused');
select is(tests.error_detail($$ select public.request_subscription_payment('month', 'cash') $$), 'subscription_suspended',
          'suspended: the workshop cannot declare a payment');
select tests.clear_authentication();
select tests.authenticate_platform('operator@platform.fixture.artissant.test', 'aal2');
select public.platform_set_suspension(tests.id('company_a'), false, 'Litige réglé');
select public.platform_set_complimentary(tests.company('Sans essai (fixture)'), true, null, 'Partenaire pilote');
select is(tests.status(tests.company('Sans essai (fixture)')), 'complimentary', 'complimentary access is granted with a reason');

-- Promotions: limit, single use per workshop, uniform refusal of invalid codes.
select public.platform_save_promotion(null, 'LANCEMENT20', 'Lancement -20 %', 20, null, null, null, null, null, 1, true, 'Offre de lancement');
select tests.clear_authentication();
select tests.authenticate_as('owner@b.fixture.artissant.test');
select is(public.redeem_subscription_promotion('lancement20') ->> 'agreed_monthly_price', '39.200', 'a 20 % code lowers the agreed price');
select is(tests.error_detail($$ select public.redeem_subscription_promotion('LANCEMENT20') $$), 'promotion_already_applied',
          'a workshop redeems one promotion');
select is(tests.error_detail($$ select public.redeem_subscription_promotion('INCONNU') $$), 'promotion_already_applied',
          'and no further code once one is applied');
select tests.clear_authentication();
select tests.authenticate_as('founder@sub.fixture.artissant.test');
select is(tests.error_detail($$ select public.redeem_subscription_promotion('LANCEMENT20') $$), 'promotion_exhausted',
          'the redemption limit is enforced');
select is(tests.error_detail($$ select public.redeem_subscription_promotion('INCONNU') $$), 'promotion_invalid', 'unknown codes are refused');
select tests.clear_authentication();

-- Metrics: MRR normalises annual payments and excludes trials and complimentary workshops.
select tests.authenticate_platform('operator@platform.fixture.artissant.test', 'aal2');
select is((public.platform_dashboard() ->> 'mrr')::numeric,
          tests.scalar($$ select round(sum(case when sp.billing_interval = 'year' then sp.amount / 12 else sp.amount end), 3)
           from public.subscription_payments sp join public.company_subscriptions s on s.company_id = sp.company_id
           where sp.status = 'confirmed' and sp.period_start <= now() and sp.period_end > now()
             and public.subscription_status_at(s, now()) = 'active' and s.cancelled_at is null $$)::numeric,
          'MRR is the monthly-normalised amount of the payments covering today');
select is((public.platform_dashboard() ->> 'mrr')::numeric - (select v from tests.mrr_baseline), 49.000 + 49.000,
          'this file adds workshop A (49) and the grace-period renewal (49); B is still in trial');
select is(tests.error_detail($$ select public.platform_revoke_admin(auth.uid(), 'test') $$), 'invalid_state',
          'an administrator cannot remove their own access');
select tests.clear_authentication();

select * from finish();
