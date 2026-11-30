-- T051 (US3, FR-029–FR-034, AS-007, AS-008): acceptance only of the current offered revision; the date
-- defaults to today and may be in the past; actor and recording time are automatic; an expired offer needs a
-- reconfirmation of unchanged terms; a changed expired offer cannot be accepted. Also deposits after acceptance
-- and the acceptance-evidence storage folder per company.
select plan(34);

-- Helper for this file: a 1190.000 TTC quote offered on p_sent_on, valid until p_valid_until.
create function tests.t41_offered(p_label text, p_sent_on date, p_valid_until date) returns uuid language plpgsql as $$
declare v_quote uuid;
begin
  v_quote := (public.create_quote_with_lines(tests.id('company_a'), tests.id('customer_a'), p_label, null, null,
    0, 0, 0, 19, null, 'initial', null, '[{"unit":"piece","quantity":1,"unit_price":1000}]'::jsonb,
    jsonb_build_object('valid_until', p_valid_until))).id;
  return (public.offer_quote_revision(v_quote, 'whatsapp', p_sent_on)).id;
end $$;
grant execute on function tests.t41_offered(text, date, date) to authenticated;

select tests.authenticate_as('sales@a.fixture.artissant.test');
select set_config('t41.rev', tests.t41_offered('Accepte aujourd''hui', current_date - 10, current_date + 20)::text, true);
select set_config('t41.quote', (select quote_id::text from public.quote_revisions where id = current_setting('t41.rev')::uuid), true);

-- Required data and plausible dates.
select is(tests.error_detail(format($sql$select public.record_quote_acceptance(%L::uuid, null, null, 'M. Ben Salah')$sql$, current_setting('t41.rev'))), 'invalid_state', 'the acceptance method is required');
select is(tests.error_detail(format($sql$select public.record_quote_acceptance(%L::uuid, null, 'signature_electronique', 'M. Ben Salah')$sql$, current_setting('t41.rev'))), 'invalid_state', 'only the supported methods are accepted');
select is(tests.error_detail(format($sql$select public.record_quote_acceptance(%L::uuid, null, 'whatsapp', '  ')$sql$, current_setting('t41.rev'))), 'invalid_state', 'the accepting person is required');
select is(tests.error_detail(format($sql$select public.record_quote_acceptance(%L::uuid, current_date + 1, 'whatsapp', 'M. Ben Salah')$sql$, current_setting('t41.rev'))), 'invalid_state', 'the acceptance date cannot be in the future');
select is(tests.error_detail(format($sql$select public.record_quote_acceptance(%L::uuid, current_date - 11, 'whatsapp', 'M. Ben Salah')$sql$, current_setting('t41.rev'))), 'invalid_state', 'the acceptance date cannot precede the offer');
select is(tests.error_detail(format($sql$select public.record_quote_acceptance(%L::uuid, null, 'whatsapp', 'M. Ben Salah', null, %L)$sql$, current_setting('t41.rev'), tests.id('company_b') || '/x/preuve.jpg')),
  'invalid_state', 'evidence must sit in the company''s own folder');
select is(tests.events_written(format($sql$select public.record_quote_acceptance(%L::uuid, null, 'whatsapp', 'M. Ben Salah')$sql$, current_setting('t41.rev'))), 1,
  'record_quote_acceptance writes exactly one audit event');

-- Accepted with defaults: today, actor and timestamp automatic.
select set_config('t41.acc', (public.record_quote_acceptance(current_setting('t41.rev')::uuid, null, 'signed_paper', '  M. Ben Salah ', 'Signé sur place',
  tests.id('company_a') || '/' || current_setting('t41.quote') || '/bon.jpg')).id::text, true);
select is((select concat_ws('|', acceptance_date = current_date, method, accepting_person, notes, recorded_by = tests.id('sales_a'), was_expired)
             from public.quote_acceptances where id = current_setting('t41.acc')::uuid),
  't|signed_paper|M. Ben Salah|Signé sur place|t|f', 'date defaults to today; person, notes and recording user are stored');
select ok((select recorded_at between now() - interval '1 minute' and now() from public.quote_acceptances where id = current_setting('t41.acc')::uuid),
  'recorded_at is the system time, distinct from the business date');
select is((select concat_ws('|', q.status, q.accepted_revision_id::text = current_setting('t41.rev'), q.current_contract_amount, r.status)
             from public.quotes q join public.quote_revisions r on r.id = current_setting('t41.rev')::uuid where q.id = current_setting('t41.quote')::uuid),
  'accepted|t|1190.000|accepted', 'the quote is accepted on that revision with its contract amount');
select is(tests.error_detail(format($sql$select public.record_quote_acceptance(%L::uuid, null, 'phone', 'X')$sql$, current_setting('t41.rev'))), 'quote_not_offered', 'a revision is accepted only once');
select is(tests.error_detail(format($sql$select public.start_quote_revision(%L::uuid)$sql$, current_setting('t41.quote'))), 'invalid_state', 'an accepted quote cannot be reopened');

-- Past acceptance dates are allowed.
select set_config('t41.rev_past', tests.t41_offered('Accepte la semaine derniere', current_date - 10, current_date + 20)::text, true);
select is((public.record_quote_acceptance(current_setting('t41.rev_past')::uuid, current_date - 7, 'phone', 'Mme Trabelsi')).acceptance_date, current_date - 7,
  'a historical acceptance date is kept');
-- The validity day itself is not expired.
select set_config('t41.rev_last_day', tests.t41_offered('Dernier jour', current_date - 10, current_date)::text, true);
select is((public.record_quote_acceptance(current_setting('t41.rev_last_day')::uuid, null, 'email', 'M. Gharbi')).was_expired, false,
  'acceptance on the validity date is not expired');

-- Only the current offered revision: superseded and rejected ones are refused.
select set_config('t41.rev_old', tests.t41_offered('Revise', current_date - 5, current_date + 20)::text, true);
select public.start_quote_revision((select quote_id from public.quote_revisions where id = current_setting('t41.rev_old')::uuid));
select public.offer_quote_revision((select quote_id from public.quote_revisions where id = current_setting('t41.rev_old')::uuid), 'email', current_date);
select is(tests.error_detail(format($sql$select public.record_quote_acceptance(%L::uuid, null, 'phone', 'X')$sql$, current_setting('t41.rev_old'))), 'quote_not_offered', 'a superseded revision cannot be accepted');
select is(tests.error_detail($sql$select public.record_quote_acceptance((select current_revision_id from public.quotes where id = tests.id('quote_a_rejected')), null, 'phone', 'X')$sql$),
  'quote_not_offered', 'a rejected revision cannot be accepted');

-- AS-007: an expired offer with unchanged terms needs an explicit reconfirmation.
select set_config('t41.rev_exp', tests.t41_offered('Expire', current_date - 20, current_date - 5)::text, true);
select is(tests.error_detail(format($sql$select public.record_quote_acceptance(%L::uuid, null, 'phone', 'M. Jaziri')$sql$, current_setting('t41.rev_exp'))),
  'quote_expired_requires_reconfirmation', 'an expired offer is never silently accepted');
select is(tests.error_detail(format($sql$select public.record_quote_acceptance(%L::uuid, null, 'phone', 'M. Jaziri', null, null, current_date, null)$sql$, current_setting('t41.rev_exp'))),
  'quote_expired_requires_reconfirmation', 'the reconfirmation method is required');
select is(tests.error_detail(format($sql$select public.record_quote_acceptance(%L::uuid, null, 'phone', 'M. Jaziri', null, null, current_date - 6, 'phone')$sql$, current_setting('t41.rev_exp'))),
  'quote_expired_requires_reconfirmation', 'the reconfirmation must come after the expiry');
select is(tests.error_detail(format($sql$select public.record_quote_acceptance(%L::uuid, current_date - 8, 'phone', 'M. Jaziri')$sql$, current_setting('t41.rev_exp'))),
  'ok', 'an acceptance dated before the expiry needs no reconfirmation');
select set_config('t41.acc_exp', (public.record_quote_acceptance(current_setting('t41.rev_exp')::uuid, null, 'phone', 'M. Jaziri', null, null, current_date - 1, 'whatsapp')).id::text, true);
select is((select concat_ws('|', a.was_expired, a.reconfirmed_on = current_date - 1, a.reconfirmation_method, r.valid_until = current_date - 5)
             from public.quote_acceptances a join public.quote_revisions r on r.id = a.revision_id where a.id = current_setting('t41.acc_exp')::uuid),
  't|t|whatsapp|t', 'expiry and reconfirmation evidence are both kept');

-- AS-008: the offer expired and the price changed: the old revision cannot be accepted; the new one can.
select set_config('t41.rev_chg', tests.t41_offered('Prix change', current_date - 20, current_date - 5)::text, true);
select set_config('t41.q_chg', (select quote_id::text from public.quote_revisions where id = current_setting('t41.rev_chg')::uuid), true);
select public.start_quote_revision(current_setting('t41.q_chg')::uuid);
select is(tests.error_detail(format($sql$select public.record_quote_acceptance(%L::uuid, null, 'phone', 'X', null, null, current_date, 'phone')$sql$, current_setting('t41.rev_chg'))),
  'invalid_state', 'while an unchanged revision is being prepared, it must be sent first');
select public.update_quote_with_lines(current_setting('t41.q_chg')::uuid, tests.id('customer_a'), 'Prix change', null, null, 0, 0, 0, 19,
  '[{"unit":"piece","quantity":1,"unit_price":1100}]'::jsonb, jsonb_build_object('valid_until', current_date + 30));
select is(tests.error_detail(format($sql$select public.record_quote_acceptance(%L::uuid, null, 'phone', 'X', null, null, current_date, 'phone')$sql$, current_setting('t41.rev_chg'))),
  'terms_changed_requires_revision', 'a changed expired offer cannot be accepted, even with a reconfirmation');
select set_config('t41.rev_new', (public.offer_quote_revision(current_setting('t41.q_chg')::uuid, 'whatsapp', current_date)).id::text, true);
select is((select concat_ws('|', (public.record_quote_acceptance(current_setting('t41.rev_new')::uuid, null, 'whatsapp', 'X')).was_expired, 'ok')), 'f|ok',
  'the new revision is offered and accepted');
select is((select current_contract_amount from public.quotes where id = current_setting('t41.q_chg')::uuid), 1309.000::numeric, 'the contract amount is the new revision total');

-- Acceptance records are immutable.
select tests.clear_authentication();
select is(tests.error_detail(format($sql$update public.quote_acceptances set accepting_person = 'Autre' where id = %L$sql$, current_setting('t41.acc'))), 'invalid_state', 'an acceptance cannot be changed');
select is(tests.error_detail(format($sql$delete from public.quote_acceptances where id = %L$sql$, current_setting('t41.acc'))), 'invalid_state', 'an acceptance cannot be deleted');
select is(tests.error_detail(format($sql$update public.quotes set status = 'accepted' where id = %L$sql$, tests.id('quote_a_sent'))), 'invalid_state', 'a quote cannot become accepted without an acceptance record');

-- Deposits require the acceptance (owner/admin only, unchanged roles).
select tests.authenticate_as('owner@a.fixture.artissant.test');
select is(tests.error_detail(format($sql$select public.record_quote_deposit(%L::uuid, 300, current_date, 'Espèces')$sql$, current_setting('t41.quote'))), 'ok', 'a deposit is recorded on the accepted quote');
select is(tests.error_detail($sql$select public.record_quote_deposit(tests.id('quote_a_sent'), 300, current_date, 'Espèces')$sql$), 'invalid_state', 'no deposit on an offered quote');

-- Evidence storage: private bucket, one folder per company (bucket metadata is checked as postgres below).
select is(tests.error_detail(format($sql$insert into storage.objects (bucket_id, name, owner) values ('acceptance-evidence', %L, auth.uid())$sql$, tests.id('company_a') || '/q/preuve.jpg')),
  'ok', 'a member uploads evidence into the company folder');
select isnt(tests.error_detail(format($sql$insert into storage.objects (bucket_id, name, owner) values ('acceptance-evidence', %L, auth.uid())$sql$, tests.id('company_b') || '/q/preuve.jpg')),
  'ok', 'a member cannot upload into another company''s folder');
select tests.clear_authentication();
select is((select public from storage.buckets where id = 'acceptance-evidence'), false, 'the acceptance-evidence bucket is private');

-- Existing data on the test project: every accepted quote carries an acceptance record.
select is((select count(*)::int from public.quotes where status = 'accepted' and accepted_revision_id is null), 0,
  'every accepted quote has an acceptance (legacy backfill for history)');

select * from finish();
