---
name: Artissant-One
description: B+ (D13) — a calm, dense workspace for joinery workshops; navy sidebar, Inter, black primary actions.
reference: design/full-ui/ (clickable prototype, approved 2026-12-01)
colors:
  paper: "#FFFFFF"
  panel: "#FAFAFA"
  ink: "#0D0D0D"
  ink-2: "#3D3D3D"
  muted: "#737373"
  faint: "#A3A3A3"
  black: "#111111"
  line: "#EBEBEB"
  line-2: "#F2F2F2"
  input: "#DEDEDE"
  hover: "#F5F5F5"
  selected: "#F0F3FB"
  collected: "#0A7D4F / #E7F6EE"
  pending: "#9A5B00 / #FFF4DE / mark #F2A93B"
  fault: "#C22E2E / #FDECEC"
  info: "#2F5FD0 / #EAF0FC"
  sidebar: "#0F1F3D (hover #182C52, current #22386A, text #C7D1E3, strong #F3F6FB, muted #8D9BB8)"
typography:
  family: "Inter (variable, self-hosted /fonts/inter-latin*.woff2), cv11 + ss03"
  body: "14px / 1.45"
  h1: "28px / 1.15, 700, -0.03em (24px on mobile)"
  h2: "15px, 650, -0.01em"
  label: "13px, 550"
  small: "12–12.5px"
  figures: "tabular-nums (utility `money`)"
radius: { control: 8px, panel: 10px, card: 12px, sheet-top: 14px, status: 6px, chip: 999px }
---

# Artissant-One · B+

The approved prototype in `design/full-ui/` is the reference (D13). When a screen and this file
disagree, the prototype wins and this file is corrected.

## Tokens

Tokens live in `src/styles.css` (`:root`, OKLCH that round-trips to the hex above;
`src/shared/lib/tokens.test.ts` checks every value and the contrast pairs).
The older token names stay as aliases so existing utilities keep working:

| Name in code                                | B+ meaning                                             |
| ------------------------------------------- | ------------------------------------------------------ |
| `paper`, `panel` (`ground`)                 | page and cards; panels, segmented track, board columns |
| `ink`, `ink-2`, `muted-foreground`, `faint` | text levels                                            |
| `black` (`primary`, `ring`)                 | primary buttons, pressed chips, focus ring             |
| `line`, `line-2`, `line-strong` (`input`)   | borders, inner row dividers, input borders             |
| `teal`, `teal-soft`                         | collected (green)                                      |
| `amber-ink`, `amber-soft`, `amber`          | pending text, tint, bar mark (fill only)               |
| `red`, `red-soft`                           | late / rejected only                                   |
| `info`, `info-soft`                         | sent, information, chart                               |
| `graphite`, `graphite-2`, `rail-*`          | navy sidebar                                           |
| `o-*`                                       | object colours for sidebar tiles and customer logos    |

Known deviation from WCAG 1.4.11, accepted with the prototype: input borders (#DEDEDE) and the
amber pending mark are below 3:1. Fields always have a visible label; pending bars always have a
legend with text.

## Shell

- Desktop: 232 px navy sidebar — workspace, search (Ctrl K), Accueil, Actions; group
  **Dossiers**: Clients, Devis, Travaux, Factures, Paiements, Bons de livraison; group
  **Atelier**: Catalogue, Paramètres; user at the bottom. 52 px white top bar with breadcrumb
  and page actions.
- ≤ 860 px: no sidebar; 60 px top bar with search and an "Autres actions" kebab for secondary
  actions; bottom bar Accueil, Clients, Devis, Factures, Plus. Plus opens a sheet with the
  payment action and the other modules (D13.2).

## Components (prototype class → React)

| Prototype                                        | React                                                               | Notes                                          |
| ------------------------------------------------ | ------------------------------------------------------------------- | ---------------------------------------------- |
| `.btn`, `.btn-dark`, `.btn-ghost`, `.btn-danger` | `Button` (`outline`/`secondary`, `default`, `ghost`, `destructive`) | 34 px desktop, 44 px ≤ 860 px                  |
| `.link`                                          | `Button variant="link"`                                             | bold text with a 1.5 px underline              |
| `.inp`                                           | `Input`, `Select`, `Textarea`                                       | 38 px desktop, 44 px + 16 px text ≤ 860 px     |
| `.segc`                                          | `Segmented`                                                         | raised white chosen segment                    |
| `.chip`                                          | `ChoiceChips`                                                       | pill, black when pressed                       |
| `.st`                                            | `StateChip` + `state-tokens.ts`                                     | tinted text, no icon; draft = dashed ghost     |
| `.tabs`                                          | `Tabs`                                                              | ink underline, optional count                  |
| `.tbl`                                           | `Table`                                                             | 12 px muted headers, 46 px rows, hover #F5F5F5 |
| `.mcard`                                         | `Card`                                                              | 12 px radius, hairline shadow                  |
| `.moneybar`                                      | `SettlementLine`, `MoneyCard`                                       | green / amber / grey segments                  |
| `.banner`                                        | `Alert` (`info`, `pending`, `destructive`)                          | tint plus matching border                      |
| `.drawer`                                        | `SheetForm` (`wide` = 560 px)                                       | side sheet on desktop, bottom sheet ≤ 860 px   |
| `.toast` + "Annuler"                             | `toast`, `toastUndo()` (`shared/lib/toast.ts`)                      | black, bottom; undo stays 6 s                  |

## Rules carried over

- French UI with accents, no emoji; strings in `*.copy.ts` (R-20).
- Logical properties only (`ms-`, `pe-`, `start`, `end`), RTL-ready (D08).
- Touch targets 44 px and inputs 16 px up to 860 px (UXR-013); no horizontal scroll at 360 px.
- One black primary per view; destructive actions in red text, confirmed in a sheet.
- Opening WhatsApp records nothing; only the explicit "Contact effectué ?" confirmation does.
- Delivery notes cover the full scope (D11.3); `forfait` is hidden for new lines (D11.4).
