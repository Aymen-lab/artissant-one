-- T050 (US3, FR-026–FR-028): offering freezes a snapshot of the customer-visible content; offered and
-- rejected revisions are immutable; start_quote_revision opens draft n+1; the next offer supersedes the prior
-- offered revision; internal notes never enter a snapshot; method and date of communication are required.
select plan(38);

select tests.authenticate_as('sales@a.fixture.artissant.test');
select set_config('t40.q', (public.create_quote_with_lines(tests.id('company_a'), tests.id('customer_a'), 'Villa', 'Marge interne 40', 'Paiement a la pose',
  0, 0, 0, 19, null, 'initial', null,
  '[{"unit":"m2","width_mm":1200,"height_mm":1400,"quantity":1,"unit_price":500,"location_label":"Salon"}]'::jsonb,
  '{"internal_site_notes":"Code porte 4321","customer_notes":"Pose comprise","advance_request_mode":"percent","advance_request_value":30}'::jsonb)).id::text, true);

-- Method and date are required, and the date cannot be in the future (FR-027).
select is(tests.error_detail(format($sql$select public.offer_quote_revision(%L::uuid, null, current_date)$sql$, current_setting('t40.q'))), 'invalid_state', 'the communication method is required');
select is(tests.error_detail(format($sql$select public.offer_quote_revision(%L::uuid, 'pigeon', current_date)$sql$, current_setting('t40.q'))), 'invalid_state', 'an unknown method is rejected');
select is(tests.error_detail(format($sql$select public.offer_quote_revision(%L::uuid, 'whatsapp', null)$sql$, current_setting('t40.q'))), 'invalid_state', 'the communication date is required');
select is(tests.error_detail(format($sql$select public.offer_quote_revision(%L::uuid, 'whatsapp', current_date + 1)$sql$, current_setting('t40.q'))), 'invalid_state', 'the communication date cannot be in the future');
select is(tests.error_detail($sql$select public.offer_quote_revision((public.create_quote_with_lines(tests.id('company_a'), tests.id('customer_a'), 'Vide', null, null, 0, 0, 0, 19, null, 'initial', null, '[{"unit":"piece","quantity":1,"unit_price":0}]'::jsonb)).id, 'whatsapp', current_date)$sql$),
  'invalid_state', 'a quote with a zero total cannot be offered');
select is(tests.error_detail($sql$select public.offer_quote_revision((public.create_quote_with_lines(tests.id('company_a'), tests.id('customer_a'), 'Perime', null, null, 0, 0, 0, 19, null, 'initial', null, '[{"unit":"piece","quantity":1,"unit_price":10}]'::jsonb, '{"valid_until":"2020-01-31"}'::jsonb)).id, 'whatsapp', current_date)$sql$),
  'invalid_state', 'a quote whose validity is already over cannot be offered');
select is(tests.events_written(format($sql$select public.offer_quote_revision(%L::uuid, 'whatsapp', current_date - 2)$sql$, current_setting('t40.q'))), 1,
  'offer_quote_revision writes exactly one audit event');

-- R1 is frozen.
select set_config('t40.r1', (public.offer_quote_revision(current_setting('t40.q')::uuid, 'whatsapp', current_date - 2)).id::text, true);
select is((select concat_ws('|', status, current_revision_id::text = current_setting('t40.r1')) from public.quotes where id = current_setting('t40.q')::uuid),
  'sent|t', 'the live quote is sent and points to R1');
select is((select concat_ws('|', revision_no, status, kind, communicated_method, communicated_on = current_date - 2, created_by = tests.id('sales_a'), backfilled)
             from public.quote_revisions where id = current_setting('t40.r1')::uuid),
  '1|offered|base|whatsapp|t|t|f', 'R1 records number, method, business date and author');
select ok((select snapshot::text not like '%Marge interne%' and snapshot::text not like '%Code porte%' from public.quote_revisions where id = current_setting('t40.r1')::uuid),
  'internal and site notes are not in the snapshot');
select is((select snapshot->'terms'->>'customer_notes' from public.quote_revisions where id = current_setting('t40.r1')::uuid), 'Pose comprise', 'customer notes are in the snapshot');
select is((select snapshot->'terms'->>'conditions' from public.quote_revisions where id = current_setting('t40.r1')::uuid), 'Paiement a la pose', 'conditions are in the snapshot');
select is((select snapshot->'terms'->'lines'->0->>'width_mm' || 'x' || (snapshot->'terms'->'lines'->0->>'height_mm') || ' ' || (snapshot->'terms'->'lines'->0->>'location_label')
             from public.quote_revisions where id = current_setting('t40.r1')::uuid), '1200.000x1400.000 Salon', 'lines are frozen with their mm dimensions');
select is((select (snapshot->'terms'->'totals'->>'total')::numeric = totals_ttc and totals_ttc = 999.600 from public.quote_revisions where id = current_setting('t40.r1')::uuid),
  true, 'totals are frozen (1.68 m2 x 500 + 19 % = 999.600)');
select is((select (snapshot->'terms'->'advance_request'->>'amount')::numeric from public.quote_revisions where id = current_setting('t40.r1')::uuid), 299.880::numeric,
  'the advance request is frozen');
select is((select concat_ws('|', snapshot->'issuer'->>'name', snapshot->'customer'->>'name', snapshot->'terms'->>'valid_until' = (current_date + 30)::text)
             from public.quote_revisions where id = current_setting('t40.r1')::uuid),
  'Atelier A (fixture)|Client A (fixture)|t', 'issuer, customer and validity are frozen');

-- Offered content is immutable, in the revision and in the live row.
select is(tests.error_detail(format($sql$select public.update_quote_with_lines(%L::uuid, tests.id('customer_a'), 'X', null, null, 0, 0, 0, 19, '[{"unit":"piece","quantity":1,"unit_price":10}]'::jsonb)$sql$, current_setting('t40.q'))),
  'invalid_state', 'an offered quote cannot be edited in place');
select is(tests.error_detail(format($sql$select public.offer_quote_revision(%L::uuid, 'email', current_date)$sql$, current_setting('t40.q'))), 'invalid_state', 'an offered quote cannot be offered again');
select is(tests.error_detail(format($sql$select public.start_quote_revision(%L::uuid)$sql$, current_setting('t40.q'))), 'ok', 'an offered quote can be revised');
select tests.clear_authentication();
select is(tests.error_detail(format($sql$update public.quote_revisions set snapshot = '{}'::jsonb where id = %L$sql$, current_setting('t40.r1'))), 'invalid_state', 'the snapshot cannot be changed, even directly');
select is(tests.error_detail(format($sql$update public.quote_revisions set totals_ttc = 1 where id = %L$sql$, current_setting('t40.r1'))), 'invalid_state', 'the revision total cannot be changed');
select is(tests.error_detail(format($sql$delete from public.quote_revisions where id = %L$sql$, current_setting('t40.r1'))), 'invalid_state', 'a revision cannot be deleted');
select is(tests.error_detail(format($sql$update public.quotes set status = 'draft' where id = %L$sql$, tests.id('quote_a_draft'))), 'ok', 'a no-op status write is allowed');
select is(tests.error_detail(format($sql$update public.quotes set status = 'sent' where id = %L$sql$, tests.id('quote_a_draft'))), 'invalid_state', 'a quote cannot become sent without an offered revision');
select isnt(tests.error_detail(format($sql$update public.quotes set status = 'follow_up' where id = %L$sql$, tests.id('quote_a_sent'))), 'ok', 'follow_up can no longer be stored (F-05)');
select tests.authenticate_as('sales@a.fixture.artissant.test');

-- Revise: R1 stays offered and untouched while draft 2 is edited; offering R2 supersedes R1.
select is(tests.events_written(format($sql$select public.start_quote_revision(%L::uuid)$sql$, current_setting('t40.q'))), 1, 'start_quote_revision writes exactly one audit event');
select is((public.start_quote_revision(current_setting('t40.q')::uuid)).status::text, 'draft', 'start_quote_revision reopens the live row as a draft');
select is((select status from public.quote_revisions where id = current_setting('t40.r1')::uuid), 'offered', 'R1 stays offered while draft 2 is prepared');
select public.update_quote_with_lines(current_setting('t40.q')::uuid, tests.id('customer_a'), 'Villa', 'Marge interne 40', 'Paiement a la pose',
  0, 0, 0, 19, '[{"unit":"m2","width_mm":1200,"height_mm":1400,"quantity":1,"unit_price":450}]'::jsonb);
select set_config('t40.r2', (public.offer_quote_revision(current_setting('t40.q')::uuid, 'printed', current_date)).id::text, true);
select is((select concat_ws('|', revision_no, status) from public.quote_revisions where id = current_setting('t40.r2')::uuid), '2|offered', 'the next offer is R2');
select is((select concat_ws('|', status, totals_ttc, snapshot->'terms'->'lines'->0->>'unit_price') from public.quote_revisions where id = current_setting('t40.r1')::uuid),
  'superseded|999.600|500.000', 'R1 is superseded and still reproduces what was offered');
select is((select count(*)::int from public.quote_revisions where quote_id = current_setting('t40.q')::uuid and status = 'offered'), 1, 'one offered revision per quote');

-- Rejection, then a new revision from rejected.
select is(tests.events_written(format($sql$select public.record_quote_rejection(%L::uuid, 'Trop cher')$sql$, current_setting('t40.r2'))), 1, 'record_quote_rejection writes exactly one audit event');
select public.record_quote_rejection(current_setting('t40.r2')::uuid, '  Trop cher  ');
select is((select concat_ws('|', q.status, r.status, r.status_reason, r.status_changed_by = tests.id('sales_a'))
             from public.quotes q join public.quote_revisions r on r.id = current_setting('t40.r2')::uuid where q.id = current_setting('t40.q')::uuid),
  'rejected|rejected|Trop cher|t', 'the refusal is recorded on R2 and the live row');
select is(tests.error_detail(format($sql$select public.record_quote_rejection(%L::uuid, 'x')$sql$, current_setting('t40.r2'))), 'quote_not_offered', 'a rejected revision cannot be answered again');
select is(tests.error_detail(format($sql$select public.record_quote_rejection(%L::uuid, 'x')$sql$, current_setting('t40.r1'))), 'quote_not_offered', 'a superseded revision cannot be answered');
select public.start_quote_revision(current_setting('t40.q')::uuid);
select public.offer_quote_revision(current_setting('t40.q')::uuid, 'in_person', current_date);
select is((select string_agg(revision_no || ':' || status, ',' order by revision_no) from public.quote_revisions where quote_id = current_setting('t40.q')::uuid),
  '1:superseded,2:rejected,3:offered', 'the history keeps every revision with its own outcome');

-- set_quote_status no longer moves the commercial status.
select is(tests.error_detail($sql$select public.set_quote_status(tests.id('quote_a_draft'), 'sent', null)$sql$), 'invalid_state', 'set_quote_status refuses with invalid_state');
select tests.clear_authentication();

-- Existing data on the test project: every offered or answered quote has a revision, none is follow_up.
select is((select count(*)::int from public.quotes where status in ('sent', 'accepted', 'rejected') and current_revision_id is null), 0,
  'every sent, accepted or rejected quote has a revision (backfilled R1 for history)');

select * from finish();
