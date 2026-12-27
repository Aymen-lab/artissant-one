-- T015: the SQL calculation contract (round_tnd, calc_line_total, calc_quote_totals) against the golden
-- fixtures shared with src/shared/lib/money.test.ts (T014). Contract provisional-1.
create temp table golden as select {{fixture:golden-calculations.json}}::jsonb as doc;

select plan(
  (select jsonb_array_length(doc->'lines') * 1 + jsonb_array_length(doc->'quotes') * 4
          + jsonb_array_length(doc->'advances') + jsonb_array_length(doc->'fodec') * 6 + 6 from golden)
);

select is(
  public.calc_line_total(l->>'unit', (l->>'width_mm')::numeric, (l->>'height_mm')::numeric,
                         (l->>'length_mm')::numeric, (l->>'quantity')::numeric, (l->>'unit_price')::numeric),
  (l->>'expected_total')::numeric,
  'line: ' || (l->>'name'))
from golden, jsonb_array_elements(doc->'lines') l;

select is(
  ((public.calc_quote_totals(
      (select jsonb_agg(jsonb_build_object('unit', x->>'unit', 'width_mm', x->'width_mm', 'height_mm', x->'height_mm',
                                           'length_mm', x->'length_mm', 'quantity', x->>'quantity',
                                           'unit_price', x->>'unit_price'))
       from jsonb_array_elements(q->'lines') x),
      (q->>'discount')::numeric, (q->>'transport')::numeric, (q->>'installation')::numeric,
      (q->>'tax_rate')::numeric)) ->> k)::numeric,
  (q->'expected'->>k)::numeric,
  'quote ' || k || ': ' || (q->>'name'))
from golden, jsonb_array_elements(doc->'quotes') q, unnest(array['subtotal', 'tax_base', 'tax_amount', 'total']) k;

-- D18: FODEC cases (rate, line flag, pro-rata discount, rounding).
select is(
  ((public.calc_quote_totals(q->'lines', (q->>'discount')::numeric, (q->>'transport')::numeric,
      (q->>'installation')::numeric, (q->>'tax_rate')::numeric, (q->>'fodec_rate')::numeric)) ->> k)::numeric,
  (q->'expected'->>k)::numeric,
  'fodec ' || k || ': ' || (q->>'name'))
from golden, jsonb_array_elements(doc->'fodec') q,
     unnest(array['subtotal', 'tax_base', 'fodec_base', 'fodec_amount', 'tax_amount', 'total']) k;
select throws_ok($$ select public.calc_quote_totals('[]'::jsonb, 0, 0, 0, 19, 2) $$, 'P0001', null,
                 'a FODEC rate other than 0 or 1 % is rejected');

select is(public.round_tnd((a->>'total')::numeric * (a->>'percent')::numeric / 100), (a->>'expected')::numeric,
          'advance: ' || (a->>'name'))
from golden, jsonb_array_elements(doc->'advances') a;

select is(public.round_tnd(-0.0005), -0.001, 'round_tnd: half away from zero for negatives');
select throws_ok($$ select public.calc_quote_totals('[]'::jsonb, 0, 0, 0, null) $$, 'P0001', null,
                 'a null VAT rate is rejected, never treated as 0 %');
select throws_ok($$ select public.calc_quote_totals('[{"unit":"piece","quantity":1,"unit_price":10}]'::jsonb, 50, 0, 0, 19) $$,
                 'P0001', null, 'a discount above the subtotal is rejected');
select is(public.quote_line_total_from_jsonb('{"unit":"m2","width":1.2,"height":1.4,"unit_price":200}'::jsonb), 336.000,
          'legacy metre line without quantity: counted as quantity 1, matching what is stored');

select tests.authenticate_as('owner@a.fixture.artissant.test');
select is(
  (public.create_quote_with_lines(tests.id('company_a'), tests.id('customer_a'), 'Golden', null, null, 0, 0, 0, 19,
     null, 'initial', null,
     '[{"unit":"m2","width":1.2,"height":1.4,"quantity":2,"unit_price":480},{"unit":"ml","width":6.2,"quantity":1,"unit_price":210},{"unit":"piece","quantity":1,"unit_price":2450}]'::jsonb)).total,
  6384.112::numeric,
  'create_quote_with_lines stores the contract total (preview draft DEV-26-0455)');
select tests.clear_authentication();

select * from finish();
