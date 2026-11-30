# Design System: Artissant-One, "Workshop Shop Drawing"

**Status**: Approved direction (D09, 2026-11-30). Specification for implementation; nothing is built yet.

**Mode**: Operate. The world lends **type, palette, density and one signature move**. Layout, navigation and controls stay standard web components (shadcn/radix on Tailwind v4, the existing stack).

**Source of truth**: This file governs visual decisions until the implementation phase that builds the world. That phase produces `DESIGN.md` and `.impeccable/design.json` from the built result (Impeccable documenter), and from then on those files govern.

**Implementation reference**: [`DESIGN.md`](../../../DESIGN.md) at the application root documents the system as built in Phase 1B (T141, 2026-11-30). This file stays the planning source.

**Chosen sketch**: `.impeccable/mocks/decision/model-pick.html` (Home at 1440×900, synthetic data).

---

## 1. Direction contract

- **THESIS**: Artissant-One speaks the workshop's own fabrication-drawing language. Everything is measured, and money is measured as precisely as an opening. It refuses the category default of a white SaaS dashboard with a blue accent and identical KPI cards.
- **OWN-WORLD**:
  - Surfaces: drafting-paper white sheets on a cool grey ground with a faint construction grid. A graphite rail.
  - Lines: ink-blue-black type and crisp 1–1.5 px graphite outlines.
  - Type: condensed grotesk numerals.
  - Colour: one teal for "collected, done, go"; amber for pending; red only for faults.
  - Signature: dimension lines (cotes) with end ticks.
- **STORY**: The owner opens Home and sees what needs attention today. They read four measured money figures that reconcile, act on the top obligation in one tap, and never confuse collected, pending and uncovered money.
- **FIRST VIEWPORT** (Home, desktop):
  - A graphite rail (Accueil, Clients, Devis, Factures, Actions, Paramètres).
  - A header with the date, the workshop and the title "À traiter aujourd'hui", with "Nouveau devis" as the primary action at the top end.
  - Four outlined KPI sheets, each with its figure and a cote beneath it giving the scope.
  - The Urgent / À venir / Routine action list, each row with a measured settlement line.
  - A side panel of pending instruments.
  - On mobile, the same order in one column with a bottom bar.
- **FORM**: "Workshop Shop Drawing" was position 1 of the grounded list, chosen by the owner as Impeccable's pick over the assigned direction. `seed:3bfc51c05ef2c251`.
- **FINISH**: Unreviewed and undocumented is unfinished. This build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.

---

## 2. Use scene → theme

The owner works on a phone in daylight at worksites and in a bright workshop, and on a desktop in an office. That calls for a **light theme by default**: high contrast, matte, no glare-prone saturated grounds. A dark theme is not part of launch scope. Tokens are named semantically so a later dark theme is a token swap.

## 3. Colour

Strategy is **Restrained with committed shell**: a graphite rail and a grey ground with a grid, white sheets, one accent (teal), and state colours only where they carry meaning. Hex values below are the specification. Implementation expresses them as OKLCH tokens in `src/styles.css`.

| Token | Hex | Role | Contrast notes |
|---|---|---|---|
| `--paper` | #FFFFFF | Sheets: cards, dialogs, sheets, inputs | — |
| `--ground` | #F4F6F8 | App background (with grid) | — |
| `--grid` | #E9EDF1 | Construction-grid hairlines (24 px) on `--ground` only | Decorative, about 1.1:1 |
| `--ink` | #1C2B39 | Primary text, primary buttons, outlines of emphasised sheets | 14.4:1 on paper |
| `--graphite` | #26333F | Navigation rail and mobile top bar | Rail text #C8D2DA 8.4:1 |
| `--graphite-2` | #33424F | Rail selected or hover | |
| `--muted` | #5B6B78 | Secondary text, labels, cote lines | 5.5:1 on paper; 5.1:1 on ground |
| `--line` | #D5DCE2 | Hairline dividers, input borders at rest | 1.4:1, non-text |
| `--line-strong` | #7F8D9A | Input borders, table rules, uncovered outline | 3.4:1 on paper, 3.1:1 on ground (non-text ≥3:1) |
| `--teal` | #0E7C66 | Accent: links, selection, focus ring, "collected" fill, success | 5.1:1 on paper; on `--teal-soft` use `--teal-ink` |
| `--teal-ink` | #0B6B58 | Teal text on teal tint (selected rows, success badges) | 5.6:1 on `--teal-soft` |
| `--teal-soft` | #E3F2EE | Selected-row tint, success tint | |
| `--amber` | #B7791F | "Pending" fill and hatch; never body text | 3.6:1, non-text use only |
| `--amber-ink` | #7C5210 | Amber text (badges, labels) | 6.8:1 on paper; 6.1:1 on `--amber-soft` |
| `--amber-soft` | #FBF1DE | Pending tint | |
| `--red` | #C0392B | Faults: rejected instrument, overdue, destructive actions | 5.4:1 on paper; 4.6:1 on `--red-soft` |
| `--red-soft` | #FBE7E4 | Fault tint | |
| `--blocked` | #5B6B78 on `--ground` with dashed border | Fiscal-gated or blocked actions | |

**Rules**
- Colour is never the only carrier of state. Every state has a text label. Pending also has a hatch pattern; rejected also has an icon.
- **Money state palette, used everywhere** (KPIs, settlement lines, badges, history):
  - collected: `--teal`, solid fill
  - pending: `--amber`, 45° hatch (2 px line / 3 px gap)
  - uncovered: paper with a `--line-strong` outline
  - rejected or overdue: `--red`
  - reversed or voided: `--muted` with strike-through and the label "Annulé (correction)"
- Commercial states (draft, offered, accepted, rejected, superseded) use neutral ink outlines plus the label. They do not use the money colours, so commercial and money meanings never blur (FR-048).
- No violet, no gradients, no glass.

## 4. Typography

| Role | Face | Size / line height (mobile → desktop) | Weight | Notes |
|---|---|---|---|---|
| Display (page title) | Barlow Semi Condensed | 26/30 → 30/34 | 600 | Tracking +0.005em |
| Section heading | Barlow Semi Condensed | 17/22, uppercase | 600 | Tracking +0.06em; the drafting title-block voice |
| KPI figure | Barlow Semi Condensed | 28/32 → 32/36 | 600 | Tabular figures |
| Body | Barlow | 16/24 → 15/22 | 400 | Mobile body never below 16 px, which also avoids iOS zoom on focus |
| Strong body / row title | Barlow | 15–16 | 600 | |
| Label / meta | Barlow | 13/18 | 500 | Uppercase plus 0.08em tracking only for field-group labels on sheets |
| Small | Barlow | 12/16 | 500 | Minimum text size anywhere |
| Amounts | Barlow Semi Condensed | Inherits | 600 | `font-variant-numeric: tabular-nums`; the currency "TND" is set in Barlow 500 at 0.8 em in `--muted` |

- **Two weights carry the hierarchy** (400 and 600, with 500 for labels). Scale contrast does the work, not colour (raised from the declined variable-font specimen).
- **One numeral design at every size** (raised from the declined bitmap specimen): Barlow Semi Condensed tabular figures for every amount, dimension and document number.
- **Arabic, RTL-ready**: Noto Kufi Arabic is registered as the `:lang(ar)` fallback in the same stacks, metric-matched by size-adjust. It is not loaded at launch (D08).
- Fonts are self-hosted (WOFF2, `font-display: swap`) through `impeccable font-fetch Barlow` and `Barlow Semi Condensed`. The current Inter and Plus Jakarta Sans pairing is removed.
- **Number formatting**: `fr-TN`, three decimals for TND (`18 420,500`), mm as integers (`1 200 mm`), areas to three decimals (`1,680 m²`).

## 5. Space, grid, density

- 4 px base unit. Scale: 4, 8, 12, 16, 20, 24, 32, 40, 56.
- More space above a heading than below it (24 above, 12 below).
- The construction grid is 24 px. The `--grid` hairlines are drawn **only on `--ground`**, never on sheets, inputs or text areas. They are absent in print.
- **Layout grid**:
  - Desktop: 12 columns, 24 px gutter, content max 1280 px, rail 220 px.
  - Tablet (768–1023 px): collapsible rail.
  - Mobile (< 768 px): one column with 16 px side padding.
- **Density**: comfortable by default. Row height is 56 px on mobile lists and 48 px on desktop tables. A compact desktop density (40 px rows) is allowed only in tables.
- **Printed documents** (quote, invoice, delivery note): an A4 grid of 12 columns with a 4 pt baseline and visible column alignment (raised from the declined Crouwel specimen). They use the same faces in ink-only rendering.

## 6. Shape, line, elevation

- Radius: **2 px** for sheets, inputs and buttons (drafting precision); 999 px only for small count badges. No 12–16 px soft cards in this world.
- Elevation is declared once, as **lines, not shadows**.
  - Sheets: 1 px `--line` border.
  - Emphasised sheets (KPI, money card, dialog): 1.5 px `--ink` border.
  - Overlays (dialog, sheet, popover) add a single soft shadow, `0 8px 24px rgb(28 43 57 / .16)`, to separate them from the page.
- **Banned**: one-sided accent bars on boxes (craft floor). Urgent or pending rows use a full 1.5 px border in the state colour, a state tint and a leading state icon.

## 7. Signature move: the cote (dimension line)

A cote is a horizontal line with 1.5 px end ticks and a centred label on a paper knockout. It is used in exactly these places:

1. **Quote line dimensions**: `|←— 1 200 mm —→|` above the width and a vertical cote beside the height, live as the owner types (D06.2, FR-017).
2. **KPI scope**: below each KPI figure, a cote stating what the figure measures ("1–30 nov.", "6 factures émises", "8 chantiers", "3 chèques · 1 traite"). Period versus point-in-time balance is visible at a glance (FR-070).
3. **Settlement line**: one measured line per job or invoice, segmented into collected (teal solid), pending (amber hatch) and uncovered (outline). Its end tick reads the contract total, and its labels give the amounts. It appears on action rows, the quote money card, invoice headers and customer history (FR-039).
4. **Amendment delta**: two stacked settlement-style lines, "Contrat actuel" and "Avec l'avenant", with a cote measuring the net TTC delta (FR-044, SC-002).

A cote must always show real values. It is never a decoration, never animated on scroll, and in RTL it is mirrored as a whole.

**Motion**: the cote draws once from its start tick (180 ms, ease-out) when its value first appears or changes. When a money state changes (for example a cheque is rejected), the affected row holds its state tint until the user opens it (raised from the gate-board challenger). `prefers-reduced-motion` shows the final state with no draw.

## 8. Components

Each component is a variant of the existing shadcn component, restyled through tokens. No new component library is introduced.

| Component | Specification |
|---|---|
| **App shell** | Desktop: graphite rail (Accueil, Clients, Devis, Factures, Actions with count badge, Paramètres at the bottom), workshop name under the wordmark, no duplicated page title in a top bar. Mobile: compact graphite top bar (title plus one contextual icon action) and a **bottom navigation bar** (Accueil, Clients, Devis, Factures, Plus; 56 px, 44 px targets, labels always visible). "Plus" opens a sheet with Actions, Produits, Bons de livraison and Paramètres (FR-077/078) |
| **Buttons** | Primary: ink fill, white text, 2 px radius, height 44 px (mobile) / 40 px (desktop). Secondary: paper with 1.5 px ink outline. Tertiary: text in teal. Destructive: red outline, filled red only inside the confirmation step. **One primary per view** |
| **Sticky action bar** | Mobile workspaces and editors: a bottom bar above the safe area with one primary action, an optional secondary, and a "⋯ Autres actions" sheet listing only valid actions (PRODUCT principle 4) |
| **Inputs** | 44 px, 2 px radius, `--line` border, ink 1.5 px border on focus plus a 2 px teal focus ring offset by 2 px. Visible label above, helper or error below. Numeric fields set `inputMode` (`numeric` for mm, `decimal` for money, `tel` for phones) and an inline unit suffix (`mm`, `TND`, `%`) |
| **Dimension input** | A width × height pair with its cotes, the unit suffix `mm` and a live "= 1,680 m²" read-out. In piece mode it carries the note "non facturé" |
| **Segmented control** | Billing unit (m² · ml · pièce), customer type (Particulier · Entreprise), payment method chips (Espèces · Chèque · Virement · Traite · Plus) |
| **Sheet** (vaul drawer) | The default container for create, record and confirm tasks on mobile. It becomes a right-side panel (logical end) on desktop. Dialogs are reserved for irreversible confirmations |
| **Confirmation** | For financially significant actions: a consequence summary (amounts, what changes, what cannot be undone), a required reason when the spec requires one, and a destructive or primary button that names the action ("Émettre la facture F-…") (FR-066) |
| **Money card** | Contract total (with a cote), the settlement line, and rows for Encaissé / En attente / Non couvert / Demandé. It is one component reused on the quote workspace, invoice, customer and Home drill-downs (FR-039) |
| **State chips** | Three independent chips (Paiement · Réalisation · Facture), each with text, an icon and a neutral outline. Colour appears only on the money chip (FR-048) |
| **Lists** | Mobile: one-column cards (title, meta, amount and state; secondary detail on expand, raised from the declined streaming-wall). Desktop: tables with sortable headers and sticky header rows. No horizontal scrolling on mobile (SC-010) |
| **Action row** | State icon, title (obligation and customer), meta (document and chantier), settlement line, amount, and one inline action. Tapping the row opens the workspace |
| **Revision compare** | Side-by-side at one fixed scale on desktop and stacked on mobile, with changed values marked by an ink outline and a "modifié" label (raised from the declined folio) |
| **Badges** | Text plus icon; 12 px text, 999 px radius only for counts |
| **Empty states** | A title, one sentence and one valid next action. No illustration. An optional single cote motif may show an empty measurement (FR-076) |
| **Toasts** | Confirmation of completed actions only. Errors appear inline next to the field or action that failed, with recovery text |
| **Blocked / gated** | A dashed outline sheet explaining why the action is blocked and what to complete, using the fiscal-readiness checklist (FR-085). Never fabricated values |
| **Print documents** | Quote, invoice and delivery note: A4, ink-only, 12-column grid, cotes for line dimensions, no internal fields, snapshot data only (FR-012, FR-083) |

## 9. Iconography

Lucide (existing), with 1.75 px stroke at 20 px and 24 px. Directional icons (arrows, chevrons, back) are mirrored in RTL through a `rtl:-scale-x-100` utility. State icons:

| State | Icon |
|---|---|
| Collected | `check` |
| Pending | `clock` |
| Rejected | `x-octagon` |
| Overdue | `alert-triangle` |
| Blocked | `lock` |
| Correction | `rotate-ccw` |

## 10. Responsive and RTL rules

- **Breakpoints**: 360 (minimum supported), 390, 768, 1024, 1280, 1440.
- **Logical properties only**: `ms-/me-/ps-/pe-/start-/end-/text-start/text-end/border-s/border-e/rounded-s/rounded-e`. Physical `ml-/mr-/pl-/pr-/left-/right-/text-left/text-right` are banned in new and touched code. A lint rule enforces this (task). `dir` is set on `<html>` from the locale.
- **Touch targets** are at least 44×44 px with at least 8 px spacing.
- **Safe-area insets** apply to the bottom bar and sticky actions.
- **Forms** keep their state across validation errors and inline creation. Leaving a dirty form is blocked with a confirmation (FR-025).

## 11. Accessibility

- WCAG 2.2 AA contrast (ratios in §3 computed with the WCAG 2.x relative-luminance formula on 2026-11-30); focus visible everywhere (2 px teal ring with offset).
- Labels bound to inputs.
- Icon-only buttons have `aria-label`.
- No `div role="button"` without keyboard handling.
- Headings in order.
- `lang="fr"`.
- Browser surfaces are themed from the palette: text selection (`--teal-soft` background, ink text), caret (`--ink`), scrollbars (`--line-strong` thumb), underline offset 3 px.

## 12. Brand

- Wordmark: **ARTISSANT-ONE**, set in Barlow Semi Condensed 600, uppercase, +0.02em tracking, white on the rail and ink on paper.
- No pictorial logo exists. One is not invented here; a mark is an open brand task.
- Every "PVALUX" string is removed (D08).
- Page titles use the format "Devis DEV-26-7421 · Artissant-One".

## 13. Anti-references

- The incumbent navy and orange shadcn look with Inter and Plus Jakarta Sans and 12 px rounded cards.
- Generic SaaS dashboards with identical icon cards.
- Blueprint costume: white-on-blue drawings, monospace everywhere, ruled-paper tables. The world lends type, palette, the line language and the cote only.
