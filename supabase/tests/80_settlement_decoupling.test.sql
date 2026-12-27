-- Settlement decoupling: 50 % advance by default, payment deadlines, advances while the invoice is a draft,
-- collected-after-issue advances allocated once, and the cap (pending counted, rejected not, amendment-aware).
select plan(49);

create temp table ids (k text primary key, id uuid, n numeric);
grant all on ids to authenticated;

create function pg_temp.lines_of(p_quote uuid) returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'category', category, 'product_type', product_type, 'description', description,
    'width', width, 'height', height, 'width_mm', width_mm, 'height_mm', height_mm, 'length_mm', length_mm,
    'quantity', quantity, 'unit', unit, 'unit_price', unit_price) order by position), '[]'::jsonb)
  from public.quote_lines where quote_id = p_quote
$$;
grant execute on function pg_temp.lines_of(uuid) to authenticated;
create function pg_temp.v(p_k text) returns uuid language sql as $$ select id from ids where k = p_k $$;
grant execute on function pg_temp.v(text) to authenticated;
create function pg_temp.n(p_k text) returns numeric language sql as $$ select n from ids where k = p_k $$;
grant execute on function pg_temp.n(text) to authenticated;

-- Fiscal readiness for the issue step (as the database owner).
update public.companies set tax_id = '1234567/A/M/000', address = coalesce(address, 'Rue de test, Tunis'),
  legal_name = coalesce(legal_name, name), default_tax = coalesce(default_tax, 19) where id = tests.id('company_a');

-- ---------------------------------------------------------------- Default advance
select tests.authenticate_as('sales@a.fixture.artissant.test');
insert into ids (k, id) select 'new', (public.create_quote_with_lines(tests.id('company_a'), tests.id('customer_a'), 'Par défaut', null, null,
  0, 0, 0, 19, null, 'initial', null, '[{"unit":"piece","quantity":1,"unit_price":1000}]'::jsonb)).id;
select is((select concat_ws('|', advance_request_mode, advance_request_value, advance_request_amount) from public.quotes where id = pg_temp.v('new')),
          'percent|50.000|595.000', 'a new quote requests a 50 % advance by default');
insert into ids (k, id) select 'none', (public.create_quote_with_lines(tests.id('company_a'), tests.id('customer_a'), 'Sans', null, null,
  0, 0, 0, 19, null, 'initial', null, '[{"unit":"piece","quantity":1,"unit_price":1000}]'::jsonb,
  '{"advance_request_mode":"none","advance_due_date":"2027-01-15","balance_due_date":"2027-02-15"}'::jsonb)).id;
select is((select concat_ws('|', advance_request_mode, advance_due_date, balance_due_date) from public.quotes where id = pg_temp.v('none')),
          'none|2027-01-15|2027-02-15', 'an explicit choice and deadlines are kept at creation');
select lives_ok($$ select public.update_quote_with_lines(q.id, q.customer_id, q.project_name, q.internal_notes, q.conditions,
    0, 0, 0, 19, pg_temp.lines_of(q.id), '{"balance_due_date":"2027-03-01"}'::jsonb)
  from public.quotes q where q.id = pg_temp.v('none') $$, 'a draft edit can change a deadline');
select is((select concat_ws('|', advance_due_date, balance_due_date) from public.quotes where id = pg_temp.v('none')),
          '2027-01-15|2027-03-01', 'only the keys sent change');
select tests.clear_authentication();

-- ---------------------------------------------------------------- Amendment: 'none', contract and cap
select tests.authenticate_as('owner@a.fixture.artissant.test');
insert into ids (k, id, n) select 'root', id, total from public.quotes where id = tests.id('quote_a_accepted_open');
insert into ids (k, id) select 'am', (public.create_amendment(pg_temp.v('root'))).id;
select is((select advance_request_mode from public.quotes where id = pg_temp.v('am')), 'none', 'an amendment keeps no advance request');
select lives_ok($$ select public.update_quote_with_lines(q.id, q.customer_id, q.project_name, q.internal_notes, q.conditions,
    50, q.transport, q.installation, q.tax_rate, pg_temp.lines_of(q.id), '{}'::jsonb)
  from public.quotes q where q.id = pg_temp.v('am') $$, 'the amendment lowers the price');
select lives_ok($$ select public.offer_quote_revision(pg_temp.v('am'), 'email', current_date) $$, 'the amendment is offered');
select lives_ok($$ select public.record_quote_acceptance((select current_revision_id from public.quotes where id = pg_temp.v('am')),
    current_date, 'in_person', 'Client (test)') $$, 'the amendment is accepted');
insert into ids (k, n) select 'T', current_contract_amount from public.quotes where id = pg_temp.v('root');
select ok(pg_temp.n('T') < pg_temp.n('root'), 'the accepted amendment lowers current_contract_amount');
select is(tests.error_detail($$ select public.record_quote_deposit(pg_temp.v('root'), pg_temp.n('root'), current_date, 'cash', null) $$),
          'amount_exceeds_remaining', 'the cap follows the amended contract');

-- ---------------------------------------------------------------- Deadlines RPC
select is(tests.error_detail($$ select public.set_quote_payment_deadlines(pg_temp.v('am'), current_date, current_date + 30) $$),
          'not_root_quote', 'deadlines are set on the root');
select tests.clear_authentication();
select tests.authenticate_as('sales@a.fixture.artissant.test');
select is(tests.events_written($$ select public.set_quote_payment_deadlines(pg_temp.v('root'), date '2027-01-10', date '2027-04-10') $$),
          1, 'sales sets the deadlines of an accepted job, one event');
-- events_written rolls its statement back; apply it for real.
select public.set_quote_payment_deadlines(pg_temp.v('root'), date '2027-01-10', date '2027-04-10');
select is((select concat_ws('|', advance_due_date, balance_due_date) from public.quotes where id = pg_temp.v('root')),
          '2027-01-10|2027-04-10', 'the deadlines are stored');
select tests.clear_authentication();
select tests.authenticate_as('owner@b.fixture.artissant.test');
select is(tests.attempt($$ select public.set_quote_payment_deadlines(pg_temp.v('root'), null, null) $$), 'not_found',
          'another company cannot set the deadlines');
select tests.clear_authentication();
select tests.new_user('outsider80', 'outsider80@x.fixture.artissant.test', 'Outsider');
select tests.authenticate_as('outsider80@x.fixture.artissant.test');
select isnt(tests.attempt($$ select public.set_quote_payment_deadlines(pg_temp.v('root'), null, null) $$), 'ok',
            'a non-member is denied');
select tests.clear_authentication();
select is((select concat_ws('|', advance_due_date, balance_due_date) from public.quotes where id = pg_temp.v('root')),
          '2027-01-10|2027-04-10', 'denied calls changed nothing');

-- ---------------------------------------------------------------- Advances during the draft invoice
select tests.authenticate_as('owner@a.fixture.artissant.test');
insert into ids (k, id) select 'inv', (public.create_invoice_from_quote(pg_temp.v('root'), current_date + 30)).id;
insert into ids (k, id) select 'cash', public.record_quote_deposit(pg_temp.v('root'), 100, current_date, 'cash', null);
select isnt(pg_temp.v('cash'), null, 'an advance is recorded while the invoice is a draft');
insert into ids (k, id) select 'chq', public.record_quote_deposit(pg_temp.v('root'), 50, current_date, 'cheque', null, 'C-80', 'BIAT', current_date + 5);
select is((select count(*)::int from public.invoice_advance_allocations where payment_id in (pg_temp.v('cash'), pg_temp.v('chq'))), 0,
          'nothing is allocated to a draft');
select is(tests.error_detail($$ select public.create_payment(pg_temp.v('inv'), pg_temp.n('T') - 150 + 1, current_date, 'cash') $$),
          'amount_exceeds_remaining', 'advances and draft-invoice payments share one cap');

select lives_ok($$ select public.issue_invoice(pg_temp.v('inv'), true) $$, 'the invoice is issued');
select is((select count(*)::int || '/' || sum(amount)::text from public.invoice_advance_allocations where invoice_id = pg_temp.v('inv')),
          '1/100.000', 'issue allocates the collected draft-time advance only');
select is(tests.error_detail($$ select public.record_quote_deposit(pg_temp.v('root'), 1, current_date, 'cash', null) $$),
          'invoice_exists', 'no advance once the invoice is issued');

-- ---------------------------------------------------------------- Collected after issue
select lives_ok($$ select public.confirm_payment_collection(pg_temp.v('chq'), current_date) $$, 'the cheque is collected after issue');
select is((select count(*)::int from public.invoice_advance_allocations where payment_id = pg_temp.v('chq') and invoice_id = pg_temp.v('inv')), 1,
          'the late advance is allocated to the issued invoice exactly once');
select is((select sum(amount) from public.invoice_advance_allocations where invoice_id = pg_temp.v('inv')), 150.000, 'allocations total 150');
select is((select paid::text || '/' || balance::text from public.invoices where id = pg_temp.v('inv')),
          '150.000/' || (pg_temp.n('T') - 150)::text, 'paid and balance count each advance once');
select is(tests.error_detail($$ select public.revert_payment_collection(pg_temp.v('chq'), 'erreur') $$), 'allocated_to_issued_invoice',
          'an allocated advance cannot be un-collected');

-- Reversal with replacement after issue: the reversed advance leaves, the replacement is allocated once.
select lives_ok($$ select public.reverse_payment(pg_temp.v('cash'), 'montant erroné', '{"amount":"80","method":"cash"}'::jsonb) $$,
                'an allocated cash advance is reversed with a replacement');
select is((select count(*)::int from public.invoice_advance_allocations where payment_id = pg_temp.v('cash') and released_at is null), 0,
          'the reversed advance is no longer allocated');
select is((select count(*)::int from public.invoice_advance_allocations where payment_id = pg_temp.v('cash') and released_at is not null), 1,
          'the issued invoice keeps the history of the advance it deducted (released, not deleted)');
select is((select count(*)::int || '/' || sum(a.amount)::text from public.invoice_advance_allocations a
           join public.payments p on p.id = a.payment_id
           where a.invoice_id = pg_temp.v('inv') and p.replacement_of_payment_id = pg_temp.v('cash')),
          '1/80.000', 'the replacement is allocated exactly once');
select is((select (select sum(amount) from public.invoice_advance_allocations where invoice_id = i.id and released_at is null)::text || '/' || i.paid::text
           from public.invoices i where i.id = pg_temp.v('inv')),
          '130.000/130.000', 'allocations and paid agree after the correction');

-- ---------------------------------------------------------------- Cap on the invoice
insert into ids (k, id) select 'pend', (public.create_payment(pg_temp.v('inv'), 30, current_date, 'cheque', null, 'C-81', 'BIAT', current_date + 3)).id;
select is(tests.error_detail($$ select public.create_payment(pg_temp.v('inv'), pg_temp.n('T') - 130 - 30 + 1, current_date, 'cash') $$),
          'amount_exceeds_remaining', 'a pending cheque counts toward the cap');
select lives_ok($$ select public.reject_payment(pg_temp.v('pend'), current_date, 'sans provision') $$, 'the cheque is rejected');
select is(tests.error_detail($$ select public.create_payment(pg_temp.v('inv'), pg_temp.n('T') - 130 + 1, current_date, 'cash') $$),
          'amount_exceeds_remaining', 'the contract is still the ceiling');
select lives_ok($$ select public.create_payment(pg_temp.v('inv'), pg_temp.n('T') - 130, current_date, 'cash') $$,
                'the rejected cheque no longer counts: the full balance can be paid');
select is((select status::text || '/' || paid::text || '/' || balance::text from public.invoices where id = pg_temp.v('inv')),
          'paid/' || pg_temp.n('T')::text || '/0.000', 'the invoice is paid, not over-counted');
select is((select count(*)::int from public.invoice_advance_allocations where invoice_id = pg_temp.v('inv') and released_at is null), 2,
          'invoice payments add no allocation');

-- ---------------------------------------------------------------- Deadline rules, direct writes
select is(tests.error_detail($$ select public.set_quote_payment_deadlines(pg_temp.v('new'), null, null) $$),
          'invalid_state', 'deadlines need an accepted quote');
select is(tests.error_detail($$ select public.set_quote_payment_deadlines(pg_temp.v('root'), date '2027-05-01', date '2027-04-01') $$),
          'invalid_state', 'the balance deadline cannot precede the advance deadline');
select is(tests.attempt($$ insert into public.payments (company_id, customer_id, quote_id, payment_type, amount, paid_at, method, status)
                           values (tests.id('company_a'), tests.id('customer_a'), pg_temp.v('root'), 'deposit', 1, current_date, 'cash', 'collected') $$),
          'error:42501', 'authenticated cannot insert a payment directly');
select is(tests.attempt($$ update public.payments set amount = 1 where id = pg_temp.v('chq') $$),
          'error:42501', 'authenticated cannot update a payment directly');

-- ---------------------------------------------------------------- Second job: two amendments, cancelled draft
insert into ids (k, id) select 'j2', (public.create_quote_with_lines(tests.id('company_a'), tests.id('customer_a'), 'Job 2', null, null,
  0, 0, 0, 19, null, 'initial', null, '[{"unit":"piece","quantity":1,"unit_price":1000}]'::jsonb)).id;
select public.offer_quote_revision(pg_temp.v('j2'), 'email', current_date);
select public.record_quote_acceptance((select current_revision_id from public.quotes where id = pg_temp.v('j2')),
  current_date, 'in_person', 'Client (test)');
insert into ids (k, n) select 'c0', current_contract_amount from public.quotes where id = pg_temp.v('j2');

create function pg_temp.accept_amendment(p_root uuid, p_transport numeric) returns void language plpgsql as $$
declare v_am uuid;
begin
  v_am := (public.create_amendment(p_root)).id;
  perform public.update_quote_with_lines(q.id, q.customer_id, q.project_name, q.internal_notes, q.conditions,
    q.discount, p_transport, q.installation, q.tax_rate, pg_temp.lines_of(q.id), '{}'::jsonb)
  from public.quotes q where q.id = v_am;
  perform public.offer_quote_revision(v_am, 'email', current_date);
  perform public.record_quote_acceptance((select current_revision_id from public.quotes where id = v_am),
    current_date, 'in_person', 'Client (test)');
end $$;
grant execute on function pg_temp.accept_amendment(uuid, numeric) to authenticated;

select pg_temp.accept_amendment(pg_temp.v('j2'), 100);
insert into ids (k, n) select 'c1', current_contract_amount from public.quotes where id = pg_temp.v('j2');
select ok(pg_temp.n('c1') > pg_temp.n('c0'), 'a first accepted amendment raises the contract');
select pg_temp.accept_amendment(pg_temp.v('j2'), 300);
insert into ids (k, n) select 'c2', current_contract_amount from public.quotes where id = pg_temp.v('j2');
select ok(pg_temp.n('c2') > pg_temp.n('c1'), 'a second accepted amendment raises it again');
select is(tests.error_detail($$ select public.record_quote_deposit(pg_temp.v('j2'), pg_temp.n('c2') + 1, current_date, 'cash', null) $$),
          'amount_exceeds_remaining', 'the cap is the latest contract');

insert into ids (k, id) select 'j2inv1', (public.create_invoice_from_quote(pg_temp.v('j2'), current_date + 30)).id;
insert into ids (k, id) select 'j2dep', public.record_quote_deposit(pg_temp.v('j2'), pg_temp.n('c1'), current_date, 'cash', null);
select isnt(pg_temp.v('j2dep'), null, 'an advance above the earlier contract fits the raised one');
select lives_ok($$ select public.cancel_invoice(pg_temp.v('j2inv1'), 'refaire') $$, 'the draft is abandoned');
insert into ids (k, id) select 'j2inv2', (public.create_invoice_from_quote(pg_temp.v('j2'), current_date + 30)).id;
select lives_ok($$ select public.issue_invoice(pg_temp.v('j2inv2'), true) $$, 'a new invoice is issued');
select is((select count(*)::int || '/' || min(invoice_id::text) from public.invoice_advance_allocations where payment_id = pg_temp.v('j2dep')),
          '1/' || pg_temp.v('j2inv2')::text, 'the draft-time advance is allocated once, to the issued invoice');

select * from finish();
