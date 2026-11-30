---
name: Artissant-One
description: Workshop Shop Drawing — the joinery workshop's fabrication-drawing language applied to quotes, money and documents.
colors:
  paper: "oklch(1 0 0)"
  ground: "oklch(0.9722 0.0034 247.86)"
  grid: "oklch(0.9442 0.0069 247.9)"
  ink: "oklch(0.2823 0.0329 247.35)"
  ink-hover: "oklch(0.3519 0.0399 247.67)"
  graphite: "oklch(0.3146 0.0278 246.66)"
  graphite-2: "oklch(0.3714 0.0297 244.87)"
  rail-text: "oklch(0.8585 0.0156 241.8)"
  rail-rule: "oklch(0.4014 0.0292 244.77)"
  muted: "oklch(0.5193 0.0283 242.74)"
  line: "oklch(0.8909 0.0112 243.67)"
  line-strong: "oklch(0.6365 0.0254 246.22)"
  hover: "oklch(0.9567 0.0052 247.88)"
  row-hover: "oklch(0.9839 0.0025 228.78)"
  teal: "oklch(0.5246 0.0966 174.06)"
  teal-ink: "oklch(0.4724 0.0866 174.31)"
  teal-soft: "oklch(0.9489 0.0167 178.27)"
  amber: "oklch(0.6264 0.1248 70.45)"
  amber-ink: "oklch(0.474 0.0944 72.36)"
  amber-soft: "oklch(0.9609 0.0273 83.54)"
  red: "oklch(0.5433 0.174 29.7)"
  red-soft: "oklch(0.9432 0.0223 27.81)"
typography:
  display:
    fontFamily: "Barlow Semi Condensed, Barlow, Noto Kufi Arabic, system-ui, sans-serif"
    fontSize: "30px"
    fontWeight: 600
    lineHeight: "34px"
    letterSpacing: "0.005em"
  display-mobile:
    fontFamily: "Barlow Semi Condensed, Barlow, Noto Kufi Arabic, system-ui, sans-serif"
    fontSize: "26px"
    fontWeight: 600
    lineHeight: "30px"
  top-bar:
    fontFamily: "Barlow Semi Condensed, Barlow, system-ui, sans-serif"
    fontSize: "18px"
    fontWeight: 600
    lineHeight: "22px"
    letterSpacing: "0.01em"
  section:
    fontFamily: "Barlow Semi Condensed, Barlow, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: "20px"
    letterSpacing: "0.06em"
  kpi:
    fontFamily: "Barlow Semi Condensed, Barlow, system-ui, sans-serif"
    fontSize: "32px"
    fontWeight: 600
    lineHeight: "36px"
    fontFeature: "tnum"
  body:
    fontFamily: "Barlow, Noto Kufi Arabic, ui-sans-serif, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: "22px"
  body-mobile:
    fontFamily: "Barlow, Noto Kufi Arabic, ui-sans-serif, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: "24px"
  label:
    fontFamily: "Barlow, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 500
    lineHeight: "18px"
  small:
    fontFamily: "Barlow, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: "16px"
  amount:
    fontFamily: "Barlow Semi Condensed, Barlow, system-ui, sans-serif"
    fontWeight: 600
    fontFeature: "tnum"
rounded:
  sheet: "2px"
  count: "999px"
spacing:
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "5": "20px"
  "6": "24px"
  "8": "32px"
  "10": "40px"
  "14": "56px"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    rounded: "{rounded.sheet}"
    height: "44px"
    padding: "0 16px"
  button-primary-hover:
    backgroundColor: "{colors.ink-hover}"
  button-secondary:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sheet}"
    height: "44px"
    padding: "0 16px"
  button-secondary-hover:
    backgroundColor: "{colors.hover}"
  button-tertiary:
    textColor: "{colors.teal}"
    rounded: "{rounded.sheet}"
    height: "44px"
  button-danger:
    backgroundColor: "{colors.red}"
    textColor: "{colors.paper}"
    rounded: "{rounded.sheet}"
    height: "44px"
  input:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.body-mobile}"
    rounded: "{rounded.sheet}"
    height: "44px"
    padding: "0 12px"
  chip-neutral:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sheet}"
    height: "26px"
    padding: "0 8px"
  chip-collected:
    backgroundColor: "{colors.teal-soft}"
    textColor: "{colors.teal-ink}"
    rounded: "{rounded.sheet}"
    height: "26px"
  chip-pending:
    backgroundColor: "{colors.amber-soft}"
    textColor: "{colors.amber-ink}"
    rounded: "{rounded.sheet}"
    height: "26px"
  chip-fault:
    backgroundColor: "{colors.red-soft}"
    textColor: "{colors.red}"
    rounded: "{rounded.sheet}"
    height: "26px"
  sheet:
    backgroundColor: "{colors.paper}"
    rounded: "{rounded.sheet}"
  rail:
    backgroundColor: "{colors.graphite}"
    textColor: "{colors.rail-text}"
    width: "220px"
  rail-item-current:
    backgroundColor: "{colors.graphite-2}"
    textColor: "{colors.paper}"
    height: "40px"
  top-bar:
    backgroundColor: "{colors.graphite}"
    textColor: "{colors.paper}"
    typography: "{typography.top-bar}"
    height: "48px"
  bottom-bar:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.muted}"
    height: "56px"
---

<!-- Implementation reference generated from the built system (Phase 1B, T141, 2026-11-30).
     Planning source: Artissant-One-Specification/specs/001-commercial-readiness/design-system.md (D09).
     Tokens live in src/styles.css; tokens.test.ts asserts they round-trip to the approved hex values. -->

# Design System: Artissant-One

## Overview

**Creative North Star: "The Workshop Shop Drawing"**

Artissant-One speaks the joinery workshop's own fabrication-drawing language. Everything is measured, and money is measured as precisely as an opening: drafting-paper sheets lie on a cool grey ground with a faint construction grid, framed by a graphite rail. Ink-blue-black type and crisp graphite outlines carry the structure; one teal means "collected, done, go", amber means pending money and red means a fault. The signature is the cote, the dimension line with end ticks.

This is an Operate surface: the owner quotes on site on a phone in daylight and reconciles in the office. The world lends type, palette, density and the cote; layout, navigation and controls stay standard web components (shadcn/radix on Tailwind v4). Light theme only; tokens are semantic so a later dark theme is a token swap. The system refuses the incumbent navy-and-orange SaaS look (Inter, 12 px rounded cards, identical KPI tiles) and the blueprint costume (white on blue, monospace everywhere).

**Key Characteristics:**
- Graphite rail on desktop, 48 px graphite top bar and a 56 px white bottom bar on phones.
- White sheets with 1 px line borders on a ground drawn with a 24 px grid; emphasised sheets use a 1.5 px ink outline.
- Two faces, two weights (400/600, 500 for labels); every amount, dimension and document number in condensed tabular figures.
- 2 px radii everywhere; 999 px only for count badges.
- State always carried by text plus an icon (and the hatch for pending), never by colour alone.

## Colors

A restrained, committed shell: graphite and paper, one accent, and state colours only where they carry meaning.

### Primary
- **Drafting Ink** (`ink`): primary text, primary buttons, the 1.5 px outline of emphasised sheets (KPI strip, money card, dialogs, bottom-bar rule). Hover deepens to **Ink Hover** (`ink-hover`).
- **Shop Teal** (`teal`): links, the focus ring, the selected bottom-bar marker, "collected" fills and success. Teal text on its tint uses **Teal Ink** (`teal-ink`) on **Teal Wash** (`teal-soft`).

### Secondary
- **Pending Amber** (`amber`): the fill and 45° hatch of pending money only. Its text partner is **Amber Ink** (`amber-ink`) on **Amber Wash** (`amber-soft`).
- **Fault Red** (`red`): rejected instruments, overdue invoices and destructive actions only, on **Fault Wash** (`red-soft`).

### Neutral
- **Drafting Paper** (`paper`): sheets, inputs, dialogs, the bottom bar.
- **Cool Ground** (`ground`) with **Grid Hairline** (`grid`): the app background and its construction grid.
- **Graphite** (`graphite`), **Graphite Lit** (`graphite-2`), **Rail Text** (`rail-text`) and **Rail Rule** (`rail-rule`): the rail and the mobile top bar.
- **Pencil** (`muted`): secondary text, labels, cote lines (exposed as `--muted-foreground`).
- **Hairline** (`line`) and **Ruled Line** (`line-strong`): dividers at rest; input borders, table rules and the "uncovered" outline.
- **Hover Wash** (`hover`) and **Row Wash** (`row-hover`): secondary-button and row hover.

### Named Rules
**The Money Palette Rule.** Collected is teal solid, pending is the amber hatch, uncovered is paper with a ruled outline, rejected or overdue is red, reversed is pencil with a strike-through and "Annulé (correction)". Commercial and fulfilment states (draft, offered, accepted, rejected; à démarrer, livré, posé) are neutral outlines with their label: commercial and money meanings never blur.

**The Amber Is Not Text Rule.** `amber` never colours text (3.6:1 on paper); use `amber-ink`. `tokens.test.ts` fails the build if `text-amber` appears.

**The Neutral Counts Rule.** Counts, priority groups and summary payment states are neutral ink. Amber means pending money only; red means a fault only; the dashed tile means blocked only.

## Typography

**Display Font:** Barlow Semi Condensed (with Barlow, system-ui)
**Body Font:** Barlow (with system-ui)
**Arabic fallback:** Noto Kufi Arabic, declared in every stack and under `:lang(ar)`, not loaded at launch.

**Character:** A condensed grotesk title-block voice over a plain, legible workshop body face. Scale contrast does the work, not colour.

### Hierarchy
- **Display** (600, 30/34 desktop, 26/30 mobile): the page title, rendered once by the shell.
- **Top bar** (600, 18/22): the page title inside the 48 px mobile top bar.
- **Section** (600, 15/20, uppercase, +0.06em): sheet and group headings, the drafting title-block voice (`section-title` utility).
- **KPI** (600, 32/36 desktop, `clamp(20px, 6.2vw, 26px)` mobile, tabular): KPI figures.
- **Body** (400, 15/22 desktop, 16/24 mobile): running text; never below 16 px on phones, which also prevents iOS focus zoom.
- **Label** (500, 13/18): field labels and meta lines.
- **Small** (500, 12/16): the minimum anywhere; cote labels and legends.

### Named Rules
**The One Numeral Rule.** Every amount, dimension and document number uses the `money` utility: Barlow Semi Condensed 600 with tabular figures. The currency "TND" follows at 0.8 em in Barlow 500, pencil colour.

**The Two Weights Rule.** 400 and 600 carry the hierarchy; 500 is for labels. `font-black` and 700 are not used.

## Layout

- 4 px base unit; the scale is 4, 8, 12, 16, 20, 24, 32, 40, 56. More space above a heading than below it.
- Desktop (≥ 1024 px): 220 px graphite rail, content up to 1344 px with 32 px side padding. Tablet (768–1023 px): a 72 px icon rail with the same items. Phone (< 768 px): one column, 16 px side padding, the 48 px top bar and the 56 px bottom bar above the safe area.
- The construction grid (24 px) is drawn on the ground only (`bg-construction`), never on sheets, inputs or text, and is removed in print.
- Lists: one column of rows on phones, table-like rows with a ruled header from 1024 px. No list scrolls sideways at 360 px; long content truncates inside `minmax(0, 1fr)` tracks.
- Logical properties only (`ms/me/ps/pe/start/end/text-start/text-end/border-s/border-e`). `<html lang dir>` comes from one locale constant; directional icons carry `rtl-flip`. An ESLint rule rejects physical-direction classes.

## Elevation & Depth

Elevation is declared once, as lines, not shadows. Sheets carry a 1 px hairline; emphasised sheets a 1.5 px ink outline. Only overlays (dialogs, side sheets, bottom sheets, popovers, menus, toasts) add one soft shadow to separate them from the page, over a 30 % ink scrim.

### Shadow Vocabulary
- **Overlay** (`box-shadow: 0 8px 24px rgb(28 43 57 / 0.16)`, utility `shadow-overlay`): overlays only.

### Named Rules
**The Lines Not Shadows Rule.** A resting sheet never has a shadow; a card that needs emphasis gets the 1.5 px ink outline instead.

## Shapes

Drafting precision: every sheet, input, button, chip and tile uses a 2 px radius; 999 px is reserved for small count badges and the switch. Urgent or pending rows use a full state border plus tint and a leading state icon. Blocked or gated content is a dashed ruled outline on the ground.

**The No Side Bar Rule.** No one-sided accent bar on any box (border, inset shadow or pseudo-element). The tab indicator and the bottom-bar marker are underlines on navigation, not box accents.

## Components

### Buttons
- **Shape:** squared drafting corners (2 px), 44 px tall on touch widths and 40 px from 768 px; `sm` is 44 px on phones and 32 px only in dense desktop tables.
- **Primary:** ink fill, paper text, 1.5 px ink border; hover lifts to ink-hover; press nudges 1 px down. One primary per view.
- **Secondary / outline:** paper with a 1.5 px ink outline; hover wash.
- **Tertiary / ghost and link:** teal text; hover teal wash with teal-ink text.
- **Destructive:** red outline outside a confirmation; the filled `danger` variant appears only inside the confirmation step and names the action.
- **Focus:** a 2 px teal outline offset by 2 px on every interactive element.

### Chips (StateChip)
- **Style:** 26 px, 2 px radius, full outline, an icon and the label from `state-tokens.ts`; neutral by default, teal/amber/red tints only for money tones, dashed for blocked, struck-through for reversed. An optional dimension prefix ("Réalisation", "Priorité") in pencil.

### Cards / Containers (sheets)
- **Corner Style:** 2 px. **Background:** paper. **Border:** 1 px hairline; 1.5 px ink when emphasised. **Internal padding:** 16 px (14–16 px on phones). Section titles use the section style.

### Inputs / Fields
- **Style:** 44 px, paper, 1 px ruled border, 16 px text, label above (13/18) bound by `htmlFor`.
- **Focus:** 1.5 px ink border plus a 2 px teal ring offset by 2 px paper.
- **Numeric fields:** `numericInputProps("money" | "mm" | "quantity" | "percent" | "phone")` sets `inputMode`, type and autocomplete; mm fields carry a "mm" suffix.
- **Error / Disabled:** red border with the message below (`role="alert"`); disabled fields sit on the ground at 60 % opacity.

### Navigation
- **Rail (desktop):** graphite, wordmark ARTISSANT-ONE (condensed 600, uppercase, +0.02em) with the workshop name below; Accueil, Clients, Devis, Factures, Actions (count pill in paper), Paramètres at the bottom with the user and "Se déconnecter". Current item: graphite-lit with a 1 px rule inset and `aria-current="page"`.
- **Top bar (phone):** 48 px graphite, the page title as the only h1, an optional 44 px back icon and at most one 44 px header action.
- **Bottom bar (phone):** 56 px paper with a 1.5 px ink top rule; Accueil, Clients, Devis, Factures, Plus; labels always visible; the current item is ink with a 3 px teal marker. "Plus" opens a bottom sheet with Actions, Catalogue, Documents, Paramètres and Se déconnecter; the sheet is unmounted (not focusable) when closed and closes with Esc.
- **Page header:** owned by the shell (`usePageHeader`): title, optional back and one action. Pages never render their own h1 or breadcrumb.

### Sheet forms
- `SheetForm` is the container for create, record and confirm tasks: a vaul bottom sheet below 768 px, a side sheet at the logical end (440 px) above. Dialogs are reserved for irreversible confirmations.

### Action bar
- `ActionBar`: sticky above the bottom bar on phones (or on the safe area in full-screen tasks), inline from 768 px; one primary, an optional secondary, and "Autres actions" listing only valid actions in a sheet.

### Segmented control
- `Segmented`: a labelled group of real buttons with `aria-pressed`, 44 px on phones; the chosen segment is ink-filled.

### The cote (signature)
- `Cote`: a horizontal (or vertical) dimension line with 1.5 px end ticks and a centred, tabular label. Sanctioned uses only: quote-line dimensions (`DimensionInput`), KPI scope, settlement totals, amendment deltas. It always shows a real value and mirrors as a whole in RTL.

### Money card and settlement line
- `MoneyCard`: an emphasised sheet with the contract figure and its cote, the settlement line, then Encaissé / En attente / Non couvert / Demandé. Props only; callers pass reconciled figures.
- `SettlementLine`: a 10 px ruled bar with ink end ticks, teal solid for collected and the amber hatch for pending; the remainder stays paper (uncovered). A rejected instrument never gets its own segment.

### Loading, empty and error states
- `ListSkeleton` blocks while loading (never zeros); `InlineError` in French with "Réessayer" next to what failed; `EmptyState` with a title, one sentence and exactly one valid next action. A new workshop sees the onboarding checklist (profil, premier client, premier devis) instead of "Tout est à jour". Toasts confirm completed actions only and are announced through a `role="status"` region.

## Do's and Don'ts

### Do:
- **Do** take every state's label, tone and icon from `src/shared/lib/state-tokens.ts` and render it with `StateChip`.
- **Do** take the quote workspace's primary action and its "Prochaine étape" text from one `nextStep()` call (`src/shared/lib/next-action.ts`), passing the user's role.
- **Do** declare page titles, back targets and the single header action with `usePageHeader`.
- **Do** keep touch targets at least 44 × 44 px with 8 px spacing; make list rows real links with a stretched target and keep inline actions above it.
- **Do** use `money` for amounts, `Amount` for TND figures and `numericInputProps` for numeric fields.
- **Do** write French UI strings with their accents in the feature's `*.copy.ts`.

### Don't:
- **Don't** use one-sided accent bars, shadows on resting sheets, gradients, glass or violet.
- **Don't** use amber for text or for anything but pending money; don't use red for anything but faults.
- **Don't** use physical-direction classes (`ml-`, `pr-`, `left-`, `text-right`…); lint rejects them.
- **Don't** draw the construction grid on sheets, inputs or text, or the cote under text that measures nothing.
- **Don't** nest interactive elements or use `div role="button"`; don't ship icon-only buttons without an `aria-label`.
- **Don't** use emoji or Unicode glyphs as icons; use Lucide at 1.75 px stroke.
