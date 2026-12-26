-- I2: job-specific refunds and job cancellation (D17.6, D17.7, D06.5): refundable amount, lifecycle,
-- immutability, linked receipt, roles, tenant isolation, cancelled-job guards, issued invoices untouched,
-- and the optional production start with an incomplete advance (D17.2).
select plan(49);

create temp table ids (k text primary key, id uuid);
grant all on ids to authenticated;
create function pg_temp.v(p_k text) returns uuid language sql as $$ select id from ids where k = p_k $$;
create function pg_temp.lines_of(p_quote uuid) returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'category', category, 'product_type', product_type, 'description', description,
    'width', width, 'height', height, 'width_mm', width_mm, 'height_mm', height_mm, 'length_mm', length_mm,
    'quantity', quantity, 'unit', unit, 'unit_price', unit_price) order by position), '[]'::jsonb)
  from public.quote_lines where quote_id = p_quote
$$;
-- An accepted root quote of 1000 HT + 19 % = 1190.000 TTC (50 % advance requested by default).
create function pg_temp.new_job(p_label text) returns uuid language plpgsql as $$
declare v_id uuid;
begin
  v_id := (public.create_quote_with_lines(tests.id('company_a'), tests.id('customer_a'), p_label, null, null,
    0, 0, 0, 19, null, 'initial', null, '[{"unit":"piece","quantity":1,"unit_price":1000}]'::jsonb)).id;
  perform public.offer_quote_revision(v_id, 'email', current_date);
  perform public.record_quote_acceptance((select current_revision_id from public.quotes where id = v_id),
    current_date, 'in_person', 'Client (test)');
  return v_id;
end $$;
create function pg_temp.accept_amendment(p_root uuid, p_discount numeric) returns void language plpgsql as $$
declare v_am uuid;
begin
  v_am := (public.create_amendment(p_root)).id;
  perform public.update_quote_with_lines(q.id, q.customer_id, q.project_name, q.internal_notes, q.conditions,
    p_discount, q.transport, q.installation, q.tax_rate, pg_temp.lines_of(q.id), '{}'::jsonb)
  from public.quotes q where q.id = v_am;
  perform public.offer_quote_revision(v_am, 'email', current_date);
  perform public.record_quote_acceptance((select current_revision_id from public.quotes where id = v_am),
    current_date, 'in_person', 'Client (test)');
end $$;
create function pg_temp.refundable(p_root uuid) returns numeric language sql as $$
  select refundable from public.refund_position(p_root)
$$;
grant execute on function pg_temp.v(text), pg_temp.lines_of(uuid), pg_temp.new_job(text),
  pg_temp.accept_amendment(uuid, numeric), pg_temp.refundable(uuid) to authenticated;

update public.companies set tax_id = '1234567/A/M/000', address = coalesce(address, 'Rue de test, Tunis'),
  legal_name = coalesce(legal_name, name), default_tax = coalesce(default_tax, 19) where id = tests.id('company_a');
update public.customers set customer_type = 'particulier' where id = tests.id('customer_a');
select tests.authenticate_as('owner@a.fixture.artissant.test');

-- ---------------------------------------------------------------- D17.2: production with no advance collected
insert into ids (k, id) select 'p', pg_temp.new_job('Production sans acompte');
select is(tests.error_detail($$ select public.set_quote_work_status(pg_temp.v('p'), 'in_production', null) $$), 'ok',
          'production may start with no advance collected (D17.2)');

-- ---------------------------------------------------------------- A: trop-perÃ§u after a lowering amendment
insert into ids (k, id) select 'a', pg_temp.new_job('Trop-perÃ§u');
insert into ids (k, id) select 'cashA', public.record_quote_deposit(pg_temp.v('a'), 1190, current_date, 'cash', null);
select is(tests.error_detail($$ select public.record_refund(pg_temp.v('a'), 1, 'cash') $$), 'nothing_to_refund',
          'nothing to refund while collected = contract');
select pg_temp.accept_amendment(pg_temp.v('a'), 500); -- 500 HT = 595.000 TTC
select is(pg_temp.refundable(pg_temp.v('a')), 595.000::numeric, 'refundable = collected - contract');

select tests.clear_authentication();
select tests.authenticate_as('sales@a.fixture.artissant.test');
select is(tests.error_detail($$ select public.record_refund(pg_temp.v('a'), 100, 'cash') $$), 'forbidden_role',
          'sales cannot record a refund (D06.7)');
select tests.clear_authentication();
select tests.authenticate_as('admin@a.fixture.artissant.test');
select is(tests.error_detail($$ select public.record_refund(pg_temp.v('a'), 600, 'cash') $$), 'amount_exceeds_refundable',
          'a refund cannot exceed the trop-perÃ§u');
select is(tests.error_detail($$ select public.record_refund(pg_temp.v('a'), 0, 'cash') $$), 'invalid_amount',
          'a refund must be positive');
select is(tests.error_detail($$ select public.record_refund(pg_temp.v('a'), 10, 'cash', null, null, current_date + 1) $$),
          'future_date', 'a refund cannot be completed in the future');

insert into ids (k, id) select 'r1', (public.record_refund(pg_temp.v('a'), 200, 'transfer', 'VIR-1', null, null,
  '00000000-0000-0000-0000-0000000000a1')).id;
select is((select status from public.customer_refunds where id = pg_temp.v('r1')), 'pending', 'a refund starts pending');
select is((select reason from public.customer_refunds where id = pg_temp.v('r1')), 'overpayment', 'reason: overpayment');
select is((select source_payment_id from public.customer_refunds where id = pg_temp.v('r1')), pg_temp.v('cashA'),
          'linked to the originating collected receipt');
select is((public.record_refund(pg_temp.v('a'), 200, 'transfer', 'VIR-1', null, null,
  '00000000-0000-0000-0000-0000000000a1')).id, pg_temp.v('r1'), 'a replayed request returns the same refund');
select is((select count(*)::int from public.customer_refunds where root_quote_id = pg_temp.v('a')), 1, 'no duplicate on replay');
select is(pg_temp.refundable(pg_temp.v('a')), 395.000::numeric, 'a pending refund already reserves its amount');
select is(tests.error_detail($$ select public.record_refund(pg_temp.v('a'), 396, 'cash') $$), 'amount_exceeds_refundable',
          'pending + new refunds cannot exceed the excess');
select is((select collected from public.refund_position(pg_temp.v('a'))), 1190.000::numeric,
          'a pending refund changes no collected money');

select lives_ok($$ select public.complete_refund(pg_temp.v('r1'), current_date) $$, 'the refund is completed');
select is((select status from public.customer_refunds where id = pg_temp.v('r1')), 'completed', 'pending -> completed');
select is(tests.error_detail($$ select public.cancel_refund(pg_temp.v('r1'), 'erreur') $$), 'invalid_state',
          'a completed refund cannot be cancelled');
select is(tests.error_detail($$ select public.complete_refund(pg_temp.v('r1'), current_date) $$), 'invalid_state',
          'a completed refund cannot be completed twice');
select throws_ok($$ update public.customer_refunds set amount = 1 where id = pg_temp.v('r1') $$, '42501', null,
                 'no direct update of refunds');
select throws_ok($$ insert into public.customer_refunds (company_id, customer_id, root_quote_id, reason, amount, method)
                    values (tests.id('company_a'), tests.id('customer_a'), pg_temp.v('a'), 'overpayment', 1, 'cash') $$,
                 '42501', null, 'no direct insert of refunds');

insert into ids (k, id) select 'r2', (public.record_refund(pg_temp.v('a'), 50, 'cash')).id;
select lives_ok($$ select public.cancel_refund(pg_temp.v('r2'), 'saisie en double') $$, 'a pending refund can be cancelled');
select is(pg_temp.refundable(pg_temp.v('a')), 395.000::numeric, 'a cancelled refund frees its amount');
insert into ids (k, id) select 'r3', (public.record_refund(pg_temp.v('a'), 395, 'cash', null, null, current_date)).id;
select is((select status from public.customer_refunds where id = pg_temp.v('r3')), 'completed',
          'a refund can be recorded as already completed');
select is(pg_temp.refundable(pg_temp.v('a')), 0::numeric, 'the trop-perÃ§u is fully refunded');
select is(tests.error_detail($$ select public.reverse_payment(pg_temp.v('cashA'), 'erreur de saisie') $$),
          'refund_exceeds_excess', 'a refunded receipt cannot be reversed afterwards');

-- The invoice issued after the refunds is untouched by them (paid = least(collected, total)).
select public.record_fulfilment(pg_temp.v('a'), 'installation', current_date);
insert into ids (k, id) select 'invA', (public.create_invoice_from_quote(pg_temp.v('a'), current_date + 30)).id;
select lives_ok($$ select public.issue_invoice(pg_temp.v('invA'), false) $$, 'the invoice is issued after refunds');
select is((select (total, paid, balance)::text from public.invoices where id = pg_temp.v('invA')),
          '(595.000,595.000,0.000)', 'issued invoice: total, paid capped, balance 0 â€” refunds never touch it');
select is((select count(*)::int from public.document_events where document_id = pg_temp.v('a')
           and event_type in ('refund_recorded', 'refund_completed', 'refund_cancelled')), 5,
          'every refund step is in the event journal');

-- ---------------------------------------------------------------- B: cancellation with collected money
select tests.clear_authentication();
select tests.authenticate_as('owner@a.fixture.artissant.test');
insert into ids (k, id) select 'b', pg_temp.new_job('Annulation');
insert into ids (k, id) select 'cashB', public.record_quote_deposit(pg_temp.v('b'), 300, current_date, 'cash', null);
insert into ids (k, id) select 'chqB', public.record_quote_deposit(pg_temp.v('b'), 200, current_date, 'cheque', null, 'C-1', 'BIAT', current_date + 10);
select is(tests.error_detail($$ select public.cancel_job(pg_temp.v('b'), 'client renonce', 0) $$),
          'pending_payments_unresolved', 'a pending cheque must be resolved before cancelling');
select public.reject_payment(pg_temp.v('chqB'), current_date, 'sans provision');
select tests.clear_authentication();
select tests.authenticate_as('sales@a.fixture.artissant.test');
select is(tests.error_detail($$ select public.cancel_job(pg_temp.v('b'), 'client renonce', 0) $$), 'forbidden_role',
          'sales cannot cancel a job');
select tests.clear_authentication();
select tests.authenticate_as('owner@a.fixture.artissant.test');
select is(tests.error_detail($$ select public.cancel_job(pg_temp.v('b'), '  ', 0) $$), 'reason_required', 'a reason is required');
select is(tests.error_detail($$ select public.cancel_job(pg_temp.v('b'), 'client renonce', null) $$), 'invalid_retained_amount',
          'the retained amount must be entered explicitly');
select is(tests.error_detail($$ select public.cancel_job(pg_temp.v('b'), 'client renonce', 300.001) $$), 'invalid_retained_amount',
          'the retained amount cannot exceed the collected money');
select lives_ok($$ select public.cancel_job(pg_temp.v('b'), 'client renonce', 100) $$, 'the job is cancelled, 100 retained');
select is((select (work_status, retained_amount)::text from public.quotes where id = pg_temp.v('b')), '(cancelled,100.000)',
          'cancelled: work status and retained amount recorded');
select is(pg_temp.refundable(pg_temp.v('b')), 200.000::numeric, 'refundable = collected - retained, never assumed to be everything');
select is((public.record_refund(pg_temp.v('b'), 200, 'cash', null, null, current_date)).reason, 'cancellation',
          'a refund after cancellation is a cancellation refund');
select is(tests.error_detail($$ select public.cancel_job(pg_temp.v('b'), 'encore', 0) $$), 'already_cancelled', 'cancelled once');
select is(tests.error_detail($$ select public.record_quote_deposit(pg_temp.v('b'), 10, current_date, 'cash', null) $$),
          'job_cancelled', 'no new payment on a cancelled job');
select is(tests.error_detail($$ select public.create_invoice_from_quote(pg_temp.v('b'), current_date + 30) $$),
          'job_cancelled', 'no invoice on a cancelled job');
select is(tests.error_detail($$ select public.create_amendment(pg_temp.v('b')) $$), 'job_cancelled', 'no amendment on a cancelled job');
select is(tests.error_detail($$ select public.set_quote_work_status(pg_temp.v('b'), 'in_production', null) $$),
          'job_cancelled', 'the work status of a cancelled job is frozen');
select is(tests.error_detail($$ select public.record_fulfilment(pg_temp.v('b'), 'pickup', current_date) $$),
          'job_cancelled', 'no fulfilment on a cancelled job');

-- ---------------------------------------------------------------- C: issued and draft invoices
insert into ids (k, id) select 'c', pg_temp.new_job('FacturÃ©');
select public.record_quote_deposit(pg_temp.v('c'), 1190, current_date, 'cash', null);
insert into ids (k, id) select 'invC', (public.create_invoice_from_quote(pg_temp.v('c'), current_date + 30)).id;
select is(tests.error_detail($$ select public.cancel_job(pg_temp.v('c'), 'renonce', 0) $$), 'invoice_draft_exists',
          'a draft invoice must be abandoned first');
select public.issue_invoice(pg_temp.v('invC'), true);
select is(tests.error_detail($$ select public.cancel_job(pg_temp.v('c'), 'renonce', 0) $$), 'invoice_issued_requires_credit_note',
          'an issued invoice is never cancelled implicitly');

-- ---------------------------------------------------------------- D: tenant isolation
select tests.clear_authentication();
select tests.authenticate_as('owner@b.fixture.artissant.test');
select is(tests.error_detail($$ select public.record_refund(pg_temp.v('a'), 1, 'cash') $$), 'not_found',
          'another company cannot refund this job');
select is((select count(*)::int from public.customer_refunds), 0, 'another company sees no refunds');
select is(tests.error_detail($$ select public.refund_position(pg_temp.v('a')) $$), 'not_found',
          'another company cannot read the refund position');

select * from finish();
