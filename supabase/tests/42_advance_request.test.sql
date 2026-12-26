-- T062 (US4, FR-021–FR-023, D01.1): optional advance request on the quote, computed by the calculation
-- contract (round_tnd(total TTC x % / 100)); a fixed amount is revalidated against the total.
select plan(14);

select tests.authenticate_as('sales@a.fixture.artissant.test');

-- 1000 HT + 19 % = 1190.000 TTC.
select set_config('t42.none', (public.create_quote_with_lines(tests.id('company_a'), tests.id('customer_a'), 'Sans acompte', null, null,
  0, 0, 0, 19, null, 'initial', null, '[{"unit":"piece","quantity":1,"unit_price":1000}]'::jsonb)).id::text, true);
select is((select concat_ws('|', advance_request_mode, coalesce(advance_request_value::text, '<null>'), coalesce(advance_request_amount::text, '<null>'))
             from public.quotes where id = current_setting('t42.none')::uuid),
  'percent|50.000|595.000', 'a 50 % advance request by default (settlement decoupling)');

select set_config('t42.pct', (public.create_quote_with_lines(tests.id('company_a'), tests.id('customer_a'), 'Acompte 30 %', null, null,
  0, 0, 0, 19, null, 'initial', null, '[{"unit":"piece","quantity":1,"unit_price":1000}]'::jsonb,
  '{"advance_request_mode":"percent","advance_request_value":30}'::jsonb)).id::text, true);
select is((select advance_request_amount from public.quotes where id = current_setting('t42.pct')::uuid), 357.000::numeric,
  'a percentage request is 30 % of the total TTC (1190 -> 357.000)');

select set_config('t42.fixed', (public.create_quote_with_lines(tests.id('company_a'), tests.id('customer_a'), 'Acompte fixe', null, null,
  0, 0, 0, 19, null, 'initial', null, '[{"unit":"piece","quantity":1,"unit_price":1000}]'::jsonb,
  '{"advance_request_mode":"fixed","advance_request_value":500}'::jsonb)).id::text, true);
select is((select concat_ws('|', advance_request_mode, advance_request_value, advance_request_amount) from public.quotes where id = current_setting('t42.fixed')::uuid),
  'fixed|500.000|500.000', 'a fixed request keeps its TND amount');

select is(tests.error_detail($sql$select public.create_quote_with_lines(tests.id('company_a'), tests.id('customer_a'), 'X', null, null, 0, 0, 0, 19, null, 'initial', null, '[{"unit":"piece","quantity":1,"unit_price":1000}]'::jsonb, '{"advance_request_mode":"percent","advance_request_value":120}'::jsonb)$sql$),
  'invalid_state', 'a percentage above 100 is rejected');
select is(tests.error_detail($sql$select public.create_quote_with_lines(tests.id('company_a'), tests.id('customer_a'), 'X', null, null, 0, 0, 0, 19, null, 'initial', null, '[{"unit":"piece","quantity":1,"unit_price":1000}]'::jsonb, '{"advance_request_mode":"fixed","advance_request_value":1200}'::jsonb)$sql$),
  'invalid_state', 'a fixed request above the total TTC is rejected');
select is(tests.error_detail($sql$select public.create_quote_with_lines(tests.id('company_a'), tests.id('customer_a'), 'X', null, null, 0, 0, 0, 19, null, 'initial', null, '[{"unit":"piece","quantity":1,"unit_price":1000}]'::jsonb, '{"advance_request_mode":"fixed"}'::jsonb)$sql$),
  'invalid_state', 'an enabled request needs a value');
select is(tests.error_detail($sql$select public.create_quote_with_lines(tests.id('company_a'), tests.id('customer_a'), 'X', null, null, 0, 0, 0, 19, null, 'initial', null, '[{"unit":"piece","quantity":1,"unit_price":1000}]'::jsonb, '{"advance_request_mode":"half"}'::jsonb)$sql$),
  'invalid_state', 'an unknown mode is rejected');

-- Draft behaviour: a percentage follows the total; a fixed amount is kept and revalidated.
select public.update_quote_with_lines(current_setting('t42.pct')::uuid, tests.id('customer_a'), 'Acompte 30 %', null, null,
  0, 0, 0, 19, '[{"unit":"piece","quantity":2,"unit_price":1000}]'::jsonb);
select is((select concat_ws('|', advance_request_mode, advance_request_value, advance_request_amount) from public.quotes where id = current_setting('t42.pct')::uuid),
  'percent|30.000|714.000', 'the percentage is kept and recalculated with the draft total (2380 -> 714.000)');
select public.update_quote_with_lines(current_setting('t42.fixed')::uuid, tests.id('customer_a'), 'Acompte fixe', null, null,
  0, 0, 0, 19, '[{"unit":"piece","quantity":2,"unit_price":1000}]'::jsonb);
select is((select advance_request_amount from public.quotes where id = current_setting('t42.fixed')::uuid), 500.000::numeric,
  'a fixed request does not follow the total');
select is(tests.error_detail(format($sql$select public.update_quote_with_lines(%L::uuid, tests.id('customer_a'), 'X', null, null, 0, 0, 0, 19, '[{"unit":"piece","quantity":1,"unit_price":100}]'::jsonb)$sql$, current_setting('t42.fixed'))),
  'invalid_state', 'a fixed request that now exceeds the total is rejected on update');
select public.update_quote_with_lines(current_setting('t42.fixed')::uuid, tests.id('customer_a'), 'Acompte fixe', null, null,
  0, 0, 0, 19, '[{"unit":"piece","quantity":2,"unit_price":1000}]'::jsonb, '{"advance_request_mode":"none"}'::jsonb);
select is((select concat_ws('|', advance_request_mode, coalesce(advance_request_value::text, '<null>')) from public.quotes where id = current_setting('t42.fixed')::uuid),
  'none|<null>', 'mode none clears the request');

-- Frozen with the offer and locked afterwards.
select public.offer_quote_revision(current_setting('t42.pct')::uuid, 'whatsapp', current_date);
select is((select snapshot->'terms'->'advance_request' from public.quote_revisions where quote_id = current_setting('t42.pct')::uuid),
  '{"mode":"percent","value":30.000,"amount":714.000}'::jsonb, 'the offered revision freezes the advance request');
select tests.clear_authentication();
select is(tests.error_detail(format($sql$update public.quotes set advance_request_value = 40 where id = %L$sql$, current_setting('t42.pct'))),
  'invalid_state', 'the advance request of an offered quote is locked');

-- No cash effect (FR-023): a request is not a payment.
select is((select count(*)::int from public.payments where quote_id = current_setting('t42.pct')::uuid), 0, 'a request creates no payment');

select * from finish();
