# End-to-end UX and Workflow Audit: Artissant-One

**Date**: 2026-11-30. **Method**: Dual assessment following Impeccable critique.
- Assessment A was a design review run as three isolated reviewers by journey group: J1–3, J4–7, J8–10 plus cross-cutting.
- Assessment B was the detector plus browser evidence, run as an isolated agent.
- The Taste skill supplied headless capture.

**⚠️ Evidence limit**: Authenticated screens were reviewed **from source code**. Docker Desktop requires an organisation sign-in, and the owner chose a code-only audit (D08 amendment). Real browser screenshots exist only for `/login`, at 1440, 390 and 320 px (`screenshots/`). The live verification is planned as task T002a. Raw reports are in `raw/`; detector output is in `detector/`.

**Binding constraints**: The approved spec (FR-001–FR-087) and decisions D01–D09. Every optimization below preserves them. Where an optimization adds UX detail that was not previously specified, it is listed as a UX requirement (UXR-xxx) in §6 and adopted through decision D10.

---

## 1. Verdict

| Dimension | Result |
|---|---|
| **Functional correctness** (does it do the approved business rules?) | **Not yet.** Advances exist, but there are no pending, collected or rejected states. Acceptance captures no evidence. Offered quotes stay editable. Amendments never reach the invoice. Contact is logged before it happens. Home KPIs are not the approved four. These gaps are already planned in Phases 1–6. |
| **User experience** (is it excellent to use?) | **Poor: 15/40 overall** (J1–3: 14, J4–7: 16, J8–10: 15). Problems: too many steps, information duplicated up to five times per screen, navigation ping-pong between pages, primary actions out of thumb reach, horizontal tables on phones, misleading defaults, contrast failures, and branding that is not Artissant-One. |
| **Design specificity** | **Fails.** A generic shadcn admin layout with a navy and orange accent, in two competing visual dialects. Nothing expresses "the quote is the job's workspace" or "money tells the truth". |

Functional correctness and excellent UX are separate gates. A screen can satisfy an FR and still fail the UX targets below (for example, acceptance recorded correctly behind 16 taps). The plan therefore gives each phase both functional acceptance (AS-xxx) and UX acceptance (UXR-xxx with tap budgets, measured at 390 px).

### Heuristic scores (0–4)

| # | Heuristic | J1–3 | J4–7 | J8–10 | Worst issue |
|---|---|---|---|---|---|
| 1 | Visibility of system status | 2 | 2 | 2 | Cheques shown as cash; next step hidden on phones; false zeros while loading |
| 2 | Match with the real world | 2 | 2 | 2 | Metres instead of mm; production jargon; "Relances IA" |
| 3 | User control and freedom | 2 | 2 | 2 | No unsaved-change guard; one-tap void |
| 4 | Consistency and standards | 1 | 1 | 1 | 4 answers to "what is owed"; 2 dialects; "Annuler" has 4 meanings |
| 5 | Error prevention | 1 | 1 | 1 | Hard-coded 19 % and "Acompte 50 %"; editable offers; obligations can be dismissed |
| 6 | Recognition rather than recall | 2 | 2 | 2 | Customer re-selected; payments live on another page |
| 7 | Flexibility and efficiency | 1 | 2 | 1 | Lines reset to Cuisine/Fenêtres/m²; KPIs open unfiltered lists |
| 8 | Aesthetic and minimalist design | 1 | 1 | 2 | 11 overview cards; total repeated 4–5×; 8-stage strip |
| 9 | Error recovery | 1 | 2 | 1 | Raw or English errors; toast-only validation |
| 10 | Help and documentation | 1 | 1 | 1 | No guidance at money decisions |
| | **Total** | **14/40** | **16/40** | **15/40** | Poor |

Cognitive load is **high** in all three scopes: each fails 6 of the 8 checklist items.

---

## 2. Cross-journey findings

### 2.1 Duplicated information

| Information | Where it is repeated today | Target |
|---|---|---|
| Quote identity and total | App header h1, breadcrumb, case header, Overview cards, Commercial tab header (5×) | Workspace header once, plus the sticky footer total in editors |
| Next action | Header hint (hidden below 640 px), Overview card, Suivi card. The primary button often contradicts the text | One `nextAction()`: one sticky primary button |
| Money summary | Overview "Reste devis", Finance "Solde facture", invoice page summary (3 formulas). Customer "Solde restant" and Home "Encaissé" are a 4th and 5th | One money card and one selector (design-system §8), reused everywhere |
| Work or fulfilment status | Header badge, 8-stage strip, Overview card, Suivi tab, Travaux page, sidebar badge | Three independent state chips in the workspace header |
| KPI cards | 6 separate implementations (KpiTile, Follow-ups, Invoices, Products, CustomerDetail, Work) | Four approved KPIs on Home; drill-downs reuse the same views |
| Action lists | Home cockpit, Relances "Aujourd'hui", Relances tabs, Travaux, Invoices "En retard" (one overdue invoice can appear 4×) | One obligation source (`v_obligations`), one action per obligation |
| WhatsApp composer | `WhatsAppRelanceComposer` and a divergent copy in `FollowUpsPage` | One composer in a bottom sheet |
| Status colour maps | 8 local maps plus 3 copies of `STATUS_META` | One state-token map (design-system §3) |
| Action menus | Header "⋯" and the Commercial tab "⋯" carry the same items, disabled ones included | One "Autres actions" sheet with valid actions only |

### 2.2 Unnecessary screens and modules

| Current | Problem | Target |
|---|---|---|
| `/work` (Travaux) and nav badge | A Job module under another name (FR-055/079) | Removed from navigation. Becomes a "Devis › En cours / À facturer" filter plus Actions items. The route redirects |
| `/delivery-notes` in nav | Fulfilment as a top-level module (FR-079) | Contextual sheet in the workspace. The detail route stays as a deep link; the list moves under Plus › Documents |
| `/products` in nav | Not in the approved IA | Paramètres › Catalogue, plus the quote line picker |
| `/follow-ups` "Relances IA" with 4 KPIs and 6 tabs | A competing dashboard | `/actions` (Actions): sections Urgent / À venir / Routine, filters in a sheet |
| Invoice page as a second workspace (stepper, 4 tabs, own money summary) | Navigation ping-pong; payments impossible on the quote after invoicing | Invoice state lives in the quote workspace. The invoice page remains for users arriving from the Invoices list and reuses the same sheets |
| 4 tabs on draft and offered quotes | Two tabs say "s'active après acceptation" | One scroll before acceptance. Sections only once accepted |

### 2.3 Wrong defaults and misleading behaviour

- 19 % VAT is hard-coded, and the RPC turns a null rate into 0 %. The conditions text is prefilled with "Acompte 50 % à la commande". There is no validity date.
- New quote lines default to Cuisine / Fenêtres / m². Catalogue lines are forced to "Cuisine / autre".
- Opening WhatsApp records `sent_at` or contact, and a WhatsApp handoff can mark a quote as sent.
- Overdue invoices can be set to "Clôturé" and disappear (FR-074).
- Home shows confident zeros while loading or on error. A new workshop is told "Tout est à jour 👌".
- Amount fields start at `0`. The "50 %" quick button means 50 % of the remaining balance. "Personnalisé" sets the amount to 0.

### 2.4 Mobile interaction

- No bottom navigation. The hamburger is at top-left and unlabelled, and the drawer stays focusable while closed.
- Primary actions sit at the top of the page and are never sticky.
- Horizontal scrolling appears in 5 places: lifecycle strip 760 px, invoice stepper and lines 620 px, delivery grid 760 px, payment table (SC-010).
- Targets are 32–36 px (53 × `size="sm"`). Text is 10–11 px in 22 places.
- Dialogs are centred and can be covered by the keyboard. `Drawer` and `Sheet` exist but have 0 usages.
- Number fields are `type="number"` with no `inputMode` (0 usages), so there is no tel or numeric keypad.
- Nothing protects unsaved work.

### 2.5 Accessibility and foundations

| Area | Finding |
|---|---|
| Contrast | Warning text 2.05:1, success 2.50:1, accent and white-on-accent 2.64:1, destructive 4.07:1. The focus ring is 1 px orange at about 2.6:1 |
| Labels and roles | Only 5 `aria-label`s in the app. Labels are not bound to inputs. The customer row `div role="button"` cannot be reached by keyboard. Work cards nest interactive elements |
| RTL readiness | 279 physical-direction classes and **0 logical ones**. `<html>` has no `dir` |
| Typography | 12 font sizes, 6 weights (`font-black` is used but not loaded), 16 radius values (8 arbitrary) |
| Copy and brand | Unaccented French in many strings; emoji in the UI; raw English errors. "PVALUX" appears 22 times in 18 files (D08) |

---

## 3. Journeys: current vs optimized

Counts are taps (discrete touches), route changes and dialogs or sheets, for a workshop owner at **390 px**. Optimized flows cite the FR or decision they serve.

### J1: First use → customer → start a quote

| | Current | Optimized |
|---|---|---|
| Steps | Login (no form submit) → onboarding (name, phone, address) → Home quick action → Customers list → dialog with 7 fields including Statut and Risque → list → open customer → "Nouveau devis" (customer lost) → re-select customer from a names-only picker | Login (form submit with autocomplete) → onboarding (name, plus VAT default from the supported list and validity days) with a fiscal-readiness checklist on Home → **Nouveau devis** → searchable customer picker with **+ Nouveau client** bottom sheet: Particulier/Entreprise toggle, name, phone (tel keypad), "même numéro WhatsApp", duplicate warning → returns with the customer selected and chantier defaulted once |
| Taps / routes | ≈ 10 / 5 + 1 dialog | **≈ 5 / 2 + 1 sheet** |
| Removed | Status and risk choices; second customer selection; list detour | FR-001/003/005/007/010/020/024/025, D01.3.1 |

### J2: Build a 3-line quote (m², ml, piece)

| | Current | Optimized |
|---|---|---|
| Steps | Per line: Catégorie select → Type select → Unité select (reflows the form) → metre inputs → "Terminer la ligne". Totals card: VAT prefilled at 19, "Acompte 50 %" text to delete. Save sits at the bottom; validation is a toast only | Per line: **unit segmented control first** → mm inputs (numeric keypad, `mm` suffix, live cotes) → quantity stepper → price. "+ Ligne" copies the previous line's type and unit. Piece lines keep their dimensions, marked "non facturé". Conditions section is collapsed: company VAT chip, validity date, advance request off. **Sticky footer**: total TTC · Enregistrer · Aperçu client. Errors appear inline and scroll into view. Unsaved-change guard |
| Taps / fields | ≈ 22–24 / 9–13, 6–9 select pickers, about 3 screens of scrolling to save | **≈ 5 / 9**, 0 pickers, no scrolling to save |
| Removed | Forced room taxonomy; metres; silent 19 %; 50 % prose; internal notes printed on the customer quote | FR-009–025, D06.1, D06.2, D01.1 |

### J3: Send the offer → record acceptance

| | Current | Optimized |
|---|---|---|
| Steps | There is no WhatsApp send in the workspace (`sendWhatsApp` is never called). Workaround: print to PDF → share outside the app → "Marquer comme envoyé" (no method or date), or a detour through Relances, which logs "sent" before sending. Acceptance: open the quote (3 taps), tap "Accepter" at the top, confirm in a dialog with no fields. The page then pushes "Démarrer le travail" | Sticky **Envoyer au client** → method sheet (WhatsApp preselected) → `wa.me` → on return "Avez-vous envoyé R1 ?" with date and method prefilled → **Oui**, which freezes R1. Later, from the Home card: sticky **Enregistrer l'acceptation** → sheet showing the R1 summary, date = today, method prefilled, person prefilled, optional note or photo, and the statement "pas une signature électronique". Expired offers show a required reconfirmation block. The next primary is **Enregistrer un acompte** |
| Taps / routes | ≈ 16–18 / 2–3, with no evidence captured | **6–7 / 0–1**, all evidence captured with 0 typed fields |
| Removed | PDF detour; Relances detour; 2 blind dialogs; 11 overview cards and 4 tabs before acceptance; horizontal 8-stage strip | FR-026–034, D06.3 |

### J4: Advances and payments, including cheques and traites

| | Current | Optimized |
|---|---|---|
| Steps | Finance tab → small "Enregistrer un acompte" button → amount starts at 0 → method is free text ("Espèces"). A cheque counts as cash at once, there is no collect or reject, and voiding takes one tap with no confirmation. After invoicing, payments are possible only on the invoice page, with a return through "Documents liés" (full reload) | **Money card** (contract · collected · pending · uncovered · requested) → **Ajouter un paiement** sheet: amount prefilled from the requested advance or the uncovered amount; method chips; cheque or traite reveals reference and expected date and the row is saved as **En attente**. Pending rows have **Encaissé / Rejeté** buttons (44 px) with a date. Row ⋯ → **Corriger une erreur de saisie** (reason required, linked reversal and replacement). The same sheet works before and after invoicing, without leaving the quote |
| Taps | Cash 4; cheque 5–6 with the wrong state; collect or reject impossible; final payment 3 taps + 1 route + 2 to return | Cash **3**; cheque **6** with correct state; collect or reject **2**; final payment **3**, no route change |
| Removed | Two diverging payment dialogs; 3 balance formulas | FR-035–043, FR-056–058, D01.2 |

### J5: Accepted work: amendment, fulfilment, transport

| | Current | Optimized |
|---|---|---|
| Steps | Completion goes through 7 production states and 3 dialogs (≈ 14 taps), and the primary button contradicts the next-step text. The delivery note uses a 760 px quantity grid, routes away, and its back link goes to a list (≈ 9–10 taps, 3 routes). An amendment is created on tap as a blank 0×0 line in a separate quote, never reaches the invoice and never blocks it | Header shows **3 independent chips** (Paiement · Réalisation · Facture). One sticky primary chosen by priority. **Enregistrer la réalisation** sheet with 3 choices (Retiré / Livré / Posé) and a date (**3 taps**). **Bon de livraison** sheet covering the full scope, with the chantier address, staying on the workspace (**3 taps**, 0 routes). **Créer un avenant** (confirmation) → editor prefilled with the full current scope → **Vérifier l'avenant**: additions, removals, changes, delta cote, new total → offer and accept. While unresolved, it blocks invoicing with a stated reason |
| Removed | Production select; lifecycle strip; Travaux and Bons de livraison as navigation modules | FR-044–051, FR-055, D06.4; decisions F-02, F-03 |

### J6: Final invoice

| | Current | Optimized |
|---|---|---|
| Steps | "Créer la facture" → a one-sentence dialog → an issued invoice at once, with no preview, no advance display, no amendment or fiscal gate, and no irreversibility statement. A second workspace opens with a 620 px stepper and table. The printout re-reads live quote data | **Préparer la facture finale** creates a **draft** panel inside the workspace: base + accepted amendments, collected advances applied once, pending shown as "non déduits", net to pay, due date. A fiscal checklist replaces the issue button when data is missing. **Émettre** opens a consequence sheet ("ne peut plus être modifiée…"). The invoice chip changes to "Émise F-…" with Imprimer / WhatsApp |
| Taps / routes | 2 / 1 | **3 / 0**: one justified confirmation added |
| | | FR-052/053/059/066/083/085 |

### J7: Corrections, cancellation, refunds

| | Current | Optimized |
|---|---|---|
| Steps | Void is one tap with no reason. Collected payments can be edited in place. Invoice cancel is disabled with no explanation. Accepted work is cancelled from a status dropdown. Refunds do not exist | Correction sheet (reason, linked reversal, optional replacement; history shows "Correction", never "Remboursement"). **Annuler le travail accepté** settlement sheet: contract, collected, pending (with collect or reject inline), refundable, retained, unresolved; date and reason required. **Rembourser** goes from Prévu to Effectué. A draft invoice can be abandoned. Issued-invoice correction shows as **blocked (compliance gate)**, never invented |
| | | FR-056–066, D06.5; G-FIS-08 |

### J8: Start of day on Home → act → record contact

| | Current | Optimized |
|---|---|---|
| Steps | 6 KPI tiles (≈ 700 px) push actions below the fold. Groups are fixed by document type, capped at 5 rows. Tap → invoice page → "Relancer" dialog with 7 controls → "Générer" → "Envoyer", which logs contact before WhatsApp opens. No outcome step. "Clôturé" can dismiss an overdue invoice | First viewport: 4 approved KPIs (period chip; balances "au [date]"; each with its cote), then **Urgent** cards ranked by blocker → amount → date. **Relancer** on the card → sheet with the AI draft already generated → **Ouvrir WhatsApp** (nothing recorded) → on return **Contact effectué ?** with method, date, outcome and optional promise. The card stays until the source obligation is resolved |
| Taps / routes | ≈ 5–6 / 2, plus scrolling; wrong evidence | **3 / 0**, no scrolling; correct evidence |
| | | FR-067–076, D06.6 |

### J9: Find a customer's open balance

| | Current | Optimized |
|---|---|---|
| Steps | Hamburger → Clients → search → row (no balance shown) → 5 tiles, 4th = "Solde restant": invoice balances only, pending not distinguished, 2:1 contrast | Bottom nav **Clients** → each row shows a settlement chip (collected · pending · uncovered) → the customer opens with the same money card and links to exact records. Or from Home: "Encours facturé" grouped by customer |
| Taps | 3 + typing | **1–2** |
| | | FR-007, FR-039, FR-071 |

### J10: Shell, navigation, settings

| | Current | Optimized |
|---|---|---|
| Navigation | 9 sidebar items (Tableau de bord, Clients, Produits, Devis, Travaux, Factures, Bons de livraison, Relances IA, Paramètres); mobile hamburger; double h1 on every page | Desktop rail: **Accueil · Clients · Devis · Factures · Actions (n) · Paramètres**. Mobile bottom bar: **Accueil · Clients · Devis · Factures · Plus** (Plus sheet: Actions, Catalogue, Documents, Paramètres, Déconnexion). One page header owned by the shell |
| Settings | Anyone can edit VAT, currency and tax ID; there is no Members screen | Hub: Entreprise · Fiscalité (Owner/Admin) · Catalogue · Membres et rôles (Owner) · Compte |
| | | FR-077–081, D06.6, D06.7 |

### End-to-end budget: AS-001-like path

Customer → quote → send → accept → cash advance → cheque advance → collect → installed → transport → final invoice → final payment.

| | Current | Optimized |
|---|---|---|
| Taps | ≈ 89 (J1 10 + J2 23 + J3 17 + J4–J7 39; several required steps impossible) | **≈ 39** (5 + 5 + 7 + 22) |
| Route changes | ≈ 13 | **≈ 3** |
| Separate modules touched | Travaux, Bons de livraison, Factures, Relances | None required |

---

## 4. Priority issues (consolidated)

| Sev | Issue | Fix | Phase |
|---|---|---|---|
| P0 | Internal notes and internal status printed on customer quotes | Split notes; customer output from snapshot only | P2 |
| P0 | 19 % VAT hard-coded; "Acompte 50 %" prefilled; metres instead of mm | Company VAT; advance request off by default; mm entry | P2 |
| P0 | Offered or rejected quotes editable; acceptance captures no evidence; no WhatsApp send in the workspace; contact logged before sending | Revisions; acceptance sheet; send sheet with an explicit confirmation step | P3, P6 |
| P0 | Cheques and traites count as cash; one-tap void; collected payments editable | Instrument states; correction sheet | P3 |
| P0 | Amendments never reach the invoice; issuance without draft or gate; cancellation from a dropdown | Full-scope amendments; draft → issue; settlement sheet | P4, P5 |
| P0 | Home KPIs not the approved four; obligations can be dismissed; no mobile bottom navigation | Four KPIs; obligation source; new IA | P6 (nav earlier) |
| P1 | Navigation ping-pong; Travaux and Bons de livraison modules; invoice as a second workspace | Single quote workspace with contextual sheets | P2–P6 |
| P1 | Primary not sticky and contradicting the next-step text; next step hidden on mobile | `nextAction()` plus sticky action bar | P2 (shell), P3+ |
| P1 | 5 horizontal-scroll components; 32–36 px targets; centred dialogs under the keyboard | Cards on mobile; 44 px; sheets | DS + each phase |
| P1 | Contrast failures; 1 px low-contrast focus ring; missing labels | New tokens (design-system §3, §11) | DS |
| P1 | False zeros and false "Tout est à jour" while loading or on error; new workshop told it is up to date | Skeletons; inline errors with retry; onboarding checklist | P6, DS |
| P2 | 0 logical CSS classes; no `dir`; 16 radii; 8 colour maps; 2 visual dialects; PVALUX branding | Design-system foundation; RTL lint | DS |
| P3 | Unaccented copy; emoji; raw or English errors | Copy pass; error map (T027) | DS |

---

## 5. What works and is kept

1. The **line accordion with a live formula** (`QuoteLineEditor`). It evolves into mm cards with cotes.
2. **Centralized, tested domain modules** (`quote-capabilities`, `quote-workflow`, `invoice-domain`, `payment-calculations`). These are the base for one `nextAction()` and one money selector. Refactor them; do not rewrite.
3. **Void-instead-of-delete** and the locked accepted quote with reassuring copy. The tone of "ne marque pas la facture comme payée" is reused for every consequence statement.
4. The **quote as hub** ("sans créer de dossier séparé"), the keyboard-operable Work cards, and the Products table-to-cards collapse pattern.

---

## 6. UX requirements adopted for planning (UXR, decision D10)

These requirements refine how the approved FRs are experienced. They add no business rule.

| ID | Requirement | Measured by | Serves |
|---|---|---|---|
| UXR-001 | Mobile bottom navigation (Accueil, Clients, Devis, Factures, Plus) and a 6-item desktop rail. Travaux, Bons de livraison and Produits leave the main navigation; their routes redirect or become contextual | IA test; no orphaned route | FR-077–079 |
| UXR-002 | Every workspace and editor has one sticky primary action derived from a single `nextAction()`. Secondary actions go in an "Autres actions" sheet that lists only valid actions | No view with more than 1 primary; no disabled item in menus | Principle 4, FR-079 |
| UXR-003 | Create, record and confirm tasks open in a bottom sheet on mobile (side panel on desktop). Centred dialogs only for irreversible confirmations | 0 centred create dialogs at 390 px | FR-025, FR-066 |
| UXR-004 | Draft and offered quotes are one scroll (header, customer preview, private history), with no tabs. Accepted quotes show the money card, 3 state chips and a chronological history | Visual review | D06.4, FR-048 |
| UXR-005 | One money card component and one money selector feed the workspace, invoice, customer, Home and Actions | Unit test: identical figures across surfaces | FR-039, SC-005 |
| UXR-006 | Quote line card order: billing unit → mm dimensions with live cotes → quantity → price → optional description. New lines inherit the previous line's type and unit | J2 ≤ 5 taps for 3 lines | FR-013–017 |
| UXR-007 | Inline customer creation from the quote picker. Preselected customer from the customer workspace. Duplicate warning | J1 ≤ 5 taps | FR-003/005/007 |
| UXR-008 | Sending: method sheet → external app → explicit "envoyé ?" confirmation that freezes the revision. Contact for reminders follows the same pattern ("Contact effectué ?") | Opening WhatsApp writes nothing | FR-026/027/075 |
| UXR-009 | Acceptance sheet with prefilled date, method and person, an optional note or photo, the summary of what is accepted, and the "pas une signature" statement | J3 ≤ 7 taps | FR-029–033 |
| UXR-010 | Payment sheet: prefilled amount, method chips, cheque or traite fields only when relevant. Encaissé / Rejeté on pending rows. Correction via a reason sheet | J4 cash ≤ 3, cheque ≤ 6, collect ≤ 2 | FR-035–043, FR-057 |
| UXR-011 | Final invoice as a draft panel inside the workspace with an issue consequence sheet | J6 ≤ 3 taps, 0 routes | FR-052/053/059/066 |
| UXR-012 | No horizontal scrolling for primary content at 360 px. Lists become one-column cards on mobile | SC-010 automated check | SC-010 |
| UXR-013 | Touch targets ≥ 44 px; inputs ≥ 16 px text; `inputMode` on every numeric or phone field | Detector and lint | Accessibility |
| UXR-014 | Loading uses skeletons, never zeros. Errors appear inline, in French, with recovery. Empty states give one next valid action. A new workshop sees an onboarding checklist | Review plus SC-012 | FR-076, SC-012 |
| UXR-015 | Unsaved-change guard on every editor. Valid input and scroll position are preserved after errors and inline creation | Test | FR-025 |
| UXR-016 | List filters, search and scroll position persist when returning from a record | Test | D06.6 |
| UXR-017 | End-to-end AS-001 path ≤ 40 taps and ≤ 3 route changes at 390 px | Playwright tap count | SC-001, SC-010 |

---

## 7. Questions for the owner

Decisions F-01–F-05 and A-01/A-02 in plan.md remain open, and this audit's defaults depend on them. In particular, removing Travaux and the delivery-note list from navigation follows F-02 and F-03, and keeping Products as Paramètres › Catalogue follows F-01.

## Run notes

- **Target**: whole application, a root-level target, so no critique snapshot was persisted ("critique one page to keep its history").
- **Assessment independence**: A1, A2, A3 and B ran isolated.
- **CLI detector**: ran on 178 files (2 findings). URL scans of `/login` at 1440 (3 advisory), 390 (0) and 320 (0).
- **Overlay injection**: not performed.
- **Cleanup**: the live server was not started for critique. The headless Chrome profile `.taste-skill/chrome-shoot` was left in the repo root and should be git-ignored.
