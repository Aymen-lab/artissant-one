-- T052 (Phase 3, US4): payment instruments. Cash/transfer/card are collected, cheque/traite are pending
-- with an expected date; confirm/reject/void apply to pending only; reverse applies to collected only and
-- creates a linked correction; balances count collected money only (AS-002, AS-003, AS-004, FR-035–FR-043).
create function tests.detail_of(p_sql text) returns text language plpgsql as $$
declare v_detail text;
begin
  begin
    execute p_sql;
    raise exception 'ok' using errcode = 'TS003';
  exception when sqlstate 'TS003' then
    return 'ok';
  end;
exception when others then
  get stacked diagnostics v_detail = pg_exception_detail;
  return coalesce(nullif(v_detail, ''), 'error');
end $$;
grant execute on function tests.detail_of(text) to authenticated;

select plan(30);

select tests.authenticate_as('owner@a.fixture.artissant.test');

-- Migration of existing rows
select is((select status from public.payments where id = tests.id('payment_a')), 'collected', 'existing payments become collected');
select is((select method from public.payments where id = tests.id('payment_a')), 'transfer', 'free-text methods map to the launch codes');
select is((select method_legacy from public.payments where id = tests.id('payment_a')), 'Virement bancaire', 'the original text is kept');
select is((select collected_at from public.payments where id = tests.id('payment_a')), current_date, 'collected_at equals the business date for existing rows');

-- Immediate methods
create temp table ids (k text primary key, id uuid);
grant all on ids to authenticated;
insert into ids select 'cash', (public.create_payment(tests.id('invoice_a_unpaid'), 100, current_date, 'Espèces', null)).id;
select is((select status from public.payments where id = (select id from ids where k = 'cash')), 'collected', 'cash is collected immediately');
select is((select paid from public.invoices where id = tests.id('invoice_a_unpaid')), 100.000, 'collected cash reduces the balance');

-- Pending instruments
select is(tests.detail_of($$ select public.create_payment(tests.id('invoice_a_unpaid'), 200, current_date, 'Chèque', null) $$),
          'invalid_state', 'a cheque needs an expected collection date');
insert into ids select 'cheque', (public.create_payment(tests.id('invoice_a_unpaid'), 200, current_date, 'cheque', null,
                                                         'BIAT 0912337', 'BIAT', current_date + 2)).id;
select is((select status from public.payments where id = (select id from ids where k = 'cheque')), 'pending', 'a cheque starts pending');
select is((select reference from public.payments where id = (select id from ids where k = 'cheque')), 'BIAT 0912337', 'reference stored');
select is((select paid from public.invoices where id = tests.id('invoice_a_unpaid')), 100.000, 'a pending cheque does not reduce the balance');
select is((select pending_amount from public.v_payment_effects where id = (select id from ids where k = 'cheque')), 200.000, 'v_payment_effects reports it as pending');

select is(tests.detail_of($$ select public.update_payment((select id from ids where k = 'cash'), 90, current_date, 'cash', null) $$),
          'payment_not_pending', 'a collected payment cannot be edited in place');
select is(tests.detail_of($$ select public.void_payment((select id from ids where k = 'cash'), 'oops') $$),
          'payment_not_pending', 'a collected payment cannot be voided');
select is(tests.detail_of($$ select public.reverse_payment((select id from ids where k = 'cheque'), 'oops', null) $$),
          'payment_not_collected', 'a pending payment cannot be reversed');

select is(tests.events_written($$ select public.confirm_payment_collection((select id from ids where k = 'cheque'), current_date + 2) $$), 1,
          'confirming collection writes one event');
select lives_ok($$ select public.confirm_payment_collection((select id from ids where k = 'cheque'), current_date + 2) $$, 'confirming');
select is((select paid from public.invoices where id = tests.id('invoice_a_unpaid')), 300.000, 'a collected cheque reduces the balance');
select is(tests.detail_of($$ select public.reject_payment((select id from ids where k = 'cheque'), current_date, 'Sans provision') $$),
          'payment_not_pending', 'a collected cheque cannot be rejected');

-- Rejection keeps history and returns the amount to uncovered
insert into ids select 'traite', (public.create_payment(tests.id('invoice_a_unpaid'), 150, current_date, 'traite', null, 'T-1', 'BNA', current_date + 30)).id;
select lives_ok($$ select public.reject_payment((select id from ids where k = 'traite'), current_date, 'Rejetée par la banque') $$, 'a pending traite is rejected');
select is((select status || ' / ' || rejection_reason from public.payments where id = (select id from ids where k = 'traite')),
          'rejected / Rejetée par la banque', 'the rejection stays visible with its reason');
select is((select paid from public.invoices where id = tests.id('invoice_a_unpaid')), 300.000, 'a rejected traite has no effect');

-- Void is pending-only
insert into ids select 'void', (public.create_payment(tests.id('invoice_a_unpaid'), 50, current_date, 'cheque', null, 'C-2', null, current_date + 5)).id;
select lives_ok($$ select public.void_payment((select id from ids where k = 'void'), 'Saisi par erreur') $$, 'a pending cheque can be voided');
select is((select status from public.payments where id = (select id from ids where k = 'void')), 'voided', 'voided');

-- Reversal with replacement: one event, linked rows, balance corrected
select is(tests.events_written($$ select public.reverse_payment((select id from ids where k = 'cash'), 'Montant mal saisi', '{"amount": 80, "method": "cash"}'::jsonb) $$), 1,
          'a reversal with replacement writes exactly one event');
select lives_ok($$ select public.reverse_payment((select id from ids where k = 'cash'), 'Montant mal saisi', '{"amount": 80, "method": "cash"}'::jsonb) $$, 'reverse');
select is((select status from public.payments where id = (select id from ids where k = 'cash')), 'reversed', 'the original is reversed');
select is((select count(*)::int from public.payment_corrections where payment_id = (select id from ids where k = 'cash')), 1, 'one correction record');
select is((select paid from public.invoices where id = tests.id('invoice_a_unpaid')), 280.000, 'balance uses the replacement amount (80 + 200)');

-- Advances on accepted work: mixed methods, cap counts collected and pending
select lives_ok($$ select public.record_quote_deposit(tests.id('quote_a_accepted_open'), 1000, current_date, 'cash', null) $$, 'cash advance');
select is(tests.detail_of($$ select public.record_quote_deposit(tests.id('quote_a_accepted_open'), 1500, current_date, 'cheque', null, 'C-9', 'BIAT', current_date + 3) $$),
          'amount_exceeds_remaining', 'pending and collected advances together cannot exceed the contract');

select tests.clear_authentication();
select * from finish();
