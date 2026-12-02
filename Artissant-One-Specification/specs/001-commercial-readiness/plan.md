# Implementation Plan: Artissant-One Commercial Readiness

**Branch**: `001-commercial-readiness` (to be created at Phase 0) | **Date**: 2026-11-30 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/001-commercial-readiness/spec.md`, decision log D01–D10, compliance workstream, [UX & workflow audit](ux-audit/ux-workflow-audit.md), [design system](design-system.md), `PRODUCT.md`.

## Summary

Bring the existing Artissant-One application (TanStack Start + Supabase) to the approved commercial-readiness specification by evolving it incrementally:

- Close integrity gaps first: roles, tenant boundary, calculation contract and test harness.
- In parallel, lay the **experience foundation** (Phase 1B): the "Workshop Shop Drawing" design system (D09), the Artissant-One shell with approved navigation (FR-077/078), shared sheets, the money card and a single `nextAction()`.
- Then deliver the customer-to-payment journey in independently testable phases: customer and quote core; offer, acceptance and advances; accepted-work lifecycle and final invoice; corrections and refunds; Home/Actions.
- Every phase is accepted on **two gates** (Constitution IX): functional (AS-xxx) and experience (UXR-xxx with tap budgets at 390 px, from the audit).

Everything dependent on Tunisian fiscal verification is built as a versioned extension point behind an issuance gate and stays disabled for commercial launch until its gate closes. See [research.md](research.md) Part C.

## Technical Context

**Language/Version**: TypeScript 5.8 (strict), React 19; PostgreSQL (Supabase) SQL/PLpgSQL

**Primary Dependencies**: TanStack Start/Router/Query, Supabase JS v2, Tailwind v4, shadcn/radix, vaul (sheets), zod, date-fns, lucide, ~~Lovable vite config; Lovable AI gateway for drafting~~ (removed, D16.1–D16.2: explicit Vite config, template messages). **Fonts** (new): self-hosted Barlow and Barlow Semi Condensed (D09). **Dev** (new): Playwright for E2E and tap-budget checks; the Impeccable detector for UI regressions

**Storage**: Supabase Postgres with RLS. All financial and fiscal writes go through SECURITY DEFINER RPCs. Supabase Storage holds optional evidence files.

**Testing**: Vitest (existing: 12 files, 52 tests); **new** pgTAP on the hosted test project through a Node runner (R-01 amendment, D12); shared golden calculation fixtures; **new** Playwright journeys at 390 px and 1440 px with tap and route counters (UXR-017); `impeccable detect` and a logical-property lint in CI

**Target Platform**: Web (SSR via TanStack Start/nitro), mobile-first browsers at a 360 px minimum width, desktop

**Project Type**: Web application, single project (frontend + Supabase backend in one repository)

**Performance Goals**: Home and Actions load ≤ 2 s on 4G for a workshop with ≤ 2,000 quotes. Interactive calculation feedback ≤ 100 ms (pure TS mirror).

**Constraints**:
- No guessed fiscal values.
- Immutable history.
- Forward-only additive migrations.
- No new top-level modules beyond the approved navigation.
- The app stays releasable at each phase exit.

**Scale/Scope**: Small workshops (1–10 users per company). 87 FRs, 15 AS, roughly 30 screens/dialogs touched.

## Constitution Check

*Checked against [.specify/memory/constitution.md](../../.specify/memory/constitution.md) v1.1.0, both before Phase 0 research and again after design.*

| Principle | Status | Evidence |
|---|---|---|
| I. Spec is source of truth | ✅ | Every phase maps to FR/AS ids. Five conflicts with existing code are raised for decision (F-01–F-05) rather than silently resolved |
| II. Evolve, never rebuild | ✅ | Reuses `quotes`/`quote_lines`/`payments`/`invoices`/`delivery_notes`/`follow_ups`, existing RPCs and the feature-folder layout. New tables are only for concepts with no current home (revisions, acceptances, fulfilments, refunds, allocations, corrections, cancellations) |
| III. Authoritative state at DB boundary | ⚠️ → ✅ after Phase 1 | Today no RPC checks role, and `customers`/`companies`/`user_roles` allow direct writes. Phase 1 closes both |
| IV. Immutable history and snapshots | ⚠️ → ✅ after Phases 3–4 | `quote_revisions` and issuance snapshots. Sent and rejected quotes stay editable until Phase 3 |
| V. One financial meaning | ⚠️ → ✅ after Phases 1, 3 and 6 | Calculation contract (Phase 1), payment states (Phase 3), single obligation/KPI views (Phase 6) |
| VI. Never guess fiscal rules | ✅ | Versioned `fiscal_rule_sets`, rounding contract version, correction stub raising `fiscal_not_ready`, stamp/withholding/e-invoice columns left unpopulated |
| VII. Test the rule, then the screen | ✅ | pgTAP harness is a Phase 1 prerequisite. Pure modules for diff, priority, permissions and money |
| VIII. Mobile-first within scope | ✅ | Phase 1B shell and navigation, Phase 2 editor. F-01–F-03 keep built extras from widening scope |
| IX. Experience is a gate | ✅ | Every phase row below has a UX exit (UXR ids and tap budgets). Audit baseline is 15/40, about 89 taps for AS-001 |
| X. One design system | ⚠️ → ✅ after Phase 1B | Today: 279 physical-direction classes, 0 logical; 16 radii; 8 colour maps; PVALUX branding. Phase 1B lands tokens, lint and shell; later phases migrate each touched screen |

**Post-design re-check**: No violations require Complexity Tracking. The ⚠️ items are current-state gaps that the plan closes in its phases. They are not design violations.

## Project Structure

### Documentation (this feature)

```text
specs/001-commercial-readiness/
├── spec.md                     # approved specification (source of truth)
├── plan.md                     # this file
├── research.md                 # current state, technical decisions, external gates, findings
├── data-model.md               # schema extensions and state machines
├── quickstart.md               # phase validation guide
├── contracts/
│   ├── authorization-matrix.md
│   ├── rpc-contracts.md
│   └── calculation-contract.md
├── design-system.md            # D09 visual system: tokens, type, spacing, components, responsive/RTL
├── ux-audit/                   # D10 source: ux-workflow-audit.md, screenshots/, detector/, raw/
├── tasks.md                    # $speckit-tasks output
├── analysis.md                 # $speckit-analyze output
├── current-state-gap-analysis.md / spec-readiness-assessment.md   # discovery inputs
└── checklists/
```

### Source Code (application repository root `artissant-one/`)

```text
supabase/
├── migrations/                 # new: 2026113xxxxxxx_<phase>_<topic>.sql (forward-only)
├── seed.sql                    # new: local dev seed
└── tests/                      # new: pgTAP
    ├── fixtures/ (companies, users, golden-calculations.json)
    ├── authorization.test.sql, tenant-isolation.test.sql, concurrency.test.sql
    └── <feature>.test.sql, reconciliation.test.sql

PRODUCT.md                      # strategic design context (Impeccable); DESIGN.md generated at end of Phase 1B
public/fonts/                   # new: self-hosted Barlow, Barlow Semi Condensed (woff2)
e2e/                            # new: Playwright journeys + tap/route counters (390 px, 1440 px)
src/
├── styles.css                  # rewritten token layer (design-system.md §3–§6): semantic tokens only
├── components/ui/              # existing shadcn, restyled; new: action-bar, sheet-form, money-card, state-chip, cote, dimension-input, segmented
├── shared/lib/                 # format.ts (existing), new: money.ts, permissions.ts, next-action.ts, state-tokens.ts, use-unsaved-changes-guard.ts
├── hooks/use-auth.tsx          # extend: role from user_roles
├── routes/_app.tsx             # Artissant-One shell: desktop rail (6) / mobile bottom bar (5) + Plus sheet
├── routes/_app/…               # existing file routes; add redirects /home→/dashboard, /actions→/follow-ups
├── integrations/supabase/types.ts   # regenerated after every migration
└── features/
    ├── customers/              # CustomerFormDialog (shared), duplicate warning, type fields
    ├── quotes/                 # editor sections, revisions, acceptance, amendment-diff.ts, quote workspace
    ├── payments/               # instrument states, collection/rejection/reversal dialogs
    ├── invoices/               # draft/issue, advance allocation, corrections (gated)
    ├── delivery-notes/         # transport evidence (full scope)
    ├── fulfilment/             # new feature folder (domain + dialog only; no route) inside quote workspace
    ├── refunds/                # new feature folder (domain + dialog only; no route)
    ├── dashboard/              # Home: get_home_kpis, drill-downs, action groups, empty states
    ├── follow-ups/             # Actions view: get_actions, record_contact, template messages (D16.1)
    ├── settings/               # company + fiscal profile, fiscal-readiness.ts, members (Owner)
    ├── products/ work/         # retained per F-01/F-02 decisions
```

**Structure Decision**: Single web project. Domain rules live in pure TS modules beside each feature, mirrored by SQL RPCs. `fulfilment/` and `refunds/` are code folders only. They add **no route or navigation entry** (FR-079).

## Phase Plan

Each phase is independently releasable, has explicit dependencies, and splits its work into **Ready** (implementable now) and **Gated** (blocked by an external gate). Task ids refer to [tasks.md](tasks.md).

| Phase | Goal | Depends on | Ready scope | Gated scope | Exit / acceptance criteria |
|---|---|---|---|---|---|
| **0 Baseline & gates** | Make the current state safe to build on | — | Commit the working tree as a baseline on branch `001-commercial-readiness`; confirm deployed vs local migration state; install the pgTAP harness and fixtures; regenerate types; provision the hosted test project and `supabase-test` MCP (D12); authenticated browser baseline (T002a); owner decisions recorded (D11, done) | Start compliance (G-FIS-01–10), production data inventory (G-MIG-01) and the security assessment plan (G-SEC-01) in parallel. They are owned outside engineering | Clean `git status`; `supabase db reset` + `supabase test db` run green on a smoke test; deployed migration list recorded; decisions recorded in the log |
| **1 Integrity foundation** | Tenant and role enforcement, calculation contract | 0 | Role helpers and assertions in all existing RPCs; close direct writes (customers/companies/user_roles/next_document_number); fix member onboarding; drop the ambiguous `set_quote_status` overload; `money.ts` + SQL `calc_*`/`round_tnd` with golden fixtures; `permissions.ts`; role in `useAuth`; role-aware action gating in existing screens; remove the hardcoded 19 in the RPC coalesce | Verified rounding rule (G-FIS-03) becomes contract v2 later | AS-015 passes in pgTAP for every existing RPC × role × company; golden fixtures pass identically in Vitest and pgTAP; existing 52 tests still pass |
| **1B Experience foundation** | Design system and shell that every later screen builds on (D08–D10) | 0 (parallel with 1) | Token layer in `styles.css`; self-hosted fonts; logical-property lint; state-token map; shell with rail, bottom bar, Plus sheet and route redirects (`/work`, `/products`, `/follow-ups`); `ActionBar`, `SheetForm`, `MoneyCard` (static props), `StateChip`, `Cote`, `DimensionInput`, `Segmented`; `next-action.ts` skeleton over existing capabilities; skeleton, empty and error patterns; PVALUX→Artissant-One; `dir`/`lang` on `<html>`; focus ring; restyle of shared primitives; Playwright harness and authenticated browser baseline (needs local stack); DESIGN.md generated | Arabic UI and RTL visual QA (future language decision); visual details that depend on fiscal document layout (G-FIS-06/09) | UXR-001, 002 (shell part), 003 (component), 012, 013, 014 (patterns) pass; detector 0 findings on touched files; lint: 0 new physical-direction classes; AA contrast tests on tokens; no PVALUX string |
| **2 Customer & mobile quote core** | US1, US2 | 1 | Customer type, conditional fields, duplicate warning, archive/restore/delete-unused, shared compact form + inline create, New quote preselected; quote chantier fields, mm dimensions for new lines, billing-unit validation UI=RPC, notes split (privacy fix), `valid_until`, company VAT default, removal of the 50% wording, mobile editor sections, unsaved-change guard, exact customer preview | Mandatory B2B/B2C fiscal fields (G-FIS-01) only affect the readiness rule set; supported VAT list (G-FIS-02). Historical m→mm conversion of legacy lines (G-MIG-01) waits for Phase 7 | US1 AS 1–3, US2 AS 1–4 pass; AS-014 customer + quote part at 360 px; no internal note in any customer output (automated test) |
| **3 Offer, acceptance, advances** | US3, US4 | 2 | `quote_revisions`, offer/revise/supersede, communication evidence, `quote_acceptances` with expiry reconfirmation, advance request (fixed/percent), payment instrument states, confirm/reject/void-pending/reverse, balances counting collected only, follow_up status retirement | Advance **fiscal document** and tax point (G-FIS-04); permitted evidence for "other" method | AS-002, AS-003, AS-004, AS-007, AS-008 pass; FR-026–FR-043 pgTAP; concurrency test on double collection |
| **4 Accepted-work lifecycle & final invoice** | US5, US6 | 3 | Consolidated accepted-quote workspace; full-scope amendment working copy, diff, delta, single offered amendment, withdraw; `quote_fulfilments`; delivery notes as full-scope transport evidence; invoice draft/issue boundary, header/issuer/customer snapshots, advance allocation exactly once, amendment and early-invoice gates, provisional fiscal-readiness check | Fiscal issuance **enabled for launch** only after G-FIS-01/02/03/04/07/09; transport content (G-FIS-09); e-invoicing (G-FIS-07) | AS-005, AS-006 (overpayment flagged), AS-011, AS-012 pass under the provisional rule set; SC-004 pgTAP; SC-011 gate test |
| **5 Corrections, cancellation, refunds** | US7 | 4 | Administrative reversal distinct from refund (Phase 3 RPC surfaced in workspace), cancellation summary and confirmation, refunds planned→completed, overpayment obligation, chronological history | Fiscal correction/credit documents, retained amounts, issued-invoice correction (G-FIS-08) | AS-010 passes; AS-009 passes up to the correction-document step (which is gated); SC-007 |
| **6 Home & Actions** | US8 | 3 (KPIs need payment states); 4–5 for full action set | KPI views + `get_home_kpis` + drill-downs; `v_obligations`, `action-priority.ts`, Urgent/Upcoming/Routine; explicit contact recording; AI draft retained without auto-send; empty states (navigation shell already delivered in 1B) | Upcoming-window/priority tuning (G-PIL-01) | US8 AS 1–4; SC-005, SC-006, SC-012; reconciliation.test.sql green |
| **7 Migration, E2E, pilot** | Launch readiness | 1–6 + gates | Dimension migration dry-run/commit/rollback tooling; legacy payment method mapping; snapshot backfill for historical invoices; full AS-001–AS-015 suite | Running the commit on production (G-MIG-01); compliance sign-off; G-SEC-01; G-PIL-01 | All P0 AS pass on a production-like dataset; zero-drift dry run plus a rehearsed rollback; all gates evidenced; owner launch authorization |

Phase 1B runs in parallel with Phase 1, because it touches UI only and no RPCs. It must exit before Phase 2 UI work starts. Phase 2 backend tasks may start after Phase 1. Phase 5 can start in parallel with Phase 6 after Phase 4.

### Experience exit gates (Constitution IX)

A phase exits only when **both** its functional criteria (above) and its experience criteria (below) pass. Budgets are taps at 390 px for a trained owner, counted by the Playwright tap counter (T127). Baselines come from [ux-audit](ux-audit/ux-workflow-audit.md) §3.

| Phase | Experience criteria | Budget (today → target) |
|---|---|---|
| 1B | UXR-001, 002, 003, 012, 013, 014; one page header; bottom bar on mobile; all shell targets 44 px | Navigate to any module: 2 → 1 tap |
| 1 | Actions the role cannot use are absent, not disabled (UXR-002); permission errors in French with the reason | — |
| 2 | UXR-004 (draft part), 006, 007, 012, 013, 015; sticky footer total and save; no select pickers for unit or type | J1 ≈ 10 → ≤ 5; J2 ≈ 23 → ≤ 5 per 3 lines |
| 3 | UXR-002, 004, 005, 008, 009, 010; sending never records before confirmation | J3 ≈ 17 → ≤ 7; cash 4 → 3; cheque → ≤ 6; collect → ≤ 2 |
| 4 | UXR-002, 004 (accepted), 005, 011; fulfilment and transport in sheets; 0 route changes | Completion ≈ 14 → 3; transport ≈ 10 → 3; invoice 2 taps / 1 route → 3 / 0 |
| 5 | UXR-003 (confirmations), 005, 010; cancellation settlement in one sheet | Correction ≤ 4; cancellation ≤ 6 |
| 6 | UXR-005, 008, 014, 016; 4 KPIs and Urgent in the first viewport at 390 px | J8 ≈ 6 / 2 routes → 3 / 0 |
| 7 | UXR-017 end to end; UXR-012 sweep on all routes at 360 px; detector clean on `src/` | AS-001 path ≈ 89 / 13 routes → ≤ 40 / ≤ 3 |

## Assumptions requiring owner confirmation

**Status (2026-11-30)**: all approved as proposed and recorded as D11.1–D11.8.

| ID | Item | Proposed default | Blocks |
|---|---|---|---|
| F-01 | Existing product catalogue | Keep as optional editable line shortcuts; no further catalogue scope | Phase 2 |
| F-02 | Production-style `work_status` | Retire from UI/RPC; replace with the single completion event; keep column read-only | Phase 4 |
| F-03 | Partial-quantity delivery notes | Full-scope transport evidence only at launch | Phase 4 |
| F-04 | `forfait` pricing unit | Deprecate for new lines; render as piece × 1 | Phase 2 |
| F-05 | `follow_up` quote status | Map to offered; follow-up becomes a derived action | Phase 3 |
| A-01 | Sales may archive/restore customer master data | Allowed (history unaffected) | Phase 2 |
| A-03 | Remove Travaux, Bons de livraison and Produits from the main navigation (UXR-001) | Follows the F-01/F-02/F-03 defaults; routes redirect, no data lost | Phase 1B |
| A-02 | Existing `quotes.notes` content on migration | Move to `internal_notes` (privacy-first); owner re-enters any customer-visible text | Phase 2 |

## Complexity Tracking

No constitution violations to justify.
