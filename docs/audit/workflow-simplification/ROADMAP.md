# Consolidated roadmap: remaining work only (2026-12-26)

Decisions: D17 in `Artissant-One-Specification/docs/product/decision-log.md`. Audit: `REPORT.md`. Every iteration is small, validated on QA (targeted unit + pgTAP + e2e at 1440/390) and stops for owner testing. Nothing is deployed to production without approval.

## Reconciliation of the audit with the uncommitted work

The audit walkthrough ran on the working tree that already contained settlement decoupling (`20261226090000`, `20261226100000`) and trop-perçu (`20261226110000`). Status on 2026-12-26, re-checked on the same code:

| Finding | Status | Where |
|---|---|---|
| Relances independent of invoicing; one obligation per root quote; advance relance = missing advance only; no overdue without deadline | **Done** (settlement decoupling) — validated by pgTAP 80/81 and `settlement-decoupling.spec.ts` | `quote-settlement.ts`, `home-model.ts` |
| Soldé independent of the invoice; "Facture à émettre" separate | **Done** | same |
| Trop-perçu computed, shown, invoice issuable, logged | **Done** (display) | `20261226110000`, `invoice-domain.ts` |
| F1 "50 % gate missing" | **Closed by decision D17.2** — advance is guidance, not a gate | — |
| Negative "Net à payer" in the issue drawer | **Fixed in iteration 1** | `InvoiceIssueDrawer.tsx` |
| Acompte drawer prefilled with full TTC | **Fixed in iteration 1** (prefills missing advance) | `QuoteDetailPage.tsx` |
| "dont 495 en attente" vs 500 pending | **Root cause**: correct value (the part of the pending cheque that covers the missing advance), misleading label → **copy fixed in iteration 1** | `quotes.copy.ts` |
| Home: "Paiements en retard" 23 165 452 vs bar 22 955 452 | **Root cause**: card added overdue amounts already covered by pending cheques; bar showed only uncovered → **card now shows the uncovered figure, cheques named separately (iteration 1)** | `DashboardPage.tsx`, `dashboard.copy.ts` |
| 30 % in conditions vs 50 % request | **Root cause**: free-text company payment terms (demo seed) → seed fixed + Settings hint (iteration 1). QA company text must be edited once in Paramètres (data, not code) | `seed.sql`, `SettingsPage.tsx` |
| "instrument" jargon on Home | **Fixed in iteration 1** | `dashboard.copy.ts` |

## Remaining iterations

| # | Scope | DB | Frontend | Tests |
|---|---|---|---|---|
| **I2 Refunds & cancellation** — **done on QA 2026-12-26** (D17.10) | `customer_refunds` (pending → completed / cancelled, method, date, reference, linked receipt; D06.5); trop-perçu = collected − basis − refunds; refund ≤ refundable under the quote lock; `paid`/allocations untouched; cancellation with explicit retained amount and regularisation action (D17.7); a reversal can never leave refunds above the excess. *Post-issue deposit reversal (audit R9) was fixed separately before I3 (D17.11).* | migration `20261227090000`, RPCs `record_refund`, `complete_refund`, `cancel_refund`, `cancel_job`, `refund_position`; Owner/Admin only (D06.7) | "Rembourser" on Finance, "Annuler le chantier" (Finance tab + desktop header), refund history, money card rows, Home/Actions "Rembourser le client", cash net of completed refunds | pgTAP 82 (49 assertions), Vitest settlement, e2e `refunds-cancellation.spec.ts` |
| **I3 One next-action engine + daily queue** — **done on QA 2026-12-26** (D17.12; R9 fixed first, D17.11) | `quoteNextStep` is the only next-step rule (workspace, Devis list, customer page, Travaux; refund step for cancelled jobs); `buildActions` feeds Home, Actions and the sidebar badge; Urgent / À venir / Plus tard with the last two collapsed; priority = group; relance status derived; legacy `fetchDashboardActions` and unused `action-priority.ts` removed; customer-scoped "Encaisser" | none (R9: migration `20261227100000`) | FollowUpsPage, RelanceDrawer, `_app.tsx`, QuotesPage, CustomerDetailPage, work-board, shell-data | Vitest next-step/home-model; e2e `actions-queue.spec.ts`, shell next-step consistency; pgTAP 80/81 (R9) |
| **I4 Avenant & completion clarity** | one avenant card on the root (Accepter / Refuser / Retirer / Modifier); diff shows "Modifié" for a changed line; no "Nouveau client" in avenant editor; "Travail réalisé" syncs work_status and delivery note "Livré" (one event); "Modifier" hidden when locked | `record_fulfilment` / `mark_delivery_note_delivered` sync | QuoteDetailPage, QuoteDrawers, amendment-diff | pgTAP fulfilment sync; e2e avenant ± |
| **I5 Defaults & wording** | due dates default from payment terms (editable); "Non couvert" → "Reste à encaisser"; remove "R1"; invoice "Envoyée" → "Émise"; "il y a 0 jours" → "aujourd'hui"; invoice preparation shows preview in one drawer, issuance keeps explicit confirmation | default in `create_invoice_from_quote` | copy files, invoice drawers | e2e wording; tap counts at 390 |
| **Later (separate proposal)** | navigation changes (D13.2), customer credit, avoir/correction documents (G-FIS-08), FODEC/timbre (compliance) | | | |

Exit criteria per iteration: targeted tests green, walkthrough of changed journeys by the three personas at 390 and 1440, financial figures reconciled on Home / Actions / Clients / Devis / Factures.
