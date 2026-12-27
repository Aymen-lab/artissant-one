-- Settlement edge cases: traites (pending, collected, rejected), the shared cap on every payment path,
-- reversal after issue, issuance after partial and full settlement, a raising amendment on a draft invoice,
-- and a lowering amendment below the collected money (trop-perçu).
select plan(53);

create temp table ids (k text primary key, id uuid, n numeric);
grant all on ids to authenticated;
create function pg_temp.v(p_k text) returns uuid language sql as $$ select id from ids where k = p_k $$;
create function pg_temp.n(p_k text) returns numeric language sql as $$ select n from ids where k = p_k $$;
create function pg_temp.lines_of(p_quote uuid) returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'category', category, 'product_type', product_type, 'description', description,
    'width', width, 'height', height, 'width_mm', width_mm, 'height_mm', height_mm, 'length_mm', length_mm,
    'quantity', quantity, 'unit', unit, 'unit_price', unit_price) order by position), '[]'::jsonb)
  from public.quote_lines where quote_id = p_quote
$$;
-- An accepted root quote of 1000 HT + 19 % = 1190.000 TTC.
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
-- Creates, edits, offers and accepts an amendment; returns 'ok' or the error detail (the amendment is then withdrawn).
create function pg_temp.accept_amendment(p_root uuid, p_discount numeric, p_transport numeric) returns text language plpgsql as $$
declare v_am uuid; v_detail text;
begin
  v_am := (public.create_amendment(p_root)).id;
  perform public.update_quote_with_lines(q.id, q.customer_id, q.project_name, q.internal_notes, q.conditions,
    p_discount, p_transport, q.installation, q.tax_rate, pg_temp.lines_of(q.id), '{}'::jsonb)
  from public.quotes q where q.id = v_am;
  perform public.offer_quote_revision(v_am, 'email', current_date);
  begin
    perform public.record_quote_acceptance((select current_revision_id from public.quotes where id = v_am),
      current_date, 'in_person', 'Client (test)');
    return 'ok';
  exception when others then
    get stacked diagnostics v_detail = pg_exception_detail;
    perform public.withdraw_amendment(v_am, 'test');
    return coalesce(nullif(v_detail, ''), sqlstate);
  end;
end $$;
grant execute on function pg_temp.v(text), pg_temp.n(text), pg_temp.lines_of(uuid), pg_temp.new_job(text),
  pg_temp.accept_amendment(uuid, numeric, numeric) to authenticated;

update public.companies set tax_id = '1234567/A/M/000', address = coalesce(address, 'Rue de test, Tunis'),
  legal_name = coalesce(legal_name, name), default_tax = coalesce(default_tax, 19) where id = tests.id('company_a');
select tests.authenticate_as('owner@a.fixture.artissant.test');

-- ---------------------------------------------------------------- Job A: traites, cap on every path, full settlement
insert into ids (k, id) select 'a', pg_temp.new_job('Job A');
insert into ids (k, id) select 't1', public.record_quote_deposit(pg_temp.v('a'), 400, current_date, 'traite', null, 'T-1', 'BIAT', current_date + 30);
select is((select status from public.payments where id = pg_temp.v('t1')), 'pending', 'a traite is recorded pending');
select is(tests.error_detail($$ select public.record_quote_deposit(pg_temp.v('a'), 791, current_date, 'cash', null) $$),
          'amount_exceeds_remaining', 'a pending traite counts toward the cap');
select lives_ok($$ select public.confirm_payment_collection(pg_temp.v('t1'), current_date) $$, 'the traite is collected');
select is((select status from public.payments where id = pg_temp.v('t1')), 'collected', 'pending -> collected');

insert into ids (k, id) select 't2', public.record_quote_deposit(pg_temp.v('a'), 300, current_date, 'traite', null, 'T-2', 'BIAT', current_date + 30);
select is(tests.error_detail($$ select public.record_quote_deposit(pg_temp.v('a'), 491, current_date, 'cash', null) $$),
          'amount_exceeds_remaining', 'collected and pending traites together reach the cap');
select lives_ok($$ select public.reject_payment(pg_temp.v('t2'), current_date, 'impayée') $$, 'the second traite is rejected');
select is((select status from public.payments where id = pg_temp.v('t2')), 'rejected', 'pending -> rejected');
insert into ids (k, id) select 'cashA', public.record_quote_deposit(pg_temp.v('a'), 590, current_date, 'cash', null);
select isnt(pg_temp.v('cashA'), null, 'the rejected traite frees the cap (590 now fits, 491 did not)');

-- 200 left. A draft invoice and a pending traite of 150 leave 50.
insert into ids (k, id) select 'invA', (public.create_invoice_from_quote(pg_temp.v('a'), current_date + 30)).id;
insert into ids (k, id) select 't3', public.record_quote_deposit(pg_temp.v('a'), 150, current_date, 'traite', null, 'T-3', 'BIAT', current_date + 30);
select is(tests.error_detail($$ select public.create_payment(pg_temp.v('invA'), 51, current_date, 'cash') $$),
          'amount_exceeds_remaining', 'create_payment: refused above the shared cap');
select is(tests.error_detail($$ select public.record_quote_deposit(pg_temp.v('a'), 51, current_date, 'cash', null) $$),
          'amount_exceeds_remaining', 'record_quote_deposit: refused above the shared cap');
select is(tests.error_detail($$ select public.update_payment(pg_temp.v('t3'), 201, current_date, 'traite', null) $$),
          'amount_exceeds_remaining', 'update_payment: an amount increase above the cap is refused');
select lives_ok($$ select public.update_payment(pg_temp.v('t3'), 200, current_date, 'traite', null) $$,
                'update_payment: an increase up to the cap is accepted');
select lives_ok($$ select public.confirm_payment_collection(pg_temp.v('t3'), current_date) $$,
                'confirming a counted pending traite never exceeds the cap');

-- Full settlement before issue.
select lives_ok($$ select public.issue_invoice(pg_temp.v('invA'), true) $$, 'the fully settled job is invoiced');
select is((select status::text || '/' || paid::text || '/' || balance::text from public.invoices where id = pg_temp.v('invA')),
          'paid/1190.000/0.000', 'full settlement: paid, balance 0');
select is((select count(*)::int || '/' || count(distinct payment_id)::int || '/' || sum(amount)::text
           from public.invoice_advance_allocations where invoice_id = pg_temp.v('invA')),
          '3/3/1190.000', 'the three collected advances are allocated once each');
select is(tests.error_detail($$ select public.revert_payment_collection(pg_temp.v('t1'), 'erreur') $$),
          'allocated_to_issued_invoice', 'an allocated traite cannot be un-collected');

-- ---------------------------------------------------------------- Job B: partial settlement, reversal after issue
insert into ids (k, id) select 'b', pg_temp.new_job('Job B');
insert into ids (k, id) select 'cashB', public.record_quote_deposit(pg_temp.v('b'), 300, current_date, 'cash', null);
insert into ids (k, id) select 'tB', public.record_quote_deposit(pg_temp.v('b'), 200, current_date, 'traite', null, 'T-B', 'BIAT', current_date + 30);
insert into ids (k, id) select 'invB', (public.create_invoice_from_quote(pg_temp.v('b'), current_date + 30)).id;
select lives_ok($$ select public.issue_invoice(pg_temp.v('invB'), true) $$, 'a partially settled job is invoiced');
select is((select status::text || '/' || paid::text || '/' || balance::text from public.invoices where id = pg_temp.v('invB')),
          'partial/300.000/890.000', 'partial settlement: balance = contract - collected');
select is((select count(*)::int || '/' || sum(amount)::text from public.invoice_advance_allocations where invoice_id = pg_temp.v('invB')),
          '1/300.000', 'only the collected advance is allocated');
select lives_ok($$ select public.reverse_payment(pg_temp.v('cashB'), 'montant erroné', '{"amount":"250","method":"cash"}'::jsonb) $$,
                'the allocated advance is reversed with a replacement');
select is((select count(*)::int || '/' || sum(amount)::text from public.invoice_advance_allocations where invoice_id = pg_temp.v('invB') and released_at is null),
          '1/250.000', 'the replacement replaces the allocation, once');
select is((select count(*)::int || '/' || sum(amount)::text from public.invoice_advance_allocations
           where invoice_id = pg_temp.v('invB') and source = 'issue'),
          '1/300.000', 'the deduction recorded at issue (the document) is unchanged by the reversal');
select throws_ok($$ delete from public.invoice_advance_allocations where invoice_id = pg_temp.v('invB') $$, '42501', null,
                 'allocations cannot be deleted by a user');
select is((select paid::text || '/' || balance::text from public.invoices where id = pg_temp.v('invB')),
          '250.000/940.000', 'paid and balance follow the correction');
select lives_ok($$ select public.confirm_payment_collection(pg_temp.v('tB'), current_date) $$, 'the traite is collected after issue');
select is((select count(*)::int || '/' || sum(amount)::text from public.invoice_advance_allocations where invoice_id = pg_temp.v('invB') and released_at is null),
          '2/450.000', 'the late traite is allocated once');
select is(tests.error_detail($$ select public.revert_payment_collection(pg_temp.v('tB'), 'erreur') $$),
          'allocated_to_issued_invoice', 'the allocated late traite cannot be un-collected');

-- ---------------------------------------------------------------- Job C: raising amendment on a draft invoice
insert into ids (k, id) select 'c', pg_temp.new_job('Job C');
select public.record_quote_deposit(pg_temp.v('c'), 500, current_date, 'cash', null);
insert into ids (k, id) select 'invC', (public.create_invoice_from_quote(pg_temp.v('c'), current_date + 30)).id;
select is(pg_temp.accept_amendment(pg_temp.v('c'), 0, 200), 'ok', 'a raising amendment is accepted after a partial payment');
insert into ids (k, n) select 'C1', current_contract_amount from public.quotes where id = pg_temp.v('c');
select is((select total from public.invoices where id = pg_temp.v('invC')), pg_temp.n('C1'),
          'the draft invoice follows the raised contract');
select lives_ok($$ select public.record_quote_deposit(pg_temp.v('c'), pg_temp.n('C1') - 500, current_date, 'cash', null) $$,
                'the cap is raised: the new remainder fits (above the old one)');

-- ---------------------------------------------------------------- Trop-perçu (owner decision 2026-12-26)
-- Collected 1000 on a 1190 contract lowered to 595: the excess (405) is a customer liability; the invoice
-- applies 595, payments are untouched, issuance is allowed.
create function pg_temp.payments_of(p_quote uuid) returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'amount', amount, 'status', status, 'type', payment_type) order by id), '[]'::jsonb)
  from public.payments where quote_id = p_quote
$$;
grant execute on function pg_temp.payments_of(uuid) to authenticated;

-- (a) No invoice yet.
insert into ids (k, id) select 'd', pg_temp.new_job('Job D');
select public.record_quote_deposit(pg_temp.v('d'), 1000, current_date, 'cash', null);
create temp table snap_d as select pg_temp.payments_of(pg_temp.v('d')) as p;
grant all on snap_d to authenticated;
select is(pg_temp.accept_amendment(pg_temp.v('d'), 500, 0), 'ok', '(a) an amendment below the collected money is accepted');
select is((select current_contract_amount from public.quotes where id = pg_temp.v('d')), 595.000, '(a) the contract is 595');
select is((select (metadata->>'overpayment')::numeric from public.document_events
           where document_id = pg_temp.v('d') and event_type = 'overpayment_recorded'), 405.000,
          '(a) the acceptance logs the 405 trop-perçu');
insert into ids (k, id) select 'invD', (public.create_invoice_from_quote(pg_temp.v('d'), current_date + 30)).id;
select is((select concat_ws('/', total, paid, balance, status) from public.invoices where id = pg_temp.v('invD')),
          '595.000/595.000/0.000/paid', '(a) the invoice applies 595, balance 0');
select lives_ok($$ select public.issue_invoice(pg_temp.v('invD'), true) $$, '(a) an over-collected invoice is issued');
select matches((select invoice_number from public.invoices where id = pg_temp.v('invD')), '^FAC-', '(a) with its number');
select is((select count(*)::int || '/' || sum(amount)::text from public.invoice_advance_allocations where invoice_id = pg_temp.v('invD')),
          '1/595.000', '(a) the allocation is capped at the invoice total');
select is((select (metadata->>'overpayment')::numeric from public.document_events
           where document_id = pg_temp.v('invD') and event_type = 'issued'), 405.000, '(a) issuance logs the 405 trop-perçu');
select is(pg_temp.payments_of(pg_temp.v('d')), (select p from snap_d), '(a) the historical payments are untouched');
select is(tests.error_detail($$ select public.create_payment(pg_temp.v('invD'), 1, current_date, 'cash') $$),
          'amount_exceeds_remaining', '(a) no new money while over-collected');

-- (b) Existing draft invoice, plus a pending cheque (190, the most the 1190 cap allowed).
insert into ids (k, id) select 'e', pg_temp.new_job('Job E');
select public.record_quote_deposit(pg_temp.v('e'), 1000, current_date, 'cash', null);
insert into ids (k, id) select 'chqE', public.record_quote_deposit(pg_temp.v('e'), 190, current_date, 'cheque', null, 'C-E', 'BIAT', current_date + 10);
insert into ids (k, id) select 'invE', (public.create_invoice_from_quote(pg_temp.v('e'), current_date + 30)).id;
select is(pg_temp.accept_amendment(pg_temp.v('e'), 500, 0), 'ok', '(b) the lowering amendment is accepted with a draft open');
select is((select concat_ws('/', total, paid, balance, status) from public.invoices where id = pg_temp.v('invE')),
          '595.000/595.000/0.000/paid', '(b) the draft is rebuilt to 595, paid capped');
select is((select status from public.payments where id = pg_temp.v('chqE')), 'pending', '(b) the pending cheque is not collected');
select is(tests.error_detail($$ select public.record_quote_deposit(pg_temp.v('e'), 1, current_date, 'cash', null) $$),
          'amount_exceeds_remaining', '(b) no new advance while over-collected');
select lives_ok($$ select public.issue_invoice(pg_temp.v('invE'), true) $$, '(b) the rebuilt draft is issued');
select is((select concat_ws('/', total, paid, balance) from public.invoices where id = pg_temp.v('invE')),
          '595.000/595.000/0.000', '(b) issued at 595, nothing outstanding');

-- (c) Issued invoice: the amendment is refused and the invoice is untouched.
insert into ids (k, id) select 'f', pg_temp.new_job('Job F');
select public.record_quote_deposit(pg_temp.v('f'), 1000, current_date, 'cash', null);
insert into ids (k, id) select 'invF', (public.create_invoice_from_quote(pg_temp.v('f'), current_date + 30)).id;
select public.issue_invoice(pg_temp.v('invF'), true);
create temp table snap_f as
  select (select to_jsonb(i) from public.invoices i where i.id = pg_temp.v('invF')) as inv,
         (select jsonb_agg(to_jsonb(l) order by l.position) from public.invoice_lines l where l.invoice_id = pg_temp.v('invF')) as lines;
grant all on snap_f to authenticated;
select is(tests.error_detail($$ select public.create_amendment(pg_temp.v('f')) $$), 'final_invoice_issued',
          '(c) no amendment once the final invoice is issued');
select is((select to_jsonb(i) from public.invoices i where i.id = pg_temp.v('invF')), (select inv from snap_f),
          '(c) the issued invoice row (snapshots included) is unchanged');
select is((select jsonb_agg(to_jsonb(l) order by l.position) from public.invoice_lines l where l.invoice_id = pg_temp.v('invF')),
          (select lines from snap_f), '(c) the issued invoice lines are unchanged');

-- Tenant isolation.
select tests.clear_authentication();
select tests.authenticate_as('owner@b.fixture.artissant.test');
select is((select count(*)::int from public.invoices where id in (pg_temp.v('invD'), pg_temp.v('invE'))), 0,
          'another company cannot see the over-collected invoices');
select is(tests.attempt($$ select public.create_payment(pg_temp.v('invD'), 1, current_date, 'cash') $$), 'not_found',
          'another company cannot pay into them');
select is(tests.attempt($$ select public.create_amendment(pg_temp.v('d')) $$), 'not_found',
          'another company cannot amend the job');
select tests.clear_authentication();

select * from finish();
