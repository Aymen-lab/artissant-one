# Research: Artissant-One Commercial Readiness

**Feature**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md) | **Date**: 2026-11-30

**Current-state baseline**: application working tree on 2026-11-30, i.e. HEAD `9b7a2aa` plus uncommitted changes (delivery notes UI, invoice/quote workspace rework, WhatsApp relance composer) and 26 Supabase migrations through `20260629170000_invoice_workspace_snapshots.sql`. This baseline is substantially ahead of the discovery baseline `5a4b83d` used by the gap analysis. Findings were gathered by reading source and migrations. Deployed configuration and production data have not been inspected.

This document resolves every technical unknown in the plan's Technical Context. It also separates **verified technical decisions** (which can be implemented now) from **external gates** (which must not be guessed).

---

## Part A — Current state relevant to the plan (deltas versus the gap analysis)

| Area | State at `5a4b83d` (gap analysis) | Current working tree | Consequence for plan |
|---|---|---|---|
| Advances | Payments required an invoice | `payments.payment_type = 'deposit'` with `quote_id`, created by `record_quote_deposit`; deposits are added to `invoices.paid` by `sync_invoice_totals` | Extend deposits rather than introduce a new advance entity |
| Payment states | All methods collected immediately | Still true. `method` is free text, with no pending/collected/rejected states, no reference and no expected date. Soft void exists (`void_payment`) and delete is blocked by a trigger | Add an instrument state machine. Restrict `void` to erroneous pending entries and add a linked reversal for collected entries |
| Direct writes | Business tables directly writable | Financial tables are read-only to clients and written through SECURITY DEFINER RPCs. Direct writes remain on `customers` (insert/update), `companies` (insert), `user_roles` (owner ALL) and `next_document_number` (callable) | Close the remaining holes in Phase 1 |
| Roles | Unverified | **No RPC checks role.** Role checks exist only in RLS for `products`, `companies` and `user_roles`. `set_profile_company_id` only works for the company `owner_id`, so non-owner members cannot be attached to a company | Role enforcement and membership onboarding are Phase 1 blockers |
| Quote lifecycle | Free status edits | Strict `validate_quote_status_transition`: draft→sent→(follow_up)→accepted/rejected, with accepted and rejected terminal. A content-lock trigger applies to accepted, archived and invoiced quotes. Sent, follow_up and rejected quotes are still editable in place. **Two `set_quote_status` overloads exist (2- and 3-argument)**, which can make 2-argument calls ambiguous | Introduce immutable revisions. Drop the legacy overload |
| Acceptance record | None | Only a `document_events` row (`quote_accepted`) | Add an acceptance record |
| Amendments | Independent quote | `quote_type='amendment'` + `parent_quote_id`. Each amendment has its own totals and can receive its own invoice. `invoices.source_amendment_id` is never set | Reuse the amendment quote row as the "working copy of the full current scope". Forbid separate invoices for amendments |
| Fulfilment | None | `quotes.work_status` has 7 production-like states (materials_purchase, in_production, ready, installation_scheduled, completed, cancelled, not_started) with no transition rules | **Conflicts with FR-049/FR-055** (one completion event; no production tracking). See finding F-02 |
| Transport | None | `delivery_notes` (BL numbering, draft/delivered/cancelled) with **partial line quantities** | Reuse as transport evidence. Partial quantities conflict with FR-055. See F-03 |
| Invoice snapshot | None | `invoice_lines` is snapshotted from quote lines on insert. Header amounts, tax, issuer and customer are not snapshotted. There is no draft/issued distinction: the invoice is numbered and live at creation | Complete the snapshot. Add a draft→issued boundary |
| Credit notes | None | `invoices.document_type` ('invoice','credit_note','supplementary_invoice') and `original_invoice_id` exist, but no RPC uses them. Non-negative CHECKs and the one-active-invoice-per-quote index would block them | Reuse the columns for fiscal correction documents (gated) |
| Product catalogue | None | `products` table plus Products page, and `pricing_unit` gained `forfait` | **Exclusions and unit list need confirmation.** See F-01 and F-04 |
| VAT | Hardcoded 19 | `companies.default_tax` and `quotes.tax_rate` default to 19. The RPCs coalesce a null rate to **0** | Default from the company. Reject a null rate. Rate list is gated |
| Rounding | Not defined | No `round()` anywhere. Quote amounts are unbounded `numeric`. `invoice_lines`/`products` use `numeric(…,3)` | Single calculation contract (see R-02) |
| Customer | No type | No type, no duplicate detection. Archive exists. **RLS defect**: the archived-customer update check allows direct un-archiving but blocks editing | Phase 2 |
| Generated types | — | `src/integrations/supabase/types.ts` is stale: it is missing `invoice_lines`, new invoice columns and several functions | Regenerate in Phase 1 |
| Tests | — | 12 Vitest files / 52 tests (all pure domain functions) pass. `tsc --noEmit` passes. No database, RPC, RLS or E2E tests. Heavy `(supabase as any)` hides schema drift | Add a database test harness in Phase 1 |
| Version control | — | 7 of 26 migrations (`20260612090000` onward) and the products, work, delivery-notes and quote-detail modules are **untracked**. ~4,000 lines of tracked files are modified but uncommitted. Whether those migrations are applied to the linked Supabase project is unknown | Commit a baseline and confirm deployed migration state before any new migration (Phase 0) |
| Notes privacy | — | `QuoteTotalsCard` labels `notes` "Notes internes", but `QuoteDocument.tsx` prints them to the customer | P0 privacy fix (Phase 2) |
| Quote form | — | `QuoteForm.tsx` hardcodes tax 19 and the conditions text "Devis valable 30 jours. Acompte 50% à la commande." Dimensions are in metres. There is no unsaved-change guard, validity date or advance request | Phase 2/3 |
| Role UI | — | The UI never reads `user_roles`. There is no role-aware action gating | Phase 1 |
| Dead code | — | `QuoteLifecycleStepper` is imported but never rendered. `ConfirmDialog`, `DataTable` and `PageHeader` are unused. `src/lib/api/example.functions.ts` is never imported | Clean up opportunistically and record as tasks |

---

## Part B — Technical decisions (implementable now)

### R-01 Database test harness
- **Decision**: Use Supabase CLI local stack (`supabase start`, `supabase db reset`) with pgTAP tests under `supabase/tests/*.test.sql`, run by `supabase test db`. Seed two companies and Owner/Admin/Sales users per company in `supabase/tests/fixtures/`.
- **Rationale**: The project already uses Supabase CLI (`supabase/config.toml`, `.temp/linked-project.json`). pgTAP is the supported test path for RLS and SECURITY DEFINER RPCs, and it can simulate `auth.uid()` per test through `request.jwt.claims`.
- **Alternatives rejected**: Tests against the linked hosted project, because they mutate shared data. Mocked Supabase client tests, because they cannot prove RLS or transaction behavior (Constitution III).
- **Amendment (D12, 2026-11-30)**: Docker is not available. The harness runs against the hosted test project `artissant-one-test`, never production.
  - Migrations: `supabase db push --db-url <test>`, or the CLI linked to the test ref.
  - Reset per run: a `scripts/test-db-reset` that drops and recreates the public schema objects through the migrations on the test project only, guarded by a ref check.
  - pgTAP: `create extension pgtap` on the test project. `supabase test db` runs `pg_prove` in a Docker container, so the test files run through a small Node runner (`scripts/pgtap.mjs` with `pg`). It executes each `supabase/tests/*.test.sql` inside `begin … rollback`, parses the TAP output and fails on any `not ok`. The same `.test.sql` files stay compatible with `supabase test db` if Docker becomes available.
  - To verify in T003: pgtap is installable on the test project, and the runner reports a deliberately failing test as failed.

### R-02 Calculation and rounding contract
- **Decision**: One contract with two implementations kept identical by shared golden fixtures:
  - **Authoritative**: SQL functions `calc_line_total`, `calc_quote_totals` and `round_tnd`, used by every RPC.
  - **Mirror**: a pure TypeScript module `src/shared/lib/money.ts`, used by previews, refactored from `quote-calculations.ts`.
  - Golden cases live in `supabase/tests/fixtures/golden-calculations.json` and are consumed by both Vitest and pgTAP.
  - Amounts are stored as `numeric(14,3)` (millimes).
  - The calculation sequence is line total → subtotal → discount → accessories → taxable base → VAT → total TTC, with an explicit rounding point at each step selected by `round_tnd(value)`.
- **Provisional rounding rule**: Round half away from zero to 3 decimals at line total, taxable base, VAT and total. It is labelled `rounding_contract_version = 'provisional-1'` and stored on every snapshot.
- **Gate**: G-FIS-03 (TND precision/rounding). When verified, a new contract version is added. Historical snapshots keep their version and are never recomputed (FR-018, FR-083).
- **Rationale**: Removes the current drift between the client preview, the RPC and the `numeric(…,3)` columns. Versioning lets the verified rule land later without migrating history.

### R-03 Authorization model
- **Decision**:
  - Add SQL helpers `current_member_role()`, `assert_company_role(variadic roles app_role[])` and `assert_same_company(company_id)`.
  - Every SECURITY DEFINER RPC calls them as its first statement, using the D06.7 matrix encoded once in `contracts/authorization-matrix.md`.
  - The UI reads the role from `useAuth()` and uses a pure `can(action, role)` module (`src/shared/lib/permissions.ts`) generated from the same matrix. Both are covered by tests.
  - Membership is administered by Owner-only RPCs `invite_member` / `set_member_role` / `remove_member`, plus a fixed `set_profile_company_id` path for invited members. The direct `user_roles` "Owner manage roles" ALL policy is removed.
- **Rationale**: FR-080–FR-082. The existing pattern is already "RPC as the boundary", so only the role assertion is missing.
- **Open security gate**: G-SEC-01 (deployed policy assessment) still applies after implementation.

### R-04 Immutable offered revisions
- **Decision**: Keep `quotes` + `quote_lines` as the live editable draft, so the existing editor and `update_quote_with_lines` are reused.
  - Add `quote_revisions` (revision_no, status offered/accepted/rejected/superseded, a full snapshot jsonb of company/customer/chantier/lines/totals/terms/advance request/validity, `rounding_contract_version`, communication method/date, actor, recorded_at).
  - `offer_quote_revision` freezes the current draft into a new revision. Editing an offered or rejected quote calls `start_quote_revision`, which reopens the live row as a draft of revision n+1. The prior revision becomes superseded when the next one is offered.
  - Documents and printouts of offered/accepted revisions render from the snapshot.
- **Rationale**: FR-026–FR-028 and FR-083 with minimal disruption. The quote remains the central object (FR-009). `sent`/`follow_up` statuses map to "has an offered revision".
- **Alternative rejected**: A new quote row per revision. It fragments the central workspace, numbering and history.

### R-05 Acceptance record
- **Decision**: Add `quote_acceptances` (revision_id unique, business acceptance_date, method enum {signed_paper, in_person, whatsapp, email, phone}, accepting_person, notes, evidence storage path, expired_reconfirmation {date, method} nullable, actor, recorded_at), written only by `record_quote_acceptance`. That RPC locks the quote, verifies that the revision is offered, enforces expiry reconfirmation and writes one event. UI copy never says "signature".

### R-06 Amendments as full-scope working copies
- **Decision**: Reuse `quote_type='amendment'` rows. When an amendment is created, the current agreed scope (accepted base or latest accepted amendment) is copied into the amendment draft's lines, with `source_line_id` linking each line to its origin.
  - Line-level diff (added/removed/changed) and net TTC delta are computed by the pure module `amendment-diff.ts` and by SQL `calc_amendment_delta`.
  - Amendments use the same revision/acceptance lifecycle. On acceptance, `accept_amendment` stores the delta snapshot and sets the root quote's `current_contract_revision_id`.
  - Constraints: at most one offered amendment per root (partial unique index); amendments never receive their own invoice; withdrawal is an explicit event.
- **Rationale**: FR-044–FR-047. The contract total equals the latest accepted full scope, which is algebraically identical to base plus sequential deltas. Both are stored for traceability.

### R-07 Payment instruments, reversals and refunds
- **Decision**: Extend `payments`:
  - `method` becomes a CHECK-constrained list {cash, cheque, transfer, traite, card, other}. Existing free-text values are mapped by a migration that preserves the original in `method_legacy`.
  - Add `status` {pending, collected, rejected, voided, reversed}, `reference`, `bank_name`, `expected_collection_date`, `collected_at`, `rejected_at`, `rejection_reason`, `reversal_of_payment_id` and `replacement_of_payment_id`.
  - `sync_invoice_totals` and all balances count only `collected` rows that are not reversed.
  - `void` is allowed only for pending entries. Collected corrections use `reverse_payment`, which creates a linked reversal and an optional replacement.
  - A new table `refunds` {payment_id, correction_document_id nullable, amount, method, business_date, reference, status planned/completed/failed/voided, evidence} handles outbound cash. It is never a payment row.
- **Rationale**: FR-035–FR-043 and FR-056–FR-062. Keeps the existing deposit mechanism and the `payment_type` split.

### R-08 Fulfilment and transport
- **Decision**:
  - Add `quote_fulfilments` (root quote unique while active, type {collected_by_customer, delivered, installation_completed}, business date, notes, evidence, actor, recorded_at), written by `record_fulfilment`.
  - `delivery_notes` remains the transport-evidence document, created for the full accepted scope.
  - `work_status` production states are retired from the UI and RPC surface. The column is retained read-only for history and is not dropped.
  - This decision depends on the resolution of F-02 and F-03.

### R-09 Invoice draft/issue boundary and snapshot
- **Decision**:
  - Add `invoices.issue_state` {draft, issued}, `issued_at`, `issued_by`, header snapshot columns (subtotal, discount, transport, installation, tax_rate, tax_base, tax_amount, total), `issuer_snapshot` jsonb, `customer_snapshot` jsonb, `rounding_contract_version` and `fiscal_rules_version`.
  - Drafts carry no number. `issue_invoice` assigns the FAC number gaplessly, freezes the snapshot and passes the fiscal-readiness and amendment gates.
  - The existing `create_invoice_from_quote` becomes "create draft final invoice" for the root quote's current contract.
  - The existing snapshot trigger is replaced by explicit snapshotting at issuance.
- **Gate**: Which document constitutes the fiscal issue event, and what it must contain, is G-FIS-01/04/08. Until then, the issuance rule set version is `provisional`.

### R-10 Fiscal-readiness rule set
- **Decision**: Add a pure module `src/features/settings/fiscal-readiness.ts` plus SQL `check_fiscal_readiness(company, customer, transaction)` returning a list of missing items. Mandatory field lists come from a versioned rule table `fiscal_rule_sets` seeded with a provisional set, which contains only fields already named in D01.3.1 and D01.3.2 (legal name, fiscal identifier, address, VAT status). The verified set replaces it when G-FIS-01 closes.
- **Rationale**: FR-085 must block issuance without guessing. Making the rule set data-driven confines the gated change to data, not code.

### R-11 Home KPIs and Actions as one server-side source
- **Decision**: Add SQL views `v_cash_movements`, `v_invoice_balances`, `v_accepted_not_invoiced`, `v_pending_instruments` and `v_obligations` (one row per underlying obligation with priority inputs). RPCs `get_home_kpis(period_start, period_end)` and `get_actions(filters)` read only from these views. Drill-downs query the same views with the KPI's filter, so totals reconcile by construction. The existing `dashboard.api.ts` and `follow-ups.api.ts` aggregations are replaced by calls to these RPCs. Ranking follows FR-067 in the pure module `action-priority.ts`.

### R-12 Millimetre dimensions and historical migration
- **Decision**: Add `width_mm`, `height_mm` and `length_mm` (`numeric(12,3)`, which allows non-integral legacy values) and `dimension_source` {mm_entry, migrated_from_m} to `quote_lines` and `invoice_lines`. New entry writes mm only. Legacy metre columns stay read-only.
  - The calculation uses mm/1000 exactly.
  - Migration path: `migrate_dimensions_dry_run()` produces a reconciliation report; `migrate_dimensions_commit()` runs inside a transaction with assertions; `migrate_dimensions_rollback()` restores the prior state. Stored line and document totals are never recomputed.
  - Commit is gated by G-MIG-01.

### R-13 Mobile form protection and navigation
- **Decision**:
  - Unsaved-change protection uses TanStack Router `useBlocker` plus `beforeunload` in a shared hook `useUnsavedChangesGuard`.
  - Inline customer creation reuses one `CustomerFormDialog` (vaul drawer on mobile).
  - Navigation follows FR-077/FR-078 and UXR-001 (delivered in Phase 1B): a desktop rail and a mobile bottom bar with a Plus sheet in `src/routes/_app.tsx`. Route paths `/dashboard` and `/follow-ups` are kept and redirect from `/home` and `/actions` to avoid breaking links; labels become Home and Actions.

### R-14 Generated types and API layer
- **Decision**: Regenerate `src/integrations/supabase/types.ts` after every migration (`supabase gen types typescript --local`). Each feature's `*.api.ts` calls RPCs only for mutations. Query keys and invalidation are centralized per feature hooks file (existing pattern).

### R-15 Design-system realisation (D09, Constitution X)
- **Decision**: Implement design-system.md as the token layer in the existing `src/styles.css` (Tailwind v4 `@theme`). Semantic CSS variables (`--paper`, `--ink`, `--teal`, â€¦) are mapped to the shadcn variable names, so existing primitives restyle without being rewritten.
- One `state-tokens.ts` map replaces the 8 local colour maps and 3 copies of `STATUS_META`.
- Fonts: self-hosted woff2 (Barlow 400/500/600, Barlow Semi Condensed 500/600), with `font-display: swap` and preload for 2 files. No CDN, because offline-tolerant workshops need it and it is a privacy choice.
- **Rationale**: Evolve, not rebuild (II). Tokens restyle the 40+ existing shadcn components centrally.
- **Rejected**: A new component library, because it would be a rewrite. Google Fonts CDN, because it is a network dependency and a privacy concern.

### R-16 RTL readiness by construction
- **Decision**: An ESLint rule (via `eslint-plugin-tailwindcss` or a small custom `no-restricted-syntax` regex) bans physical classes (`ml-/mr-/pl-/pr-/left-/right-/text-left/text-right/border-l/border-r/rounded-l/rounded-r`) in new or touched files. They are replaced by `ms-/me-/ps-/pe-/start-/end-/text-start/text-end`.
- `<html lang="fr" dir="ltr">` is set from one locale setting. Directional icons mirror through a `.rtl-flip` utility.
- The existing 279 occurrences migrate per touched screen, and a final sweep happens in Phase 7.
- **Rationale**: French now, RTL-ready (D08) without an Arabic translation effort.

### R-17 Sheets, sticky action bar and `nextAction()`
- **Decision**: Use the existing vaul `Drawer` (bottom sheet below 768 px) and radix `Sheet` (side panel at 768 px and above), wrapped once as `SheetForm`. Both are currently unused.
- Centred `AlertDialog` is reserved for irreversible confirmations (issue, cancel, correct).
- `next-action.ts` is a pure function of quote + revision + payments + fulfilment + invoice + role, returning `{ id, label, sheet }`. It is unit-tested per state and is the only source for the sticky `ActionBar` primary and the Home and Actions card buttons. It wraps the existing `quote-capabilities.ts` and `quote-workflow.ts`; it does not replace them.
- **Rationale**: UXR-002/003. It removes the contradictions between the next-step text and the primary button that the audit found.

### R-18 Experience acceptance tooling
- **Decision**: Use Playwright (new dev dependency) with a `tapCounter` fixture that counts `click`/`tap`/`fill`-completing interactions and `page.url()` changes. Journeys J1â€“J8 at 390 Ã— 844 and 1440 Ã— 900 against the local seeded stack.
- Each journey asserts its budget from the plan's experience exit gates.
- Additional checks: horizontal-overflow assertion (`scrollWidth <= clientWidth`) on every route at 360 px for UXR-012/SC-010; axe-core for contrast and labels; `impeccable detect src/` in CI with 0 findings on touched files.
- **Rationale**: Turns UX quality into a repeatable gate (IX) instead of a subjective review.

### R-19 Browser validation of authenticated screens
- **Decision**: The audit reviewed authenticated screens from code (D08 amendment). Task T002a captures real screenshots of every journey at 390 px and 1440 px against the hosted test project (D12). Those screenshots are the "before" baseline for the Phase 1B and Phase 2 reviews.
- If T002a contradicts an audit finding, the finding is corrected in ux-workflow-audit.md before the related UX task starts.

### R-20 Copy and language
- **Decision**: All UI strings are in French with accents and no emoji. RPC error codes map to French messages that state the reason and the next valid action (extends T027).
- Strings are centralised per feature in `*.copy.ts` so that a later Arabic locale does not need a refactor. Full i18n infrastructure is not adopted now, because the spec scope is French only.

---

## Part C — External gates (must not be guessed)

| Gate | Owner | Blocks | Required evidence to close |
|---|---|---|---|
| **G-FIS-01** Issuer/customer mandatory data | Compliance (Tunisian accountant) | Final fiscal-readiness rule set; FR-004, FR-085 | Field list per B2C/B2B issuance with source |
| **G-FIS-02** VAT rates and product+accessory single-rate treatment | Compliance | Supported rate list; FR-020 | Rate list and confirmation for target scenarios |
| **G-FIS-03** TND precision and rounding sequence | Compliance | Verified rounding contract version; FR-018, SC-005 | Rounding rule per step and worked examples |
| **G-FIS-04** Advance document and tax point | Compliance | Advance receipt document, numbering and VAT event; FR-035 (fiscal part), FR-052 | Document type, mandatory content, issue event |
| **G-FIS-05** Fiscal stamp | Compliance | Stamp on invoice/receipt totals and refunds | Applicability, amount, base and total treatment |
| **G-FIS-06** B2B withholding | Compliance | Withholding capture and settlement effect | Applicability, rates, certificate, balance effect |
| **G-FIS-07** Electronic invoicing | Compliance and integration | E-invoice transmission and status | Scope, enrollment, identifiers, transmission spec |
| **G-FIS-08** Corrections, credit notes, refunds, retained amounts | Compliance | Fiscal correction documents; FR-054, FR-059–FR-063 | Document types, issue boundary, numbering, tax/stamp treatment |
| **G-FIS-09** Transport document | Compliance | Mandatory delivery-note content/numbering; FR-051 | Required content and timing |
| **G-FIS-10** Retention and evidence | Compliance | Retention/export; FR-086, CHK032 | Retention period, immutable content, proof |
| **G-SEC-01** Deployed tenant/role assessment | Security reviewer | Launch | Test report against the deployed project |
| **G-MIG-01** Production data inventory and migration rehearsal | Data owner + engineering | Dimension migration commit, method mapping, snapshot backfill | Inventory, dry-run report with zero drift, rollback rehearsal |
| **G-PIL-01** Smartphone pilot | Product owner | SC-001, SC-002, SC-010, FR-067 tuning | Pilot results with representative workshops |

**Gate handling rule**: Engineering builds the extension point (rule set, contract version, document type, gate check) and the provisional behavior. It does not mark a gated requirement as satisfied, and it does not enable a gated capability for commercial launch, until the gate's evidence is recorded in `docs/product/compliance-workstream.md` or the decision log.

---

## Part D — Findings that need owner confirmation

These are conflicts between the approved specification and functionality already built after the discovery baseline. They do not block Phase 1. They do block the phase that touches the affected area.

| ID | Conflict | Spec reference | Recommendation |
|---|---|---|---|
| **F-01** | A `products` catalogue and Products page exist. The spec excludes a "material catalogue" and "product configurator" | D06.2 exclusions; spec §Excluded; functional review allows "fixed launch product choices may be shortcuts" | Retain as optional **line shortcuts** (name, type, unit, base price) that prefill an editable line. Freeze further catalogue scope. Record as a decision. Needed by Phase 2 |
| **F-02** | `work_status` exposes production states (materials purchase, in production, ready, installation scheduled) | FR-049, FR-055 (no production tracking) | Replace with the single completion event. Keep the historical column read-only. Needed by Phase 5 |
| **F-03** | Delivery notes support partial line quantities | FR-055 (no partial fulfilment); FR-051 transport evidence | Keep delivery notes as transport evidence covering the full accepted scope. Disable partial quantities at launch. Needed by Phase 5 |
| **F-04** | `pricing_unit` includes `forfait` | FR-014 lists m², linear metre and piece | Treat `forfait` as **piece with quantity 1** in UI and deprecate it for new lines, or approve it as a fourth unit. Needed by Phase 2 |
| **F-05** | Quote status `follow_up` exists as a stored commercial state | Spec state model has no follow_up state; follow-up is an action | Map `follow_up` to "offered" in the revision model. Follow-up becomes a derived action. Needed by Phase 3 |
