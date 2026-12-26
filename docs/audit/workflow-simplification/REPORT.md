# Artissant-One — Business Workflow Simplification Audit

Date: 2026-12-26 · Environment: QA Supabase (`npm run dev:qa`, port 5174), tenant *Menuiserie Atlas Alu* (owner account) · Viewports 390×844 and 1440×900
Method: `.cortex/skills/business-workflow-audit` (cognitive walkthrough + JTBD + process simplification + DDD + state-machine analysis).
Status: **For owner approval. No application code, schema or production data was changed.** QA test data created: client *Audit Ben Salah 30881*, DEV-26-7616 (+ avenant DEV-26-7618), DEV-26-7619, FAC-26-3158.

Tags: `[observed]` = seen in browser (screenshot) or code/SQL (`path:line`); `[inferred]` = reasoned.

---

## 1. Executive summary

The app's *domain core is strong*: server-side totals, immutable revisions and invoices, gapless numbering, serialized payment caps, cheque lifecycle with undo, pgTAP coverage. The complexity problem is not the number of modules — it is that **one real-world thing (a customer job) is spread over several aggregates, statuses and screens, and the UI asks the user to drive state transitions the system already knows**.

Top findings (ranked by business risk, then by friction):

| # | Finding | Severity | Evidence |
|---|---|---|---|
| F1 | **The 50 % advance-before-production rule is not enforced anywhere.** Production started with 0 TND collected, no warning. A pending (uncollected) cheque also turns the primary CTA into "Démarrer le travail". | **Blocker (business rule)** | `15-artisan-production-without-deposit.png`, `41-admin-cheque2-pending.png`; `set_quote_work_status` `20261201091000:1374-1462` has no advance check |
| F2 | **Trop-perçu is a dead end.** Invoice issued "Payée" with "Net à payer −107,100 TND" in the confirm drawer; no refund/credit/avoir action exists; not surfaced on Accueil top-5. | Blocker (money owed to customer, untracked) | `38-admin-issue-drawer.png`, `39-admin-invoice-issued-overpaid.png`; `20261226110000:1-13` |
| F3 | **Inconsistent money numbers between surfaces.** Accueil: "En retard, non couvert 22 955 452" vs card "Paiements en retard 23 165 452"; quote: "dont 495,000 en attente" while 500,000 pending; (invoice "Déjà encaissé 214,200" vs 321,300 line is the intended `least()` rule — a *labelling* issue, see R7). Root-cause query trace still required before fixing. | Major (trust) | `01-artisan-dashboard.png`, `41-…`, `39-…` |
| F4 | **Next-action logic implemented 3× with different labels**, and sidebar "Actions" count uses a 4th query. Actions list holds 199 items ("Aujourd'hui 104"). | Major | `shared/lib/next-action.ts`, `quotes/quote-next-step.ts`, `customers/customer-money.ts`; `_app.tsx:241-249`; `45-admin-actions-encaissements.png` |
| F5 | **User manually drives transitions the system knows**: "Avez-vous envoyé ?" confirmation, 4-stage work status, separate "Préparer la facture" → "Émettre", manual deadlines, manual relance status. | Major (friction) | §4 |
| F6 | **Contradictory defaults**: Conditions générales prefilled "Acompte 30 %" while Acompte demandé defaults to 50 %; deposit dialog defaults to the **full TTC** not the requested advance; requested advance (321,300) stays above the contract after a lowering avenant (214,200). | Major (wrong-amount risk) | `05-artisan-quote-new.png`, `17-admin-deposit-dialog.png`, `33-owner-overpayment-finance.png` |
| F7 | **Avenant UX leaks the data model**: avenant is a separate quote number (DEV-26-7618), two near-identical buttons "Ouvrir l'avenant"/"Vérifier l'avenant", price change shown as "Ajout + Retrait", acceptance must be recorded inside the avenant, editor offers "Nouveau client". | Major | `28-…`, `29-owner-avenant-review.png`, `31-…` |
| F8 | **Internal concepts in copy**: "R1", "instrument", "Non couvert", "Contrat TTC", "Brouillon non numéroté", "Escaladé", "Corrigé" (2 operations), "Envoyée" invoice status with no send action, "il y a 0 jours". | Minor–Major | `10-artisan-quote-sent.png`; `state-tokens.ts`, `invoice-domain.ts:143-145` |
| F9 | **Duplicate truth**: work completion in `quote_fulfilments` *and* `work_status`; delivery recorded on BL *and* via "Enregistrer la réalisation"; `paid` vs `invoice_advance_allocations`; `project_name`/`project_label`; stored `invoices.status='overdue'` goes stale (no scheduler). | Accidental complexity | DB map §3 |
| F10 | **Missing exception paths**: no job cancellation (work status "Annulé" not offered in UI), no avoir, no refund, `create_delivery_note_from_invoice` unused, FODEC and timbre fiscal absent. | Gap (legal/business) | `14-artisan-work-status-dialog.png`; rules map §1.4, §1.9 |

What already works well and must be kept: lean client form (1 required field); client → "Nouveau devis" preselects the client; one-tap cheque collection with undo toast; rejected cheque correctly returns CTA to "Enregistrer un acompte"; invoice issue drawer explains numbering/freezing; payment cap prevents overpayment except via avenant.

---

## 2. Domain map (DDD) — current

```mermaid
flowchart LR
  subgraph Party
    C[Customer]
  end
  subgraph Sales
    Q[Quote root] -->|revisions| R[quote_revisions]
    Q -->|acceptance| A[quote_acceptances]
    Q -->|parent_quote_id| AV[Amendment = another Quote]
  end
  subgraph Operations
    W[quotes.work_status]
    FU[quote_fulfilments]
    BL[delivery_notes]
  end
  subgraph Billing
    I[Invoice draft/issued]
    IA[invoice_advance_allocations]
  end
  subgraph Cash
    P[payments deposit/invoice]
    PC[payment_corrections]
  end
  subgraph Collections
    F[follow_ups]
  end
  C --> Q
  Q --> W & FU & BL
  Q --> I
  P -->|quote_id| Q
  P -->|invoice_id| I
  IA --> I & P
  F --> C & Q & I
  E[(document_events)] -.audit.- Q & I & P
```

Observation: the **job** (chantier/dossier) is not an aggregate — it is implicitly "the root quote". Contract amount, work progress, deposits, invoice and follow-ups all hang off `quotes`, which is why the quote detail page has grown into a 4-tab job workspace while Devis / Travaux / Factures / Paiements / Actions each re-present slices of the same job.

## 3. State & transition inventory (current)

| Machine | States (UI label) | Who moves it | Guards | Assessment |
|---|---|---|---|---|
| Quote commercial | draft (Brouillon) → sent (Envoyé) → accepted / rejected; sent→draft (new revision) | user: Envoyer+confirm, Enregistrer acceptation/refus | revision, validity, acceptance date | **Essential.** "Relancé", "Remplacé" labels are UI-only extras |
| Revision | offered, superseded, accepted, rejected, withdrawn | system | immutable | Essential (audit) — **hide from user** ("R1") |
| Amendment | = quote states + archived | user | one unresolved per job; none after issue | Essential concept, **accidental presentation** (separate quote) |
| Work status | not_started, materials_purchase\*, in_production, ready, installation_scheduled, completed, cancelled\* | user, 1 tap per stage | accepted, not archived; **no order, no advance gate** | **Mostly unnecessary user-facing**; \*not offered in UI |
| Fulfilment | pickup / delivery / installation (+voided) | user | one active | Essential (triggers invoicing) — duplicates `work_status=completed` and BL "Livré" |
| Delivery note | draft → delivered / cancelled | user | — | Essential only for customers who need a BL; currently a parallel path |
| Invoice issue | draft → issued; draft → abandoned | user ×2 (prepare, issue) | fiscal readiness, no open amendment, early-invoicing confirm | Draft step is **accidental** for the normal case |
| Invoice payment | unpaid, partial, paid, overdue (+UI "Envoyée", "Bloquée", "Non payée") | derived | — | Derived — **must not be stored** (stale `overdue`) |
| Payment | pending → collected / rejected / voided; collected → reversed / back to pending | user | cap, allocation | **Essential** (traceability) |
| Rejection handled | flag | user | — | Could be derived from "replacement recorded" |
| Follow-up | new, waiting, promise, partial, escalated, closed | user (free select) | **none** | **Unnecessary user-facing**: derivable from promise date, payments, balance |
| Customer | lead/active/inactive, type, archived | mostly unused | — | `status` unused in UI → remove from user model |

Current lifecycle as the user experiences it:

```mermaid
flowchart TD
  A[Clients: Nouveau client] --> B[Nouveau devis: 5+ inputs]
  B --> C[Devis: Envoyer → canal → 'Avez-vous envoyé ?' → Oui]
  C --> D[Enregistrer l'acceptation: méthode + date]
  D --> E[Finance tab: Enregistrer un acompte: mode, montant default=TTC!, chèque: date*, n°, banque]
  D -. no gate .-> G
  E --> E2[Confirmer l'encaissement]
  E2 --> G[Suivi tab: Mettre à jour le suivi ×N stages]
  G --> H[Enregistrer la réalisation: Retiré/Livré/Posé]
  H --> I[Préparer la facture finale: échéance]
  I --> J[Facture page: Émettre → confirm]
  J --> K[Encaisser solde / Relance drawer 6 fields]
  D --> AV[Avenant: separate quote → edit → Vérifier → Envoyer → canal → confirmer → Ouvrir l'avenant → Accepter]
  AV --> G
```

## 4. Persona walkthroughs (observed, QA)

### P1 — Artisan, low tech (390 px). JTBD: *"When a customer agrees on a price, I want to note it and get the deposit so I can start fabrication without paperwork."*

| Step | Screen / action | Taps | Inputs | Decisions | CW issue |
|---|---|---|---|---|---|
| 1 | Accueil → Clients → Nouveau client | 2 | — | — | ok (`01`,`02`) |
| 2 | Name, phone → Ajouter | 1 | 2 | Particulier/Entreprise (defaulted) | ok (`03`,`04`) |
| 3 | Nouveau devis (client preselected) | 1 | — | — | ok |
| 4 | Projet, ligne libre: L, H, PU, désignation → Créer | 2 | 5 | 14 visible fields; conditions say 30 % vs 50 % field | Q3 fail: contradictory defaults (`05`,`06`) |
| 5 | Envoyer → E-mail → "Avez-vous envoyé ?" → Oui | 3 | — | channel; "did you really send?" | app does not send e-mail; the confirmation is a technical step (`08`,`09`) |
| 6 | Enregistrer l'acceptation → méthode → Enregistrer | 3 | (name prefilled) | method | ok (`11`,`12`) |
| 7 | Suivi → Mettre à jour → En production → Enregistrer | 4 | — | stage | **F1: allowed with 0 TND** (`13`–`15`) |
| **Total to production** | | **16** | **7** | **6** | 5 screens, 5 dialogs |

### P2 — Owner, many projects (1440 px). JTBD: *"When a customer changes the order, I want the price and what they owe to update correctly so I don't lose money or overcharge."*

| Step | Action | Taps | Issue |
|---|---|---|---|
| 1 | Devis → Avenant → Créer l'avenant (opens editor of DEV-26-7618) | 2 | new number for the same job; editor offers "Nouveau client" (`25`,`26`) |
| 2 | Edit PU → Enregistrer les modifications | 1+input | — |
| 3 | Back on root: "Ouvrir l'avenant" **and** "Vérifier l'avenant" | — | two CTAs for one intent (`28`) |
| 4 | Vérifier → Envoyer → E-mail → Oui | 4 | diff shows price change as Ajout+Retrait (`29`) |
| 5 | Ouvrir l'avenant → Enregistrer l'acceptation → méthode → Enregistrer | 4 | must navigate into avenant to accept (`31`,`32`) |
| 6 | Result: contrat 214,200, encaissé 321,300, "Trop-perçu (dû au client) 107,100"; "Acompte demandé 321,300" unchanged | — | no next action offered (`33`) |
| 7 | Suivi → Enregistrer la réalisation → Posé → Enregistrer | 3 | work status still "En production" afterwards (F9) |
| 8 | Préparer la facture finale → Préparer le brouillon → Émettre la facture → Émettre | 4 | **"Net à payer −107,100"**, issued "Payée" (`36`–`39`) |
| **Avenant → invoice** | | **≈18 taps, 4 screens, 7 dialogs** | trop-perçu dead end |

### P3 — Admin, payments & invoices (390 / 1440). JTBD: *"When money comes in or a cheque bounces, I want to record it in seconds and know who to chase today."*

| Step | Action | Taps | Inputs | Issue |
|---|---|---|---|---|
| 1 | Finance tab → Enregistrer un acompte | 2 | — | amount defaults to full TTC 642,600 (`17`) |
| 2 | Chèque → 50 % → date*, n°, banque → Enregistrer | 3 | 3 | ok but "Encaissement prévu" has no default (`18`) |
| 3 | Confirmer l'encaissement | 1 | — | **good**: one tap + undo (`20`) |
| 4 | Partial cash 100 + cheque 500 pending | 6 | 4 | CTA "Démarrer le travail" while only 100 collected (`41`) |
| 5 | ⋯ → Marquer rejeté → confirm | 3 | (reason defaulted) | good recovery: CTA back to acompte (`42`–`44`) |
| 6 | Relancer sur WhatsApp drawer | 1 | 6 fields (ton, message, **statut**, promesse, prochaine relance, note) | statut is derivable (`46`) |
| 7 | Actions page | — | — | 199 items, "Aujourd'hui 104": not a work queue (`45`) |

## 5. Challenge per step — complexity classification

| Step / element | Why it exists | Derivable? | Class | Recommendation |
|---|---|---|---|---|
| "Avez-vous envoyé ?" | app can't know if WhatsApp/e-mail was sent | partly — choosing a channel *is* the intent | Accidental | **Merge**: picking channel = mark sent (with undo toast); keep explicit confirm only for "En main propre" date |
| Revision "R1" | audit immutability | — | Essential internally | **Hide** from UI |
| Work stages (4) | progress visibility | no, but rarely needed | Unnecessary for most | **Collapse** to one switch *"En fabrication"* + planned date; stages optional/disclosed |
| `work_status=completed` + fulfilment + BL "Livré" | historical layering | yes, one event | Accidental | **Single event** "Travail réalisé" (pickup/delivery/pose); BL "Livré" records the same fulfilment |
| Préparer brouillon → Émettre | review before freeze | yes for normal case | Accidental | **One action** "Émettre la facture" with preview inside the drawer; draft only when user edits |
| Due date at invoice prep | legal/collection | yes from company payment terms | Accidental | **Default** from terms; editable |
| Advance/balance due dates | overdue logic | yes from terms & acceptance date | Accidental | **Default**; editable |
| Deposit amount default = TTC | — | requested advance known | Bug-level | **Default to remaining requested advance** |
| Relance "Statut" select | tracking | yes (promise date, payment, balance) | Unnecessary | **Derive**; keep note + promise date |
| Customer type at invoice issue | fiscal readiness | yes (MF present ⇒ entreprise) | Partly essential | **Infer**, ask only if MF missing |
| Avenant as separate quote number | data model | — | Accidental presentation | **Present as "Modification n°1" of the job**; keep DB model |
| Rejection "handled" flag | close the alert | yes when replacement recorded | Accidental | **Auto-close** on replacement; keep manual for "abandon" |
| Trop-perçu | legal obligation | amount yes, resolution no | **Essential** | **Add one resolution action** (rembourser / garder en avoir) — see §6 |
| 50 % gate | business rule | yes | **Essential** | **Enforce** server-side with explicit owner override + audit |

## 6. Target design — two approaches

Invariants checked for both: 50 % collected before production (with audited override), issued invoice immutable + gapless numbering, every payment/cheque traceable (no deletes), document_events audit, server-side totals, tenant isolation (RLS).

### Option A — Incremental simplification (keep modules & schema shape)

1. **Enforce F1**: guard in `set_quote_work_status` (any stage ≥ in_production) and `record_fulfilment`: collected deposits ≥ `advance_request_amount` (scope-adjusted, capped at contract), else error `advance_not_collected` unless `p_override_reason` by owner (logged). Pending cheques do **not** count. UI: CTA "Encaisser l'acompte (reste X)" instead of "Démarrer".
2. **Single next-action engine**: keep `quote-settlement.ts` + `home-model.ts`; delete `action-priority.ts` (unused); keep `next-action.ts` as label constants only, align `customer-money.quoteStep` and `work-board` to it; sidebar count = same source.
3. **Defaults**: deposit amount = remaining requested advance; due dates from payment terms; conditions text generated from the advance setting (no 30/50 contradiction); requested advance recomputed (capped) when an avenant lowers the contract.
4. **Merge** send+confirm (channel tap = sent, undo toast); prepare+issue (one drawer with preview); "Ouvrir/Vérifier l'avenant" → one "Avenant en cours" card with Accepter/Refuser/Retirer on the root.
5. **Work**: one toggle "En fabrication" + "Prêt/planifier" optional; "Travail réalisé" = one fulfilment event also marking BL delivered.
6. **Trop-perçu**: action "Régulariser le trop-perçu" → *Rembourser* (records a refund payment, negative cash movement, method + date + reference) — invoice untouched; credit note deferred to G-FIS-08. Block "Net à payer" negative display: show "Trop-perçu à rembourser 107,100".
7. **Actions queue**: show only *today + overdue* by default (top 10, grouped by dossier), rest behind "Plus tard"; relance status derived.
8. **Copy**: remove R-numbers, "instrument", "Non couvert" → "Reste à encaisser", invoice "Envoyée" → "Émise", fix "il y a 0 jours" → "aujourd'hui".

### Option B — Unified "Dossier client" (job hub)

Introduce the *Dossier* as the primary navigation object: one page per job with a timeline **Devis → Acompte → Fabrication → Réalisation → Facture → Soldé**, a single "Prochaine action" button, money card, and documents (devis, avenants, BL, facture) as attachments of the dossier. Lists: *Dossiers* (filter by stage), *Clients*, *Argent* (payments+cheques+relances merged), *Catalogue*. Devis/Factures/Travaux/Paiements/BL/Actions pages become filters of Dossiers/Argent.

- DB: add `jobs` table (or a view `v_jobs` over root quotes first), move `current_contract_amount`, `work_status`, deadlines from `quotes` to the job; FKs from payments/invoices/fulfilments to `job_id`.
- Pros: matches the user's mental model ("le chantier de M. Ben Salah"); removes 4 nav entries; avenants naturally appear as job modifications.
- Cons: large migration over financial tables (allocations, caps, triggers, pgTAP 50/52/80/81), all e2e specs rewritten, risk to issued-invoice snapshots, weeks of regression.

### Comparison

| Criterion | A Incremental | B Dossier hub |
|---|---|---|
| Fixes F1–F3 (correctness/trust) | Yes | Yes |
| Navigation entries (mobile "Plus" + bar) | 10 → 8 | 10 → 5 |
| Schema change | 1 RPC guard, 1 refund flow, cleanup | new aggregate + FK migration |
| Risk to invoice integrity | Low | Medium–High |
| Test rework | targeted | most e2e + pgTAP |
| Time to user value | first iteration | after full migration |

**Recommendation: A now, structured so B becomes a UI-only step later** — note the current quote detail page *already is* a dossier hub (Aperçu/Devis/Suivi/Finance). Phase 3 can rename it "Dossier", add a `v_jobs` read view and make Dossiers the home list without moving financial FKs. A full `jobs` table only if multi-quote jobs become a real requirement.

### Target lifecycle (Option A, then A+)

```mermaid
stateDiagram-v2
  [*] --> Devis
  Devis --> Envoyé: choisir canal (=envoyé, undo)
  Envoyé --> Accepté: Accepter (méthode)
  Envoyé --> Refusé
  Accepté --> AcompteAttendu: auto si acompte demandé > 0
  Accepté --> Fabrication: si acompte = 0
  AcompteAttendu --> Fabrication: acompte ENCAISSÉ ≥ demandé (auto-CTA) / override propriétaire audité
  Fabrication --> Réalisé: Travail réalisé (retrait/livraison/pose)
  Réalisé --> Facturé: Émettre la facture (aperçu + échéance par défaut)
  Facturé --> Soldé: encaissé = total
  Facturé --> TropPerçu: encaissé > total
  TropPerçu --> Soldé: Rembourser (tracé)
  Accepté --> Modification: Avenant (avant facture)
  Fabrication --> Modification
  Modification --> Accepté: accepté → contrat & acompte recalculés
  Accepté --> Annulé: Annuler le dossier (motif, argent à rembourser)
```

## 7. Before / after (observed current vs Option A design estimate)

| Journey | Taps now → A | Screens now → A | Decisions now → A | Manual inputs now → A |
|---|---|---|---|---|
| Client → devis → envoyé → accepté | 12 → 9 | 4 → 4 | 5 → 3 | 7 → 7 |
| Accepté → acompte chèque encaissé → fabrication | 10 → 6 | 2 tabs + 3 dialogs → 1 tab + 2 dialogs | 4 → 2 | 4 (amount, date, n°, banque) → 3 (amount prefilled) |
| Réalisation → facture émise | 7 → 4 | 2 pages + 3 dialogs → 1 page + 2 dialogs | 3 → 2 | 1 (échéance) → 0 |
| Avenant (create→accepted) | 11 → 7 | root + avenant page + 4 dialogs → root + 3 dialogs | 4 → 3 | edits only |
| Relance | 1 + 6 fields → 1 + 3 fields | 1 → 1 | 3 (ton, statut, date) → 1 (ton) | message, dates, statut, note → message, promise date |
| *Rows overlap and are design estimates `[inferred]`; see §12 R10 for the corrected, decision-compliant figures* | | | | |

Fewer clicks is not the target in itself; the stronger gains are *decisions removed* (statut, "did you send", stage choice, due dates) and *wrong defaults removed* (deposit = TTC, 30 % vs 50 %).

## 8. Remove / merge / automate / progressively disclose

- **Remove**: `action-priority.ts` + its test (dead). *Keep* `shared/lib/next-action.ts` as the shared label module (imported by `quote-next-step.ts:2`, `work-board.ts:2`), customer `status` from UI model, "R1" suffix, invoice status "Envoyée", `project_name` duplicate (keep `project_label`), stored `invoices.status='overdue'` (derive).
- **Merge**: send + "Avez-vous envoyé"; prepare + issue invoice; "Ouvrir/Vérifier l'avenant"; BL "Livré" + "Travail réalisé"; 9 "record payment" entry points → one contextual "Encaisser" (job-scoped when inside a job/customer).
- **Automate**: deposit default; due dates; relance status; rejection-handled on replacement; requested-advance recompute after avenant; Actions sidebar count.
- **Progressively disclose**: detailed work stages, delivery notes (only if company enables BL), chantier contact fields, traite/bank fields, early-invoicing confirmation, correction/reversal tools.
- **Add (essential, missing)**: 50 % gate; trop-perçu refund; job cancellation summary; FODEC/timbre (pending fiscal decision G-FIS-05, out of scope here).

## 9. Impact

| Layer | Option A changes |
|---|---|
| DB / RPC | guard in `set_quote_work_status` + `record_fulfilment` (`advance_not_collected`, owner override arg + event); `record_refund` RPC + `payments.payment_type='refund'` (or `cash_movements`) with cap/allocation triggers updated; `apply_accepted_amendment` recompute `advance_request_amount`; `record_fulfilment` sets BL delivered / `mark_delivery_note_delivered` records fulfilment; default due dates in `create_invoice_from_quote`; `cancel_job` RPC (later); drop `project_name` writes; stop storing `overdue` or add derived view |
| API (`*.api.ts`) | new calls: refund, override; remove unused next-action modules; issue flow calls create+issue in one mutation |
| Frontend | QuoteDetailPage (CTA logic, avenant card, Finance tab), PaymentDialog defaults, InvoiceIssueDrawer (preview + merged), RelanceDrawer (remove statut), FollowUpsPage default filter, DashboardPage numbers single source, copy files |
| Tests | pgTAP: new 82_advance_gate (collected vs pending vs override), 83_refund (cap, allocation, audit), update 50/80/81; Vitest: home-model, quote-next-step consolidation, payment defaults; Playwright: update `sales-flow`, `phase4-lifecycle`, `settlement-decoupling` (production gate, trop-perçu refund) |

## 10. Prioritized roadmap (each = one short iteration, owner test gate)

1. **I1 Correctness** — 50 % gate (server + CTA), deposit default amount, avenant recompute of requested advance, negative "Net à payer" display fix, dashboard number consistency (F1, F3, F6).
2. **I2 Trop-perçu & cancellation** — refund action with audit; cancellation decision (owner input needed).
3. **I3 One next-action engine** — consolidate 3 implementations, sidebar count, Actions default = today/overdue (F4).
4. **I4 Merge steps** — send+confirm, prepare+issue, avenant card on root, single "Travail réalisé" (F5, F7, F9).
5. **I5 Derive & disclose** — relance status, due dates, work stages disclosure, copy cleanup (F8).
6. **I6 (optional) Dossier framing** — rename quote workspace "Dossier", `v_jobs`, Dossiers list as home (Option B lite).

## 11. Risks & regression requirements

- **Gate breaks real workflows** (artisans who start on trust): mitigate with owner override + reason, audited in `document_events`; e2e for override path.
- **Refund mis-modelled** could reopen cap/allocation bugs: pgTAP for cap (refund reduces collected), allocation unaffected on issued invoice, idempotent replay, cross-tenant.
- **Merging prepare+issue** removes a review step: preview must show full totals, deductions, customer fiscal data; issue still requires explicit confirm.
- **Auto "sent" on channel tap** could record unsent quotes: undo toast + revision still created only on confirm/timeout — verify `offer_quote_revision` audit.
- Mandatory regression set before each iteration ships: pgTAP 20, 34, 42, 50, 52, 60, 80, 81 (+ new); Vitest money/payment-states/quote-settlement/home-model; Playwright `settlement-decoupling` and `phase4-lifecycle` on desktop-1440 + mobile-390; tenant-isolation at release.

## 12. Independent review (software-architect + requirements-analyst) and revisions

Both reviewers attacked the draft against the code and the decision log. Accepted objections **supersede** the corresponding text above.

| # | Objection | Verdict | Revision |
|---|---|---|---|
| R1 | Deleting `next-action.ts` breaks the build (imported by `quote-next-step.ts:2`, `work-board.ts:2`) | **Accepted** — factual error | Keep it as label module; only `action-priority.ts` is dead. F4 = *two* step engines (`quote-next-step`, `customer-money.quoteStep`) + `work-board` stage calc + nav-count query |
| R2 | `payment_type='refund'` is ignored by `sync_invoice_totals`, the cap trigger and trop-perçu formulas; negative amounts rejected; netting would flip an issued invoice to `partial` | **Accepted** | Refund = separate `customer_refunds` (root_quote_id, amount>0, method, ref, date, status pending/completed, linked to originating receipt per **D06.5**). Excess = collected − contract − completed refunds; `paid`/allocations untouched; refunds ≤ excess under the quote lock; cap rule after refund defined explicitly + pgTAP 83 |
| R3 | Gate "≥ in_production" meaningless without stage order; `materials_purchase` is what the deposit funds | **Accepted** | Gate every work_status except `not_started`/`cancelled` |
| R4 | Gating `record_fulfilment` blocks cash-on-pickup small jobs | **Accepted** | Gate production only; no gate when requested advance is 0/null |
| R5 | 50 % default contradicts **D01.1** (advance off by default) | **Accepted** | I1 step 0 = owner amends D01.1/FR-021 in decision log; until then F1 is a *rule-definition gap*, not a confirmed bug |
| R6 | Recomputing the requested advance after an avenant violates D01.1/**D06.4** (accepted terms not rewritten) | **Accepted** | Gate reads the *accepted scope's* offered advance term (avenant carries its own); show the difference, never rewrite |
| R7 | "Déjà encaissé 214,200" is the intended `least()` rule | **Accepted** | Reclassified as labelling ("dont 107,100 trop-perçu"); dashboard / 495-vs-500 mismatches need a query trace before I1 |
| R8 | Negative "Net à payer" is front-end only (`balance` never negative in DB) | **Accepted** | Fix scoped to `InvoiceIssueDrawer` |
| R9 | Reversing a deposit after issue deletes allocations of an issued invoice (`allocate_collected_deposit`) | **Accepted — new risk** | Added to §11: post-issue reversal must create a receivable, not delete allocations; pgTAP required |
| R10 | Before/after totals inconsistent (rows sum 40 vs 29) and include disallowed savings | **Accepted** | See corrected metrics below |
| R11 | Merge prepare+issue raises mis-tap stakes (irreversible number, no avoir) | **Accepted** | Keep two-step confirm *inside one drawer*; schedule after avoir (G-FIS-08) |
| R12 | "Channel tap = sent" contradicts **D06.6 / D16.1 / FR-075** (opening WhatsApp ≠ contact) | **Accepted** | Merge dropped; confirmation stays (essential, not accidental). Only copy improves |
| R13 | Collapsing work stages contradicts **D13.3** | **Accepted** | Stages kept; only the gate + single "Travail réalisé" event syncing `work_status` |
| R14 | Nav reductions contradict **D13.2** | **Accepted** | Nav changes = proposals requiring a D13.2 amendment; Option B nav figures tagged `[inferred]` |
| R15 | "today + overdue" narrows FR-067/073 Urgent/Upcoming/Routine grouping | **Accepted** | Keep the 3 groups; default-collapse Upcoming/Routine |
| R16 | Cancellation is already defined by **D06.5**, not an open decision | **Accepted** | I2 implements D06.5 cancellation summary; only refunds (D14.4) are open |
| R17 | Sales persona not walked; override/refund/cancel roles undefined (**D06.7**) | **Accepted — not done in this audit** | Role matrix proposed: override = Owner only; refund/cancel = Owner/Admin; Sales sees CTA as read-only. P4 Sales walkthrough required before I1 sign-off |
| R18 | Overdue-invoice relance journey (due date passing, broken promise, tones) not walked | **Accepted — not done** | Requires time-travelled QA data; listed as I3 entry criterion |
| R19 | Option B gets one-sided treatment; `v_jobs`/Dossier-home is beyond D06.6 Home intent | **Partly accepted** | I6 removed from roadmap; Dossier framing kept only as a future option for owner discussion |
| R20 | Audit-history and gapless-numbering preservation of merges unproven | **Accepted** | Regression requirement: each merged action must emit the same `document_events`; failed issue must not consume a number (pgTAP) |
| R21 | Simpler first step: UI-blocking CTA + `document_events` warning before server guard | **Accepted as I1a** | I1a UI gate + audited override; I1b server guard after D01.1 amendment |

### Corrected roadmap

0. **Decision log first**: amend D01.1 (50 % rule, default, pending-cheque treatment), D14.4 (refund), confirm role matrix (D06.7).
1. **I1a Correctness (UI)** — gated CTA + audited override; deposit dialog default = remaining requested advance; fix contradictory 30 %/50 % conditions text; negative Net-à-payer display; trace & reconcile dashboard numbers.
2. **I1b Server gate** — `set_quote_work_status` guard (all stages except not_started/cancelled), no gate if no advance requested; pgTAP 82.
3. **I2 Trop-perçu & cancellation** — `customer_refunds` lifecycle (D06.5), cancellation summary (D06.5), post-issue reversal fix (R9).
4. **I3 Next-action consolidation** — single engine, nav count from same source, Urgent/Upcoming/Routine with collapse; derive relance status (keep contact confirmation).
5. **I4 Avenant & completion clarity** — one avenant card on the root with Accept/Refuse/Withdraw, "Modification" diff label, single "Travail réalisé" event synced with BL and work_status.
6. **I5 Copy & defaults** — jargon removal, due-date defaults from terms (editable).
7. **Later** — prepare+issue single drawer after avoir (G-FIS-08); Dossier framing / nav changes only with D13.2 amendment.

### Corrected before/after (decision-compliant, non-overlapping, observed → estimated `[inferred]`)

| Segment | Taps | Decisions | Manual inputs | Main gain |
|---|---|---|---|---|
| Client + devis created | 5 → 5 | 1 → 1 | 7 → 7 | none needed (already lean) |
| Send + accept | 6 → 6 | 3 → 3 | 0 → 0 | none (D06.6 confirmation kept) |
| Acompte chèque → encaissé | 6 → 5 | 3 → 2 | 4 → 3 | correct default amount |
| Start production | 4 → 1–4 | 1 → 1 | 0 | CTA blocked until acompte collected — **safety gain, not tap gain** |
| Réalisation → facture émise | 7 → 6 | 3 → 2 | 1 → 0 | due date default |
| Avenant create → accepted | 11 → 8 | 4 → 3 | edits | one card on root, no navigation into avenant |
| Relance | 2 + 6 fields → 2 + 5 fields | 3 → 2 | — | derived status |
| **Sum (happy path w/o avenant & relance)** | **28 → ≈23–26** | **11 → 9** | **12 → 10** | |

Conclusion after challenge: the biggest value is **correctness and trust** (F1, F2, F3, F6, R9), not click reduction. The click path is already reasonably short; most remaining friction is *decisions the system could default* and *contradictory numbers*.

## 13. Open decisions for the owner (approve before any implementation)

1. Is "50 % before production" a **hard rule with override**, or guidance only? (Spec D01.1 says advance request is *off by default*; code defaults to 50 % — which is right?)
2. Trop-perçu: refund only, or also "keep as credit for next job" (requires avoir/G-FIS-08)?
3. Do pending cheques ever count towards the 50 %? (Recommendation: no.)
4. Role for the production-gate override: Owner only (recommended) or Owner+Admin?
5. Approve Option A with the corrected roadmap (§12), starting with the decision-log amendments?
