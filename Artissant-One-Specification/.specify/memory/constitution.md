# Artissant-One Constitution

Every principle below is derived from an approved decision (decision log D01–D07) or from the approved commercial-readiness specification. This constitution introduces no new product decision. Where it and the specification differ, the specification and decision log prevail and this file is corrected.

## Core Principles

### I. Specification is the single source of truth

`specs/001-commercial-readiness/spec.md` and `docs/product/decision-log.md` govern all development. No behavior is implemented that the specification does not require, and no requirement is weakened silently. A needed change is first recorded as a decision, then reflected in the specification, then in plan and tasks. (D07)

### II. Evolve the existing application; never rebuild

Reuse the current stack and conventions: TanStack Start/React 19, TanStack Router (file routes) and Query, feature folders under `src/features/<feature>/` with `*.api.ts`, `*.hooks.ts`, `*.types.ts` and pure domain modules, Supabase Postgres with RLS and transactional RPCs, Tailwind/shadcn UI and Vitest. New capability extends existing modules. No new top-level module is created for advances, payments, amendments, fulfilment, corrections or refunds. (D07, D06.4, D06.6, FR-079)

### III. Authoritative state lives at the database boundary (NON-NEGOTIABLE)

Every protected business transition is a single transactional RPC that enforces company isolation, the launch role matrix and business preconditions, locks the rows it depends on and is atomic: a failed or concurrent attempt leaves prior state unchanged and creates no duplicate allocation or event. The UI mirrors the same preconditions for usability only; hidden actions never constitute authorization. Financial and fiscal tables receive no direct client writes. (D06.7, FR-080–FR-082)

### IV. Immutable history and snapshots

Offered revisions, accepted agreements, issued fiscal documents, collected payments, completed refunds and their events are never edited or deleted. Corrections are linked events or documents. Every offered, accepted and issued artefact preserves the company, customer, chantier, line, calculation and tax snapshot applicable at its event, and is reproduced from that snapshot rather than from current master data. Every sensitive event records actor and immutable recording timestamp, distinct from any user-entered business date. (D06.3–D06.5, FR-056, FR-083–FR-084)

### V. One financial meaning, one calculation

Monetary amounts are computed by one documented calculation and rounding contract shared by preview, persistence, acceptance, invoice and correction. Requested, collected, pending, rejected, voided/reversed, refunded and uncovered amounts have one definition each, and every balance, KPI and reminder derives from the same source events. Commercial, fulfilment, invoicing and payment states are independent. (D01.1, D01.2, D06.4, D06.6, FR-018, FR-039–FR-041, FR-048, FR-071–FR-072)

### VI. Never guess fiscal rules

Tunisian fiscal behavior (document types, tax point, rounding, fiscal stamp, withholding, electronic invoicing, transport documents, numbering, retention) is implemented only from conclusions verified by the compliance workstream. Until then, the product exposes explicit configuration/extension points and blocks fiscal issuance with corrective guidance; it never applies a convenient default such as a hardcoded 19% VAT. (D01.3.x, FR-020, FR-085–FR-086)

### VII. Test the business rule, then the screen

Every domain rule is first expressed as a pure, unit-tested module (the existing `quote-calculations.ts`, `quote-lifecycle.ts`, `payment-calculations.ts`, `invoice-domain.ts` pattern). Every authoritative RPC has database-level tests for authorization, tenant isolation, preconditions and concurrency. Each phase closes only when its mapped acceptance scenarios (AS-xxx) pass. `npm run typecheck`, `npm run lint`, `npm test` and `npm run build` must pass at every phase exit.

### VIII. Mobile-first simplicity within launch scope

Primary journeys work at a 360 px viewport without relying on horizontally scrolling financial tables, protect unsaved work and preserve list/filter context. Explicitly excluded launch scope (spec §Explicitly Excluded) is not built, partially or speculatively. (D06.2, D06.6, FR-025, SC-010)

### IX. Correct is not enough: the experience is a gate

Every phase is accepted on two separate gates.
- **Functional**: its AS-xxx scenarios pass.
- **Experience**: its UXR-xxx requirements and tap budgets pass, measured at 390 px. A screen that satisfies an FR but exceeds its budget is unfinished.

Each view has one primary action, derived from a single `nextAction()`. Only valid actions are shown. Create, record and confirm tasks happen in context (sheets), never through navigation detours. The same information appears once per screen. (D06.6, D10, PRODUCT principles 1–5)

### X. One design system, one world

All UI uses the Artissant-One design system (`specs/001-commercial-readiness/design-system.md`, later `DESIGN.md`).
- Semantic tokens only: no hard-coded colours, arbitrary radii or ad-hoc font sizes.
- Logical (RTL-ready) CSS properties only.
- WCAG 2.2 AA contrast and 44 px targets.
- One state-token map, so money and commercial states read the same everywhere.

The world, "Workshop Shop Drawing", lends type, palette, density and the cote signature only. Navigation and controls remain standard components. "Artissant-One" is the only product name. (D08, D09)

## Data migration and release constraints

- Schema changes are additive, forward-only Supabase migrations in `supabase/migrations/` and are regenerated into `src/integrations/supabase/types.ts`.
- Historical data transformations (e.g. metres → millimetres, snapshot backfill) run only after a dry run proves zero financial drift, retain a source/migration trace and have a rehearsed rollback. (FR-087)
- Each phase is independently releasable; a later phase may not be required to restore correctness of an earlier one.

## Development workflow and quality gates

- Implementation of a phase starts only after explicit owner approval of that phase. (D07)
- Tasks blocked by an external gate (compliance, security, migration, pilot) are marked as such and are not started until the gate's verified outcome is recorded in the specification or compliance workstream.
- Reviewer-owned checklist markers (`checklists/launch-readiness.md`) are never modified by implementation work.

## Governance

This constitution supersedes conflicting development practices for Artissant-One. Amendments require an approved decision-log entry, a version increment (semantic: MAJOR for removed/redefined principles, MINOR for added principles, PATCH for wording) and a consistency check of plan and tasks. Every plan and pull request is checked against these principles; violations must be justified in the plan's Complexity Tracking table or removed.

**Version**: 1.1.0 | **Ratified**: 2026-11-30 | **Last Amended**: 2026-11-30 (MINOR: added principles IX and X from D08–D10)
