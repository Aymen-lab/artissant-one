# Specification Analysis Report: 001-commercial-readiness

**Date**: 2026-11-30 | **Artifacts analysed**: spec.md, plan.md, research.md, data-model.md, contracts/ (3), quickstart.md, tasks.md, constitution **v1.1.0**, decision log **D01–D10**, design-system.md, ux-audit/ux-workflow-audit.md (UXR-001–UXR-017), checklists. **Second pass** after the UX audit and design-system integration. This is a read-only analysis. Remediations applied to `tasks.md` during this pass are marked *Resolved*.

## Findings

| ID | Category | Severity | Location(s) | Summary | Recommendation / status |
|---|---|---|---|---|---|
| C1 | Coverage gap | HIGH | spec FR-056, tasks T064 | Collected payments could still be edited through the existing `update_payment` RPC | *Resolved*: T064 restricts `update_payment` to pending entries |
| C2 | Coverage gap | HIGH | FR-084, T010 | No test asserted that every protected transition records an actor and an event | *Resolved*: T010 asserts exactly one `document_events` row with the actor |
| C3 | Coverage gap | MEDIUM | FR-054, T076 | Nothing blocked a pre-invoice amendment after final invoice issuance | *Resolved*: `create_amendment` rejects roots with an issued invoice |
| C4 | Coverage gap | MEDIUM | FR-011, T082 | Accepted chantier snapshot was not carried into transport evidence | *Resolved*: delivery address defaults from the accepted chantier snapshot |
| C5 | Coverage gap | MEDIUM | FR-059, T083 | No draft regeneration path | *Resolved*: `regenerate_invoice_draft` added |
| U1 | Underspecification | MEDIUM | T031, T033, T054 | Tests referenced pure modules no task created | *Resolved*: creation folded into T036, T042 and T068 |
| U2 | Underspecification | MEDIUM | T118 | Playwright is not installed; E2E task assumed it | *Resolved*: T118 adds the dependency and config |
| U3 | Underspecification | MEDIUM | data-model §1, T040 | Existing companies hold `default_tax = 19` from the old default, indistinguishable from a deliberate choice | *Resolved*: `fiscal_profile_confirmed_at` requires explicit confirmation before the next offer |
| I1 | Inconsistency (spec vs current code) | HIGH | research F-01–F-05 | Code built after the discovery baseline includes a product catalogue, production-style `work_status`, partial delivery notes, the `forfait` unit and a `follow_up` status. All five conflict with launch exclusions or the state model | *Resolved by D11* (2026-11-30): approved as proposed |
| I2 | Inconsistency | MEDIUM | authorization-matrix A-01, D06.7 | "Sales cannot archive protected history" versus customer archiving by Sales | *Resolved by D11* (2026-11-30): approved as proposed |
| I3 | Inconsistency | MEDIUM | data-model §3, A-02 | Existing `quotes.notes` is labelled internal but printed to customers. The migration target is ambiguous | *Resolved by D11* (2026-11-30): approved as proposed |
| I4 | Inconsistency | LOW | gap analysis vs research Part A | The gap analysis describes baseline `5a4b83d`. Deposits, delivery notes, the strict transitions and invoice line snapshots now exist | Documented in research Part A. The gap analysis stays as a historical discovery input |
| D1 | Dependency / gate | HIGH | FR-018, FR-085, FR-086, AS-001, AS-009, AS-011 | Fiscal issuance, rounding, advance documents, corrections, stamp, withholding, e-invoicing, transport and retention depend on G-FIS-01–10 | Built as versioned extension points (provisional rule set and contract). Gated tasks: T048, T069, T070, T089–T093, T100, T101, T122. **Commercial launch is blocked until closed** |
| D2 | Dependency | HIGH | T001–T003 | 7 migrations and several modules are untracked. Deployed migration state is unknown | Phase 0 must establish the baseline before any new migration |
| D3 | Dependency | MEDIUM | R-01, T003 | pgTAP harness needed the Docker local stack, which is not available | *Resolved by D12*: hosted test project and a Node pgTAP runner. T003 verifies that pgtap is installable and that the runner reports failures |
| D4 | Dependency | MEDIUM | CHK032 | Retention/evidence requirements checklist item remains open | Tracked as G-FIS-10 / T122 (gated) |
| A1 | Ambiguity | LOW | FR-067 vs G-PIL-01 | The seven-day Upcoming window may need tuning | Implemented as specified. Tuning is gated (T112) |
| X1 | Inconsistency | HIGH | T007 vs decision log | T007 recorded owner decisions as "D08.x", but D08 is now the brand, language and visual-scope decision | *Resolved*: T007 targets D11.x and includes A-03 |
| X2 | Dependency | HIGH | T110 (Phase 6) vs UXR-001/002 | Navigation was planned in the last product phase, but every UI phase builds on the shell, the sheets and `nextAction()` | *Resolved*: new Phase 1B (T125–T141). T110 moved there. It runs parallel to Phase 1 |
| X3 | Coverage gap | HIGH | Constitution IX vs T118 | The Playwright harness existed only in Phase 7, so the per-phase experience gates could not be measured | *Resolved*: harness and tap counter T127 in Phase 1B. Experience acceptance tasks T140, T143, T145, T147, T148, T151 and T152 |
| X4 | Coverage gap | MEDIUM | UXR-005 vs T067, T086, T111 | Three independent money summaries would have persisted (quote, invoice, customer) | *Resolved*: one `MoneyCard` (T133) plus `money-summary.ts` (T067) reused in T079, T146, T107, T111 and T150 |
| X5 | Duplication | LOW | plan Phase 1B vs T045 | The unsaved-change guard was listed in both Phase 1B scope and T045 (Phase 2) | *Resolved*: kept in T045 only |
| X6 | Inconsistency | LOW | tasks T076 | Encoding corruption ("FR-045â€“FR-047") | *Resolved* |
| X7 | Coverage gap | LOW | SC-009 | No task labelled SC-009 (it was covered in substance by T010/T011) | *Resolved*: label added to T011 |
| E1 | Evidence limit | MEDIUM | ux-workflow-audit, D08 amendment | Authenticated screens were audited from code. Docker sign-in blocked the local stack, so the tap counts are code-derived estimates | T002a captures the live baseline and corrects the audit before Phase 1B and Phase 2 UX work. Budgets may be recalibrated, never relaxed past the audit's optimized target without a decision |
| I5 | Inconsistency (IA) | MEDIUM | UXR-001, FR-079, F-01–F-03 | Removing Travaux, Bons de livraison and Produits from navigation depends on the open owner decisions on those modules | *Resolved by D11* (2026-11-30): approved as proposed |
| S2 | Scope | LOW | D09, design-system.md | Is a "new visual world" a scope increase? | No new business capability. It is restyling through tokens, per D08 and Constitution X. Arabic UI and RTL visual QA are explicitly excluded from launch |
| S1 | Scope | LOW | T028 members UI | Member management is not a listed screen, but it is required by D06.7 and FR-081 | Kept inside Settings. No new module |

No CRITICAL issues remain after remediation. No duplicate requirements, constitution conflicts or `[NEEDS CLARIFICATION]` markers were found. No approved decision (D01–D09) was changed by the UX and design integration. The UXRs refine experience only (D10 boundary).

## Coverage summary

| Artifact | Total | Mapped to ≥1 task | Coverage |
|---|---|---|---|
| Functional requirements FR-001–FR-087 | 87 | 87 | 100% |
| End-to-end scenarios AS-001–AS-015 | 15 | 15 | 100% |
| Success criteria SC-001–SC-012 | 12 | 12 | 100% |
| User stories US1–US8 | 8 | 8 | 100% |
| UX requirements UXR-001–UXR-017 | 17 | 17 delivered and 17 accepted by a measurable task | 100% (traceability table in tasks.md) |
| Journeys J1–J10 with a budget | 10 | J1–J9 have an e2e budget; J10 (shell/settings) is covered by T140 | 100% |
| Tasks with no requirement mapping | — | T001–T009, T029, T049, T071, T094, T102, T113, T119, T120, T128–T131, T137–T139, T141 | Setup, gate, hygiene and design-system foundation tasks (they map to Constitution X and D08/D09 instead of FRs) |

Requirements whose acceptance depends on a gate: FR-004, FR-018, FR-020, FR-036 (other method), FR-051, FR-053, FR-054 (correction document), FR-059–FR-063 (fiscal parts), FR-083, FR-085 and FR-086. They are listed in spec-readiness-assessment.md and matched exactly by the ⛔ tasks.

## Constitution alignment

All ten principles are satisfied by the design. Some are not yet satisfied by the **current code**:
- III, IV and V: no role checks, editable offered quotes, and no single calculation contract.
- IX: UX is 15/40, and AS-001 takes about 89 taps across 13 routes.
- X: 0 logical classes, 16 radii, 8 colour maps, PVALUX branding.

The plan closes these gaps in Phases 1, 1B, 3 and 6 and through the per-phase experience gates, so they are delivery work, not design violations.

## Metrics

- Tasks: **153** (124 + T002a + T125–T152). Ready: **138**. Gated (⛔): **15** (unchanged: T048, T069, T070, T089–T093, T100, T101, T112, T117, T121–T123). Needing an owner decision (🟡): **9** (T007, T040, T043, T044, T055, T080–T082, T110).
- New in this pass: 29 tasks, which break down as:
  - T002a;
  - Phase 1B T125–T141 (17, with T110 moved in);
  - workspace/UX T142, T144, T146, T149, T150 (5);
  - experience acceptance T143, T145, T147, T148, T151, T152 (6). In addition, 19 existing UI tasks were rewritten with UXR acceptance (e.g. T036, T041, T042, T058, T059, T065–T067, T078, T079, T081, T082, T087, T098, T107–T109).
- Phases: **9** (0, 1, 1B, 2–7). Each has an independent test, an AS-based functional exit and a UXR-based experience exit.
- Experience targets: AS-001 path ≈ 89 → ≤ 40 taps, ≈ 13 → ≤ 3 routes; UX heuristic score 15/40, re-scored at T152.
- Ambiguities open: 0 (I1, I2, I3 and I5 resolved by D11). Critical issues: 0.

## Next actions

1. ~~The owner decides F-01–F-05 and A-01–A-03.~~ Done: D11.1–D11.8 (T007).
2. Approve **Phase 0 + Phase 1 + Phase 1B** for implementation. They have no gated tasks. Only T110 depends on A-03, and only for which items leave the navigation.
3. Provision the hosted test project (D12, T003) so that T002a and T127 can run.
4. Start the external gates in parallel (compliance, migration inventory, security assessment plan).
