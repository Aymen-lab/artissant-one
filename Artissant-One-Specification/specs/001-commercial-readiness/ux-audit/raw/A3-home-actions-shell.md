# Assessment A: design review of Home, Actions, Shell/Navigation and cross-cutting concerns

**Method.** I reviewed the source code only. Authenticated screens could not be opened in a browser because Docker and the local Supabase stack were blocked. The only rendered evidence is the two login screenshots (`01-login-1440.png`, `01-login-390.png`). Tap counts, fold positions and contrast ratios below are worked out from code and tokens, not measured on screen. I computed contrast from the OKLCH tokens in `src/styles.css` (sRGB, WCAG formula). Nothing was rendered.

**Binding references used:** FR-067 to FR-079, SC-010, SC-012, D06.6, D06.7, D08, the "Approved Home, Actions and mobile navigation" section, and PRODUCT.md principles 1 to 5.

---

## a) Current flows

### Flow A: start of day on a phone (see what needs attention → act on the top item → record the contact)

**Route 1: through Home**

1. The app opens on `/`, which redirects to `/dashboard` (`src/routes/index.tsx`).
   - Below 640 px, Home shows **6 KPI tiles in one column** (`DashboardPage.tsx:85`, `grid gap-4 sm:grid-cols-2`). Then 3 quick-action buttons (`QuickActions.tsx:8-21`), then "À traiter aujourd'hui" (`ActionCockpit.tsx`).
   - Each tile is a Card with header and content, roughly 110 px high, so the 6 tiles take about 700 px. **The action list starts below the first screen at 390 px.** The approved model wants it at the top.
2. Scroll to the cockpit. Groups appear in a **fixed order by document type**: overdue invoices, accepted quotes, pending quotes, invoices without a delivery note, partially delivered, draft delivery notes (`ActionCockpit.tsx:44-169`). They are not ranked by urgency, amount or blockage (fails FR-067). There is no Urgent / Upcoming / Routine grouping.
3. Tap an overdue invoice. This opens `/invoices/$id`, screen 2.
4. Find and tap "Relancer". This opens `WhatsAppRelanceComposer` in a centred Dialog (`InvoiceDetailPage.tsx:171, 368-390`).
5. The dialog shows **7 controls**: tone, language, generate, textarea, status, promise date, next reminder date, plus an internal note and 2 footer buttons (`WhatsAppRelanceComposer.tsx:168-285`). Tap "Générer le message IA" and wait.
6. Tap "Envoyer via WhatsApp".
   - The app **first writes a follow-up with `sent_at = now` and status `waiting`** (`WhatsAppRelanceComposer.tsx:118-121`).
   - Only then does it open `wa.me` in a new tab (`:123`).
   - Contact is therefore recorded before anything is sent, which contradicts D06.6 ("Opening WhatsApp … does not prove contact") and FR-075.
7. Come back from WhatsApp. There is no "did the contact happen?" step. To add a promise date the user has to reopen the dialog.

**Total:** about 5 to 6 taps, 2 screens, one long scroll, navigation depth 3 (Home → invoice → dialog). Contact evidence is wrong by construction.

**Route 2: through "Relances IA"**

1. Tap the hamburger at the **top-left**, outside the thumb zone (`_app.tsx:156`).
2. Tap "Relances IA" (`_app.tsx:53`).
3. The page opens on 4 KPIs, then **6 tabs** (`FollowUpsPage.tsx:139-154`). The Today tab is selected.
4. Tap a row. This opens a second, duplicated composer (`FollowUpDialog`, `FollowUpsPage.tsx:278-534`). Unlike the shared composer, it has **no missing-phone guard**, so it can open `https://wa.me/?text=…` with no number (`:367-368`). Its errors are in English ("Customer ID is missing", "Failed to save follow-up", `:332, :355`).
5. Generate, then tap "Envoyer via WhatsApp". The same early logging happens.

**Total:** 5 taps, 1 screen plus a dialog. On a phone the 6 tabs wrap onto several lines (`flex flex-wrap h-auto`, `:147`).

### Flow B: find one customer's open balance

1. Hamburger (1), then "Clients" (2).
2. Type in the search box (`CustomersPage.tsx:100-105`). **The list rows show no balance**, only name, status, risk and phone (`:148-162`).
3. Tap the row (3). This opens `CustomerDetailPage`.
4. Read the 4th of 5 tiles, "Solde restant" (`CustomerDetailPage.tsx:189-201`).
   - It is a plain sum of `invoice.balance` (`:70`). Collected, pending and uncovered amounts are not separated (fails PRODUCT principle 2).
   - The figure is coloured `text-warning`, which is about 2.0:1 contrast.

**Total:** 3 taps plus typing, 2 screens. The amount still mixes pending cheques with money nobody has paid. Home offers no route to it, and the "Factures ouvertes" tile opens an unfiltered `/invoices` (`DashboardPage.tsx:55`).

---

## b) Friction

### Duplicated and contradictory information

| Concept | Home | Relances | Invoices list | Customer detail |
|---|---|---|---|---|
| "Pending quote" | `sent` + `follow_up` (`dashboard.api.ts:116`) | **`sent` only** (`follow-ups.api.ts:25`) | — | `sent` + `follow_up` (`CustomerDetailPage.tsx:76`) |
| Quote age | — | from `created_at`, labelled "Envoyé il y a N j" (`FollowUpsPage.tsx:97, 259`). Wrong: that is creation date, not send date | — | — |
| Overdue | `status≠paid && due_date<today` (`dashboard.api.ts:62`) | every unpaid invoice is listed, including not-yet-due ones as "Rappel d'échéance" (`:69-93`) | "En retard" (`InvoicesPage.tsx:157`) | "En retard" (`:72`) |
| Count of things to do | **Two different numbers on the same screen.** The tile counts 3 groups (`DashboardPage.tsx:30-33`). The cockpit badge counts 6 (`ActionCockpit.tsx:15-21`) | "À faire aujourd'hui" uses yet another rule (`:123-128`) | — | "Action recommandée" banner, its own rule (`:82-86`) |
| Cash | "Encaissé ce mois": every non-voided payment (`dashboard.api.ts:38-43, 66`) | — | "Encaisse ce mois" (`InvoicesPage.tsx:158`, different hook) | "Total encaissé" = `invoice.paid` |
| Money at risk | — | **"Montant à risque" adds invoice balances and quote totals together** (`FollowUpsPage.tsx:135`) | "A encaisser" | "Solde restant" |

That makes **6 separate KPI card implementations**: `KpiTile`, FollowUps `Kpi`, Invoices `Kpi`, Products `SummaryCard`, the inline cards in CustomerDetail, and WorkPage `Metric`. They give **4 different answers** to the question "what is owed".

### Overlapping action lists

- **The same accepted quote can show up in 3 places**, each with its own rule:
  - Home "Devis acceptes - a suivre": any `accepted` quote, with no check on whether it is invoiced or delivered (`dashboard.api.ts:103-110`), so it stays there permanently.
  - The Travaux page.
  - The "Travaux" sidebar badge count (`_app.tsx:120-131`).
- **The same overdue invoice can show up in 4 places**: the Home cockpit, Relances Today, the Relances "Factures" tab, and the "En retard" filter on Invoices.
- None of this is deduplicated by obligation (fails FR-068).

### KPIs compared with the approved four (FR-069 to FR-072)

| Approved KPI | Current equivalent | Verdict |
|---|---|---|
| Net cash (period) | "Encaissé ce mois" | Wrong. The month is fixed with no selector. Pending cheques and traites count as cash because the UI has **no pending-instrument concept anywhere** ("chèque" and "traite" have 0 matches in `src/`). Refunds are not subtracted. |
| Outstanding invoiced | "Factures ouvertes": count, with the balance as a hint | Partial. A count is the headline instead of the amount. No collected / pending / uncovered split. |
| Accepted not invoiced | "Devis acceptés: Au total" | Wrong. It is an all-time **count** of accepted quotes, including invoiced ones (`dashboard.api.ts:57`). |
| Pending collection | Missing | Absent. |
| *(not approved)* | "Devis ce mois", "Montant en retard", "À traiter" | Extra noise. "À traiter" links to `/invoices` (`DashboardPage.tsx:77`). |

None of the KPIs opens filtered records. `KpiTile.to` only accepts the unfiltered `"/quotes" | "/invoices"` (`KpiTile.tsx:10`), which fails FR-071.

### Rules broken in the Actions model

- **A financial obligation can be dismissed** (FR-074). Setting status "Clôturé" removes an overdue invoice from Today (`FollowUpsPage.tsx:126`). The status list allows it for invoices (`:455-465`).
- **"Factures partiellement livrées" contradicts launch scope.** Partial fulfilment is excluded at launch (PRODUCT.md, Capabilities), yet this group exists (`ActionCockpit.tsx:142-147`, `dashboard.api.ts:162`).
- **Every group is capped at 5 rows** (`dashboard.api.ts:102, 110, 118, 133`) with no "voir tout" link. The delivery query reads only 25 invoices (`:126`), so items silently go missing.
- **Missing action types:** pending instruments, refunds and overpayments, unresolved amendments, and fiscal-readiness blockers (FR-073).

### Navigation entries that the approved IA does not include

The current sidebar has **9 entries** (`_app.tsx:45-55`). The approved desktop navigation has 6 (FR-077). Mobile has **no bottom navigation at all**, only a hamburger drawer (fails FR-078).

- "Tableau de bord" should be "Accueil" (Home).
- "Relances IA" should be "Actions". The current name presents a broad work queue as an AI feature.
- **Travaux** is effectively a separate Job module, which contradicts "no separate Project, Job, Order or Production modules" (PRODUCT.md Positioning, FR-079).
- **Bons de livraison** makes fulfilment a top-level module (fails FR-079).
- **Produits** at top level does not appear in the approved IA.

### Mobile shell problems

- The menu trigger is top-left.
- The hamburger and close buttons have **no aria-label** (`_app.tsx:98, 156`).
- When closed, the drawer stays in the DOM, can still receive keyboard focus, and does not close on Esc. It is a hand-rolled panel instead of `ui/sheet` or `ui/drawer`, and neither of those is used anywhere (0 usages).
- **Every page title is an h1 twice.** The shell header renders an h1 (`_app.tsx:159`), and Travaux (`WorkPage.tsx:112`), Produits (`ProductsPage.tsx:97`), Bons de livraison (`DeliveryNotesPage.tsx:27`), Quotes and CustomerDetail render their own.
- **WorkPage pads twice**: `p-3 sm:p-6 lg:p-8` sits inside main's `p-4 lg:p-8`, and it adds its own page-level `bg-muted/30` (`WorkPage.tsx:109`).

### Empty and loading states

- **A new workshop is told it is up to date.** With zero customers, Home shows 6 zero tiles and "Aucune action urgente. Tout est à jour. 👌" (`ActionCockpit.tsx:37-40`). This fails SC-012 and FR-076.
  - Onboarding only collects name, phone and address, then drops the user on Home (`_app.tsx:171-238`).
  - There are no guided steps (company basics, first customer, first quote, fiscal readiness), as the functional review requires.
- **Home shows confident zeros while loading or after an error.** It has no loading state, so `0,000 TND` appears (`stats?.x ?? 0`, `DashboardPage.tsx:38-71`). On error the only feedback is a toast containing the raw backend message (`:21`).
- **Relances reassures the user while loading or failing.** It has no loading or error handling. "Rien à relancer ici. Tout est sous contrôle ✨" shows during loading and after a failed query (`FollowUpsPage.tsx:217-223`). For money this is P1.

---

## c) Optimised flow (D06.6-compliant)

### A′: start of day

1. Open the app on **Accueil**.
   - The first viewport shows a compact 2×2 strip of the 4 approved KPIs (FR-069). Net cash carries a period chip ("Ce mois ▾"). The three balances are labelled "au [date]" (FR-070).
   - Directly below come the **Urgent** action cards (FR-067), ranked: blockers, then amount, then due date. Each one-column card shows customer, document, amount and state, and the single next valid action (D06.6 mobile rules).
2. **Tap 1: "Relancer"** on the top card. A **bottom sheet** opens (vaul `ui/drawer.tsx` already exists) with the AI draft already generated in the remembered language and a tone suggested from days overdue (FR-075 keeps AI drafting).
3. **Tap 2: "Ouvrir WhatsApp".** Nothing is recorded yet.
4. **Tap 3**, on return: the sheet asks "Contact effectué ?" with Oui / Pas de réponse, method (preselected WhatsApp), date (today), optional promise date, and "Enregistrer". This is the explicit contact event D06.6 requires.
5. The card moves to "Contacté, prochaine relance le …" and **stays visible** while the invoice is unpaid (FR-074). It cannot be closed.

**Delta:** from about 5 to 6 taps, 2 screens and a scroll to **3 taps, 0 screen changes, no scroll**. Contact evidence becomes correct. One rule set replaces the two duplicated composers.

### B′: customer open balance

1. **Tap 1: "Clients"** in the bottom navigation (FR-078).
2. Each row shows its balance with a 3-part chip: *encaissé · en attente · non couvert*. Search stays pinned and the filter context is kept (D06.6).
3. **Tap 2**: the row opens the customer, whose top card has the same three-part breakdown and links to the exact invoices (FR-071 pattern).

Alternative from Home: "Encours facturé" opens open invoices **grouped by customer**.

**Delta:** from 3 taps plus typing to 1 to 2 taps, with a breakdown that reconciles.

### Rules for the Actions view

- **Source:** one derived action per obligation (FR-068). Home, Relances, invoice, quote and customer screens reference that one action and never compute their own.
- **Layout:** Urgent, Upcoming and Routine are sections, not 6 tabs. Filters (type, customer, amount) go in a bottom sheet.
- **Quote follow-ups age from the send event.** Pending is defined as `sent ∪ follow_up` everywhere.

---

## d) Navigation inventory and proposed IA

### Inventory

| # | Current entry (`_app.tsx`) | Route | In approved IA? | Destination |
|---|---|---|---|---|
| 1 | Tableau de bord | `/dashboard` | Yes, as **Accueil** | Rename. Make it action-first. |
| 2 | Clients | `/customers` | Yes | Keep. Add balance per row. |
| 3 | Produits | `/products` | **No** | Paramètres › Catalogue. Also reachable inside the quote line picker (`ProductSelectorDialog`). |
| 4 | Devis | `/quotes` | Yes | Keep. Add saved filters "Envoyés", "Acceptés · en cours", "À facturer". |
| 5 | Travaux (+badge) | `/work` | **No**: a de-facto Job module | Remove from navigation. Accepted work awaiting fulfilment or invoicing becomes **Actions** (FR-073) and a **Devis filter**. The card's "Ouvrir le suivi" already deep-links to the quote's work tab (`WorkPage.tsx:198-203`). Keep the route only as a redirect to that filter. |
| 6 | Factures | `/invoices` | Yes | Keep. |
| 7 | Bons de livraison | `/delivery-notes` | **No** (FR-079) | Contextual inside the accepted-quote workspace and the invoice. Keep `/delivery-notes/$id` as a deep link only. A lookup list, if needed, goes under Plus › Documents. |
| 8 | Relances IA | `/follow-ups` | Yes, as **Actions** | Rename to `/actions`. AI drafting becomes a capability inside it, not its name. |
| 9 | Paramètres | `/settings` | Yes | Becomes a hub: Entreprise, Fiscalité (Owner/Admin), Catalogue, Membres & rôles (Owner only, D06.7), Compte. |
| — | Déconnexion, user email | sidebar footer | — | Paramètres › Compte. On desktop, also the sidebar footer. |

### Proposed IA

**Desktop sidebar (6 items, FR-077):**

```
Accueil · Clients · Devis · Factures · Actions (count) · Paramètres
                                                       ├ Entreprise
                                                       ├ Fiscalité            (Owner, Admin)
                                                       ├ Catalogue produits
                                                       ├ Membres et rôles     (Owner)
                                                       └ Compte / Déconnexion
```

**Mobile bottom bar (5 items, FR-078), at least 56 px high, labelled icons:**

```
[Accueil] [Clients] [Devis] [Factures] [Plus]
                                         └ sheet: Actions (count) · Catalogue · Paramètres · Déconnexion
```

On mobile, Actions is reached from the Home "Tout voir (N)" link and from the Plus sheet (FR-078). Advances, payments, amendments, delivery, corrections and refunds appear only as next-action buttons inside the quote or invoice (FR-079).

Two things are missing from Settings today. It has **no Members screen** (D06.6 and D06.7 require it). It also has **no role gating**: anyone can edit the VAT rate, currency and tax ID (`SettingsPage.tsx:82-110`), while D06.7 bars Sales from fiscal settings. `use-auth` exposes no role, and the nav is not role-aware.

---

## e) Cross-cutting visual-system findings (input for the new D08 visual world)

### What exists

- **Tokens:** shadcn OKLCH set in `styles.css:47-90`. There is a single light theme. A `dark` variant is declared (`:5`) but no dark values exist.
- **Colours:**
  - primary is navy `0.27 0.08 256`
  - accent is orange `0.72 0.18 47`
  - the focus ring is that same orange
  - the sidebar is dark navy
  - These are exactly the anti-reference D08 rejects. The login screenshots confirm it: navy split panel, orange "P" mark, "PVALUX Business OS".
- **Fonts:** Inter for body, Plus Jakarta Sans for display, loaded from the Google CDN (`__root.tsx:79-83`) at weights Inter 400–700 and Jakarta 600–800. There are **36 `font-black` (900) uses in 9 files**, and those render at the nearest loaded weight, so the intended hierarchy collapses.
- **Radius:** `--radius: 0.75rem`.
- **Components:** 46 shadcn primitives. The shared layer is thin: `EmptyState` (unstyled text), `PageHeader` (**used on only 2 pages**), `DataTable` (just a `divide-y` div), and `ConfirmDialog` (used in 2 files).
- **Formatting:**
  - `formatTND` uses `fr-TN` with 3 decimals and is used consistently (102 calls in 23 files).
  - Dates are split between `formatDate` (10 calls, "30 nov. 2026") and raw `toLocaleDateString` (9 calls in 5 files, "30/11/2026"), for example `ActionCockpit.tsx:60` and `WorkPage.tsx:42`.

### Inconsistencies (app code, excluding `components/ui`)

- **Two visual dialects.**
  - Older screens (Dashboard, Settings, Customers, Follow-ups) use stock shadcn: `font-semibold`, Card, token radius.
  - Newer screens (Work, Products, Quotes) use **38 arbitrary radii** (`rounded-[8/10/11/12/15px]`, 7 files, led by QuotesPage with 12 and WorkPage with 11), plus `font-black` / `font-extrabold` (54 uses) and uppercase micro-labels.
- **Hard-coded colours:** 20 `slate|gray|zinc-*` and 9 `bg-white|text-white|bg-black` across 6 files. Examples: `WorkPage.tsx:32` `bg-slate-100 text-slate-700`; `QuoteLifecycleStepper.tsx` with 6.
- **Status colours:** at least 8 local status/priority/risk colour maps.
  - `FollowUpsPage` STATUS_META and PRIORITY_META, duplicated in `WhatsAppRelanceComposer`.
  - `DeliveryNotesPage` STATUS, `WorkPage` STATUS_CLASS, `CustomersPage` RISK_COLOR, `CustomerDetailPage` RISK_CLS.
  - The same orange accent means "partial" in follow-ups, "quote" in the Relances icon, the CTA on Products, and the active-tab underline.
- **Tiny text:** 22 uses of `text-[10px]`/`text-[11px]` in 12 files. That is too small for "readable outdoors".
- **Spacing redundancy:** the Button base already has `gap-2` (`button.tsx:7`), yet **72 `mr-*` classes** add icon spacing on top. That gives an inconsistent 8 + 8 px gap compared with Products, which omits it.
- **Page width and headers:** each page picks its own width (`max-w-7xl`, `6xl`, `5xl`, `3xl`, `[1540px]`). There is no standard page header, and titles are duplicated (see b).
- **Copy:** unaccented French strings ("Devis acceptes - a suivre", "A demarrer", "Pose prevue", "Non creee", "Francais", "Cloture"). Emoji in UI: 👌 `ActionCockpit.tsx:39`, ✨ `FollowUpsPage.tsx:221`, 📝 `:516`.
- **Branding:** "PVALUX" still appears **22 times in 18 files**, including the shell logo (`_app.tsx:90-96`), the header fallback (`:160`), all route titles, and the onboarding placeholder "Ex: Aluminium PVALUX" (`:221`). This fails D08.

### RTL readiness (D08: no hard-coded left/right)

`<html lang="fr">` has no `dir` attribute (`__root.tsx:95`). Physical-direction class counts:

| Class | App code | `components/ui` |
|---|---|---|
| `text-right` | **64** (InvoiceDocument 13, CreateDeliveryNoteDialog 10, QuoteDocument 9) | 0 |
| `mr-*` | **72** (QuoteDetailPage 16, QuoteStatusActions 8) | 1 |
| `text-left` | 20 | 7 |
| `ml-*` | 8 | 11 |
| `pl-*` / `pr-*` | 5 / 0 | 20 / 12 |
| `left-*` / `right-*` | 7 / 1 | 23 / 12 |
| `translate-x` | 3 | 14 |
| `border-l/r`, `rounded-l/r` | 0 | 15 |
| **Logical (`ms/me/ps/pe/start/end/text-start`)** | **0** | **0** |

That is about 180 physical classes in app code and about 135 in primitives, with **zero logical classes**.

- The shell drawer is physical: `left-0` and `-translate-x-full` (`_app.tsx:84-85`).
- Search icons use `left-3` / `left-4` (`WorkPage.tsx:127`, `ProductsPage.tsx:133`).
- Directional icons (`ArrowRight` in the cockpit and on row affordances, `ArrowLeft` for back) have no mirroring.
- The dialog's `left-[50%] translate-x-[-50%]` is direction-agnostic and correct as is.

### Accessibility risks (computed contrast, foreground on white)

| Token as text | Ratio | Used for |
|---|---|---|
| `text-warning` | **2.05:1** | "Devis en attente" heading, customer "Solde restant", priority Moyenne |
| `text-success` | **2.50:1** | "Devis acceptés" heading, "Total encaissé", WhatsApp link, "Envoyé" |
| `text-accent` | **2.64:1** | Relances quote icon, "Partiel" badge |
| `text-destructive` | 4.07:1 | Overdue amounts, small text (just below the 4.5:1 AA threshold) |
| white on `accent` | **2.64:1** | "Nouveau produit" CTA, sidebar logo |
| white on `destructive` | 4.07:1 | Cockpit count badge, Archive button |
| `muted-foreground` | 5.99:1 | OK |

- Text on `/10` and `/15` tinted badges is lower still.
- The **focus ring is a 1 px orange line at about 2.6:1** (`button.tsx:7` `ring-1`, `--ring` = accent). That fails the 3:1 non-text contrast requirement (SC 1.4.11) and is barely visible outdoors.
- **Tap targets:**
  - Button `default` is h-9 (36 px), `sm` is h-8 (32 px, used 53 times in 15 files), `icon` is 36 px.
  - Customer row actions are 32 px icon links, 4 per row (`CustomersPage.tsx:166-197`).
  - The approved minimum is 44 px.
- **Labelling:** only **5 `aria-label`s** in the whole app.
  - The customer row phone, WhatsApp, edit and delete icon buttons have none.
  - The shell menu and close buttons have none.
  - The dialog close button's sr-only text is English "Close" (`dialog.tsx:49`).
- **Rows built from non-buttons:** customer rows use a `div role="button"` with no `tabIndex` and no key handler, so keyboard users cannot reach them (`CustomersPage.tsx:139-143`). WorkPage does handle this correctly (`:194-214`).
- **Colour as the only signal:** risk, priority and the "urgent" tile are carried by colour. Status badges do have text, which is good.

---

## f) Issues, scores and verdict

### Severity-tagged issues

| Sev | Issue | Location | Fix |
|---|---|---|---|
| **P0** | Contact is logged as sent before WhatsApp opens; nothing confirms it happened | `WhatsAppRelanceComposer.tsx:118-123`, `FollowUpsPage.tsx:362-368` | Open WhatsApp, then explicitly record contact with method, date, outcome and promise (FR-075, D06.6). |
| **P0** | Overdue invoices can be "Clôturé" and disappear from Today | `FollowUpsPage.tsx:126, 455-465` | Remove "closed" for financial targets. Resolution comes only from the source transaction (FR-074). |
| **P0** | Home KPIs are not the approved four. Cash includes pending instruments. "Accepted" is an all-time count. No drill-down | `DashboardPage.tsx:35-80`, `dashboard.api.ts:57,66`, `KpiTile.tsx:10` | Replace with Net cash (period), Encours facturé, Accepté non facturé and À encaisser (chèques/traites), each a link to filtered records (FR-069 to FR-072). |
| **P0** | Mobile has no bottom navigation. Desktop has 9 entries including 3 unapproved modules | `_app.tsx:45-55, 155-158` | Use the IA in section d (FR-077 to FR-079). |
| **P1** | Actions are ordered by type, not ranked; 3 rule sets; no deduplication; 5-row cap with no "voir tout" | `ActionCockpit.tsx`, `dashboard.api.ts`, `FollowUpsPage.tsx:61-128` | Build one derived action service with Urgent / Upcoming / Routine (FR-067, FR-068, FR-073). |
| **P1** | New workshop sees "Tout est à jour 👌" | `ActionCockpit.tsx:37-40`, `_app.tsx:171` | Guided checklist: company, first customer, first quote, fiscal readiness (SC-012, FR-076). |
| **P1** | False zeros and false "sous contrôle" while loading or on error | `DashboardPage.tsx`, `FollowUpsPage.tsx:217` | Skeletons, plus an inline error with "Réessayer". |
| **P1** | "Montant à risque" adds quote totals to receivables | `FollowUpsPage.tsx:135` | Remove, or show uncovered overdue only (FR-070 spirit). |
| **P1** | Composer is duplicated with diverging guards and languages | `FollowUpsPage.tsx:278-534` and `WhatsAppRelanceComposer.tsx` | Delete the copy. Use one composer in a bottom sheet. |
| **P1** | Contrast failures for success, warning and accent text; weak focus ring | `styles.css:68-75, 80` | Handle in the new token system: AA text variants and a 2 px, ≥3:1 focus ring. |
| **P1** | Tap targets of 32–36 px; icon buttons without labels | `button.tsx:21-24`, `CustomersPage.tsx:166-197`, `_app.tsx:98,156` | 44 px minimum for coarse pointers; add aria-labels. |
| **P1** | Settings: fiscal fields editable by every role; currency is free text; no Members screen | `SettingsPage.tsx:82-110` | Role-gated Fiscalité section; Members & rôles (Owner only) (D06.7). |
| **P1** | Partial-delivery action group exists although partial fulfilment is out of scope | `ActionCockpit.tsx:142-147` | Remove. |
| **P2** | Customer list has no balance; balance not split | `CustomersPage.tsx:148-162`, `CustomerDetailPage.tsx:70` | Collected / pending / uncovered chip. |
| **P2** | Doubled h1s, doubled padding, no shared page header | `_app.tsx:159` and 5 pages | One PageHeader owned by the shell. |
| **P2** | Hand-rolled drawer: focusable when closed, no Esc | `_app.tsx:82-152` | Use Sheet/Drawer primitives. |
| **P2** | 0 logical CSS classes; no `dir` attribute | repo-wide | Lint rule and migration to `ms-/me-/ps-/pe-/text-start/end/start-*`; mirror directional icons. |
| **P2** | Two typographic and radius dialects; 8 local status colour maps | Work, Products, Quotes vs the rest | One status token map (state → text + tone), and a radius scale. |
| **P2** | Raw, English or technical errors surfaced to users | `ai.functions.ts:48,55,100`, `DashboardPage.tsx:21` | French, actionable messages. |
| **P3** | PVALUX ×22, emoji, unaccented strings | see section e | Copy pass. |

### Nielsen heuristics (scope: Home, Actions, Shell)

| # | Heuristic | Score | Basis |
|---|---|---|---|
| 1 | Visibility of system status | 2 | Nav shows the active state; loading is missing, zeros are false, "sent" status is false |
| 2 | Match with the real world | 2 | French domain wording, but "Relances IA", "Escaladé", mixed "à risque", unaccented text |
| 3 | User control and freedom | 2 | Dialogs can be cancelled; drawer has no Esc; no undo |
| 4 | Consistency and standards | 1 | 4 answers to "what's owed", 2 composers, 2 visual dialects |
| 5 | Error prevention | 1 | Obligations can be closed, empty-phone WhatsApp, free-text fiscal fields |
| 6 | Recognition rather than recall | 2 | Nav has labels; row icons have none; balance hidden |
| 7 | Flexibility and efficiency | 1 | No deep-linked KPIs, no persisted filters, no bulk actions |
| 8 | Aesthetic and minimalist design | 2 | 6 tiles + 3 buttons + 6 groups; 6 tabs |
| 9 | Error recovery | 1 | Raw backend and English messages, toast only, silent failure |
| 10 | Help and documentation | 1 | Placeholders only |
| | **Total** | **15/40** | Poor |

### Cognitive load (Home and Actions)

**6 of 8 checks fail, which is high load:**

- **Single focus:** KPIs, quick actions and the cockpit compete for attention.
- **Chunking:** 6 KPIs and 6 groups. On Relances, 4 KPIs plus 6 tabs.
- **Hierarchy:** the action list comes last.
- **Minimal choices:** the composer shows 7 controls and 2 commits.
- **Working memory:** the customer balance has to be assembled across invoices, and "à traiter" shows two different numbers.
- **Progressive disclosure:** status, promise date, next date and note are all shown before the message is even written.

### Design-specificity verdict

**Fails.** This is an interchangeable shadcn admin dashboard: icon-in-a-tinted-square KPI cards in 6 variants, a dark sidebar, and an orange accent used for everything. Nothing expresses the product's own ideas: "the quote is the job's workspace", money that "tells the truth" by separating collected, pending and uncovered, or a phone-first morning triage. D08 calls for a new visual world. The only patterns worth keeping are Products' table-to-labelled-cells collapse (`ProductsPage.tsx:270, 317-326`) and WorkPage's keyboard-operable cards.

### Persona red flags

- **Owner starting the day on a phone in the workshop** (project persona):
  - Opens the app and sees 700 px of tiles before anything to act on.
  - The menu is top-left, buttons are 32–36 px, and text is 10–11 px.
  - Warning-coloured amounts at 2:1 are unreadable in daylight.
  - Every WhatsApp reminder is logged as "sent" even when the customer never got it.
  - A brand-new account is told everything is up to date.
- **Casey (distracted mobile user):**
  - Gets interrupted mid-composer, and the dialog state is lost.
  - Tabs and filters are not kept on return.
  - No bottom navigation.
- **Sam (accessibility-dependent user):**
  - Customer rows cannot be reached by keyboard.
  - 4 unlabelled icon buttons per row.
  - Off-screen drawer receives focus.
  - Focus ring around 2.6:1.
  - Two h1s per page.
  - "Close" announced in English.
- **Alex (power user):**
  - KPIs open unfiltered lists.
  - No batch "relancer les 5 en retard".
  - Six tabs where one ranked list would do.
- **Riley (stress tester):**
  - Empty phone number opens `wa.me/` with no number.
  - "Envoyé il y a N j" counts from creation date.
  - The tile and cockpit counts disagree.
  - Items beyond 5 disappear silently.

### Provocative questions

1. If one unpaid invoice shows up in 4 places with 3 different rules, which number does the owner believe when the customer calls?
2. Is "Travaux" still a Job module under another name, and is it the real reason the quote does not yet feel like the workspace?
3. Should Home open on the single top Urgent card (one decision) rather than a KPI grid, with KPIs as a secondary strip?
4. Should AI drafting run automatically when the reminder sheet opens, so "Générer" is never a step, while sending stays manual?
5. With 0 logical CSS classes today, should RTL be a lint-enforced rule of the new design system from its first token, rather than a later migration?

**Next step:** all P0/P1 items above feed the Actions/Home/IA rework and the new D08 token set (contrast-safe status tones, 44 px coarse-pointer sizing, logical properties, one status map, one page header). I made no file changes, as this was a research-only review.
