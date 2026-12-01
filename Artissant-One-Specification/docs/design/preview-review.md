# Design preview review: Artissant-One "Workshop Shop Drawing"

**Date**: 2026-11-30. **Status**: Static prototype, reviewed and refined. Not an implementation.
**Previews**: `docs/design/previews/index.html`. It opens six screens; the renders are in `shots/final/`.
**Governs**: [design-system.md](../../specs/001-commercial-readiness/design-system.md) (D09) and [ux-workflow-audit.md](../../specs/001-commercial-readiness/ux-audit/ux-workflow-audit.md) (UXR-001 to UXR-017, D10).

## 1. What this validates, and what it does not

| Validated by the static prototype | NOT validated (application functionality) |
|---|---|
| Visual world, tokens, type, density and the cote signature, rendered at 1440, 390 and 360 px with self-hosted fonts | Any data flow: Supabase, RLS, RPCs, payment states, revisions, invoice issuance |
| Information architecture: rail with 6 items, bottom bar with 5, the Plus sheet, one primary action per screen | Real `nextAction()` logic; the primary action here is hand-placed per screen |
| Layout behaviour: 0 horizontal overflow at 1440, 390 and 360 on all six screens; money first on mobile workspaces | Sheets, dialogs and the unsaved-change guard as interactions (only the Plus sheet is drawn, as a static state) |
| Accessibility of the markup: axe WCAG 2.2 AA shows 0 violations on 12 runs (6 screens × 2 widths); real `<button>`, `<input inputmode>`, labelled controls; mobile targets ≥ 44 px (row titles open the whole row) | Keyboard flow through real sheets, focus trapping, screen-reader announcements of live values, French-locale number input parsing |
| Financial consistency of the **synthetic** figures across screens (see §4) | That the application computes those figures; the calculation contract is tested in Phase 1 |
| Tap counts implied by the layouts (for example, J8 reminder takes 3 taps in this layout) | Measured journey budgets: the Playwright tap counter against the test project (T127/T140+) after implementation |
| — | The authenticated **"before"** baseline of the current app (T002a). Paused while the other session finishes the test environment; 9 desktop screenshots exist, mobile is pending |

## 2. Method

**Round 1**: built six screens from design-system.md as one product, using one fictional workshop (Menuiserie Atlas, Sfax), one stylesheet (`previews.css`), Lucide icons taken from the repo's own `lucide-react`, and Barlow and Barlow Semi Condensed self-hosted through `impeccable font-fetch`.

**Render and fix**: each round was rendered with Taste's `shoot.mjs`, then with a Playwright shooter that keeps the fixed bars in place and reports overflow and small targets. Mechanical defects were fixed before critique:
- broken icon parsing;
- a rail leaking into the mobile background;
- the money keys missing;
- the editor collapsing on mobile.

**Impeccable critique**: dual-agent and isolated.
- Assessment A was the design review against the rubric, with Taste's app lens. It scored **26/40**. Its pixel reading was limited, so it decoded the PNGs itself.
- Assessment B was the detector and axe: 17 detector findings and axe violations on 4 of 6 pages.

**Consolidation and refinement**: rounds r3 and final.

**Final challenge**: an independent design-director pass on the final renders (§6).

## 3. Consolidated findings and their resolution

| # | Finding (source) | Severity | Resolution |
|---|---|---|---|
| 1 | Pending-cheque buttons overlapped the money card at 1440 (A, measured) | P1 | A payment-row variant (`.rows.pay`): the state chip goes under the title, and fixed amount and action columns |
| 2 | The money answer came last on mobile on 3 workspaces (A) | P1 | `.cols.money-first`: the money card is the first sheet on mobile for the customer, accepted quote and invoice |
| 3 | The synthetic fiscal story contradicted itself (Home said issuance was blocked while issued invoices existed) (A) | P1 | Home notice removed. The blocked pattern now appears only where it is true (accepted quote: final invoice blocked by an unanswered amendment) |
| 4 | Same state drawn two ways; mixed money and date formats; bare-number legends (A) | P2 | One label per state across screens ("Facture bloquée", "Annulé (correction)"). Three decimals everywhere. One date format. Customer "En offre" now shows A2's 1 340,000 |
| 5 | The cote was used under text that measures nothing (A) | P2 | The cote is kept only for its four sanctioned uses (dimensions, KPI scope, settlement total, amendment delta). The other uses became plain labels |
| 6 | Home action list hard to scan: mixed amount meanings, hidden items, vague buttons, pink slab (A) | P2 | One amount meaning per row with the reason in small text. "Voir les N autres" rows. Verb + object buttons ("Traiter le rejet", "Marquer encaissé", "Préparer la facture"). Urgent tint removed (chip + icon tile + label carry it) |
| 7 | Controls were `span`s with ARIA (B: aria-prohibited-attr, aria-allowed-attr) | P1 (a11y) | Real `<button>` and `<input>` elements. Segmented control uses `button[aria-pressed]`. Plus is a disclosure button |
| 8 | Invalid `<dl>` (div children) (B) | P2 | Separators moved onto `dt`/`dd` |
| 9 | Hover contrast 4.4:1, legend leading 1.23 (B) | P3 | Hover text uses teal-ink; legend leading 1.5 |
| 10 | Mobile targets 32–40 px (shooter) | P2 | 44 px on mobile; row titles open the whole row |
| 11 | Mobile editor had no title; validity shown twice; inconsistent formulas; "saved" status contradicted the Save button (A) | P2 | Mobile title and status. One validity date. Every formula ends in "TND HT". Status reads "modifications non enregistrées" |
| 12 | "Autres actions" out of thumb reach (A) | P2 | Moved into the mobile action bar |

**Detector findings deliberately kept**:
- `codex-grid-background` and `repeating-stripes-gradient`, each from a single source in `previews.css`. They are the approved D09 world: the construction grid on the ground only, and the pending-amount hatch that carries meaning as well as colour.
- One `cramped-padding` on the segmented control, whose segments fill their border by design.

## 4. Financial consistency of the synthetic data (checked)

**DEV-26-0418 (Ferchichi)**:
- Collected 4 000,000 + pending 2 400,000 + uncovered 3 040,000 = contract 9 440,000. It is identical on Home, the customer and the accepted quote.
- Amendment: 9 440,000 + 1 340,000 = 10 780,000 (1 140,000 added + 200,000 modified). The bar widths match (87.6 %, 37.1 %, 22.3 %).
- The 40 % advance request of 3 776,000 is covered by the 4 000,000 collected.

**Customer Ferchichi**: accepted 9 440,000 + 3 210,000 = 12 650,000; collected 4 000,000 + 3 210,000 = 7 210,000.

**F-26-0107 (Karray)**: 6 391,200 HT + 19 % VAT 1 214,328 = 7 605,528 TTC; less the 3 000,000 advance = 4 605,528. It is identical on Home and on the invoice.

**Draft DEV-26-0455**: 1 612,800 + 1 302,000 + 2 450,000 = 5 364,800 HT; VAT 1 019,312; TTC 6 384,112. It is identical in the editor and the customer's "Brouillons".

**KPI "À encaisser" 6 400,000** = the four instruments in the side table (2 400,000 + 1 200,000 + 2 000,000 + 800,000). The Dar El Bey traite (2 000,000) appears as pending on its job's settlement line.

**Rounding**: VAT is rounded to three decimals under the provisional contract (`provisional-1`), pending G-FIS-03. The figures are illustrative, not fiscal truth.

## 5. Evaluation of the final result

Scores are from 1 to 5. They are my synthesis after the fixes, and §6 records the independent challenge.

| Criterion | Score | Evidence | Remaining weakness |
|---|---|---|---|
| Workflow simplicity | 4 | One primary action per screen. Inline actions on Home rows. Payments recorded without leaving the job. Money card first on phones | `nextAction()` is hand-placed, not proven. There is no batch "cash all cheques due today" |
| Visual hierarchy | 4 | Title, then state chips, then the money sheet (1.5 px ink) above normal sheets (1 px line). Condensed numerals lead | The four KPIs take the phone's first screen ahead of the top urgent action. Kept per FR-069 and spec §1, but debatable |
| Information density | 4 | Desktop Home fits about one screen. 48–56 px rows. No empty panels | The accepted-quote phone page is long (amendment, payments, history). It needs collapsible history in the build |
| Colour harmony and brand | 4 | Graphite, paper, ink. Teal, amber and red used only for money meaning. Commercial states stay neutral. No gradients | The amber hatch at 10 px is fine on screen. Sunlight readability on site is unverified |
| Typography and readability | 4 | Two families, two weights plus 500. Tabular numerals. Mobile body 16 px | Section headings are 15 px against the spec's 17 px, a deliberate compaction. Propose amending design-system §4 |
| Mobile usability | 4 | Bottom bar. Sticky action bar with ≤ 3 actions. 44 px targets. Money first. No overflow at 360 | The editor's expanded line card uses most of a screen. "Rejeté…" relies on a confirmation sheet that is not drawn |
| Financial consistency | 5 | §4: everything reconciles across six screens. Pending is never counted as collected. Uncovered is never hidden | Synthetic only |
| Accessibility | 4 | axe 0 violations at both widths. Real controls. State never carried by colour alone (label, icon or hatch) | Focus order inside sheets, screen-reader output for the settlement line, and reduced motion are not exercised in a static prototype |
| Premium SaaS quality | 4 | Distinctive (drawn openings, cotes, settlement line), precise and quiet. Readably *this* product, not a template | Static fidelity has no micro-interactions (sheet motion, cote draw-in) and no loading, empty or error states yet. A real-device pass is still needed |

## 6. Independent final challenge

The challenger was an isolated design director. Its image reader returned placeholders, so it measured the live DOM with Playwright instead.

**Verdict: "not yet".** Heuristics 27/40 (Good band). Its criterion scores are lower than my §5 synthesis, and they take precedence:

| Criterion | Score |
|---|---|
| Workflow | 4 |
| Hierarchy | 3 |
| Density | 3 |
| Colour and brand | 3 |
| Typography | 3 |
| Mobile | 3 |
| Financial consistency | 4 |
| Accessibility | 3 |
| Premium quality | 3 |

**Professional**: yes. **Undecorated**: mostly. **Distinctive**: partly, because the signature is drawn too small. **Compact on the phone**: no.

Open P1 items (must be fixed before the design is called final):
1. **Mobile density.** Home rows are about 190 px tall, so only one urgent row shows on the first screen at 390×844, and titles are doubled (top bar plus h1). Target: 2-line rows, compact KPI cells, the title in the top bar, and three urgent rows visible.
2. **Money legibility.** Some legends are swatches only. The rejected cheque is missing from its settlement line. The KPIs carry no money-state swatch.
3. **Colour leaks.** Red lock icon for "blocked" (should be neutral dashed). Amber used for counts and for the "À venir" time group (amber means pending money).

Open P2/P3 items:
- The mobile editor opens on paperwork instead of measurements.
- Conditions and Notes look like dead ends.
- Faux bold (`<b>` at 700 with no 700 face shipped).
- The badge is 11 px.
- Mobile button copy is not verb + object.
- Three competing large figure sizes (28, 30 and 32 px).
- Empty or duplicate cotes in two places; the window drawing is not data-driven.
- Money card first only visually (CSS order), not in the DOM reading order.
- KPI figures have zero spare width at 360 px.
- Invoice timeline label "depuis l'émission" contradicts its 6 Oct entry.

The challenger confirmed every cross-screen figure reconciles (§4) and that no new direction is needed.

## 6a. Final refinement round (r4 → `shots/final/`, 2026-11-30)

One critical pass with Impeccable `polish` (craft floor, detector) and the Taste shooter checks (overflow, tap size). No new exploration; the D09 world is unchanged.

| # | Finding | Severity | Resolution |
|---|---|---|---|
| 13 | Mobile Home showed 1.5 urgent actions: duplicated title ("Accueil" bar + "À traiter" h1), 420 px KPI block, three-line action rows | P1 | Top bar is the visible title (h1 kept for screen readers); KPI cells 10/12 px padding with `clamp()` figures; Home rows put the action beside the settlement bar; copy shortened (title = the problem, meta = who/which). Measured: 3 urgent rows end at 695/691 px, above the bottom bar at 390×844 (788) and 360×780 (724). At 375×667 two fit |
| 14 | Mobile top bar 52 px; section and page headers loose | P2 | Top bar 48 px; page header and section row padding reduced; desktop header margins 4 px tighter |
| 15 | Amber used for non-money meaning (Actions counts, "À venir" chip, "Paiement partiel"); red for a blocked item | P1 | Counts are ink pills; group headers are neutral text with an icon; "Paiement partiel" is a neutral chip; blocked uses the dashed `--blocked` tile. Amber now means pending money only, red means a fault only |
| 16 | Unlabelled legend figures on Home and customer rows; rejected cheque amount beside an unexplained uncovered figure; a `.bar .r` red segment class available | P1 | Every legend value carries its state word. The rejected 2 500,000 is shown as the row's own amount and stays inside "non couvert" (5 600,000); the red segment class is removed so no build can draw rejected money as a second segment |
| 17 | `money-first` relied on CSS `order`, so reading order differed from visual order on phones | P2 | Money card is first in the DOM; desktop places it in the side column with grid areas |
| 18 | Quote editor (mobile): client/chantier fields pushed the mm inputs below the drawing, off the first screen | P1 | Client and chantier collapse to one summary button on phones; mm inputs, area, quantity and price precede the (decorative) drawing; quantity and price share a row; the "×" no longer inherits the strike-through `.x` style |
| 19 | Collected-payment "⋯" on its own line on phones | P2 | Action shares the chip line; only the pending row with two actions takes a full line |
| 20 | Counts read as a bare "12"; summary button label did not contain its visible text (axe) | P2 (a11y) | Visible pills are `aria-hidden` with sibling text ", 12 à traiter"; the summary button is named by its visible content plus a hidden "Modifier…" prefix |

**Verification**: axe WCAG 2.2 A/AA, 18 runs (6 screens × 1440, 390, 360): **0 violations**. Horizontal overflow: 0 px on every screen and width. Detector: only the accepted exceptions remain (construction grid, pending hatch, segmented control). Mobile targets under 44 px: only row-title links whose stretched overlay already makes the whole row the target. Financial figures in §4 are unchanged.

**Still not validated by a static prototype**: sheet interactions and focus trapping, French-locale number parsing, sunlight readability, real-device performance.

## 7. Recommended design-system amendments (for owner approval; nothing applied to design-system.md yet)

1. Section heading 15/20 px uppercase on desktop and mobile (from 17/22) for compact density.
2. Mobile KPI figure 26/30 px (from 28/32) so that four KPIs fit in two columns at 360 px.
3. Payment-row variant and `money-first` ordering adopted as named patterns in §8.
4. The cote's four sanctioned uses made normative, with "never under non-measured text" as an explicit rule.
5. Mobile top bar 48 px (it carries the page title on Home), and KPI figures `clamp(20px, 6.2vw, 26px)` so four figures fit at 360 px.
6. Colour rule made explicit in §3: counts, priority groups and summary payment states are neutral; amber only for pending money, red only for faults, the dashed tile only for blocked.
7. Settlement rule made explicit in §7: a rejected instrument never has its own segment; its amount returns to "non couvert".
