# Contract: Calculation and Rounding (version `provisional-1`)

**Requirements**: FR-013–FR-018, FR-022, FR-087, SC-005. **Gate**: ⛔G-FIS-03 decides the verified rounding rule. Until it closes, this provisional contract is versioned and recorded on every snapshot. A verified version is added alongside it and never rewrites history.

## Units
- Physical dimensions are stored in millimetres: `width_mm`, `height_mm`, `length_mm`.
- Conversion is exact: `m = mm / 1000` and `m² = (w_mm × h_mm) / 1 000 000`. No rounding is applied during conversion.
- Billing units are `m2`, `ml` and `piece`. The legacy `forfait` unit is evaluated as `piece`.

## Sequence (each step's result feeds the next)

| # | Quantity | Formula | Rounding (provisional-1) |
|---|---|---|---|
| 1 | Line billable measure | m2: `w_mm·h_mm/1e6`; ml: `length_mm/1000`; piece: `1` | none (exact) |
| 2 | Line total HT | `measure × quantity × unit_price` | `round_tnd` → 3 dp, half away from zero |
| 3 | Subtotal | Σ line totals | exact (sum of rounded values) |
| 4 | Taxable base | `subtotal − discount + transport + installation` | exact; must be ≥ 0 |
| 5 | VAT | `taxable_base × tax_rate / 100` | `round_tnd` 3 dp |
| 6 | Total TTC | `taxable_base + VAT` | exact |
| 7 | Advance request (percent) | `total_ttc × pct / 100` | `round_tnd` 3 dp |
| 8 | Fiscal stamp | ⛔G-FIS-05 (not applied) | — |
| 9 | Withholding | ⛔G-FIS-06 (not applied) | — |

**Linear-metre length source**: `length_mm` is used when it is present. When only `width_mm` is present (legacy linear lines), `width_mm` is treated as the length. This is the existing behavior.

## Invariants
- No minimum billable area, no dimension rounding and no hidden uplift (FR-016).
- The TS mirror (`src/shared/lib/money.ts`) and SQL (`calc_*`) produce identical results for every case in `supabase/tests/fixtures/golden-calculations.json`. That fixture file is consumed by both Vitest and pgTAP.
- Persisted and snapshotted values are never recomputed from current settings (FR-018, FR-083).
- Golden case required by the spec: 1200 × 1400 mm at m² pricing gives 1.680 m² per unit (US2 AS-2).
