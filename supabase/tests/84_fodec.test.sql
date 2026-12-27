-- D18: FODEC. Company default (0 / 1 %), devis prefill and override, line applicability and pro-rata
-- discount, unchanged behaviour at 0 %, frozen accepted terms, avenant and invoice carry the agreed FODEC,
-- 50 % advance on the resulting TTC.
select plan(22);

create temp table ids (k text primary key, id uuid);
grant all on ids to authenticated;
create function pg_temp.v(p_k text) returns uuid language sql as $$ select id from ids where k = p_k $$;
create function pg_temp.q(p_k text) returns public.quotes language sql as $$
  select * from public.quotes where id = (select id from ids where k = p_k)
$$;
-- One 1 000 TND line subject to FODEC; p_details may carry fodec_rate.
create function pg_temp.new_quote(p_label text, p_details jsonb default '{}'::jsonb,
  p_lines jsonb default '[{"unit":"piece","quantity":1,"unit_price":1000,"description":"Fenêtre"}]'::jsonb,
  p_discount numeric default 0) returns uuid language sql as $$
  select (public.create_quote_with_lines(tests.id('company_a'), tests.id('customer_a'), p_label, null, null,
    p_discount, 0, 0, 19, null, 'initial', null, p_lines, p_details)).id
$$;
create function pg_temp.accept(p_quote uuid) returns void language plpgsql as $$
begin
  perform public.offer_quote_revision(p_quote, 'email', current_date);
  perform public.record_quote_acceptance((select current_revision_id from public.quotes where id = p_quote),
    current_date, 'in_person', 'Client (test)');
end $$;
-- update_company_profile writes every profile field: send the current ones back with the FODEC rate.
create function pg_temp.set_fodec(p_rate numeric) returns void language sql as $$
  select null::void from (select public.update_company_profile(jsonb_build_object(
    'name', c.name, 'phone', c.phone, 'address', c.address, 'email', c.email, 'tax_id', c.tax_id,
    'payment_terms', c.payment_terms, 'default_fodec_rate', p_rate))
  from public.companies c where c.id = tests.id('company_a')) s
$$;
grant execute on function pg_temp.v(text), pg_temp.q(text), pg_temp.new_quote(text, jsonb, jsonb, numeric),
  pg_temp.accept(uuid), pg_temp.set_fodec(numeric) to authenticated;

update public.companies set tax_id = '1234567/A/M/000', address = coalesce(address, 'Rue de test, Tunis'),
  legal_name = coalesce(legal_name, name), default_tax = 19, default_fodec_rate = 0
where id = tests.id('company_a');
select tests.authenticate_as('owner@a.fixture.artissant.test');

-- ---------------------------------------------------------------- 1. not configured: unchanged behaviour
insert into ids (k, id) select 'q0', pg_temp.new_quote('Sans FODEC');
select is(array[(pg_temp.q('q0')).fodec_rate, (pg_temp.q('q0')).fodec_amount, (pg_temp.q('q0')).tax_amount,
                (pg_temp.q('q0')).total],
          array[0, 0, 190, 1190]::numeric[], 'FODEC not configured: 0 %, TVA and TTC as before');
select public.offer_quote_revision(pg_temp.v('q0'), 'email', current_date);
select ok((select not ((snapshot->'terms'->'totals') ? 'fodec_rate')
                  and not ((snapshot->'terms'->'lines'->0) ? 'fodec_applicable')
           from public.quote_revisions where id = (pg_temp.q('q0')).current_revision_id),
          'a devis without FODEC keeps the previous snapshot (terms offered earlier still match)');

-- ---------------------------------------------------------------- 2. company default
select is(tests.error_detail($$ select pg_temp.set_fodec(2) $$), 'invalid_fodec_rate',
          'the company FODEC rate is 0 or 1 %');
select pg_temp.set_fodec(1);
select is((select default_fodec_rate from public.companies where id = tests.id('company_a')), 1::numeric,
          'Paramètres saves the default FODEC rate');
select is((pg_temp.q('q0')).total, 1190::numeric, 'changing the setting does not touch an existing devis');

-- ---------------------------------------------------------------- 3. calculation on a devis
insert into ids (k, id) select 'q1', pg_temp.new_quote('FODEC 1 %');
select is(array[(pg_temp.q('q1')).fodec_rate, (pg_temp.q('q1')).fodec_base, (pg_temp.q('q1')).fodec_amount,
                (pg_temp.q('q1')).tax_base, (pg_temp.q('q1')).tax_amount, (pg_temp.q('q1')).total],
          array[1, 1000, 10, 1000, 191.9, 1201.9]::numeric[],
          'new devis: company rate, FODEC 10, TVA on HT + FODEC 191.900, TTC 1 201.900');
select is((pg_temp.q('q1')).advance_request_amount, 600.950::numeric, 'the 50 % advance is computed on that TTC');

insert into ids (k, id) select 'qx', pg_temp.new_quote('Exonéré', '{"fodec_rate":0}'::jsonb);
select is((pg_temp.q('qx')).total, 1190::numeric, 'the devis can set 0 % against the company default');
select is(tests.error_detail($$ select pg_temp.new_quote('Taux faux', '{"fodec_rate":0.5}'::jsonb) $$),
          'invalid_fodec_rate', 'a devis FODEC rate other than 0 or 1 % is refused');

insert into ids (k, id) select 'qm', pg_temp.new_quote('Mixte', '{}'::jsonb,
  '[{"unit":"piece","quantity":1,"unit_price":1000,"description":"Fenêtre"},
    {"unit":"piece","quantity":1,"unit_price":500,"description":"Pose spéciale","fodec_applicable":false}]'::jsonb, 150);
select is(array[(pg_temp.q('qm')).fodec_base, (pg_temp.q('qm')).fodec_amount, (pg_temp.q('qm')).tax_amount,
                (pg_temp.q('qm')).total],
          array[900, 9, 258.21, 1617.21]::numeric[],
          'mixed devis: only the goods line, less its share of the discount, is in the FODEC base');
select is((select array_agg(fodec_applicable order by position) from public.quote_lines where quote_id = pg_temp.v('qm')),
          array[true, false], 'the line flag is stored');

-- An edit without fodec_rate keeps the devis rate (not the company setting).
select pg_temp.set_fodec(0);
select lives_ok(format($$ select public.update_quote_with_lines(%L, q.customer_id, q.project_name, null, null, 0, 0, 0, 19,
  '[{"unit":"piece","quantity":2,"unit_price":1000,"description":"Fenêtre"}]'::jsonb, '{}'::jsonb)
  from public.quotes q where q.id = %L $$, pg_temp.v('q1'), pg_temp.v('q1')), 'the draft is edited');
select is(array[(pg_temp.q('q1')).fodec_rate, (pg_temp.q('q1')).fodec_amount, (pg_temp.q('q1')).total],
          array[1, 20, 2403.8]::numeric[], 'the edit keeps the devis FODEC rate and recomputes it');

-- ---------------------------------------------------------------- 4. accepted devis, avenant, invoice
select pg_temp.accept(pg_temp.v('q1'));
select pg_temp.accept(pg_temp.v('qm'));
select is((select (snapshot->'terms'->'totals'->>'fodec_amount')::numeric from public.quote_revisions
           where id = (pg_temp.q('q1')).current_revision_id), 20::numeric, 'the accepted terms freeze the FODEC amount');
select is((pg_temp.q('q1')).current_contract_amount, 2403.8::numeric, 'the contract amount includes FODEC');
insert into ids (k, id) select 'am', (public.create_amendment(pg_temp.v('q1'))).id;
select is(array[(pg_temp.q('am')).fodec_rate, (pg_temp.q('am')).total], array[1, 2403.8]::numeric[],
          'an avenant keeps the agreed FODEC rate, not the current company setting (0 %)');
insert into ids (k, id) select 'amm', (public.create_amendment(pg_temp.v('qm'))).id;
select is((select array_agg(fodec_applicable order by position) from public.quote_lines where quote_id = pg_temp.v('amm')),
          array[true, false], 'an avenant copies the line FODEC flags');
select is((pg_temp.q('amm')).total, 1617.21::numeric, 'the copied avenant has the agreed total');
select public.withdraw_amendment(pg_temp.v('am'), 'test');

insert into ids (k, id) select 'dep', public.record_quote_deposit(pg_temp.v('q1'), 1201.9, current_date, 'cash', null);
select is((select amount from public.payments where id = pg_temp.v('dep')), 1201.9::numeric,
          'a 50 % advance of the FODEC TTC is recorded through the existing logic');
insert into ids (k, id) select 'inv', (public.create_invoice_from_quote(pg_temp.v('q1'), current_date + 30)).id;
select lives_ok($$ select public.issue_invoice(pg_temp.v('inv'), true) $$, 'the invoice is issued');
select is((select array[total, balance] from public.invoices where id = pg_temp.v('inv')),
          array[2403.8, 1201.9]::numeric[], 'the issued invoice carries the TTC with FODEC, less the advance');
select is((pg_temp.q('q1')).fodec_amount, 20::numeric, 'the agreed devis behind the invoice keeps its FODEC');

select tests.clear_authentication();
select * from finish();
