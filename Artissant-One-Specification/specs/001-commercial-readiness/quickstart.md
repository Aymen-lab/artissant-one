# Quickstart: Validating Artissant-One Commercial Readiness Increments

Use this guide at every phase exit. Run commands from the application root (`artissant-one/`) in PowerShell.

## 1. Prerequisites
- Node and npm (the repository uses `package-lock.json`; `bun.lock` also exists, but npm is used for CI parity).
- Supabase CLI logged in, and the hosted test project `artissant-one-test` (D12, research R-01 amendment). No Docker is needed. Run `npm run dev:qa` so the frontend uses `.env.qa.local`. The mode is `qa`, not `test`, because Vitest always runs in mode `test`. Setup, commands and safeguards: [test-environment.md](test-environment.md). **Every write or test command first checks that the target ref is the test ref. Never run tests or migrations against production `srvsmcmgcbbigvfnsdjd`.**

## 2. Standard gate (every phase)
```powershell
$S = 'cortex secret run --map artissant_test_db_password=SUPABASE_TEST_DB_PASSWORD --'
npm run typecheck
npm run lint
npm test                      # Vitest: pure domain + golden calculation fixtures
cmd /c "$S node scripts/supabase-test.mjs push"   # test project only: applies new migrations (ref-guarded)
cmd /c "$S node scripts/pgtap.mjs"   # pgTAP on the test project, each file in begin … rollback (R-01)
npm run build
```
All six must pass. Regenerate types after any migration:
```powershell
node scripts/supabase-test.mjs types   # from the test project via the API; writes src/integrations/supabase/types.ts
```

### Experience gate (every phase from 1B, Constitution IX)
```powershell
npx playwright test --project=mobile-390 --project=mobile-360   # journeys + tap/route budgets + no-overflow + axe
npx playwright test --project=desktop-1440
npm run ux:detect                                               # impeccable detect src/ (0 findings on changed files)
```
Each phase passes only when its journey specs meet the budgets in plan.md "Experience exit gates". Screenshots from each run are archived beside the audit baseline (`ux-audit/screenshots/<phase>/`) for before/after review.

## 3. Test fixtures
Browser and demo data: `supabase/seed.sql` (applied to the test project). It creates Menuiserie Atlas Alu and Alu Carthage Fermetures, each with `owner.`, `admin.` and `sales.<company>@demo.artissant.test` users, plus customers, products and quotes across the lifecycle (see test-environment.md §4).

pgTAP fixtures (T004, `supabase/tests/fixtures/00_fixtures.sql`) create, inside each test transaction:
- Companies **A** and **B**, each with users `owner@`, `admin@` and `sales@`.
- Customers of both types.
- Quotes in every lifecycle state.

pgTAP helpers: `tests.authenticate_as('<email>')` sets `request.jwt.claims` and switches to the `authenticated` role so RLS applies; `tests.clear_authentication()` returns to the session role; `tests.id('<key>')` returns a fixture id. Users are `owner@a.fixture.artissant.test` and so on. Customer types arrive with T035.

## 4. Phase-specific manual checks

| Phase | Scenario(s) | Manual check |
|---|---|---|
| 1 | AS-015, FR-082 | Sign in as Sales of company A: the payment action is hidden, and calling `record_quote_deposit` from the browser console returns `forbidden_role`. Requesting a company B quote id returns not found |
| 1B | UXR-001, 012–014 | At 390 px: bottom bar with 5 items, every module reachable in 1 tap, focus ring visible on Tab, no "PVALUX" anywhere, the Plus sheet closes with Esc, and no list scrolls sideways at 360 px |
| 2 | US1, US2, AS-014 (part) | At a 360 px viewport: create a Particulier inline from the quote editor, add a 1200 × 1400 mm m² line, then preview. The preview shows 1.680 m² and no internal notes |
| 3 | AS-002, AS-003, AS-004, AS-007, AS-008 | Offer, edit (a new revision is created), accept the expired offer with reconfirmation, then record a cheque (pending), confirm it, record a traite and reject it |
| 4 | AS-005, AS-006, AS-011, AS-012 | Amend with an increase, accept, record delivery, then issue an early invoice: advances are applied once |
| 5 | AS-009, AS-010 | Reverse a duplicated cash entry (no refund appears), then cancel with a partial refund |
| 6 | US8, SC-005, SC-006 | Each KPI's drill-down sum equals the KPI. A pending cheque produces exactly one action |
| 7 | AS-001–AS-015, AS-013 | Full suite. Dimension migration dry run has zero drift, followed by a rollback rehearsal |

## 5. Reconciliation report
`supabase/tests/reconciliation.test.sql` asserts that for every company and period:

- Σ `v_cash_movements` = Net cash KPI.
- Σ `v_invoice_balances` = Outstanding invoiced.
- Σ `v_accepted_not_invoiced` = Accepted not invoiced.
- Σ `v_pending_instruments` = Pending collection.
- `count(distinct obligation_key) = count(*)` in `v_obligations`.
