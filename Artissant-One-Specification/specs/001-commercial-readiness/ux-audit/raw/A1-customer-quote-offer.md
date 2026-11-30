# Assessment A: Design review, journeys 1–3 (Entry & customer · Quote creation · Offer & acceptance)

**Method.** I reviewed the source code only. No browser was available for authenticated screens because Docker was blocked, so every flow, tap count and layout claim below comes from reading the current working tree, not from watching it run. I opened the two login screenshots (`01-login-1440.png`, `01-login-390.png`), but the login findings are taken from `LoginPage.tsx`. Taps count discrete touches on interactive elements (focusing a field is not counted). Fields count typed inputs. "Route changes" count full screen navigations. Dialogs are counted separately.

---

## Journey 1 — Entry & customer

### a) Current flow (390 px): first login → new customer → start a quote

| # | Step | Taps | Fields | Route / dialog | Evidence |
|---|---|---|---|---|---|
| 1 | Login: type email and password, tap **Se connecter**. There is no `<form>`, so the keyboard's "Go" key does nothing. | 1 | 2 | route | `LoginPage.tsx:98-115` (buttons use `onClick`, no form submit) |
| 2 | Full page reload to `/dashboard` | – | – | route | `LoginPage.tsx:23` (`window.location.href`) |
| 3 | First use: onboarding card asks for name\*, phone and address, then **Continuer** | 1 | 1–3 | screen | `_app.tsx:171-238` |
| 4 | Home: **Nouveau client** quick action goes to the *list*, not the form | 1 | – | route | `QuickActions.tsx:9` |
| 5 | Customers: tap **Nouveau client**, which opens a centred dialog | 1 | – | dialog | `CustomersPage.tsx:113-118` |
| 6 | Fill Nom\*, Téléphone, WhatsApp (2 columns at 390 px), Adresse, **Statut** select, **Niveau de risque** select, Notes. Tap **Ajouter**. | 1 (+4 if selects are touched) | 1–4 | – | `CustomersPage.tsx:300-371` |
| 7 | The dialog closes and the user stays on the list. Tap the new row. | 1 | – | route | `CustomersPage.tsx:123-127, 142` |
| 8 | Customer workspace: tap **Nouveau devis**. The customer is **not passed** to the quote. | 1 | – | route | `CustomerDetailPage.tsx:101, 230` |
| 9 | Quote form: pick the customer again from a names-only Select | 2 | – | – | `QuoteForm.tsx:127-139`, `quotes.api.ts:146` (`id,name` only) |

**Total to the first editable quote:** ≈ 10 taps, 4–9 fields, 5 route changes plus 1 dialog (plus onboarding the first time). The customer is selected twice.

**Missing against the approved spec:**
- Customer type Particulier/Entreprise is absent, along with the conditional Entreprise fields (FR-002/003/004, D01.3.1).
- No duplicate warning (FR-005).
- Lead status and risk are still collected, although the functional review says to remove them.
- No preselected New quote (FR-007).
- No inline customer creation from the quote editor (US-1 independent test, FR-025).
- No fiscal-readiness state after onboarding (FR-001).
- PVALUX branding on login, sidebar, onboarding placeholder and route titles (D08): `LoginPage.tsx:70,87`, `_app.tsx:94,160,221`, `quotes/new.tsx:5`.
- Mobile navigation is a hamburger drawer with 9 items, including modules for Produits, Travaux, Bons de livraison and Relances IA. FR-077/078/079 call for Home/Customers/Quotes/Invoices/More with contextual actions instead (`_app.tsx:45-55`).

### b) Friction

- **Re-selecting the customer** (`CustomerDetailPage.tsx:101,230`): a memory bridge, with a risk of picking a namesake because the Select shows only names (`QuoteForm.tsx:133-137`).
- **The quick action lands on the list, not the form**: one wasted tap, and the user has to recognise the button again (`QuickActions.tsx:9`).
- **Customer dialog:**
  - Phone and WhatsApp are two separate fields, although they are usually the same number. There is no `type="tel"`/`inputMode="tel"`, so the phone keyboard never appears (`CustomersPage.tsx:308,312`).
  - Statut and Risque are two decisions with no workflow consequence (`:326-357`).
  - The free-text "Notes" field is unlabelled as internal, and it is shown in italics on the workspace header (`CustomerDetailPage.tsx:129-131`).
  - It is a centred Radix dialog with `p-6` and no scroll container (`dialog.tsx`). With the iOS keyboard open, the **Ajouter** button sits below the fold.
- **Destructive affordance**: a red `Trash2` icon actually *archives* (`CustomersPage.tsx:192-197`, `217`). Archive is the right behaviour (FR-006), but the icon communicates delete, the confirm button is styled destructive, and a never-used record cannot be deleted at all.
- **Row actions**: Phone, WhatsApp, Pencil and Trash are `size-8` (32 px), below the 44 px minimum, packed next to each other, with no `aria-label` (`:164-198`). The row is a `div role="button"` with no `tabIndex` or keyboard handler (`:139-143`).
- **Customer workspace KPIs mislead**:
  - "Total devisé" sums every quote, including drafts and rejected ones.
  - "Total encaissé" counts only payments against invoices, so **advances recorded on the quote are ignored** (`CustomerDetailPage.tsx:67-70`).
  - Five tiles take 3 rows on mobile. This contradicts FR-039 (state-qualified amounts).
  - The "Action recommandée" banner is plain text and cannot be tapped (`:218-224`).
  - Two "Nouveau devis" buttons appear on one screen, and both lose the customer (`:101`, `:230`).
  - Edit and archive are missing from the workspace (functional review P2).
- **Login**:
  - No `autocomplete="email|current-password|new-password"`, which weakens password managers (`:102,106`).
  - No forgot-password link.
  - Raw Supabase errors (English "Invalid login credentials") appear as toasts far from the fields (`:41`).
  - The button label does not change while busy.
  - "Créer un compte" has the same visual weight as login.
  - `Label` elements have no `htmlFor`/`id` pairing anywhere in the form, so screen readers cannot associate labels with inputs.
- **Onboarding copy and errors**: "Entreprise creee !" has no accents, and "Creation entreprise: {raw error}" leaks technical detail (`_app.tsx:191,194`). The VAT rate and quote validity are never asked for, which is the root cause of the hard-coded 19% in J2.
- **Shell**: the hamburger is a bare `<button>` around a 20 px icon with no padding and no `aria-label` (`_app.tsx:156-158`). The header `h1` shows the module name ("Devis") above a second page `h1`, which wastes vertical space on a phone.

### c) Optimized flow

| # | Step | Taps | Fields | Route / dialog | Serves |
|---|---|---|---|---|---|
| 1 | Login as a real `<form>` with autocomplete; Enter submits; session persists | 1 | 2 | route | Heuristic 7, PRODUCT principle 5 |
| 2 | Onboarding: company name, plus VAT default (prefilled only from a supported list, never silently assumed) and default validity. Then a "Fiscal readiness: 3 items to complete before the first invoice" checklist card on Home. | 1 | 1–2 | screen | FR-001, FR-020, FR-024, D01.3.2 |
| 3 | Home empty state: **Nouveau devis** (primary) | 1 | – | route | FR-076, SC-012 |
| 4 | Quote editor opens with a searchable customer picker (name + phone) and **+ Nouveau client** inline as a bottom sheet: Particulier/Entreprise segmented control (default Particulier), Nom, Téléphone (tel keypad) with a "Même numéro sur WhatsApp" toggle on by default, optional Adresse. Duplicate warning on normalised phone with "C'est un autre client". Save returns to the editor with the customer selected and the chantier defaulted once. | 2 | 1–3 | sheet | FR-003/005/010/025, D06.1 |
| 4′ | Alternative entry from the customer workspace: **Nouveau devis** goes to `/quotes/new?customer=:id`, already preselected | 1 | – | route | FR-007 |

**Delta:** about 5 taps instead of ≈ 10, 2 route changes instead of 5, the dialog becomes a sheet, the customer is selected **once**. The Statut and Risque decisions are gone, the phone keypad appears, and the duplicate warning is added. For the list: drop the Pencil and Trash row icons and keep call/WhatsApp at 44 px; edit and archive move into the workspace header (functional review §1–2).

### d) Issues

- **P1 – New quote loses the customer.** `CustomerDetailPage.tsx:101,230`: pass `search: { customer: id }` and have `/quotes/new` validate it and preselect the customer (FR-007).
- **P1 – No customer type, no duplicate warning, Statut/Risque fields present.** `CustomersPage.tsx:243-251,326-357`: replace them with the type segmented control, conditional Entreprise fields and the normalised-phone/tax-ID warning (FR-002–005).
- **P1 – PVALUX branding and navy/orange palette.** `_app.tsx:90-96`, `LoginPage.tsx:65-80`, `styles.css` (`--primary` navy, `--accent` orange): rename to Artissant-One and freeze the palette pending the new visual world (D08).
- **P1 – Mobile navigation.** `_app.tsx:45-55,156`: bottom bar Home/Clients/Devis/Factures/Plus; fold Produits, Travaux, BL and Relances into More or contextual actions (FR-078/079).
- **P1 – Customer KPIs ignore quote advances and mix states.** `CustomerDetailPage.tsx:67-70`: compute state-qualified amounts (accepted, collected, pending, uncovered) (FR-039).
- **P2 – Login has no form submit, no autocomplete, raw errors.** `LoginPage.tsx:98-125`: wrap in a `<form onSubmit>`, map errors to French, show them inline.
- **P2 – Trash icon that archives; 32 px icon targets; div-button not keyboard accessible.** `CustomersPage.tsx:139-198`.
- **P2 – Customer dialog is centred, not a sheet, and Ajouter can sit under the keyboard.** Use a bottom sheet with a sticky footer.
- **P3 – Unaccented copy.** "creee", "masque", "associes" (`_app.tsx:194`, `CustomersPage.tsx:219-220`).

---

## Journey 2 — Quote creation (3 lines: m², ml, piece)

### a) Current flow (390 px), continuing from J1 step 9

| # | Step | Taps | Fields | Evidence |
|---|---|---|---|---|
| 1 | Optional "Nom du projet" | – | 0–1 | `QuoteForm.tsx:141-148` |
| 2 | Line 1 is open with defaults Cuisine / Fenêtres / m². Change Catégorie (Select) and Type (Select). Enter description, Largeur **(m)**, Hauteur **(m)**, Prix (Quantité defaults to 1). Tap **Terminer la ligne**. | 5 | 4 | `QuoteLineEditor.tsx:248-350,406`, `quote-calculations.ts:10-20` |
| 3 | Tap **Ajouter une ligne libre**. The new line defaults to Cuisine/Fenêtres/**m²**. Change Unité to ml (2), Catégorie (2), Type (2). Enter Longueur (m), description, prix. Terminer. | 8 | 3 | `:104-107, 284-296` |
| 4 | Line 3: same as step 3 but the unit is pièce. **The dimension fields disappear** (`!isPiece`). | 8 | 2 | `:309-331` |
| 5 | Scroll down to "Totaux & conditions": Remise, Transport, Pose, **TVA % = 19** pre-filled. "Notes internes". Conditions pre-filled with **"Devis valable 30 jours. Acompte 50% à la commande."** A correct quote requires editing VAT if it differs and deleting the 50% sentence. | 0–2 | 0–2 | `QuoteForm.tsx:49-55`, `QuoteTotalsCard.tsx:41-86` |
| 6 | Tap **Créer le devis**. This is a static button at the bottom of a long page, not sticky. Validation is a toast only (for example "La quantité doit être supérieure à 0" without saying which line). | 1 | – | `QuoteForm.tsx:74-83,190-203` |
| 7 | Navigate to the quote workspace | – | – | `:111` |

**Total:** ≈ 22–24 taps, 9–13 fields, 1 route change, plus scrolling through about 3 viewport heights to reach save. The catalogue path instead goes catalogue → dialog → **Ajouter**, which forces `product_type: "autre"` and `category: "Cuisine"` (`products.helpers.ts`, `productToQuoteLine`), so every catalogue line needs 4 corrective taps.

**Missing against the approved spec:**
- Millimetre entry (FR-013): every label says "(m)" with `step="0.01"`.
- Dimensions retained for piece pricing (FR-014): they are hidden.
- Chantier fields (installation address, site contact, internal site notes) defaulted once from the customer (FR-009/010).
- Structured validity date (FR-024): validity exists only as prose.
- Optional advance request, disabled by default, fixed TND or % (FR-021/022, D01.1): only the prose "Acompte 50%" exists.
- VAT from company settings (FR-020).
- Unsaved-work protection (FR-025): there is no `useBlocker` or `beforeunload` anywhere in `src`, and **Annuler** (`QuoteForm.tsx:191`) discards silently.
- Separation between customer-visible scope notes and internal notes (FR-012).
- Exact customer preview before saving (functional review §3.4).
- A launch unit set of m², ml and piece only: `UNITS` also offers `forfait` (`format.ts:36`).

### b) Friction

- **Wrong units are the biggest workshop mismatch.** Joiners measure in mm, so they will either type 1.2 for 1200 and risk errors, or type 1200 and get a total 10⁶ too large with no guard (`QuoteLineEditor.tsx:310-330`). `type="number"` without `inputMode` gives an inconsistent iOS keypad. D06.2 asks for an integer keypad with an always-visible `mm` suffix.
- **Three Selects before any number.** Catégorie forces a room taxonomy (`format.ts:30`); the functional review says to make it optional and free-form. Type (8 options) and Unité come next, giving 8 visible controls per line. The unit, which determines which fields appear, comes **third**, so the form reflows after the user has started.
- **New lines don't inherit context.** Each new line resets to Cuisine/Fenêtres/m² (`quote-calculations.ts:10-20`) instead of copying the previous line's type and unit. Duplicate does exist (`QuoteForm.tsx:68-69`), but it is hidden inside the open card.
- **The collapsed line summary omits what matters.** It shows only badges (category, type, unit) and the description, with no dimensions or quantity (`QuoteLineEditor.tsx:204-209`). The functional review requires "location, description, dimensions, quantity and line total". A full-width "Modifier" button duplicates the tappable header (`:194-228`).
- **Remove has no confirmation** on a populated line (`:401`); the functional review requires one. Lines are keyed by index (`:114`), so removing a line can shuffle which card is open.
- **Totals section:**
  - Four equal-weight number inputs, with "TVA %" editable as free text.
  - Discount can exceed the subtotal until the final toast.
  - "Transport + Pose" is merged into one row in the summary but split on the document (`QuoteTotalsCard.tsx:97-100` vs `QuoteDocument.tsx:99-110`).
  - Remise/Transport/Pose show "0" values rather than blanks, so the user has to delete the 0 on mobile (`:46-71`, `value={discount}`).
- **There is no visible total until the bottom.** The live total sits only in the totals card, so the user must scroll to see the effect of each line.
- **The primary action is not sticky.** On a long mobile form, "Créer le devis" is reachable only after scrolling, and **Annuler** sits beside it with equal size.
- **The customer document leaks private data and state:**
  - "Notes internes" is printed under **Notes :** (`QuoteDocument.tsx:122-128`).
  - The quote's internal status badge (Brouillon/Envoyé) is printed on the customer document (`:31`).
  - Dimensions print as `1.2×1.4` with no unit (`:71-75`).
  - Customer and company data are read live (`quotes.api.ts:157-159`), so history rewrites itself (FR-083).
- **Two non-identical renderings of "the quote".** `QuoteCommercialTab` (an on-screen mini table that hides dimensions on mobile, `:94,114`) differs from `QuoteDocument` (print), so "Review quote" is not the exact customer preview.

### c) Optimized flow: one scrollable editor, collapsible sections, sticky footer (functional review §3)

**Sticky footer** (always visible): `Total TTC 3 452,600 TND` · **Enregistrer** · **Aperçu client**.

| # | Step | Taps | Fields | Serves |
|---|---|---|---|---|
| 1 | Customer is preselected (from J1). The "Client & chantier" section is collapsed with a one-line summary ("Ahmed B. · Route de la Marsa"). It is editable, but its values are defaulted only once. | 0 | 0 | FR-009/010 |
| 2 | Line 1 card: **billing unit as the first control**, a 3-segment control (m² · ml · pièce) defaulting to m². Largeur and Hauteur in mm with `inputMode="numeric"` and a fixed `mm` suffix. Qté stepper (default 1). Prix with `inputMode="decimal"`. Description is optional, with a type chip shortcut. Live formula: "1200 × 1400 mm = 1,680 m² × 1 × 210,000 = 352,800". | 0 | 4 | FR-013/015/017, D06.2 |
| 3 | **+ Ligne** copies the previous line's type and unit. Tap **ml**, then enter longueur (mm), prix and description. | 2 | 3 | Heuristic 7 |
| 4 | **+ Ligne**, tap **pièce**. Dimensions stay visible but are marked "optionnel (non facturé)". Enter prix and description. | 2 | 2 | FR-014 |
| 5 | The "Prix & conditions" section is collapsed. It shows VAT from the company (a read-only chip with "Modifier" restricted to supported rates), validity date prefilled from the company duration, and "Demander un acompte" off. Customer conditions are blank or come from a company template, with no 50%. | 0 | 0 | FR-019–024, D01.1 |
| 6 | **Enregistrer** (sticky). Validation errors appear beside the field and in a footer summary ("Ligne 2 : longueur requise"), and the failing card is scrolled into view. | 1 | – | FR-025 |
| – | Leaving with unsaved changes shows a blocker: "Quitter sans enregistrer ?" | – | – | FR-025 |

**Delta:** about 5 taps instead of ≈ 22–24 (−18 to −19), 9 fields instead of 9–13 (two corrective edits removed: VAT and the 50% text), 0 Select pickers instead of 6–9, no scrolling to save. Removed: the forced room taxonomy, metre inputs, the silent 19% and the 50% prose. The internal notes field moves to a "Notes privées" section, visually marked "Jamais imprimé" (FR-012). **Aperçu client** renders exactly `QuoteDocument` from the same data.

### d) Issues

- **P0 – Internal notes printed on the customer quote; internal status badge printed.** `QuoteDocument.tsx:31,122-128`: drop `q.notes` and the status badge from every customer output; add a separate customer-visible "Description des travaux" field (FR-012).
- **P0 – Hard-coded VAT 19% and "Acompte 50%" default.** `QuoteForm.tsx:49-55`: default from the company profile; add the D01.1 advance control, off by default (FR-020/021).
- **P0 – Metres instead of mm; piece pricing hides dimensions.** `QuoteLineEditor.tsx:309-331`, `quote-calculations.ts:55-65`, `QuoteDocument.tsx:71-75` (FR-013/014).
- **P1 – No unsaved-change guard; Annuler discards silently.** `QuoteForm.tsx:191` (FR-025).
- **P1 – No validity date; no chantier fields.** (FR-009/010/024)
- **P1 – Save is not sticky; the total is visible only at the bottom.**
- **P1 – Toast-only validation with no field or line pointer.** `QuoteForm.tsx:74-87`.
- **P2 – Catalogue lines forced to Cuisine/"autre".** `products.helpers.ts` `productToQuoteLine`.
- **P2 – Collapsed summary lacks dimensions and quantity; Modifier duplicates the header tap; no confirmation on remove; index keys.** `QuoteLineEditor.tsx:114,194-228,401`.
- **P2 – `forfait` unit offered outside launch scope.** `format.ts:36`.
- **P2 – Number inputs show "0" and lack `inputMode`; Labels not bound to inputs.** `QuoteTotalsCard.tsx:43-72`, `QuoteLineEditor.tsx:413-438`.
- **P3 – "1 ligne configurée" helper text; badge-heavy summary.**

---

## Journey 3 — Offer & acceptance (send via WhatsApp → record acceptance)

### a) Current flow (390 px)

The user lands on `/quotes/:id` with the draft defaulting to the "Devis" tab (`quote-detail-tabs.ts:21`). Stacked from the top are:
- the app header "Devis" (`_app.tsx:159`);
- the breadcrumb "‹ Devis / Q-…" (`detail/QuoteCaseHeader.tsx:79-85`);
- the case header with the title, the status badge, "customer · number · date" and the TTC total;
- a "Prochaine étape" hint that is **hidden below `sm`**, i.e. on every phone (`:115`);
- secondary, primary and ⋯ buttons;
- a lifecycle strip forced to `min-w-[760px]`, which **scrolls horizontally** on a 390 px screen (`QuoteLifecycleStrip.tsx:15`);
- 4 tabs.

**Sending via WhatsApp is not possible from the quote workspace.** `sendWhatsApp` is defined (`QuoteDetailPage.tsx:301-318`) but never called, and `QuoteStatusActions.tsx`, which had "Envoyer via WhatsApp", is not imported anywhere. These are the workarounds:

| Path | Steps | Taps | Evidence |
|---|---|---|---|
| A. PDF by hand | ⋯ → **Imprimer / PDF** → OS print sheet → share as PDF → WhatsApp → pick contact → send → back to the app → **Marquer comme envoyé** → confirm | ≈ 11–13 (6–8 of them outside the app) | `QuoteCaseHeader.tsx:174-177`; `QuoteDetailPage.tsx:1246-1262` |
| B. Relances IA | hamburger → Relances IA → find the quote → composer → write or generate → "send". This **records `sent_at` before WhatsApp even opens** (an FR-027 violation). I did not verify whether it also changes the quote status. → return to the quote → mark sent → confirm | ≈ 9–10, plus 2 route changes | `FollowUpsPage.tsx:360-368` |

Neither path records the method or the business date. The "mark sent" dialog says only "sera considéré comme envoyé" (`:1249-1252`).

**Recording acceptance:**

| # | Step | Taps | Fields | Evidence |
|---|---|---|---|---|
| 1 | Reach the quote: hamburger → Devis → row. The list has no "awaiting response since" indicator and no validity information. | 3 | – | `QuotesPage.tsx:220-357` |
| 2 | Tap the primary **Accepter**, which sits at the top of the card, out of thumb reach | 1 | – | `QuoteDetailPage.tsx:1637-1638` |
| 3 | AlertDialog "Marquer ce devis comme accepté ?" with **no fields**. It refers to "la section Travaux". Tap **Accepter le devis**. | 1 | 0 | `:1263-1279`, `484-487` |
| 4 | Toast "Le suivi des travaux est maintenant disponible". The default tab switches to **Suivi**, and the primary action becomes **Démarrer le travail**. | – | – | `:1723-1724`, `quote-detail-tabs.ts:19`, `:1650-1651` |

**Total for send + accept:** ≈ 16–18 taps and 2–3 route changes. **None** of the data the spec requires is captured.

**Missing against the approved spec:**
- Offered-revision freeze (FR-026): `canEditQuote` is true for sent and rejected quotes (`quote-capabilities.ts:27`), and `EditQuotePage` only blocks accepted, invoiced or archived quotes (`EditQuotePage.tsx:68-96`).
- Revision identity ("R1/R2") and supersession (FR-028).
- Communication method and date (FR-027).
- Acceptance date, method and accepting person, plus the actor and timestamp shown in history (FR-029–031).
- Expiry and reconfirmation (FR-033): there is no validity date to expire.
- Exact customer preview in the workspace (Commercial tab ≠ document).
- A private history panel: the Overview "Activité récente" shows only "Dernière mise à jour" (`:914-933`).

### b) Friction

- **Duplicated information.** The quote identity and total appear up to five times:
  - app header,
  - breadcrumb,
  - case header,
  - Overview cards "Client / Statut commercial / Total devis" (`:856-881`),
  - Commercial tab header plus totals (`QuoteCommercialTab.tsx:56-59,133-136`).

  The money summary repeats across tabs: Overview "Total devis / Acompte reçu / Reste devis" (`:881-893`) and Finance "Total devis / Acomptes / Reste devis" (`:1139-1146`). The next action appears three times (header, Overview card, Work-tab card), and the copy shown on phones is the least visible.
- **Overview has 11 equal-weight tappable cards** (`:855-913`), including "Statut travaux: Non démarré – devis non accepté" and "Livraison 0 / 3" on a draft.
- **Duplicated action sets.** The header ⋯ menu (Modifier, Dupliquer, Avenant, Imprimer, Archiver) and the Commercial tab's own **Imprimer** plus ⋯ (Dupliquer, Créer un avenant, Archiver) contain the same actions. **Disabled items are still shown**, contrary to PRODUCT principle 4 (`QuoteCaseHeader.tsx:156-184`, `QuoteCommercialTab.tsx:63-87`).
- **Lifecycle strip** with 8 stages, including **Production**, on a draft. Production tracking is excluded (FR-055). The strip carries meaning in colour plus ✓/•, and it causes a horizontal scroll (SC-010).
- **The acceptance moment is thin.** The dialog shows no amount, revision, customer or date, and asks for nothing. Its copy promises "section Travaux", a module the spec excludes. A peak moment with no evidence (D06.3).
- **The post-acceptance next step contradicts the spec.** The primary action becomes "Démarrer le travail" with production sub-states ("Achat des materiaux", "En production"), where D06.4 expects **Record advance** first. The work labels also lack accents (`quote-workflow.ts` labels).
- **Quotes list:**
  - 6 filter chips (>4).
  - On mobile, each row stacks 7 grid cells: title, date, amount, "Commercial" filler text (`QuotesPage.tsx:277`), badge, a full-width action button, and ⋯. The ⋯ repeats "Voir le devis" (same as tapping the row) and shows a disabled "Archivé" item.
  - The title alternates between project name and number (`:245`), so rows don't scan consistently.
  - No validity date or days waiting for a response.
- **Rejected quotes**: "Aucune action commerciale requise" plus **Dupliquer**, where the functional review's "Create revised offer" should be.
- **Deposit void** in the Finance tab: **Annuler** voids immediately with no confirmation or reason (`:1176-1180`). That is journey 4, but it is visible in this workspace.
- **Error and loading states**: "Chargement..." as plain text (`:205`); "Impossible de charger le devis." with no retry (`:203-204`).

### c) Optimized flow: one workspace, state-driven, sticky bottom action bar

For **Draft** and **Offered**, drop the four tabs. Show one scroll: a compact header (customer · **R1** · status · "valable jusqu'au 30/12" · TTC), then "Aperçu client" (the exact `QuoteDocument`), then "Historique privé". Keep sections (or tabs) only for **Accepted**, where advances and fulfilment exist (FR-079, functional review §4). The bottom bar shows exactly one primary action and an "Autres actions" sheet containing only valid actions.

| # | Step | Taps | Fields | Serves |
|---|---|---|---|---|
| 1 | After save, the user lands on the draft workspace. Sticky primary: **Envoyer au client**. | 1 | – | Principle 4 |
| 2 | Sheet "Comment envoyez-vous le devis ?" with chips WhatsApp (default when a number exists) · Imprimé/PDF · Email · En main propre. WhatsApp opens `wa.me` with the prefilled summary (the existing `sendWhatsApp` text, *without* the side effect at `:317`). | 1 | – | FR-075, D06.6 |
| 3 | The user sends inside WhatsApp, then returns. The sheet is still open: "Avez-vous envoyé le devis R1 à Ahmed ?" with date = today and method = WhatsApp prefilled. Tap **Oui, envoyé**. This freezes R1 and writes a history event. | 1 | 0 | FR-026/027, US-3 AS-1 |
| 4 | Later, Home card "Réponse attendue · Villa X · 4 j" → the workspace opens directly | 1 | – | FR-073 |
| 5 | Sticky primary: **Enregistrer l'acceptation** (secondary **Refus**, then **Nouvelle révision** in the sheet) | 1 | – | D06.3 |
| 6 | Sheet with a summary: "R1 · 3 452,600 TND TTC · envoyé le 30/11". Fields: date (today), method chips (prefilled from the communication method), accepting person (prefilled from the customer), optional note or photo. Footnote: "Acceptation enregistrée par vous — ce n'est pas une signature électronique." If the offer has expired, a required "Conditions inchangées reconfirmées le … par …" block appears. Tap **Confirmer l'acceptation**. | 1 (+1 if the method changes) | 0 (3 prefilled) | FR-029–033 |
| 7 | The workspace switches to the accepted view. Primary: **Enregistrer un acompte**. The summary shows accepted R1, collected, pending and remaining amounts. | – | – | D06.4, FR-035 |

**Delta:** 6–7 taps instead of ≈ 16–18 (−10 to −11), 0–1 route change instead of 2–3. Removed: the PDF/print detour, the Relances detour, two blind confirm dialogs, 11 Overview cards and duplicated menus for draft and offered quotes, and the horizontal lifecycle scroll (replaced by a 4-step "Brouillon → Envoyé → Accepté → Facturé" stepper that fits the screen). Added: method and date for communication, plus date, method, person, actor and timestamp for acceptance, captured with **zero typed fields** thanks to defaults. Editing an offered quote becomes **Nouvelle révision**, which creates R2 and leaves R1 reproducible (FR-028). Nothing here adds a module or a signature.

### d) Issues

- **P0 – Acceptance captures no date, method or person, and shows nothing about what is being accepted.** `QuoteDetailPage.tsx:484-487,1263-1279`, `quotes.api.ts:299-300` (FR-029–031).
- **P0 – Sent and rejected quotes are editable in place.** `quote-capabilities.ts:27`, `EditQuotePage.tsx:88`: allow editing only for drafts; otherwise "Nouvelle révision" (FR-026/028).
- **P0 – No WhatsApp send from the workspace (dead `sendWhatsApp`, orphaned `QuoteStatusActions`); the existing paths mark the quote as sent when WhatsApp opens.** `QuoteDetailPage.tsx:301-318`, `FollowUpsPage.tsx:360-368` (FR-027, US-3).
- **P0 – Documents render live customer and company data.** `quotes.api.ts:157-159` with `QuoteDocument` (FR-083). This is data-layer work, but the UX promise of "what was offered" depends on it.
- **P1 – No validity date or expiry reconfirmation.** (FR-024/033)
- **P1 – Lifecycle strip at 760 px with Production/Livraison stages; "Prochaine étape" hidden on phones.** `QuoteLifecycleStrip.tsx:15`, `QuoteCaseHeader.tsx:115`.
- **P1 – Primary action at the top, not sticky.** `QuoteCaseHeader.tsx:124-148`.
- **P1 – Accepted-state primary is "Démarrer le travail" (production) and the copy points to the "Travaux" module.** `QuoteDetailPage.tsx:1268,1650,1724` (FR-055/079).
- **P2 – Totals and next action repeated across header, Overview, Finance and Work; 11 Overview cards.** `:855-913,1139-1146,1052`.
- **P2 – Duplicate action menus; disabled actions visible.** `QuoteCaseHeader.tsx:149-186`, `QuoteCommercialTab.tsx:62-88`.
- **P2 – Quotes list: 6 filters, "Commercial" filler, redundant ⋯ items, inconsistent titles, no validity/waiting signal.** `QuotesPage.tsx:38-45,245,277,327-351`.
- **P2 – Deposit void without confirmation or reason.** `:1176-1180,430-433` (FR-066).
- **P2 – Dead code invites regressions.** Local `QuoteCaseHeader` (`:719-839`), `QuoteDocumentTab` (`:938-1020`), `QuoteLifecycleStepper` import, `detail/QuoteDetailTabs.tsx` (unused), and three copies of `STATUS_META`.
- **P3 – Unaccented copy.** "Devis refuse", "A demarrer", "Pret pour pose" (`QuoteStatusActions.tsx:55`, `quote-workflow.ts`).

---

## Cross-journey verdicts

### Design specificity

**Generic shadcn admin with workshop vocabulary sprinkled in.** The content is specific: Fenêtres, Baies vitrées, Garde-corps, the "Alu blanc RAL 9016, double vitrage 4/16/4" placeholder, "Villa Sidi Bou Saïd", 3-decimal TND. The structure and visuals are not:
- a navy sidebar with an orange accent (the D08 anti-reference);
- Inter/Plus Jakarta;
- avatar-initial circles;
- KPI tile grids;
- a dashboard-style 11-card overview;
- desktop tables squeezed into grids.

Two visual dialects coexist. The quotes list and case header use `rounded-[11px]/[15px]/[17px]`, `font-black` and uppercase micro-labels. Customers and the quote form use stock shadcn `Card`. Nothing is shaped by the worksite: no mm keypad, no thumb-zone action bar, no WhatsApp-first sending, no outdoor-contrast decisions.

### Nielsen scores (0–4)

| # | Heuristic | Score | Reason |
|---|---|---|---|
| 1 | Visibility of system status | 2 | Toasts and busy labels exist, but the next step is hidden on phones, there is no dirty/saved indicator, and "sent" has no evidence. |
| 2 | Match with the real world | 2 | French domain terms fit, but metres instead of mm, forced room categories and a "Production" stage don't match how workshops work. |
| 3 | User control & freedom | 2 | Cancel exists and archive replaces delete, but there is no unsaved guard, Annuler discards silently and deposit void is instant. |
| 4 | Consistency & standards | 1 | Two visual dialects, triplicated status maps, duplicated menus, a Trash icon that archives, inconsistent accents. |
| 5 | Error prevention | 1 | Hard-coded 19%, 50% prose, editable offers, no duplicate check, metre/mm ambiguity, WhatsApp marks the quote sent. |
| 6 | Recognition over recall | 2 | Customer re-selection, a names-only picker, collapsed lines without dimensions, actions buried in ⋯. |
| 7 | Flexibility & efficiency | 1 | Duplicate line and catalogue exist; no keyboard submit, no inherited line defaults, no search in the customer picker. |
| 8 | Aesthetic & minimalist design | 1 | Repeated totals, 11-card overview, 8-stage strip, badge clutter, filler text. |
| 9 | Error recognition & recovery | 1 | Raw Supabase/English errors, toast-only validation with no line pointer, no retry. |
| 10 | Help & documentation | 1 | A recommended-action sentence (hidden on mobile); no contextual help on VAT, units or acceptance meaning. |
| | **Total** | **14 / 40** | |

### Cognitive-load checklist

**6 of 8 fail, so the load is high.**

- **Fails:**
  - Single focus (quote workspace: 3 headers, a strip and 4 tabs).
  - Chunking (11 overview cards, 8 controls per line).
  - Visual hierarchy (identity shown 5 times; primary action not dominant on mobile).
  - Minimal choices (see below).
  - Working memory (customer re-selection; sending via another module).
  - Progressive disclosure (the totals card exposes everything; chantier and advance are absent rather than disclosed).
- **Pass:** grouping, and one-thing-at-a-time for the line accordion.

**Decision points with more than 4 visible options:**
- mobile nav drawer (9);
- quote list filters (6) plus a per-row button and ⋯;
- quote header (secondary + primary + 5 ⋯ items, disabled ones included);
- Overview (11 tappable cards);
- line editor (3 selects + 5 inputs; Type select with 8 options; Catégorie with 6);
- customer dialog (7 fields, including 2 meaningless selects);
- lifecycle strip (8 stages).

### Emotional journey

- **Creation** is mildly positive thanks to the live line formula, but it carries constant low-level anxiety: an incoming call or back-swipe loses everything, and the silent 19% and 50% may already be wrong.
- **Sending** is the anxiety spike. The owner can't send from the quote, has to improvise a PDF, and then "Marquer comme envoyé" with nothing to prove it.
- **Acceptance**, the emotional peak, is anticlimactic and slightly risky. A generic "Marquer comme accepté ?" with no amount, revision or person, then a redirect to production status.
- **The end** of the journey is a new tab with "Démarrer le travail" and an 8-dot strip, not "Accepté R1 · 3 452,600 TND · prochain pas : acompte".

Peak-end therefore resolves to "did that just do something?" rather than "the deal is secured".

### Strengths

1. **Line accordion with immediate formula feedback** (`QuoteLineEditor.tsx:152-175,356-381`). This is the right pattern to evolve into mm-based cards.
2. **Centralised state logic.** `quote-capabilities.ts` plus `getRecommendedQuoteAction` already model "one valid next action". The work is to make it truthful and render it in a sticky bar.
3. **Archive-not-delete for customers and quotes, with consequence text,** plus confirm dialogs on sent/accept/reject that state the locking consequence (`QuoteDetailPage.tsx:1268-1269`). The accepted-quote lock message is reassuring.

### Persona red flags

- **Alex (power user):**
  - Enter doesn't submit login.
  - Every new line resets to Cuisine/Fenêtres/m².
  - The customer is chosen twice.
  - 6 Selects per 3-line quote.
  - No search in the customer picker.
  - Catalogue lines need 4 corrective taps.
- **Jordan (first-timer):**
  - "Niveau de risque" and "Statut" at registration with no explanation.
  - "TVA %" prefilled 19 with no hint where it comes from.
  - "Marquer comme envoyé" vs actually sending is ambiguous.
  - "Avenant" in the menu on a draft (disabled, unexplained).
  - Trash icon labelled "Archiver".
- **Sam (accessibility):**
  - Labels not bound to inputs on login, customer, line and totals forms.
  - Customer rows are a `div role="button"` with no tabIndex.
  - Icon-only buttons without `aria-label` (hamburger, row icons).
  - 32–36 px targets (`button.tsx`: default `h-9`, sm `h-8`).
  - 10–11 px badge text.
  - Lifecycle state partly conveyed by colour.
- **Casey (distracted mobile user):**
  - Primary actions at the top.
  - No unsaved-work protection.
  - Centred dialogs that the keyboard hides.
  - Horizontal lifecycle scroll.
  - "Prochaine étape" hidden on phones.
  - Full page reload after login.
- **Project persona, "Karim", workshop owner quoting on site, one hand, poor connectivity:**
  - Measures in mm with a tape and must convert to metres mid-sentence with the customer.
  - A dropped connection on **Créer le devis** surfaces a raw error toast, and the save state is unclear (no retry, no "draft kept on this phone" message).
  - Cannot send via WhatsApp, the channel his customers actually use, from the quote itself.
  - Thumb can't reach the top-right primary action or the 32 px row icons.
  - Records acceptance at the worksite but can't note "accepté en personne, signé sur papier".

### Provocative questions

1. If the owner thinks in **mm and openings**, why is the line card ordered as Catégorie → Type → Unité instead of **Unité → mm → Prix**?
2. What does a draft gain from four tabs, two of which say "s'active après acceptation"? Should tabs exist **before** acceptance at all?
3. If "Envoyer via WhatsApp" is the main way quotes reach Tunisian customers, why is it dead code? And who decided that opening WhatsApp may count as sent?
4. Acceptance is the moment money becomes possible. Why is it the screen with the **least** information on it?
5. Which of the 11 Overview cards would the owner miss if it disappeared tomorrow?
6. Should the customer workspace's "Total encaissé" keep excluding advances when the quote workspace counts them? Which number would the owner believe on the phone with the customer?
