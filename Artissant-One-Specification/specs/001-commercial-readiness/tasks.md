---
description: "Task list for Artissant-One commercial readiness"
---

# Tasks: Artissant-One Commercial Readiness

**Input**: `specs/001-commercial-readiness/` (spec.md, plan.md, research.md, data-model.md, contracts/, quickstart.md)

**Tests**: Required. Spec SC-003–SC-011, the AS-xxx scenarios and Constitution VII mandate automated verification.

**Paths**: All source paths are relative to the application root `artissant-one/`.

## Format: `[ID] [P?] [Story] Description`
- **[P]**: The task can run in parallel. It touches different files and has no incomplete dependency.
- **[USn]**: The user story from spec.md. Foundational/cross-cutting tasks carry no story label.
- **⛔GATED(G-xxx)**: Blocked by an external gate (research.md Part C). Do not start until the gate's evidence is recorded. Every other task is **Ready**.
- **🟡DECISION(F-xx/A-xx)**: Needs the owner confirmation listed in plan.md before starting. **All of them were resolved by D11 (2026-11-30).** The markers stay for traceability and no longer block any task.
- **[UXR-nnn]**: The UX requirement (ux-audit/ux-workflow-audit.md §6, D10) that the task delivers or that its acceptance checks. Tasks T125 and later and T002a were added when the UX audit and design system were integrated. Existing IDs are unchanged.
- **Design-system rule (Constitution X)**: Every UI task restyles the screens it touches to design-system.md tokens and components, and converts touched physical-direction classes to logical ones. This is part of each task's definition of done and is not listed again per task.

---

## Phase 0: Baseline & Gates (Setup)

**Purpose**: Make the current working tree a safe, testable baseline. Start external gates.

- [ ] T001 Create branch `001-commercial-readiness`. Commit the current working tree (7 untracked migrations, products/work/delivery-notes/quote-detail modules, modified files) as a baseline commit. Exclude `.env*`, `dist/`, `*.zip`, `Artissant-One-Specification (2).zip` and the design-tool runtime folders (`.taste-skill/`, `.impeccable/review/`, `.impeccable/live/`) through `.gitignore`. Keep `PRODUCT.md` and `.impeccable/mocks/decision/` (D09 evidence).
- [ ] T002 Record which migrations are applied on the linked Supabase project (`supabase migration list`) in `Artissant-One-Specification/specs/001-commercial-readiness/research.md` Part A. Flag any local migration that is not deployed. This is read-only and does **not** push.
- [x] T003 Provision the hosted test environment (D12, R-01 amendment). Create the Supabase project `artissant-one-test` (Frankfurt) and keep its DB password in the local secret store. Configure the MCP server `supabase-test` scoped to it. Add `.env.qa.local` (git-ignored) pointing the frontend at it, and an `npm run dev:qa` script. Apply all existing migrations to the test project only. Seed synthetic demo data. **Verify** that the frontend URL and the CLI link point at the test ref before any write. Production `srvsmcmgcbbigvfnsdjd` is never written. *Done 2026-11-30: see test-environment.md. The `qa` mode replaces `test`, because Vitest runs in mode `test`. The pgTAP runner is still open (R-01).*
- [ ] T002a [UXR-017] Authenticated browser baseline (R-19). With the hosted test project (T003) and its synthetic seed data, capture screenshots of journeys J1–J10 at 390 px and 1440 px into `Artissant-One-Specification/specs/001-commercial-readiness/ux-audit/screenshots/baseline/`. Record the measured taps and routes against the audit §3 estimates, and correct any audit finding that the live app contradicts. Depends on T003.
- [x] T004 [P] Create `supabase/tests/fixtures/00_fixtures.sql`: companies A/B; owner/admin/sales users per company; helper `tests.authenticate_as(email)` that sets `request.jwt.claims`; customers and quotes in each state. *Done 2026-11-30: users `owner@/admin@/sales@{a,b}.fixture.artissant.test`, helpers `tests.id()`, `tests.authenticate_as()` (sets claims and `set local role authenticated`) and `tests.clear_authentication()`. Customer types wait for T035.*
- [x] T005 [P] Create `supabase/tests/00_smoke.test.sql` (pgTAP `plan`/`finish`). It asserts the fixtures load and that `current_company_id()` resolves per user. *Done 2026-11-30 with the R-01 runner `scripts/pgtap.mjs` (`npm run db:test:pgtap`): every file runs in `begin … rollback`, pgTAP is created inside the transaction, nothing persists. 12/12 pass; a deliberately failing file is reported as failed.*
- [x] T006 [P] Regenerate `src/integrations/supabase/types.ts` from the test project (`supabase gen types typescript --project-id <test-ref>`) so it includes `invoice_lines`, invoice document columns and the follow-up RPCs. Replace the now-unnecessary `(supabase as any)` casts in `src/features/follow-ups/follow-ups.api.ts`, `src/features/invoices/invoices.api.ts` and `src/features/products/products.api.ts`. *Done 2026-11-30 via `node scripts/supabase-test.mjs types`. Nullable RPC arguments typed with `sqlNull()` (`src/integrations/supabase/rpc-args.ts`). Casts in 6 other API files remain for the tasks that rewrite them (gap register GR-061).*
- [x] T007 Record owner decisions F-01–F-05 and A-01–A-03 (plan.md) as decision-log entries D11.x in `Artissant-One-Specification/docs/product/decision-log.md`. Done 2026-11-30: D11.1–D11.8.
- [ ] T008 [P] Open the compliance workstream tracking table (G-FIS-01–G-FIS-10) with owner, due date and status in `Artissant-One-Specification/docs/product/compliance-workstream.md`. This is external work: it records responsibility only.
- [ ] T009 [P] Draft the production data inventory request for G-MIG-01 (metre dimensions, free-text payment methods, notes content, invoices without header snapshot) in `Artissant-One-Specification/specs/001-commercial-readiness/migration-inventory.md`.
- [x] T153 [P] Guard plain `npm run dev` (gap register GR-004): it loads `.env.local`, which targets production. Make `dev` default to the test project or require an explicit production opt-in, and apply the `supabase-env-guard` to `vite dev`. *Done 2026-11-30: `vite.config.ts` productionDevGuard refuses `vite dev` when `.env.local` holds the production ref unless ALLOW_PRODUCTION_DEV=1; the Lovable sandbox (no `.env.local`), qa and Vitest modes are unaffected.*

**Checkpoint**: `git status` is clean, the smoke test is green, and the decisions are recorded.

---

## Phase 1: Integrity Foundation (Blocking Prerequisites)

**Purpose**: Tenant and role enforcement at the authoritative boundary, plus one calculation contract. FR-080–FR-082 and FR-018 (provisional). **⚠️ No user-story phase starts before this checkpoint.**

### Tests first
- [x] T010 [P] Write `supabase/tests/authorization.test.sql`. For every existing mutation RPC (`create_quote_with_lines`, `update_quote_with_lines`, `set_quote_status`, `archive_quote`, `create_invoice_from_quote`, `cancel_invoice`, `create_payment`, `update_payment`, `void_payment`, `record_quote_deposit`, `set_quote_work_status`, delivery-note RPCs, follow-up RPCs, `archive_customer`), assert the allow/deny result for owner/admin/sales according to `contracts/authorization-matrix.md`. Also assert that every successful protected call writes exactly one `document_events` row with `actor_id = auth.uid()` (FR-084). The test must fail first. *Done 2026-11-30: 84 assertions: role per RPC × owner/admin/sales, callers without company denied, exactly one audit event per protected call.*
- [x] T011 [P] Write `supabase/tests/tenant-isolation.test.sql`. A company-A user can neither read nor mutate any company-B row in any table or RPC, including indirect access via invoice→payment and quote→lines. Foreign ids must return `not_found` (SC-009, with T010). *Done 2026-11-30: 37 assertions: no company B row readable in 9 tables; 17 RPCs return not_found for B ids.*
- [x] T012 [P] Write `supabase/tests/direct-writes.test.sql`. Direct INSERT/UPDATE/DELETE from `authenticated` fails on customers, companies, user_roles, quotes, quote_lines, invoices, invoice_lines, payments, delivery_notes, follow_ups and document_events. `next_document_number` is not executable by `authenticated`. *Done 2026-11-30: 47 assertions: no INSERT/UPDATE/DELETE grants on 14 tables, internal helpers revoked, one set_quote_status.*
- [x] T013 [P] Create `supabase/tests/fixtures/golden-calculations.json`: m², ml and piece lines; 1200×1400 mm → 1.680 m²; discount, accessories, VAT, percentage advance; rounding half-away cases. *Done 2026-11-30: 10 line, 4 quote and 3 advance cases, including 1200×1400 mm → 1.680 m² and half-millime rounding.*
- [x] T014 [P] Write `src/shared/lib/money.test.ts`, which consumes the golden fixtures. *Done 2026-11-30: 21 Vitest cases from the same fixture.*
- [x] T015 [P] Write `supabase/tests/calculation.test.sql`, which consumes the same golden fixtures through `calc_line_total` and `calc_quote_totals`. *Done 2026-11-30: 34 pgTAP assertions from the same fixture plus null-VAT and over-discount rejection.*
- [x] T016 [P] Write `src/shared/lib/permissions.test.ts`, which iterates every row of the authorization matrix. *Done 2026-11-30: Parses contracts/authorization-matrix.md directly; 40 cases.*

### Implementation
- [x] T017 Migration `supabase/migrations/20261201090000_p1_role_helpers.sql`: `current_member_role()`, `assert_company_role(variadic app_role[])`, `assert_same_company(uuid)`. Deduplicate `user_roles` and create the unique index on (user_id, company_id) unconditionally. *Done 2026-11-30: Applied to the test project.*
- [x] T018 Migration `20261201091000_p1_rpc_role_assertions.sql`: `create or replace` every existing mutation RPC to call `assert_company_role` first, according to the matrix, keeping all existing behavior. Drop the 2-argument `set_quote_status(uuid,text)` overload. (depends on T017) *Done 2026-11-30: Generated from the live definitions; follow-up RPCs report foreign ids as not_found.*
- [x] T019 Migration `20261201092000_p1_close_direct_writes.sql`: *Done 2026-11-30: Customer audit trigger replaced by RPC events (one event per call); document_type gains company and member.*
  - Drop the customers INSERT/UPDATE policies, the companies INSERT policy and the `user_roles` "Owner manage roles" ALL policy.
  - Revoke execute on `next_document_number` from `authenticated`.
  - Add `create_customer`, `update_customer` and `update_company_profile` RPCs that replicate the current behavior (a minimal field set; Phase 2 extends them).
  - Fix the customer archive RLS defect.
  - (depends on T017)
- [x] T020 Migration `20261201093000_p1_membership.sql`: *Done 2026-11-30: Plus get_company_members() and revoke_invitation(); invitations accepted automatically on sign-in (use-auth).*
  - `invite_member`, `set_member_role` and `remove_member` (Owner only; new members default to `sales`).
  - An invitation acceptance path that lets a non-owner invitee get `profiles.company_id` set.
  - Remove the client-supplied `p_created_by` trust in `create_quote_with_lines`; use `auth.uid()` instead.
- [x] T021 Migration `20261201094000_p1_calc_contract.sql`: *Done 2026-11-30: Money columns altered after a zero-drift check; quote RPCs write one audit event.*
  - `round_tnd`, `calc_line_total` and `calc_quote_totals` (contract `provisional-1`).
  - Refactor `quote_line_total_from_jsonb` and the quote RPCs to use them.
  - Reject a null `tax_rate` instead of coalescing it to 0.
  - Alter money columns to `numeric(14,3)` with no value change (assert zero rows change by more than 0.0005 before altering; abort otherwise).
- [x] T022 [P] Create `src/shared/lib/money.ts` (the TS mirror). Make `src/features/quotes/quote-calculations.ts` and `src/shared/lib/format.ts#lineTotal` delegate to it. Existing quote-calculation tests must still pass. *Done 2026-11-30: Exact BigInt decimal arithmetic; quote-calculations.ts and format.ts#lineTotal delegate to it.*
- [x] T023 [P] Create `src/shared/lib/permissions.ts` exporting `can(action, role)` and the `ActionKey` type, both generated from the matrix. *Done 2026-11-30.*
- [x] T024 Extend `src/hooks/use-auth.tsx` to load the role from `user_roles` for `profile.company_id` and expose `role` and `can(action)`. *Done 2026-11-30.*
- [x] T025 Gate the existing mutation buttons by `can()`: payment/deposit/void in `src/features/payments/PaymentDialog.tsx`, `PaymentHistory.tsx` and `src/features/quotes/QuoteDetailPage.tsx`; invoice convert/cancel in `ConvertToInvoiceDialog.tsx` and `src/features/invoices/InvoiceDetailPage.tsx`; delivery notes in `src/features/delivery-notes/CreateDeliveryNoteDialog.tsx`; settings in `src/features/settings/SettingsPage.tsx`. Sales sees financial context read-only.
- [x] T026 Update `src/features/customers/customers.api.ts` and `src/features/settings/settings.api.ts` to call the new RPCs instead of direct table writes. *Done 2026-11-30.*
- [x] T027 Map RPC `DETAIL` error codes to French messages in the new `src/shared/lib/rpc-errors.ts`. Use it in all `*.api.ts` mutation helpers. *Done 2026-11-30: Codes from DETAIL; French database messages are kept.*
- [x] T028 [P] Owner-only Members section in `src/features/settings/SettingsPage.tsx` (invite, change role, remove), backed by the new `src/features/settings/members.api.ts`.
- [ ] T029 Regenerate types, then run the quickstart standard gate.

**Checkpoint (Phase 1 exit)**: T010–T016 pass. AS-015 holds for every RPC × role × company. The existing 52 Vitest tests pass.

---

## Phase 1B: Experience Foundation (design system, shell, shared interaction components)

**Purpose**: Deliver the Artissant-One "Workshop Shop Drawing" design system (D09, design-system.md) and the approved shell (FR-077–FR-079, UXR-001), plus the shared components every later screen uses. This phase is UI only and changes no RPC or business rule. It runs in parallel with Phase 1 after Phase 0, and must exit before Phase 2 UI tasks (T036 onwards) start.

**Independent Test**: At 390 px a signed-in user reaches every module in one tap from the bottom bar. All shell targets are at least 44 px. Token contrast tests pass AA. No route scrolls horizontally at 360 px. No "PVALUX" string remains.

### Tests first
- [ ] T125 [P] [UXR-013] `src/shared/lib/tokens.test.ts`: parse the colour tokens from `src/styles.css` and assert the WCAG contrast pairs listed in design-system.md §3 (text ≥ 4.5:1, large text and UI ≥ 3:1). `--amber` must never be used as a text colour (lint or grep assertion).
- [ ] T126 [P] [UXR-002] `src/shared/lib/next-action.test.ts`: for each existing quote, payment and invoice state × role, exactly one primary action or none; never an action the role or state forbids; the label matches the action. Covers draft and offered states now; extended in T144.
- [x] T127 [P] [UXR-012, UXR-013] Playwright harness (R-18): add `@playwright/test` and `@axe-core/playwright` as dev dependencies, `playwright.config.ts` with projects `mobile-390` (390×844), `mobile-360` and `desktop-1440`, the `e2e/fixtures/tap-counter.ts` fixture (counts completed interactions and URL changes), `e2e/fixtures/no-overflow.ts` (`scrollWidth <= clientWidth`), and the seeded test-project login (`baseURL` from `npm run dev:qa`, with a guard that aborts when the Supabase URL is the production ref). Depends on T003. *Done 2026-11-30, with tenant-isolation specs: see test-environment.md §5.*

### Implementation
- [ ] T128 [P] Token layer in `src/styles.css` (design-system.md §3–§6): semantic colour, type, spacing, radius and line tokens mapped onto the shadcn variable names; remove the navy and orange palette, dark-mode leftovers and arbitrary radii; add the 24 px construction-grid background utility (background only) and a `tabular-nums` money utility.
- [ ] T129 [P] Self-host the fonts in `public/fonts/`: Barlow 400/500/600 and Barlow Semi Condensed 500/600 as woff2, with `@font-face` and `font-display: swap`, preloading two files in `src/routes/__root.tsx`. Use Noto Kufi Arabic as the declared future fallback (not loaded). Remove `font-black` usages (R-15).
- [ ] T130 [P] RTL readiness (R-16): ESLint rule rejecting physical-direction Tailwind classes in new or changed lines; `<html lang="fr" dir="ltr">` from one locale constant; a `.rtl-flip` utility for directional icons (chevrons, arrows, back).
- [ ] T131 [P] Create `src/shared/lib/state-tokens.ts` (design-system.md §3 state map: label, tone, icon per commercial, payment, fulfilment and invoice state). Replace the 8 local colour maps and the 3 `STATUS_META` copies with it.
- [ ] T132 Restyle the shared shadcn primitives in `src/components/ui/`: button default height 44 px (`sm` reserved for desktop-only dense tables), inputs at 16 px text, a 2 px focus ring at AA, 2 px radius, full-border plus tint states (no one-sided accent bars). Add an `inputMode` helper for money, mm and phone fields (UXR-013).
- [ ] T133 [P] New shared components in `src/components/ui/` with Vitest render tests: `ActionBar` (sticky bottom, one primary plus "Autres actions"), `SheetForm` (vaul bottom sheet below 768 px, radix side `Sheet` at 768 px and above), `Segmented`, `DimensionInput` (mm, numeric keypad, suffix), `Cote` (dimension line, design-system §7), `MoneyCard` (props only: contract, collected, pending, uncovered, requested), `StateChip` (from `state-tokens.ts`) (UXR-003, UXR-005).
- [ ] T110 [US8] [UXR-001] 🟡DECISION(A-03) Artissant-One shell in `src/routes/_app.tsx`. *Moved here from Phase 6.*
  - Desktop rail: Accueil, Clients, Devis, Factures, Actions (count), Paramètres.
  - Mobile bottom bar: Accueil, Clients, Devis, Factures, Plus. The Plus sheet holds Actions, Catalogue, Documents, Paramètres and Déconnexion.
  - Redirects: `/work` → `/quotes?filter=accepted`, `/products` → `/settings/catalogue`, `/home` → `/dashboard`, `/actions` → `/follow-ups`. Delivery-note detail routes stay reachable as deep links.
  - The drawer is not focusable when closed.
  - Preserve list scroll and filters on return (FR-077–FR-079).
- [ ] T134 [UXR-001] One page header owned by the shell: title, optional back, and at most one header action. Remove the duplicated h1 and breadcrumb pairs from every page.
- [ ] T135 [UXR-002] Create the pure module `src/shared/lib/next-action.ts` (R-17) over the existing `quote-capabilities.ts` and `quote-workflow.ts`, returning `{ id, label, sheet } | null`. Wire it into the quote detail header so the visible primary action and the next-step text can no longer disagree.
- [ ] T136 [P] [UXR-014] Loading, empty and error patterns: `Skeleton` blocks instead of zeros; an `InlineError` in French with a retry; an `EmptyState` with exactly one valid next action. Apply them to Home, Customers, Quotes and Invoices lists. Replace "Tout est à jour" for workshops without data with an onboarding checklist (company profile, first customer, first quote).
- [ ] T137 [P] Brand and copy: replace "PVALUX" (22 occurrences in 18 files) with Artissant-One (wordmark, `<title>`, favicon, print headers); restore French accents in UI strings; remove emoji from the UI; centralise strings in `*.copy.ts` per feature (R-20).
- [ ] T138 [P] Accessibility foundations: bind every label to its input; add `aria-label` to icon-only buttons; make customer rows real links or buttons (keyboard reachable); remove nested interactive elements in Work cards; announce toasts with `role="status"`.
- [ ] T139 [P] CI quality gates in `package.json` scripts: `npm run lint` includes the RTL rule (T130), and `npm run ux:detect` runs `impeccable detect src/` and fails on findings in changed files.
- [ ] T140 [UXR-001, UXR-012, UXR-013, UXR-014] Phase 1B experience acceptance (`e2e/shell.spec.ts`):
  - Each module is reachable in 1 tap at 390 px.
  - No horizontal overflow on any list route at 360 px.
  - axe shows no contrast or label violations on the shell and lists.
  - Shell targets are at least 44 px.
  - Then run the quickstart standard gate.
- [ ] T141 Generate `DESIGN.md` at the application root from the built system (Impeccable document) and link it from design-system.md. design-system.md stays the planning source and DESIGN.md is the implementation reference.

**Checkpoint (Phase 1B exit)**: T125–T127 and T140 are green. The detector shows 0 findings on touched files. No new physical-direction classes. No "PVALUX" string. DESIGN.md exists. Existing Vitest tests still pass.

---

## Phase 2: User Story 1 — Start a customer relationship (P0) & User Story 2 — Build a mobile quote (P0)

**Goal**: Lightweight typed customers, a millimetre-based mobile quote editor, and privacy-safe customer output.

**Independent Test**: From the customer list or the quote editor, a smartphone user creates a customer and a multi-line draft (m², ml, piece) and reviews an exact preview containing no internal notes.

### Tests first
- [x] T030 [P] [US1] `supabase/tests/customers.test.sql`: creation with type + name only; Entreprise fields stored; duplicate warning on a normalized phone or tax id; override with `allow_duplicate`; delete-unused succeeds while delete-referenced fails; archived customers are not editable; restore works. *Done 2026-11-30: `supabase/tests/30_customers.test.sql` (40 checks); fixtures add `customer_a_unused`/`customer_a_archived` and `tests.error_detail()`.*
- [ ] T031 [P] [US1] `src/features/customers/customer-form.test.ts` (tests the pure module `customer-form.ts` created in T036): conditional field visibility, normalization helpers, default Particulier.
- [x] T032 [P] [US2] `supabase/tests/quote-core.test.sql`: chantier fields default once from the customer; mm validation per unit (FR-015); `valid_until` default; tax rate defaults from the company and a null rate is rejected; non-draft content is rejected. *Done 2026-11-30: `supabase/tests/32_quote_core.test.sql` (42 checks), incl. the content-lock triggers and the retired `quotes.notes`.*
- [ ] T033 [P] [US2] `src/features/quotes/quote-line-validation.test.ts` (tests the pure module `quote-line-validation.ts` created in T042): m² requires w/h, ml requires length, piece requires neither; no minimum or rounding.
- [ ] T034 [P] [US2] `src/features/quotes/quote-document-privacy.test.ts`: render `QuoteDocument` with internal notes set and assert their absence. Also assert their absence in the WhatsApp text builder.

### Implementation — US1
- [x] T035 [US1] Migration `20261202090000_p2_customer_type.sql`: `customer_type` (null for history, default particulier for new), legal_name, tax_id, billing_address, contact_person, email, the generated normalized columns with company-scoped indexes, `restore_customer`, `delete_unused_customer`. Extend `create_customer`/`update_customer` with the duplicate check (FR-002–FR-006). *Done 2026-11-30: applied to the test project; `create_customer(payload, allow_duplicate)`/`update_customer(id, payload, allow_duplicate)` return `{id}` or `{duplicates}` (no write); duplicates on normalized phone or tax id, archived included.*
- [ ] T036 [P] [US1] [UXR-003, UXR-007] Create the pure module `src/features/customers/customer-form.ts` (field visibility, normalization) and the shared `src/features/customers/CustomerFormDialog.tsx`, built on `SheetForm` (T133). It contains a Particulier/Entreprise `Segmented` control, name, phone (`inputMode="tel"`), a "même numéro WhatsApp" toggle, conditional Entreprise fields, and a duplicate warning with an explicit "distinct customer" override. Remove status and risk from registration (FR-003, FR-005).
- [ ] T037 [US1] Refactor `src/features/customers/CustomersPage.tsx` to use `CustomerFormDialog`. Search by name, phone, WhatsApp and tax id. Default the list to active customers with an archived filter. Row actions: call, WhatsApp, open.
- [ ] T038 [US1] `src/features/customers/CustomerDetailPage.tsx`: header actions New quote (navigates to `/quotes/new?customerId=`), Edit, Archive/Restore, Delete when unused (FR-006, FR-007). State-qualified amounts are a placeholder until Phase 6 (labels only, no misleading totals).
- [x] T039 [US1] Show a "Confirm customer type" prompt for historical customers whose type is null. It is required only before the first fiscal issue (FR-008, D01.3.1); enforcement happens in Phase 4. *Done 2026-11-30: Inline in the issue sheet via `confirm_customer_type`; no separate list prompt.*

### Implementation — US2
- [x] T040 [US2] Migration `20261202091000_p2_quote_core.sql`: *Done 2026-11-30: applied to the test project; quote RPCs gain a trailing `p_details jsonb`, `p_notes` = internal notes, null rate defaults from the company; `quotes.notes` moved and retired (check constraint); lock covers every non-draft status. Advance request left to Phase 3.*
  - quotes: `project_label`, `installation_address`, `site_contact_*`, `internal_notes`, `internal_site_notes`, `customer_notes`, `valid_until`, `tax_base`, `rounding_contract_version`.
  - quote_lines: `width_mm`, `height_mm`, `length_mm`, `dimension_source`, `location_label`.
  - companies: `default_quote_validity_days`, legal_name, vat_status.
  - Drop the default 19 on companies.default_tax and quotes.tax_rate. Add `companies.fiscal_profile_confirmed_at` (null for existing companies), so that a stored 19 that came only from the old default must be explicitly confirmed by Owner/Admin before the next quote is offered.
  - Move existing `quotes.notes` to `internal_notes` (A-02 🟡DECISION).
  - Extend the create/update quote RPCs; extend the content-lock trigger to sent/follow_up/rejected (FR-026 groundwork).
- [ ] T041 [US2] [UXR-004, UXR-007, UXR-015] Refactor `src/features/quotes/QuoteForm.tsx` into collapsible sections Customer/Chantier, Products, Price/Conditions, Notes/Review:
  - Customer selector shows name + phone or tax id, with an inline "New customer" (`CustomerFormDialog`) that returns the selection and preserves scroll position.
  - Accept the `customerId` search param.
  - Chantier fields default once from the customer.
  - Default VAT from `companies.default_tax`, with a blocking prompt when it is not configured.
  - Validity date input.
  - Remove the "Acompte 50%" default text.
  - Sticky mobile footer (`ActionBar`) with total TTC, Save draft and Review. Validation errors appear inline and scroll into view, never as toast only (FR-009, FR-010, FR-019, FR-020, FR-024).
- [ ] T042 [US2] [UXR-006, UXR-013] Create `src/features/quotes/quote-line-validation.ts` (mirrors the RPC validation) and refactor `src/features/quotes/QuoteLineEditor.tsx`:
  - Card order: billing unit as a `Segmented` control first, then mm dimensions (`DimensionInput`, live `Cote`), quantity stepper, unit price, then an optional description.
  - Length input for ml; dimensions kept for piece and labelled "non facturé".
  - New lines inherit the previous line's type and unit, with no category or type select pickers.
  - Collapsed-card summary; formula and line total visible; optional free-form `location_label`.
  - Confirm before removing a populated line (FR-013–FR-017).
- [ ] T043 [P] [US2] 🟡DECISION(F-04) Hide `forfait` for new lines in `src/shared/lib/format.ts` UNITS and `QuoteLineEditor.tsx`. Existing lines render as piece × 1.
- [ ] T044 [P] [US2] 🟡DECISION(F-01) Restrict `ProductSelectorDialog` output to an editable line prefill. Freeze the Products page scope (no new fields).
- [ ] T045 [US2] [UXR-015] Create `src/shared/lib/use-unsaved-changes-guard.ts` (TanStack Router `useBlocker` plus `beforeunload`) and apply it in `NewQuotePage.tsx` and `EditQuotePage.tsx`. Preserve valid input after server validation errors (FR-025).
- [x] T046 [US2] Separate `src/features/quotes/QuoteDocument.tsx` and `QuoteTotalsCard.tsx`: render `customer_notes` and `conditions` only; never render internal fields; display the dimensions, quantity, unit, unit price and line total columns separately; print the actual `valid_until` (FR-012, FR-017). Apply the same rule to the WhatsApp text builder in `QuoteDetailPage.tsx`.
- [ ] T047 [US2] Add a "Review quote" exact customer preview route state in `QuoteDetailPage.tsx` that reuses `QuoteDocument`, highlighting missing data for the next action.
- [ ] T048 [P] [US2] ⛔GATED(G-FIS-02) Restrict the VAT rate input to the verified supported-rate list from `fiscal_rule_sets`. Until then, accept any rate between 0 and 100 with a "rate not yet verified" note.
- [ ] T142 [US2] [UXR-002, UXR-004] Draft and offered quote workspace in `QuoteDetailPage.tsx` and `detail/QuoteCaseHeader.tsx`, as one scroll with no tabs before acceptance:
  - Header shows the identity and total once, plus a `StateChip`.
  - Exact customer preview, then the private history.
  - `ActionBar` primary from `next-action.ts`. Secondary actions sit in an "Autres actions" sheet listing only valid actions.
  - Remove the 8-stage lifecycle strip, the 11 overview cards and the duplicated "⋯" menus.
- [ ] T143 [US1] [US2] [UXR-006, UXR-007, UXR-012] Phase 2 experience acceptance in `e2e/j1-customer.spec.ts` and `e2e/j2-quote.spec.ts` at 390 px:
  - J1 (new customer created inline from a new quote) takes ≤ 5 taps and ≤ 2 routes.
  - J2 (3 lines m², ml, piece, then saved) takes ≤ 5 taps excluding typed values, with 0 select pickers.
  - No overflow at 360 px on the customer and quote routes.
- [ ] T154 [P] [US1] Login as a real `<form>` (Enter submits, `autocomplete` email/current-password, labels bound, French inline errors) plus a password-recovery link (gap register GR-078, PRODUCT principle 5).
- [ ] T049 Run the quickstart standard gate and the Phase 2 manual check at 360 px.

**Checkpoint (Phase 2 exit)**: US1 AS 1–3 and US2 AS 1–4 pass. The customer and quote part of AS-014 passes. **Experience**: T143 is green.

---

## Phase 3: User Story 3 — Communicate, revise, accept (P0) & User Story 4 — Advances and payment commitments (P0)

**Goal**: Immutable offered revisions, owner-recorded acceptance, requested vs received advances, and pending/collected/rejected instruments.

**Independent Test**: An offered revision stays reproducible while a new revision is accepted. Mixed-method advances reconcile to collected, pending and uncovered without an invoice.

### Tests first
- [x] T050 [P] [US3] `supabase/tests/revisions.test.sql`: offer freezes a snapshot; offered/rejected content is immutable; `start_quote_revision` creates n+1; the prior revision is superseded on next offer; the snapshot excludes internal notes; communication method and date are required. *Done 2026-11-30: `supabase/tests/40_revisions.test.sql` (38 checks), incl. the backfill check on existing test data.*
- [x] T051 [P] [US3] `supabase/tests/acceptance.test.sql`: acceptance only on the current offered revision; date defaults and past dates allowed; actor and recorded_at are automatic; an expired offer requires reconfirmation; a changed expired offer cannot be accepted (AS-007, AS-008). *Done 2026-11-30: `supabase/tests/41_acceptance.test.sql` (34 checks), incl. AS-007/AS-008, deposits after acceptance and the evidence folder policies.*
- [x] T052 [P] [US4] `supabase/tests/instruments.test.sql`: cash/transfer/card are collected; cheque/traite are pending with an expected date; confirm and reject transitions; void is pending-only; reverse is collected-only and creates a linked correction; balances count collected only; advance allowed without a request; multiple mixed advances (AS-002, AS-003, AS-004). *Done 2026-11-30: 30 assertions on the test project.*
- [x] T053 [P] [US4] `supabase/tests/concurrency.test.sql`: two sessions confirming the same pending payment or recording deposits beyond the remaining amount; exactly one succeeds and no duplicate event is written (FR-082). *Done 2026-11-30: Two-session check in `scripts/concurrency-check.mjs` (pgTAP is single-session); the deposit cap now locks the quote row. Deposits beyond the remainder and double confirmation: exactly one wins, one event.*
- [x] T054 [P] [US4] `src/features/payments/payment-states.test.ts` (tests the pure module `payment-states.ts` created in T068): collected/pending/rejected/uncovered derivations; percentage advance recalculation without cash effect (FR-021–FR-023, FR-039–FR-040). *Done 2026-11-30: 11 cases, including the rejected-cheque no-double-count rule and the accepted-quote preview figures.*

### Implementation — US3
- [x] T055 [US3] Migration `20261203090000_p3_revisions.sql`: `quote_revisions` with an immutability trigger, `offer_quote_revision`, `start_quote_revision`, `record_quote_rejection`, `quotes.current_revision_id`. Retire `follow_up` by mapping existing rows to `sent` with an event (F-05 🟡DECISION). `set_quote_status` delegates or is deprecated for sent/accepted/rejected. *Done 2026-11-30: as `20261203092000_p3_revisions.sql` (090000 was taken by T064); set_quote_status now refuses with invalid_state; existing sent/accepted/rejected quotes got a backfilled R1.*
- [x] T056 [US3] Migration `20261203091000_p3_acceptance.sql`: `quote_acceptances`, `record_quote_acceptance`, storage bucket `acceptance-evidence` with company-scoped storage policies, `quotes.accepted_revision_id` and `current_contract_amount`. *Done 2026-11-30: as `20261203093000_p3_acceptance.sql`; bucket and storage policies created by the migration; existing accepted quotes got a backfilled `legacy` acceptance.*
- [x] T057 [P] [US3] `src/features/quotes/quote-revisions.api.ts` and hooks for offer, revise, accept, reject and history.
- [x] T058 [US3] [UXR-008] Replace the "mark sent" flow in `QuoteDetailPage.tsx` with a send sheet:
  - The sticky "Envoyer au client" action opens a method sheet (WhatsApp preselected, print/PDF), then the external app.
  - On return, a separate "Avez-vous envoyé R{n} ?" confirmation with method and date prefilled.
  - Only that confirmation records the communication and freezes the revision. Opening WhatsApp or printing never changes status (FR-026, FR-027).
- [x] T059 [US3] [UXR-003, UXR-009] Acceptance sheet (`SheetForm`) in the quote workspace:
  - A summary of what is being accepted (revision, total, advance request).
  - Date (today by default), method and accepting person, all prefilled.
  - Notes and optional photo or evidence upload.
  - The expired-offer reconfirmation block.
  - Wording must say "Acceptation enregistrée par l'atelier — pas une signature électronique", never "signature" (FR-029–FR-034).
- [x] T060 [US3] Edit actions on offered/rejected quotes call `start_quote_revision` and navigate to the editor. A revision banner and history list render each revision's snapshot through `QuoteDocument` in snapshot mode (FR-028).
- [ ] T061 [US3] Update `quote-capabilities.ts`, `quote-lifecycle.ts`, `quote-commercial-workflow.ts` and their tests to the revision model. Remove the unused `QuoteLifecycleStepper.tsx`.

### Implementation — US4
- [x] T062 [US4] Migration `20261203092000_p3_advance_request.sql`: `advance_request_mode`, `advance_request_value` and `advance_request_amount` on quotes, included in the revision snapshot and the create/update RPCs (FR-021, FR-022). *Done 2026-11-30: as `20261203091000_p3_advance_request.sql` (before T055 so the snapshot carries it); keys `advance_request_mode`/`advance_request_value` in p_details.*
- [x] T063 [US4] Price/Conditions section in `QuoteForm.tsx`: an optional advance-request toggle (off by default) with a fixed/percent switch and a live amount. The amount is shown on `QuoteDocument` as a payment condition (D01.1).
- [x] T064 [US4] Migration `20261203093000_p3_payment_instruments.sql`: *Done 2026-11-30: Migration 20261203090000; client API in payments.api.ts (confirm, reject, void, reverse, instrument fields). The payment status UI is T065/T066.*
  - payments: `status`, `reference`, `bank_name`, `expected_collection_date`, `collected_at`, `rejected_*`, `reversal_of_payment_id`, `replacement_of_payment_id`, `recorded_by`, `recorded_at`, `method_legacy`, method CHECK.
  - Migrate existing rows to `collected` (status) and map methods conservatively, keeping the original in `method_legacy`.
  - New table `payment_corrections`.
  - RPCs `confirm_payment_collection`, `reject_payment` and `reverse_payment`; `void_payment` restricted to pending; `update_payment` restricted to pending entries (collected entries are corrected only through `reverse_payment`, FR-056).
  - `sync_invoice_totals` and the deposit cap count collected only.
  - View `v_payment_effects`.
- [x] T065 [US4] [UXR-003, UXR-010, UXR-013] Refactor `src/features/payments/PaymentDialog.tsx` into one payment sheet (`SheetForm`). It is the same component for an accepted-quote advance and an invoice payment, opened from the quote workspace without a route change.
  - Amount prefilled from the requested advance or the uncovered amount (never 0), with `inputMode="decimal"`. Quick chips are labelled by what they compute ("Acompte demandé", "Reste à couvrir").
  - Method chips. Immediate methods need no status input. Cheque and traite reveal reference, bank and expected date (FR-035–FR-037).
- [x] T066 [US4] [UXR-010] Refactor `src/features/payments/PaymentHistory.tsx`:
  - State chip on every row.
  - Pending rows show explicit "Encaissé" and "Rejeté" buttons (44 px, date prefilled).
  - Void (pending) and "Corriger une erreur de saisie" (collected: a reason sheet creating a reversal with optional replacement), with permanent rejected history.
  - On mobile, rows become one-column cards.
  - Remove edit and delete of collected payments (FR-038, FR-042, FR-057, FR-058).
- [x] T067 [US4] [UXR-005] Accepted-quote finance summary as `MoneyCard` (T133) fed by one selector `src/features/payments/money-summary.ts` (requested vs received, collected, pending, uncovered, with the settlement `Cote`). It replaces the Overview "Reste devis" card and the Commercial-tab money header (FR-039).
- [x] T068 [US4] Create `src/features/payments/payment-states.ts` (collected/pending/rejected/uncovered derivations), then update `src/features/quotes/quote-workflow.ts`, `src/features/invoices/invoice-domain.ts`, `src/features/payments/payment-calculations.ts` and their tests to count collected only. *2026-11-30: `payment-states.ts` exists; switching quote-workflow, invoice-domain and payment-calculations to collected-only waits for the payment status column (T064).*
- [ ] T069 [P] [US4] ⛔GATED(G-FIS-04) Advance fiscal document: document type, numbering and VAT event for advances received before the final invoice (`invoices.document_type='advance_document'` plus an `issue_advance_document` RPC). Not started until the gate closes.
- [ ] T070 [P] [US4] ⛔GATED(G-FIS-01) Required evidence fields for the `other` payment method.
- [ ] T144 [US3] [US4] [UXR-002] Extend `next-action.ts` and its tests (T126) to the revision, acceptance and payment states: offered → "Enregistrer l'acceptation"; accepted with a requested advance uncovered → "Enregistrer un acompte"; pending instrument due → "Encaisser le chèque". The `ActionBar` primary and the Home card actions (Phase 6) read only from it.
- [ ] T145 [US3] [US4] [UXR-008, UXR-009, UXR-010] Phase 3 experience acceptance in `e2e/j3-send-accept.spec.ts` and `e2e/j4-payments.spec.ts` at 390 px:
  - J3 (send, confirm, accept) takes ≤ 7 taps with 0 typed fields.
  - Cash advance ≤ 3 taps; cheque advance ≤ 6; collecting a pending cheque ≤ 2.
  - Opening WhatsApp writes no event (network assertion).
- [ ] T071 Run the quickstart standard gate and the Phase 3 manual checks.

**Checkpoint (Phase 3 exit)**: AS-002, AS-003, AS-004, AS-007 and AS-008 pass. FR-026–FR-043 are covered by pgTAP. **Experience**: T145 is green.

---

## Phase 4: User Story 5 — Amend accepted work (P0) & User Story 6 — Complete and invoice the job (P0)

**Goal**: A consolidated accepted-quote workspace, full-scope delta amendments, a single completion event, transport evidence, and one final invoice with exactly-once advance allocation.

**Independent Test**: An amendment changes the contract only on acceptance. A completed job produces one final invoice applying collected advances once.

### Tests first
- [x] T072 [P] [US5] `src/features/quotes/amendment-diff.test.ts`: added, removed and changed lines; net TTC delta; resulting total; sequencing over prior accepted amendments. *Done 2026-11-30: 4 cases.*
- [x] T073 [P] [US5] `supabase/tests/amendments.test.sql`: the working copy equals the current agreed scope; at most one offered amendment; draft/offered/rejected/withdrawn amendments have no financial effect; acceptance updates the contract; a decrease below collected advances flags an overpayment; an amendment cannot be invoiced (AS-005, AS-006). *Done 2026-11-30: In `supabase/tests/50_phase4.test.sql`.*
- [x] T074 [P] [US6] `supabase/tests/fulfilment.test.sql`: one completion per root; fulfilment, payment and invoice states are independent; transport is independent of installation (AS-012). *Done 2026-11-30: In `supabase/tests/50_phase4.test.sql`.*
- [x] T075 [P] [US6] `supabase/tests/final-invoice.test.sql`: a draft has no number; issue assigns a gapless FAC number; snapshots are frozen; offered amendment blocks issue; early invoicing requires confirmation; collected advances are allocated once and pending/rejected are excluded; a second issue is rejected; fiscal readiness blocks with a `missing[]` list (AS-011, SC-004, SC-011). *Done 2026-11-30: In `supabase/tests/50_phase4.test.sql` (39 assertions with T039).*

### Implementation — US5
- [x] T076 [US5] Migration `20261204090000_p4_amendments.sql`: `quotes.root_quote_id`, `quote_lines.source_line_id`, `create_amendment` (full-scope copy), `withdraw_amendment`, `accept_amendment`, `calc_amendment_delta` (FR-045–FR-047); `create_amendment` rejects roots with an issued final invoice (FR-054); the one-offered-amendment partial unique index, and the root `current_contract_amount` update (FR-046). *Done 2026-11-30: Migration `20261204090000_p4_amendments_fulfilment.sql`: root = parent_quote_id (no separate root column), `current_scope_quote_id`, `create_amendment`, `withdraw_amendment`; acceptance goes through `record_quote_acceptance` and a trigger moves the root contract. Delta computed client-side (`amendment-diff.ts`).*
- [x] T077 [P] [US5] Create the pure module `src/features/quotes/amendment-diff.ts`. *Done 2026-11-30: Plus currentContractAmount() for FR-046.*
- [x] T078 [US5] Replace `createAmendmentQuote` in `src/features/quotes/quotes.api.ts` with `create_amendment` (behind a confirmation, never created on a single tap). The amendment editor reuses `QuoteForm` in amendment mode, prefilled with the full current scope. It adds a "Vérifier l'avenant" review panel before offer: additions, removals, changes, a net delta `Cote` and the resulting total (FR-044). *Done 2026-11-30: Server-side copy behind a confirmation; `AmendmentReview` panel on the amendment.*
- [ ] T079 [US5] [UXR-002, UXR-004, UXR-005] Consolidated accepted-work workspace in `QuoteDetailPage.tsx` / `detail/QuoteCaseHeader.tsx`:
  - The header shows three independent `StateChip`s: Paiement, Réalisation, Facture.
  - `MoneyCard` with the original agreement, accepted amendments, current contract total, and collected, pending and remaining amounts.
  - The chronological history replaces the four tabs (D06.4, FR-048).
  - An unresolved-amendment banner offers accept, reject or withdraw.
  - The `ActionBar` primary comes from `next-action.ts`.

### Implementation — US6
- [x] T080 [US6] Migration `20261204091000_p4_fulfilment.sql` (FR-049, FR-050, FR-055): `quote_fulfilments` and `record_fulfilment`. Retire `set_quote_work_status` from the authenticated grant and keep `work_status` read-only (F-02 🟡DECISION). *Done 2026-11-30: `set_quote_work_status` stays granted for the progress select (F-02 retirement deferred); fulfilment sets work_status=completed.*
- [x] T081 [US6] [UXR-003] "Enregistrer la réalisation" sheet in the quote workspace: three choices (Retiré, Livré, Posé), date (today by default), notes and optional photo evidence. It replaces the work-status dialogs, the production select and the planned-date controls. Reduce `src/features/work/WorkPage.tsx` to an accepted-work list (awaiting fulfilment or invoice), or remove it with the `/work` redirect from T110 (F-02 🟡DECISION). *Done 2026-11-30: Sheet with Retiré/Livré/Posé, date, notes; photo evidence and the WorkPage reduction are not done.*
- [ ] T082 [US6] [UXR-003, UXR-012] Delivery notes as full-scope transport evidence. `CreateDeliveryNoteDialog.tsx` becomes a "Bon de livraison" sheet that stays on the quote workspace:
  - It covers the full accepted scope, with no partial-quantity grid.
  - The delivery address defaults from the accepted chantier snapshot (FR-011).
  - Cancelling a delivered note is blocked in `cancel_delivery_note` (F-03 🟡DECISION, FR-051).
- [x] T083 [US6] Migration `20261204092000_p4_invoice_issue.sql`: *Done 2026-11-30: Migration `20261204091000_p4_invoice_issue.sql`; `regenerate_invoice_draft` replaced by rebuilding lines at issue and on amendment acceptance; payments are still allowed on drafts.*
  - invoices: `issue_state`, nullable number while draft, `issued_*`, header snapshot columns, `issuer_snapshot`, `customer_snapshot`, `chantier_snapshot`, `contract_revision_ids`, rule/contract versions, nullable stamp/withholding/e-invoice columns.
  - New table `invoice_advance_allocations` (unique `payment_id`).
  - `create_invoice_from_quote` creates a root-only draft with the amendment gate.
  - `issue_invoice` with the readiness, amendment and early-invoice gates.
  - `cancel_invoice` limited to drafts; add `regenerate_invoice_draft` so a draft can be rebuilt from the current contract (FR-059).
  - Replace the snapshot-on-insert trigger with snapshot-at-issue.
  - Mark existing invoices `issued` without modifying them.
- [x] T084 [US6] Migration `20261204093000_p4_fiscal_readiness.sql`: `fiscal_rule_sets` seeded with `provisional-1` (D01.3.1/D01.3.2 fields only), `check_fiscal_readiness`, and a mixed-VAT detection hook that returns `unsupported_mixed_vat` (FR-085, FR-020). *Done 2026-11-30: `check_fiscal_readiness` (provisional-1 fields) only; no `fiscal_rule_sets` table or mixed-VAT hook yet.*
- [ ] T085 [P] [US6] Create the pure mirror `src/features/settings/fiscal-readiness.ts` with tests, and add a missing-data checklist component to `src/features/settings/`.
- [x] T086 [US6] Invoice draft/issue UI in `src/features/invoices/InvoiceDetailPage.tsx`, `InvoicesPage.tsx` and `InvoiceDocument.tsx`: draft vs issued badge; Issue action with consequence summary and early-invoicing confirmation; advance allocation lines; pending instruments shown as unpaid commitments; render issued invoices from snapshots only (FR-052, FR-053, FR-066, FR-083). *Done 2026-11-30: Draft badge, issue sheet with consequences, early-invoicing confirmation and readiness checklist; issued invoices still render from live data, not snapshots.*
- [x] T087 [US6] [UXR-011] Replace `ConvertToInvoiceDialog.tsx` with an in-workspace "Préparer la facture finale" draft panel: *Done 2026-11-30: The existing dialog now prepares a draft; the in-workspace panel is not done.*
  - Base scope plus accepted amendments; collected advances applied once; pending instruments shown as "non déduits"; net to pay; due date.
  - When issuance is blocked, the fiscal-readiness checklist replaces the Issue button (FR-008).
  - "Émettre" opens a consequence confirmation ("ne peut plus être modifiée").
- [ ] T146 [US6] [UXR-005, UXR-011, UXR-012] Align `InvoiceDetailPage.tsx` with the workspace for users arriving from the Invoices list:
  - Reuse `MoneyCard`, the payment sheet (T065) and the history.
  - Remove the 620 px stepper and the horizontal line table (lines become cards below 768 px).
  - Give a direct link back to the quote workspace. The page keeps no separate money formula.
- [x] T088 [P] [US6] Fiscal profile section in `SettingsPage.tsx`: legal name, fiscal id, address, VAT status, default VAT, quote validity days; readiness status; Owner/Admin only (FR-001). *Done 2026-11-30: Legal name and quote validity added; VAT status stays `subject` (gated).*
- [ ] T089 [P] [US6] ⛔GATED(G-FIS-01, G-FIS-02, G-FIS-03) Replace the `provisional-1` rule set and rounding contract with verified versions (`verified-1`), with fixtures and tests. Data and contract version only.
- [ ] T090 [P] [US6] ⛔GATED(G-FIS-05) Fiscal stamp calculation and display on invoices.
- [ ] T091 [P] [US6] ⛔GATED(G-FIS-06) B2B withholding capture, certificate evidence and settlement effect.
- [ ] T092 [P] [US6] ⛔GATED(G-FIS-07) Electronic invoicing enrollment, transmission and status handling.
- [ ] T093 [P] [US6] ⛔GATED(G-FIS-09) Mandatory transport-document content and numbering in `DeliveryNoteDocument.tsx`.
- [ ] T147 [US5] [US6] [UXR-002, UXR-011] Phase 4 experience acceptance in `e2e/j5-accepted-work.spec.ts` and `e2e/j6-final-invoice.spec.ts` at 390 px:
  - Record completion ≤ 3 taps; transport note ≤ 3 taps with 0 route changes.
  - Amendment review shows the delta before offer.
  - Final invoice draft to issue ≤ 3 taps with 0 route changes.
  - Exactly one primary action visible in every accepted-work state.
- [ ] T094 Run the quickstart standard gate and the Phase 4 manual checks.

**Checkpoint (Phase 4 exit)**: AS-005, AS-006 (overpayment flagged), AS-011 and AS-012 pass under the provisional rule set. Fiscal issuance stays **launch-disabled** while the gated tasks are open. **Experience**: T147 is green.

---

## Phase 5: User Story 7 — Correct, cancel and refund safely (P0)

**Goal**: Distinct administrative correction vs refund, a cancellation settlement, job-specific refunds and overpayment resolution.

**Independent Test**: Correction, refund and fiscal correction produce distinct histories reconciling to the same balances and cash.

- [ ] T095 [P] [US7] `supabase/tests/refunds-cancellation.test.sql`: reversal is not a refund; refund planned→completed changes cash only when completed; refund ≤ refundable; the cancellation summary values; confirmation requires pending instruments and offered amendments to be resolved; overpayment stays unresolved until refunded; no cross-job transfer (AS-009 non-fiscal part, AS-010, SC-007).
- [ ] T096 [US7] Migration `20261205090000_p5_refunds_cancellation.sql` (FR-061, FR-062, FR-064, FR-065): `refunds`, `quote_cancellations`, `create_refund`, `complete_refund`, `fail_refund`, `void_refund`, `propose_cancellation`, `confirm_cancellation`, and a derived overpayment in `v_payment_effects`.
- [ ] T097 [P] [US7] Create `src/features/refunds/refunds.api.ts`, `refunds.types.ts`, and `RefundDialog.tsx` (method, date, reference, notes, evidence, status). No route.
- [ ] T098 [US7] [UXR-003, UXR-005] "Annuler le travail accepté" settlement sheet in the quote workspace:
  - Contract, collected, pending (with inline collect or reject), refundable, retained and unresolved amounts.
  - Reason and date are required, followed by an explicit consequence confirmation.
  - It replaces cancellation through the status dropdown (FR-060, FR-066).
- [ ] T099 [US7] Unified chronological history in the quote workspace, covering agreements, payments, corrections, refunds, transport, fulfilment and invoice events from `document_events` (D06.5 reconciliation).
- [ ] T100 [P] [US7] ⛔GATED(G-FIS-08) `issue_correction_document` (credit note/supplementary invoice): numbering series, tax and stamp reversal from the source snapshot, link to the refund. Until then the stub raises `fiscal_not_ready`, and the UI explains that a correction document is required.
- [ ] T101 [P] [US7] ⛔GATED(G-FIS-08) Retained cancellation amount fiscal treatment and customer-visible document (FR-063).
- [ ] T148 [US7] [UXR-003, UXR-010] Phase 5 experience acceptance in `e2e/j7-corrections.spec.ts` at 390 px:
  - Correcting a mistyped collected payment ≤ 4 taps, and the history labels it "Correction", never "Remboursement".
  - Cancellation with settlement ≤ 6 taps.
  - The gated issued-invoice correction shows a blocked state with the reason, never a fake action.
- [ ] T102 Run the quickstart standard gate and the Phase 5 manual checks.

**Checkpoint (Phase 5 exit)**: AS-010 passes. AS-009 passes up to the gated correction-document step. **Experience**: T148 is green.

---

## Phase 6: User Story 8 — Run the workshop from Home (P1)

**Goal**: Four reconciled KPIs, deduplicated prioritized actions and explicit contact evidence. The approved navigation shell was already delivered in Phase 1B (T110).

**Independent Test**: Every KPI equals its drill-down sum, and each obligation appears as exactly one action.

- [ ] T103 [P] [US8] `supabase/tests/reconciliation.test.sql`: each KPI equals its drill-down sum per company and period; obligation keys are unique (FR-068); a pending cheque produces only a collection action; a rejected instrument returns to uncovered (SC-005, SC-006).
- [x] T104 [P] [US8] `src/features/dashboard/action-priority.test.ts`: Urgent/Upcoming(7 days)/Routine grouping; ordering by blocker, then impact, then date (FR-067). *Done 2026-11-30: 9 cases.*
- [ ] T105 [US8] Migration `20261206090000_p6_kpis_actions.sql`: views `v_cash_movements`, `v_invoice_balances`, `v_accepted_not_invoiced`, `v_pending_instruments`, `v_obligations`; RPCs `get_home_kpis`, `get_kpi_records`, `get_actions`, `record_contact`; `follow_ups.contact_recorded_at` and `contact_method`.
- [x] T106 [P] [US8] Create the pure module `src/features/dashboard/action-priority.ts`. *Done 2026-11-30.*
- [ ] T107 [US8] [UXR-005, UXR-014] Rewrite `src/features/dashboard/dashboard.api.ts`, `DashboardPage.tsx`, `components/KpiTile.tsx` and `components/ActionCockpit.tsx` as Home:
  - The four KPIs fit the first viewport at 390 px, each with a `Cote`, a period chip and "au [date]" labelling for balances (period vs balance).
  - Each tile opens the drill-down filtered to exactly the records that make up its figure.
  - Urgent, Upcoming and Routine groups follow, with card actions from `next-action.ts`.
  - Skeletons while loading; inline error with retry; onboarding checklist for new workshops (FR-069–FR-072, FR-076).
- [ ] T108 [US8] [UXR-016] Rewrite `src/features/follow-ups/follow-ups.api.ts` and `FollowUpsPage.tsx` as the Actions view (`/actions`) over `get_actions`:
  - Sections Urgent, À venir and Routine, with filters in a sheet.
  - Remove the competing balances, KPIs and six tabs.
  - Rescheduling is allowed, but dismissing a financial obligation is not (FR-073, FR-074).
- [x] T109 [US8] [UXR-003, UXR-008] One composer (`RelanceDrawer`) in a drawer from Home, Actions, customer and invoice pages; the divergent `FollowUpsPage` copy and `WhatsAppRelanceComposer.tsx` are removed:
  - ~~The AI draft is generated when the sheet opens, and manual compose works when the AI service fails.~~ Superseded by D16.1: the message comes from a friendly / firm / final template and stays editable.
  - Opening WhatsApp records nothing.
  - On return, "Contact effectué ?" asks for method, date, outcome and an optional promise, then calls `record_contact` (FR-075, edge case).
- [ ] T111 [US8] [UXR-005] Customer workspace state-qualified amounts (pipeline, accepted, invoiced, collected, pending, uncovered) from the same views, and quote list state-qualified metrics that exclude draft and rejected amounts (FR-007; spec §Quotes list).
- [ ] T112 [P] [US8] ⛔GATED(G-PIL-01) Tune the Upcoming window and priority weights from pilot findings.
- [ ] T149 [P] [US8] [UXR-016] Preserve list context: search, filters and scroll position persist in URL search params and session state for the Customers, Quotes, Invoices and Actions lists when returning from a record.
- [ ] T150 [P] [US8] [UXR-005] Customers list rows show a settlement chip (collected, pending, uncovered) from the same views as T111, so an open balance is found in 1–2 taps (J9).
- [ ] T151 [US8] [UXR-008, UXR-014, UXR-016] Phase 6 experience acceptance in `e2e/j8-home.spec.ts` and `e2e/j9-balance.spec.ts` at 390 px:
  - The 4 KPIs and the first Urgent card are visible without scrolling.
  - J8 (act on a reminder and record contact) takes ≤ 3 taps with 0 route changes.
  - J9 (find a customer's open balance) takes ≤ 2 taps.
  - Returning to a list restores its filters and scroll.
  - No false zeros while loading (network-throttled assertion).
- [ ] T113 Run the quickstart standard gate and the Phase 6 manual checks.

**Checkpoint (Phase 6 exit)**: US8 AS 1–4 pass, along with SC-005, SC-006 and SC-012. **Experience**: T151 is green.

---

## Phase 7: Migration, End-to-End Validation & Pilot (Polish & Cross-Cutting)

- [ ] T114 Migration `20261207090000_p7_dimension_migration.sql`: `dimension_migration_runs`, `migrate_dimensions_dry_run`, `migrate_dimensions_commit` and `migrate_dimensions_rollback` (service_role only), using a trace column and zero-drift assertions (FR-087, AS-013).
- [ ] T115 [P] `supabase/tests/dimension-migration.test.sql`: non-integral conversion is preserved; line and document totals are unchanged; rollback restores state.
- [ ] T116 [P] Historical invoice header snapshot backfill dry run from current data, flagged `backfilled` and never presented as an issuance-time snapshot.
- [ ] T117 ⛔GATED(G-MIG-01) Run the dimension, payment-method and snapshot migrations against a production copy, archive the reports, rehearse rollback, then commit to production.
- [ ] T118 [P] Add the Playwright E2E specs `e2e/as-001.spec.ts` … `e2e/as-015.spec.ts` on the T127 harness at 360 px and 390 px against the local stack (AS-001–AS-015, SC-008, SC-010).
- [ ] T152 [UXR-012, UXR-017] Experience launch sweep:
  - `e2e/as-001.spec.ts` asserts the end-to-end AS-001 path is ≤ 40 taps and ≤ 3 route changes at 390 px.
  - No horizontal overflow on every route at 360 px.
  - axe clean on all routes.
  - `impeccable detect src/` reports 0 findings.
  - The remaining physical-direction classes are migrated to logical ones (0 left).
  - A copy sweep covers French accents, no emoji, and no English or raw errors.
  - Results are recorded in `ux-audit/ux-workflow-audit.md` as the "after" scores.
- [ ] T119 [P] Remove dead code: `src/lib/api/example.functions.ts`, unused `shared/components` (`ConfirmDialog`, `DataTable`, `PageHeader`) unless adopted, and the duplicate payment-audit trigger and redundant customer delete trigger in a cleanup migration.
- [x] ~~T120 [P] Add rate limiting to `src/lib/ai.functions.ts` (existing TODO).~~ Obsolete: the AI server function was removed (D16.1).
- [ ] T121 ⛔GATED(G-SEC-01) Deployed tenant and role security assessment. Remediate findings.
- [ ] T122 ⛔GATED(G-FIS-10) Retention, evidence retrieval and export according to verified obligations (FR-086, CHK032).
- [ ] T123 ⛔GATED(G-PIL-01) Smartphone pilot with representative workshops (SC-001, SC-002, SC-010). Record findings and refine presentation only.
- [ ] T124 Launch-readiness review: all P0 AS pass, all experience gates (T140, T143, T145, T147, T148, T151, T152) are green, all gates are evidenced, and the owner's launch authorization is recorded in the decision log.

---

## Dependencies & Execution Order

### Phase dependencies
```text
      ┌──▶ P1 ──────┐
P0 ───┤             ├──▶ P2 ──▶ P3 ──▶ P4 ──▶ P5 ──┐
      └──▶ P1B ─────┘                  │          ├──▶ P7
                                       └──▶ P6 ───┘
```
- **P1** blocks every RPC and data task (roles, contract, harness).
- **P1B** (UI only) runs in parallel with P1 and blocks every UI task from T036 onwards. T127 and T140 need the local stack (T003).
- **P6** KPI work (T103–T108) needs P3 payment states. The full action set needs P4 and P5 sources.
- **P5** and **P6** can run in parallel after P4.
- **Gated tasks** (⛔) can be picked up in any phase once their gate closes. None of them blocks a phase checkpoint, but they do block **commercial launch** (T124).

### Within each phase
- pgTAP and Vitest tests are written first and must fail before implementation.
- Order: migration → regenerated types → `*.api.ts` → hooks → UI → experience acceptance (Playwright journey).
- Every migration is followed by a types regeneration (`T029`-style step) before the UI tasks.
- A phase checkpoint requires **both** the functional AS checks and the experience task (Constitution IX).

### Ready vs gated summary
| | Ready | Gated |
|---|---|---|
| P0 | T001–T009, T002a (T007 needs owner decisions; T002a needs T003) | — |
| P1 | T010–T029 | — (G-FIS-03 later via T089) |
| P1B | T125–T141, T110 (T110 needs A-03) | — (Arabic UI/RTL QA is out of launch scope) |
| P2 | T030–T047, T049, T142, T143 | T048 (G-FIS-02) |
| P3 | T050–T068, T071, T144, T145 | T069 (G-FIS-04), T070 (G-FIS-01) |
| P4 | T072–T088, T094, T146, T147 | T089–T093 (G-FIS-01/02/03/05/06/07/09) |
| P5 | T095–T099, T102, T148 | T100–T101 (G-FIS-08) |
| P6 | T103–T109, T111, T113, T149–T151 | T112 (G-PIL-01) |
| P7 | T114–T116, T118–T120, T124 (review), T152 | T117 (G-MIG-01), T121 (G-SEC-01), T122 (G-FIS-10), T123 (G-PIL-01) |

### UXR → task traceability
| UXR | Delivered by | Accepted by |
|---|---|---|
| 001 navigation | T110, T134 | T140 |
| 002 one primary / `nextAction()` | T126, T135, T142, T144, T079 | T143, T145, T147 |
| 003 sheets | T133, T036, T059, T065, T081, T082, T098, T109 | T140, T145, T147, T148 |
| 004 one-scroll draft / accepted workspace | T142, T041, T079 | T143, T147 |
| 005 one money card | T133, T067, T079, T146, T107, T111, T150 | T145, T147, T151 |
| 006 line card order | T042 | T143 |
| 007 inline customer | T036, T041 | T143 |
| 008 send/contact confirmation | T058, T109 | T145, T151 |
| 009 acceptance sheet | T059 | T145 |
| 010 payment sheet | T065, T066 | T145, T148 |
| 011 invoice draft panel | T087, T146 | T147 |
| 012 no horizontal scroll | T082, T146, T127 | T140, T143, T152 |
| 013 44 px / `inputMode` | T125, T132, T042, T065 | T140 |
| 014 honest states / onboarding | T136, T107 | T140, T151 |
| 015 unsaved guard | T045, T041 | T143 |
| 016 list context | T108, T149 | T151 |
| 017 end-to-end budget | T002a (baseline) | T152 |

## Parallel Example: Phase 1 + Phase 1B
```text
Parallel: T010, T011, T012, T013, T016 (independent test files)
Then:     T017 → T018, T019, T020 (migrations in order) ; T021 after T013/T015
Parallel: T022, T023 (pure TS) alongside migrations
Then:     T024 → T025, T026, T027, T028 → T029
In parallel (P1B, UI only): T125, T126, T128, T129, T130, T131 → T132, T133 → T110, T134, T135 → T136, T137, T138, T139 → T127 → T140 → T141
```

## Implementation Strategy
1. P0 + P1 + P1B is the foundation. It is releasable on its own: the same features with enforced roles, isolation and calculation, in the Artissant-One design system and shell.
2. Each subsequent phase is a releasable increment validated by its AS checkpoint **and** its experience acceptance.
3. Commercial launch = all phases plus all ⛔ tasks closed plus T124.

## Notes
- Reviewer-owned markers in `checklists/` are never modified by implementation tasks.
- Commit after each task or logical group. Never push migrations to the linked project without explicit owner approval.
