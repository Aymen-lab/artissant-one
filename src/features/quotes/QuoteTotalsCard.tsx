import { tnd } from "@/shared/lib/format";
import { DecimalInput } from "./QuoteLineEditor";
import { QUOTE_EDITOR_COPY } from "./quote-editor.copy";
import type { AdvanceRequestMode, QuoteTotals } from "./quote.types";

const C = QUOTE_EDITOR_COPY.totals;

const ADVANCE: [AdvanceRequestMode, string][] = [
  ["none", C.advanceNone],
  ["percent", C.advancePct],
  ["fixed", C.advanceAmount],
];

type QuoteTotalsCardProps = {
  discount: number;
  transport: number;
  installation: number;
  /** null: no rate entered and no company default yet. */
  taxRate: number | null;
  /** FODEC rate of the devis (0 or 1). */
  fodecRate: number;
  totals: QuoteTotals;
  advanceMode: AdvanceRequestMode;
  advanceValue: number;
  /** Advance amount in TND computed from the mode and the total TTC. */
  advanceAmount: number;
  advanceTooHigh: boolean;
  validUntil: string;
  locked?: boolean;
  onDiscountChange: (value: number) => void;
  onTransportChange: (value: number) => void;
  onInstallationChange: (value: number) => void;
  onTaxRateChange: (value: number | null) => void;
  onFodecRateChange: (value: number) => void;
  onAdvanceModeChange: (mode: AdvanceRequestMode) => void;
  onAdvanceValueChange: (value: number) => void;
  onValidUntilChange: (value: string) => void;
};

/** Side "Totaux & conditions" card of the quote editor (prototype `.side-sticky`). */
export function QuoteTotalsCard({
  discount,
  transport,
  installation,
  taxRate,
  fodecRate,
  totals,
  advanceMode,
  advanceValue,
  advanceAmount,
  advanceTooHigh,
  validUntil,
  locked,
  onDiscountChange,
  onTransportChange,
  onInstallationChange,
  onTaxRateChange,
  onFodecRateChange,
  onAdvanceModeChange,
  onAdvanceValueChange,
  onValidUntilChange,
}: QuoteTotalsCardProps) {
  return (
    <div className="stack side-sticky" inert={locked}>
      <div className="mcard card-pad">
        <h2 style={{ marginBottom: 12 }}>{C.title}</h2>
        <div className="form">
          <div className="row-2">
            <div className="field">
              <label htmlFor="fvat">{C.vat}</label>
              <input
                id="fvat"
                className="inp"
                inputMode="decimal"
                value={taxRate ?? ""}
                onChange={(e) =>
                  onTaxRateChange(
                    e.target.value.trim() === ""
                      ? null
                      : parseFloat(e.target.value.replace(",", ".")) || 0,
                  )
                }
              />
            </div>
            <div className="field">
              <label htmlFor="ffodec">{C.fodec}</label>
              <select
                id="ffodec"
                className="inp"
                value={String(fodecRate)}
                onChange={(e) => onFodecRateChange(Number(e.target.value))}
              >
                <option value="0">0</option>
                <option value="1">1</option>
              </select>
            </div>
          </div>
          <div className="row-2">
            <div className="field">
              <label htmlFor="fdisc">{C.discount}</label>
              <DecimalInput
                id="fdisc"
                className="inp num"
                value={discount}
                onValue={onDiscountChange}
                inputMode="decimal"
              />
            </div>
            <div className="field">
              <label htmlFor="ftr">{C.transport}</label>
              <DecimalInput
                id="ftr"
                className="inp"
                value={transport}
                onValue={onTransportChange}
                inputMode="decimal"
              />
            </div>
          </div>
          <div className="field">
            <label htmlFor="fpo">{C.pose}</label>
            <DecimalInput
              id="fpo"
              className="inp"
              value={installation}
              onValue={onInstallationChange}
              inputMode="decimal"
            />
            {fodecRate > 0 && <span className="hint">{C.fodecHint}</span>}
          </div>
        </div>
        <div className="totals num" style={{ width: "100%" }}>
          <div>
            <span>{C.subtotal}</span>
            <span>{tnd(totals.subtotal)}</span>
          </div>
          <div>
            <span>{QUOTE_EDITOR_COPY.totals.discount}</span>
            <span>− {tnd(discount)}</span>
          </div>
          <div>
            <span>{C.transportPose}</span>
            <span>{tnd(Number(transport) + Number(installation))}</span>
          </div>
          {totals.fodecAmount > 0 && (
            <div>
              <span>{C.fodecLine(String(fodecRate))}</span>
              <span>{tnd(totals.fodecAmount)}</span>
            </div>
          )}
          <div>
            <span>{C.vatLine(taxRate == null ? "—" : String(taxRate))}</span>
            <span>{tnd(totals.taxAmount)}</span>
          </div>
          <div className="t">
            <span>{C.total}</span>
            <span>{tnd(totals.total)}</span>
          </div>
          {advanceAmount > 0 && (
            <div>
              <span>{C.advanceRequested}</span>
              <span>{tnd(advanceAmount)}</span>
            </div>
          )}
        </div>
        <div className="field" style={{ marginTop: 14 }}>
          <span className="flabel">{C.advance}</span>
          <div className="segc" role="group" aria-label={C.advanceGroup}>
            {ADVANCE.map(([v, l]) => (
              <button
                key={v}
                type="button"
                aria-pressed={v === advanceMode}
                onClick={() => v !== advanceMode && onAdvanceModeChange(v)}
              >
                {l}
              </button>
            ))}
          </div>
          <div style={{ marginTop: 8 }}>
            {advanceMode !== "none" && (
              <>
                <DecimalInput
                  key={advanceMode}
                  className="inp num"
                  value={advanceValue}
                  onValue={onAdvanceValueChange}
                  inputMode="decimal"
                  aria-label={advanceMode === "percent" ? C.advancePctAria : C.advanceAmountAria}
                  aria-invalid={advanceTooHigh || undefined}
                />
                <span className="hint">
                  {advanceMode === "percent" ? C.advancePctHint : C.advanceAmountHint}
                </span>
                <span className="err" hidden={!advanceTooHigh}>
                  {C.advanceTooHigh}
                </span>
              </>
            )}
          </div>
        </div>
        <div className="field">
          <label htmlFor="fval">{C.validUntil}</label>
          <input
            id="fval"
            className="inp"
            type="date"
            value={validUntil}
            onChange={(e) => onValidUntilChange(e.target.value)}
          />
        </div>
      </div>
    </div>
  );
}
