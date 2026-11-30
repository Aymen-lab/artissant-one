# Assessment A: design review of journeys 4–7 (advances, accepted work, invoicing, corrections)

**Method.** I could not run a browser on authenticated screens because Docker is blocked. This review comes from reading the current working-tree source. Tap counts are walked through the code: they assume the default tab and the primary-button path a 390 px user would follow. No click was measured. I checked everything against spec FR-001…FR-087, D06.2–D06.7 and the functional review's "Accepted-work workspace" section. A search of `src/` for `collection_status|expected_collection|instrument|rejected_at|refund` finds nothing. The pending-instrument, rejection and refund concepts do not exist in the UI yet.

---

## Journey 4: Advances and payments

### a) Current flow

Assumed start: an accepted quote with no invoice. The page opens on the **Suivi** tab (`quote-detail-tabs.ts:19`).

| # | Step | Taps | Notes |
|---|---|---|---|
| 1 | Tap **Finance** tab | 1 | 4 tabs sit under the header, strip and badges (`QuoteDetailPage.tsx:580-585`) |
| 2 | Tap **Enregistrer un acompte**, a small outline button | 1 | `:1151-1158` |
| 3 | Amount: field starts at `0`, user clears it and types | 1 + typing | `:1309-1317`; nothing is prefilled from the requested advance or the remaining amount |
| 4 | Date: native date input, today | 0 | `:1319-1325` |
| 5 | Method: **free-text `Input`** prefilled "Espèces" | 0 | `:1326-1331` |
| 6 | Notes | 0 | |
| 7 | **Enregistrer** | 1 | Disabled with no message when amount > remaining (`:1349-1353`) |

- **Cash advance:** 4 taps, 1 dialog, 4 fields, 0 route changes.
- **Cheque advance:** the user selects "Espèces", deletes it and types "Chèque". The cheque number can only go in Notes. That is 5–6 taps and 2 typed strings.
  - The cheque then counts as collected immediately. It is summed into "Acompte reçu" (`:219-221`, `:882-887`) and shown in green as **Acomptes** (`:1141`).
- **Confirm a cheque collected / record a rejection:** impossible; there is no UI for either.
  - The only row action is **Annuler** (`:1176-1179`). It voids in one tap, with no confirmation and a hard-coded reason, "Acompte annulé depuis le devis" (`:432`).
- **Final payment:** this cannot happen on the quote once an invoice exists, because `canRecordDeposit` requires `!hasInvoice` (`quote-capabilities.ts:36`). The path is:
  1. Tap the header primary **Encaisser**, which navigates to the invoice (`QuoteDetailPage.tsx:518-519`), or go Finance → **Ouvrir la facture**.
  2. On the invoice, tap **Encaisser**.
  3. In `PaymentDialog`, amount is prefilled with the remaining balance and method is a `Select` with "Espèces" (`PaymentDialog.tsx:50,76-78`).
  4. Tap **Enregistrer**.
  - Total: 3 taps, 1 route change, 1 dialog.
  - Getting back to the quote takes 2 more taps and a full page reload. The back link goes to **/invoices** (`InvoiceDetailPage.tsx:179-186`), so the user must go to **Documents liés** and tap a raw `<a href>` (`:688-691`).

**Missing against the approved spec:**
- Pending → collected/rejected states (FR-037, FR-038, D01.2).
- Reference and expected collection date for cheques and traites (D01.2 UX constraint).
- Collected / pending / uncovered split (FR-039, FR-040).
- Requested-versus-received display (FR-035, AS-004).
- Actor and recording timestamp shown in history (FR-042).
- Void distinct from rejection (FR-058).
- Recording payments in the quote workspace after invoicing (D06.4: the quote is the central workspace).

### b) Friction
- **Two payment dialogs that disagree.** The deposit dialog uses a free-text method, a number field starting at 0 and no quick amounts. `PaymentDialog` uses a 6-item Select and three quick buttons. "Personnalisé" sets the amount to **0** (`PaymentDialog.tsx:158-164`), and "50 %" means 50 % of the *remaining* balance, which has no business meaning.
- **The money summary appears in three places, and they disagree:**
  - Overview "Reste devis" is always `total − deposits` (`:888-893`). It ignores invoice payments.
  - Finance switches to "Solde facture" once an invoice exists (`:1143-1144`).
  - The invoice page computes its own balance with `calculateInvoiceFinancialSummary` (`invoice-domain.ts:90-131`). That function takes `max(deposits+payments, invoice.paid)`, a third formula.
  - After a final payment, Overview still shows the pre-payment "Reste devis".
- **"Paiement: Non facturé"** (`paymentLabel`, `:1729-1734`) is shown while advances are collected. The payment state is being derived from invoice existence, which is FR-048 inverted.
- **History table:** `PaymentHistory` is a 5-column `<table>` inside `overflow-x-auto` (`PaymentHistory.tsx:70-71`). The edit and void buttons are 32 px icons, and the pencil has no `aria-label` (`:104-116`).
- **Amounts are computed in at least five places:**
  - `QuoteDetailPage:219-221`
  - `quote-workflow.ts:74-75`
  - `quote-lifecycle.ts:82-84`
  - `invoice-domain.ts:102-110`
  - `payment-calculations.ts`

### c) Optimized flow (FR-035…043, D01.2, D06.4, FR-079)
1. The accepted-quote workspace shows one **Argent** card: *Contrat* (base + accepted amendments), then *Encaissé*, *En attente* and *Non couvert*. If an advance was requested, it also shows *Demandé: X* (FR-039, AS-004).
2. Tap **Ajouter un paiement**, or the sticky primary when nothing is collected yet. This opens a bottom sheet.
   - Amount is prefilled with the requested advance if nothing is collected, otherwise with the uncovered amount.
   - Method chips show Espèces / Chèque / Virement / Traite, with "Plus" for Carte and Autre (FR-036).
   - Date shows as "Aujourd'hui · modifier".
3. Choosing **Chèque** or **Traite** reveals only *Référence* and *Date d'encaissement prévue*. The row is created as **En attente** (D01.2).
4. Save.
   - Cash: 3 taps, down from 4.
   - Cheque: 6 taps with structured fields, versus 5–6 taps today with free text and a wrong state.
5. A pending row carries two 44 px buttons, **Encaissé** and **Rejeté**, each asking for a date that defaults to today. That is 2 taps, a capability that does not exist today (FR-038).
6. The row's **⋯** menu offers **Corriger une erreur de saisie**. It requires a reason and produces a linked void or reversal plus an optional replacement (FR-057, FR-058).
7. The same sheet works before and after invoicing. After issuance, a collected payment is allocated to the invoice, so the user never has to leave the quote (FR-041, FR-079). The invoice page reuses the same sheet for users arriving from the Invoices list.

**Delta:** final payment drops 1 route change and 2 return taps. "Reste devis", "Solde facture", "Acomptes" and "Paiement" are replaced by one card. The two dialogs merge into one.

---

## Journey 5: Accepted work, amendments, fulfilment, delivery

### a) Current flow

**Completion, following the primary button** (`getPrimaryAction`, `QuoteDetailPage.tsx:1599-1670`):
1. **Démarrer le travail**: 1 tap, no confirmation. Status becomes `materials_purchase`.
2. The primary button now reads **"Créer la facture"**, because no case handles `materials_purchase` and the code falls through to `:1665`. Meanwhile the header text says "Passer en production" (`quote-workflow.ts:248`).
3. To advance anyway: **Suivi** tab → **Changer statut** → open Select → pick "En production" → **Enregistrer**. That is 4 taps; the Select has **7 options** (`:1367-1377`).
4. **Marquer comme prêt**: 1 tap.
5. **Planifier la pose** opens the same dialog. The user must set a date *and* change the Select from "Prêt" to "Pose planifiée", then **Enregistrer**: about 4 taps.
6. **Terminer le travail** → **Confirmer**: 2 taps. There is no completion type (collected / delivered / installed) and no business date (`:1402-1435`, `handleCompleteWork` `:460-477`).
- **Total ≈ 14 taps and 3 dialogs.** The shortcut is Suivi → Terminer → Confirmer (3 taps), but it is hidden in a tab and triggers an "Attention" warning when delivery is not confirmed.

**Delivery note:**
1. In Suivi, tap **Bon livraison / pose**. A `max-w-4xl` dialog opens with a `min-w-[760px]` per-line quantity grid (`CreateDeliveryNoteDialog.tsx:136,153`). On a phone this scrolls horizontally.
2. Tap **Créer**. The app routes to `/delivery-notes/$id` (`:126`).
3. Tap **Marquer comme livré**, fill "Reçu par" (there is no date field), tap **Confirmer** (`DeliveryNoteDetailPage.tsx:129-149`).
4. Tap back. The back link goes to the **/delivery-notes list** (`:88-94`).
5. Open the drawer, tap Travaux, tap the quote card.
- **≈ 9–10 taps, 2 dialogs, 3 route changes.**

**Amendment:**
1. Header **⋯** → **Avenant**. This immediately creates a database record with no confirmation (`handleCreateAmendment`, `:351-369`) and routes to `/quotes/{new}/edit`.
2. The new quote holds **one blank placeholder line**: "Cuisine / fenêtres, 0×0 m², 0 TND". Discount, transport and installation are zeroed, and the original internal notes are appended to `notes` (`quotes.api.ts:390-415`).
3. The owner retypes only the additions. Removals or changes to existing scope cannot be expressed. There is no delta review, and the amendment is a separate quote with its own send and accept cycle.
4. Accepting the amendment does not change the parent total. `ConvertToInvoiceDialog` receives `q.total` (`QuoteDetailPage.tsx:653`), so **amendments never reach the invoice**, and invoicing is never blocked.

**Missing against the approved spec:**
- One job-level completion event with mode, date and actor (FR-049).
- Completion independent of transport (FR-051). Today, confirmed delivery quantities mark "Production" complete (`quote-workflow.ts:127`).
- No partial fulfilment (FR-055). Per-line partial quantities are the core of the current delivery flow.
- No production tracking (FR-055). Seven production states exist.
- Full-scope working copy with delta (FR-044), contract equals base plus deltas (FR-046), invoice gate (FR-047).

### b) Friction
- **The primary button contradicts the "next step" text in three states:**

  | State | Next-step text | Primary button |
  |---|---|---|
  | `not_started` with no advance | "Demander l'acompte" (`quote-workflow.ts:246`) | "Démarrer le travail" |
  | `materials_purchase` | "Passer en production" | "Créer la facture" |
  | `installation_scheduled` | "Confirmer la livraison / pose" | "Terminer le travail" |

  On mobile the next-step text is hidden entirely (`QuoteCaseHeader.tsx:115`, `hidden … sm:flex`).
- **Duplicated status across the page:**
  - The header shows the commercial badge and the work badge.
  - The 8-stage `QuoteLifecycleStrip` is `min-w-[760px]`, so it scrolls horizontally on a phone (`QuoteLifecycleStrip.tsx:15`).
  - The Overview has **11 summary cards** (`:855-912`). Status, total and next action are repeated there.
  - The Suivi tab repeats the next action, status and delivery again in 3 cards (`:1051-1055`).
  - Next action appears 3×, total 4–5×, work status 3×.
- **Separate modules duplicate the workspace:**
  - **Travaux** (`WorkPage.tsx`) re-derives the same workflow per card.
  - **Bons de livraison** is a top-level nav item (`_app.tsx:50,52`). This contradicts FR-077 and FR-079.
  - The accept dialog sends the user away: "suivi dans la section Travaux" (`:1268`).
- **Two entry points for delivery notes:** the quote Suivi tab and the invoice header (`InvoiceDetailPage.tsx:188-195`).
- **Wrong data shown:**
  - The Work card shows "Accepté le {updated_at}", not the acceptance date (`WorkPage.tsx:226`).
  - The delivery-note list prints "Facture –" for quote-sourced notes (`DeliveryNotesPage.tsx:62-63`).
  - The list's "Créer depuis un devis ou une facture" button navigates to **/invoices** (`:32`).
- **Accessibility on the Work page:** each card is an `<article role="button">` with a nested `<Button>` (`WorkPage.tsx:194-284`), which is a nested interactive element.

### c) Optimized flow (D06.4, FR-044…051, FR-055, FR-079)
1. The workspace header carries **three independent state chips** with text, never colour alone:
   - *Paiement*, e.g. "1 200 encaissé · 800 en attente"
   - *Réalisation*, e.g. "Non terminée" or "Posée le 12/12"
   - *Facture*, e.g. "Non facturée", "Brouillon" or "Émise F-…"
   - (FR-048, D06.4)
2. **One sticky bottom primary**, chosen by a single priority function:
   1. an offered amendment awaits an answer
   2. a pending instrument is due
   3. not completed → **Enregistrer la réalisation**
   4. completed but not invoiced → **Préparer la facture finale**
   5. uncovered amount remains → **Encaisser le solde**
3. **Enregistrer la réalisation** opens a sheet with 3 radio choices: *Retiré par le client* / *Livré* / *Posé*. The date defaults to today; note and photo are optional. The footer states: "Ne modifie ni les paiements ni la facture." Total: **3 taps**, versus about 14 on the guided path (FR-049, FR-050). The 7-state Select and the Démarrer / Prêt / Planifier buttons are removed (FR-055).
4. **⋯ → Bon de livraison / transport** opens a sheet with the full scope preselected, address prefilled from the chantier (FR-011) and optional "Reçu par". It saves, stays on the workspace and adds a printable history entry. It never sets completion. Total: **3 taps, 0 route changes**, versus 9–10 taps and 3 route changes (FR-051).
5. **⋯ → Créer un avenant** asks for confirmation, then opens the editor **prefilled with the full current agreed scope** (base plus accepted amendments). **Vérifier l'avenant** shows the additions, removals, changes, net TTC delta and new contract total. The amendment is then offered and accepted through the existing dialogs. While unresolved, the workspace shows "Avenant A1 offert · +350 TND" and blocks invoicing with that reason (FR-044…047, SC-002).
6. The **Travaux** and **Bons de livraison** nav items are removed. The Quotes list gets an "En cours" filter in their place (FR-077, FR-079).

---

## Journey 6: Invoicing

### a) Current flow
1. On Finance, tap **Créer la facture**, or use the header primary: 1 tap.
2. `ConvertToInvoiceDialog` shows one sentence ("Une facture de X sera créée au nom de Y") and a due date defaulting to +30 days (`ConvertToInvoiceDialog.tsx:46-76`; `QuoteDetailPage.tsx:495-500`).
3. **Créer la facture**: 1 tap. The app routes to `/invoices/$id` (`:343`).
- **2 taps, 1 dialog, 1 route change.**
- What it skips:
  - no line or totals preview
  - no list of advances to be applied, and no exclusion of pending ones
  - no amendment inclusion, no amendment gate
  - no fiscal-readiness checklist
  - no draft
  - no statement that issuance is irreversible

On the invoice page:
- The header shows two badges: the status plus a hard-coded **"Envoyée"** for every non-draft state, including Payée and En retard (`InvoiceDetailPage.tsx:219-224`).
- Status `issued` can never be reached (`invoice-domain.ts:137-143`).
- The page has a 5-stage stepper set to `min-w-[620px]` (`:500`), 4 tabs (`:46-51`) and a `min-w-[620px]` lines table (`:602`).
- Invoice lines fall back to **recomputing from the live quote lines** (`normalizeInvoiceLines`, `:758-791`). The printed document reads `inv.quotes.quote_lines` (`InvoiceDocument.tsx:86`). Both rewrite issued history (FR-083, FR-018).

**Missing against the approved spec:** draft vs issued (FR-059, state model); final invoice equals base plus accepted amendments (FR-052); deliberate earlier invoicing (FR-053); issuance gate (FR-085, SC-011); consequence summary (FR-066).

### b) Friction
- The invoice is a **second workspace** with its own header, stepper, 4 tabs, money summary and activity list. That duplicates the quote's Finance tab and the quote's strip.
- The copy has lost its accents ("Apercu", "Emise", "Reste a encaisser", "Prochaine etape").
- The "Changement de périmètre" warning about credit notes (`:711-717`) is buried in the "Documents liés" tab instead of appearing where the decision is made.

### c) Optimized flow (FR-052, 053, 059, 066, 085)
1. Tap the primary **Préparer la facture finale**. This creates a **draft** (FR-059) shown inline as a sheet or full-height panel, with no route change. It contains:
   - base plus accepted amendments, with the resulting total
   - each **collected** advance listed and applied once
   - pending instruments listed as "non déduits"
   - net to pay
   - due date from company settings
2. If fiscal data is missing, a short checklist replaces the issue button (FR-085). If an amendment is offered, the reason is shown with a link to resolve it (FR-047).
3. Before completion, the button reads **Émettre avant réalisation** and carries an explicit warning (FR-053).
4. Tap **Émettre**. A confirmation sheet states: "Une fois émise, la facture ne peut plus être modifiée. Toute correction passera par un document lié." (FR-066). Total: **3 taps**, versus 2 today. The one extra tap is a justified irreversible-action confirmation.
5. The user stays on the workspace. The *Facture* chip becomes "Émise F-0042", with Imprimer / WhatsApp actions. **Delta:** −1 route change, and the separate invoice page is no longer required for the job.

---

## Journey 7: Corrections and cancellation

### a) Current flow
- **Void an advance (quote):** **Annuler** on the row, 1 tap. No confirmation, no reason entry, no distinction between rejection and correction (`QuoteDetailPage.tsx:1177`, `:430-439`).
- **Void an invoice payment:** Paiements tab → 32 px ban icon → dialog with an optional reason → **Annuler le paiement**: 3 taps (`InvoiceDetailPage.tsx:425-456`).
- **Edit a collected payment in place:** the pencil calls `updatePayment` (`PaymentHistory.tsx:104-109`, `PaymentDialog.tsx:102-103`). This contradicts FR-056 and FR-057.
- **Cancel an invoice:** header **Annuler** → optional reason → confirm.
  - The button is disabled whenever *any* payment row exists, **including voided ones** (`:109-111`), and the UI does not explain why.
  - There is no settlement summary.
  - The copy says the invoice is "exclue des montants actifs".
- **Cancel accepted work:** choose **"Annulé"** in the generic work-status Select (`quote-workflow.ts:8`, `:1367-1377`) and tap Enregistrer. That is 4 taps, with no summary of collected or pending money, no reason, no date.
- **Archive a quote:** ⋯ → Archiver → optional reason → confirm. Correctly unavailable for accepted or invoiced quotes (`quote-capabilities.ts:33`).
- **Refund:** does not exist.

**Missing against the approved spec:** administrative reversal plus replacement (FR-057); void distinct from rejection (FR-058); cancellation settlement summary with date and reason (FR-060, D06.5); job-specific refunds with completion state (FR-061, FR-062); overpayment flag (FR-064, AS-006).

### c) Optimized flow (D06.5, FR-056…066)
1. **Payment row ⋯ → Corriger une erreur de saisie.**
   - On a collected payment: required reason, a linked reversal, and an optional **Saisir le bon montant** replacement prefilled from the original.
   - On a pending payment: void.
   - History shows both entries linked, labelled "Correction", never "Remboursement".
2. **Rejeté** is a separate button on pending rows (Journey 4, step 5).
3. **⋯ → Annuler le travail accepté** opens a settlement sheet:
   - current contract, collected, pending, refundable, proposed retained, unresolved items
   - each pending instrument shows Encaissé / Rejeté inline
   - date and reason are required
   - confirm (FR-060, FR-066)
4. **Rembourser** is reachable from the settlement sheet or from an overpayment banner. The user picks the source receipt, amount, method and reference, and the refund is created as *Prévu*. **Marquer effectué** later changes cash (FR-061, FR-062).
5. A draft invoice gets **Abandonner le brouillon** with no fiscal workflow (FR-059). Cancelling an issued invoice is replaced by the gated correction document (FR-054, FR-086; compliance-gated, shown as "bloqué" rather than invented).

---

## End-to-end tap budget (390 px)

Path: accepted → cash advance → cheque advance → cheque collected → completion (installed) → transport doc → final invoice → final payment → back on the quote.

| | Current | Optimized |
|---|---|---|
| Taps | ≈ 39 (and the cheque cannot be collected) | ≈ 22 (including the new collection step) |
| Dialogs / sheets | 9 | 7 |
| Route changes | 5–6 | **0** |
| Tabs on the workspace | 4, plus an 8-stage strip | 0: one scroll with money card, chips, history |
| Separate modules touched | Travaux, Bons de livraison, Factures | none required |

**Removed:** the 7-state production Select, `QuoteLifecycleStrip`, the 11 Overview cards, the duplicate payment dialog, `/work` and `/delivery-notes` as navigation destinations, and the invoice-page round trip.

---

## Severity-tagged issues

**P0**
1. **Cheques and traites count as cash.** The deposit method is free text (`QuoteDetailPage.tsx:1326-1331`), all rows are summed as received (`:219-221`, `:1141`), and there are no pending, collected or rejected states. → Method chips; pending state; Encaissé / Rejeté row actions (FR-037/038/040, AS-002, AS-003).
2. **One-tap advance void** with no confirmation and a hard-coded reason (`:1177`, `:432`). → A required-reason correction sheet, distinct from rejection (FR-057, FR-058, FR-066).
3. **Collected payments can be edited in place** (`PaymentHistory.tsx:104-109` → `updatePayment`). → Remove edit; offer reversal plus replacement (FR-056, FR-057).
4. **Amendments are blank separate quotes** with no delta and no contract effect, and invoicing ignores them and is never gated (`quotes.api.ts:372-422`, `QuoteDetailPage.tsx:653`). → Full-scope working copy, diff review, contract = base + accepted deltas, invoice gate (FR-044…047, FR-052).
5. **Accepted work can be cancelled from a status dropdown** with no settlement summary, and no refund flow exists (`quote-workflow.ts:8`, `:1367-1377`). → A dedicated cancellation sheet and refund lifecycle (FR-060…064).
6. **Invoice issuance has no draft, preview, advance allocation display, fiscal gate or irreversibility statement** (`ConvertToInvoiceDialog.tsx`). → The draft → issue flow in Journey 6 (FR-052, 053, 059, 066, 085).

**P1**
7. **Invoice lines and print re-read the mutable quote** (`InvoiceDetailPage.tsx:758-791`, `InvoiceDocument.tsx:86`). → Render only the issued snapshot (FR-083).
8. **Primary button contradicts the next-step text** (`getPrimaryAction` vs `getRecommendedAction`), and the text is hidden on mobile (`QuoteCaseHeader.tsx:115`). → One `nextAction()` that returns label, handler and reason; a sticky bottom bar.
9. **Seven production states** and a completion dialog without mode or date (`:1402-1435`). → One completion event (FR-049, FR-055).
10. **Delivery quantities drive "Production" completion** (`quote-workflow.ts:127`), with per-line partial grids. → Transport becomes an independent event (FR-051, FR-055).
11. **Navigation ping-pong:**
    - delivery-note creation routes away (`CreateDeliveryNoteDialog.tsx:126`)
    - back links go to lists (`DeliveryNoteDetailPage.tsx:88`, `InvoiceDetailPage.tsx:179`)
    - "Documents liés" uses `<a href>` with a full reload
    - Travaux and Bons de livraison are nav modules (`_app.tsx:50,52`)
    - → Keep all of it in the workspace (FR-077, FR-079).
12. **Money figures disagree:** "Reste devis" vs "Solde facture" vs the invoice summary, and "Paiement: Non facturé" while advances exist. → One shared money selector and one card (FR-039, SC-005 spirit).
13. **Horizontal scroll on phone:**
    - lifecycle strip `min-w-[760px]`
    - invoice stepper and lines table `min-w-[620px]`
    - delivery grid `min-w-[760px]`
    - payment table
    - → Card or list layouts (SC-010, AS-014).
14. **Payments impossible on the quote after invoicing** (`quote-capabilities.ts:36`). → Use the same sheet (D06.4).
15. **Invoice cancel is silently disabled** when only voided payments exist (`InvoiceDetailPage.tsx:109-111`). → State the reason; move to the correction flow.

**P2**
16. **Deposit dialog defaults:** the amount starts at 0, the requested advance is not prefilled, and Save is disabled silently when the amount exceeds the remaining balance (`:1349-1353`). → Prefill the amount and show an inline error.
17. **PaymentDialog quick buttons:** "50 %" of the remaining balance and "Personnalisé" setting the amount to 0 (`PaymentDialog.tsx:145-164`). → Replace with "Solde non couvert" plus the requested advance.
18. **Invoice header badges:** "Envoyée" is always shown, and `issued` is unreachable (`InvoiceDetailPage.tsx:220-224`; `invoice-domain.ts:141`).
19. **Amendment created on tap without confirmation**, and it copies internal notes into the new quote (`quotes.api.ts:390`).
20. **Wrong or missing data:** Work card "Accepté le" uses `updated_at` (`WorkPage.tsx:226`); the delivery list shows an invoice number for quote-sourced notes; mark-delivered has no date.
21. **Accept dialog points to "section Travaux"** (`:1268`).

**P3**
22. **Unaccented French in user-facing copy:**
    - `quote-workflow.ts:13-21, 240-256` ("A demarrer", "Pret pour pose", "Creer la facture")
    - `InvoiceDetailPage.tsx:47-53`
    - `PaymentHistory.tsx:75, 127`
    - delivery notes
23. **Dead duplicate components drifting from the live ones:** local `QuoteCaseHeader` (`:719`), `QuoteDocumentTab` (`:938`), and the unused `QuoteDetailTabs` import. There are also two copies of `STATUS_META`.
24. **Accessibility:** 32 px icon buttons without labels (`PaymentHistory.tsx:104-116`); nested interactive elements on Work cards.
25. **Branding:** "PVALUX / Business OS" still appears in the sidebar (`_app.tsx:94-95`), against D08. This is outside my scope; flagging only.
26. **Possibly stale quote after paying on the invoice page:** `useInvoicePayments` does not invalidate quote queries (`useInvoicePayments.ts:11-17`). Whether this is visible depends on the QueryClient staleTime, which I did not check.

---

## Design-specificity verdict
The screens look like a **generic shadcn admin dashboard**: uppercase micro-labels, card grids, tabs and numbered steppers. Nothing reflects a workshop's day. There is no cheque drawer, no "what came in today", no chantier. The 8-stage strip and 7 production states present this as a production-tracking ERP, which FR-055 and the exclusions list rule out. The navy/orange accent continues the D08 anti-reference. **Low specificity.**

## Nielsen heuristic scores (0–4)

| # | Heuristic | Score | Reason |
|---|---|---|---|
| 1 | Visibility of system status | 2 | Toasts exist. But cheques show as received, the button contradicts the next step, the next step is hidden on mobile, and balances disagree across tabs. |
| 2 | Match with real world | 2 | "Acompte" and "Reste" are natural. Production jargon, "Annuler" used for a void, "Non facturé" as a payment state, and missing accents are not. |
| 3 | User control and freedom | 2 | Dialogs have Cancel. One-tap void, amendment created on tap, and back links that drop the user on lists. |
| 4 | Consistency and standards | 1 | Two payment dialogs, two headers, accented vs unaccented copy, delivery notes created from two places, "Annuler" with three meanings. |
| 5 | Error prevention | 1 | Pending counted as cash, in-place edits, cancellation via dropdown, no amendment gate, 0×0 placeholder line. |
| 6 | Recognition rather than recall | 2 | The user must remember which tab holds which action, and that payments live on the invoice. |
| 7 | Flexibility and efficiency | 2 | Quick amounts and `?tab` deep links. No batch reconciliation. |
| 8 | Aesthetic and minimalist design | 1 | 11 cards, strip, 4 tabs, total shown 4–5 times. |
| 9 | Error recognition and recovery | 2 | Server messages shown in toasts. The deposit Save is silently disabled; there is no inline money error. |
| 10 | Help and documentation | 1 | Almost no contextual guidance at money decisions. |

**Total: 16 / 40.**

## Cognitive-load checklist
Fails 6 of 8: high load.

| Item | Result | Why |
|---|---|---|
| Single focus | Fail | Strip, 11 cards and tabs compete with the primary action |
| Chunking | Fail | 11 Overview cards |
| Grouping | Fail | Money is split across Overview, Finance and the invoice page |
| Visual hierarchy | Fail | Primary button conflicts with next-step text |
| Minimal choices | Fail | See decision points below |
| Working memory | Fail | Invoice balance must be carried back to the quote; which tab holds which action |
| One thing at a time | Pass | Dialogs isolate each task |
| Progressive disclosure | Partial pass | Optional notes are tucked away, but all 8 stages always show |

**Decision points with more than 4 options:**
- Work-status Select: 7
- Overview: 11 tappable cards
- Lifecycle strip: 8
- Header ⋯ menu: 5
- Invoice header: 3 buttons, primary, 4 tabs
- PaymentDialog: 6 methods plus 3 quick buttons. FR-036 requires all 6 methods, so show 4 chips plus "Plus".

## Emotional journey
- **Recording money:** false calm. A cheque turns green as "Acomptes" (`:1141`). When it bounces, nothing in the UI can record it, and the owner reaches for a spreadsheet, which is the outcome the product exists to prevent.
- **Correcting a mistake:** panic. One stray tap on "Annuler" voids an advance with no confirmation.
- **Issuing the invoice:** anxiety. "What exactly am I billing?" There is no preview, amendments are silently missing, and nothing says the action is irreversible.
- **Cancelling:** confusion. The invoice cancel button is greyed out with no reason. Cancelling the job is a dropdown value that says nothing about the money already held.
- **A good moment:** the completion dialog explicitly says "ne marque pas la facture comme payée". Reuse this tone everywhere.

## Strengths
1. **Void instead of delete.** `voidPayment` keeps history with strikethrough (`payments.api.ts:74-87`, `PaymentHistory.tsx:83-99`). This is the right base for FR-056.
2. **Centralised, tested capability and workflow derivation** (`quote-capabilities.ts`, `quote-workflow.ts` with tests). Collapsing everything onto one `nextAction()` and one money selector is a refactor, not a rewrite.
3. **The quote is already the hub.** Work cards open the quote, not a job record: "sans créer de dossier séparé" (`WorkPage.tsx:166`). The accepted quote is locked with clear amendment copy (`QuoteCommercialTab.tsx:150-158`). `PaymentDialog` prefills the balance and validates inline.

## Persona red flags
- **Casey (distracted mobile):**
  - All primary actions are at the top of the page, never sticky.
  - The next step is hidden below 640 px.
  - 4 horizontally scrolling components.
  - Delivery-note creation throws the user onto another page, and its back link loses the job.
- **Riley (stress tester):**
  - Recording 1 TND too much silently disables Save.
  - Voiding every payment still blocks invoice cancellation.
  - The amendment's 0×0 placeholder line exists.
  - The accepted amendment's value never appears on the invoice.
  - The Work card shows the wrong "Accepté le" date.
  - Editing a quote line changes an issued invoice's on-screen lines.
- **Jordan (first-timer):** "Annuler" means close-dialog, void-payment, cancel-invoice and cancel-delivery-note. "Créer la facture" appears while materials are being bought. The accept dialog sends the user to a separate "Travaux" section.
- **Sam (accessibility):** the pencil and ban icon buttons are unlabelled and 32 px. Work cards nest a button inside an element with `role=button`. Overview card values truncate.
- **Project persona, "Owner reconciling a cheque and a traite at day's end on a phone":**
  - There is no list of pending instruments.
  - A cheque cannot be marked collected or bounced.
  - The method is free text, so "Chèque", "cheque" and "chq" cannot be filtered.
  - The reference lives in Notes, and there is no expected date.
  - Advances live on the quote and final payments on the invoice, so the day's money is spread over N pages, each with a horizontally scrolling table.
  - This persona cannot complete the task at all today.

## Provocative questions
1. If a job is paid in full and installed, what do four tabs and an 8-step strip still tell the owner that three chips do not?
2. Does any pilot owner want "Achat des matériaux" badges, or do they want "Posé le …" and "chèque n° 123 encaissé"?
3. When a cheque bounces at 18:00, which single screen should open from the bank SMS, and what is its only button?
4. Should **Créer la facture** exist at all while an amendment is unanswered, or should the button *become* "Répondre à l'avenant"?
5. Is a delivery note a *document* to print from the job, or a *place* to navigate to? If it is a document, why does it have a list page in the main nav?
