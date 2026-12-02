-- Synthetic subscription scenarios for the ISOLATED TEST PROJECT only (decision D15). Never run on production.
-- Applied by scripts/qa-subscription-fixtures.mjs (refuses any target other than the test project).
-- Re-runnable: the synthetic workshops below are removed and recreated; nothing else is touched.
--
-- Accounts (password Artissant-Demo-2026!, synthetic):
--   platform.automation@demo.artissant.test  automation platform administrator; its MFA factors are reset on
--                                            every run so the browser test enrols a fresh one
--   (platform.admin@demo.artissant.test is a personal QA operator and is never modified here)
--   owner.essai@demo.artissant.test      no workshop yet: exercises onboarding and the initial trial
--   owner.rappel@demo.artissant.test     "Atelier Rappel (démo)": trial ending in 7 days
--   owner.expire@demo.artissant.test     "Atelier Expiré (démo)": trial ended, one customer and one quote

create function pg_temp.act_as(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true),
         set_config('request.jwt.claim.sub', p_user::text, true);
$$;

create function pg_temp.demo_user(p_email text, p_full_name text) returns uuid language plpgsql as $$
declare v_id uuid;
begin
  select id into v_id from auth.users where email = p_email;
  if v_id is not null then return v_id; end if;
  v_id := gen_random_uuid();
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change,
    email_change_token_current, phone_change, phone_change_token, reauthentication_token
  ) values (
    '00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', p_email,
    extensions.crypt('Artissant-Demo-2026!', extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}', json_build_object('full_name', p_full_name), now(), now(),
    '', '', '', '', '', '', '', ''
  );
  insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_id, v_id::text, 'email',
          json_build_object('sub', v_id::text, 'email', p_email, 'email_verified', true), now(), now(), now());
  return v_id;
end $$;

-- 1. Remove the previous synthetic workshops (triggers off: payments and the journal are append-only).
do $$
declare
  v_users uuid[] := array(select id from auth.users where email in (
    'owner.essai@demo.artissant.test', 'owner.rappel@demo.artissant.test', 'owner.expire@demo.artissant.test'));
  v_companies uuid[];
begin
  v_companies := array(select distinct company_id from public.user_roles where user_id = any (v_users));
  set local session_replication_role = replica;
  delete from public.platform_audit_events where company_id = any (v_companies);
  delete from public.platform_company_notes where company_id = any (v_companies);
  delete from public.subscription_promotion_redemptions where company_id = any (v_companies);
  delete from public.subscription_payments where company_id = any (v_companies);
  delete from public.company_subscriptions where company_id = any (v_companies);
  delete from public.quote_revisions where company_id = any (v_companies);
  delete from public.quote_lines where quote_id in (select id from public.quotes where company_id = any (v_companies));
  delete from public.quotes where company_id = any (v_companies);
  delete from public.customers where company_id = any (v_companies);
  delete from public.document_events where company_id = any (v_companies);
  delete from public.document_number_counters where company_id = any (v_companies);
  update public.profiles set company_id = null where id = any (v_users);
  delete from public.user_roles where company_id = any (v_companies);
  delete from public.companies where id = any (v_companies);
  delete from auth.users where id = any (v_users);
  set local session_replication_role = origin;
end $$;

-- 2. Automation operator: the documented bootstrap, plus a fresh MFA enrolment for each browser run.
--    platform.admin@demo.artissant.test is a personal QA operator (its authenticator belongs to a person):
--    this script never touches it.
do $$
declare v_admin uuid := pg_temp.demo_user('platform.automation@demo.artissant.test', 'Opérateur Automatisation (démo)');
begin
  delete from auth.mfa_factors where user_id = v_admin;
  insert into public.platform_admins (user_id, note) values (v_admin, 'QA automation operator (browser tests)')
  on conflict (user_id) do nothing;
end $$;

-- 3. Workshops, created through onboarding exactly as in the app (so the configured trial applies).
do $$
declare
  v_essai uuid := pg_temp.demo_user('owner.essai@demo.artissant.test', 'Sami Essai (démo)');
  v_rappel uuid := pg_temp.demo_user('owner.rappel@demo.artissant.test', 'Rim Rappel (démo)');
  v_expire uuid := pg_temp.demo_user('owner.expire@demo.artissant.test', 'Elyes Expiré (démo)');
  v_company uuid;
  v_customer uuid;
begin
  perform pg_temp.act_as(v_rappel);
  v_company := public.create_company_with_owner('Atelier Rappel (démo)', '+216 71 000 101', 'Sousse', null);
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  update public.company_subscriptions
  set trial_started_at = now() - interval '53 days', trial_ends_at = now() + interval '7 days'
  where company_id = v_company;

  perform pg_temp.act_as(v_expire);
  v_company := public.create_company_with_owner('Atelier Expiré (démo)', '+216 71 000 102', 'Bizerte', null);
  v_customer := (public.create_customer(jsonb_build_object('name', 'Résidence Les Pins', 'customer_type', 'entreprise',
                                                           'phone', '+216 98 000 102'), true) ->> 'id')::uuid;
  perform public.create_quote_with_lines(
    v_company, v_customer, 'Fenêtres façade nord', null, null, 0, 0, 0, 19, v_expire, 'initial', null,
    '[{"description":"Fenêtre coulissante","product_type":"fenetres","unit":"m2","width":1.4,"height":1.2,"quantity":4,"unit_price":380}]'::jsonb);
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  update public.company_subscriptions
  set trial_started_at = now() - interval '61 days', trial_ends_at = now() - interval '1 day'
  where company_id = v_company;

  if v_essai is null then raise exception 'owner.essai was not created'; end if;
  raise notice 'qa-subscription-fixtures: synthetic workshops recreated.';
end $$;
