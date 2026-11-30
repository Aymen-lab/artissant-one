import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatTND } from "@/shared/lib/format";
import type { QuoteTotals } from "./quote.types";

type QuoteTotalsCardProps = {
  discount: number;
  transport: number;
  installation: number;
  /** null: the company default applies. */
  taxRate: number | null;
  defaultTaxRate?: number | null;
  notes: string;
  conditions: string;
  totals: QuoteTotals;
  onDiscountChange: (value: number) => void;
  onTransportChange: (value: number) => void;
  onInstallationChange: (value: number) => void;
  onTaxRateChange: (value: number | null) => void;
  onNotesChange: (value: string) => void;
  onConditionsChange: (value: string) => void;
};

export function QuoteTotalsCard({
  discount,
  transport,
  installation,
  taxRate,
  defaultTaxRate = null,
  notes,
  conditions,
  totals,
  onDiscountChange,
  onTransportChange,
  onInstallationChange,
  onTaxRateChange,
  onNotesChange,
  onConditionsChange,
}: QuoteTotalsCardProps) {
  return (
    <div className="grid sm:grid-cols-2 gap-4">
      <div className="space-y-2">
        <div className="grid grid-cols-2 gap-2">
          <div>
            <Label htmlFor="quote-totals-card-remise-tnd" className="text-xs">
              Remise (TND)
            </Label>
            <Input
              id="quote-totals-card-remise-tnd"
              type="number"
              value={discount}
              onChange={(e) => onDiscountChange(+e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="quote-totals-card-transport-tnd" className="text-xs">
              Transport (TND)
            </Label>
            <Input
              id="quote-totals-card-transport-tnd"
              type="number"
              value={transport}
              onChange={(e) => onTransportChange(+e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="quote-totals-card-pose-tnd" className="text-xs">
              Pose (TND)
            </Label>
            <Input
              id="quote-totals-card-pose-tnd"
              type="number"
              value={installation}
              onChange={(e) => onInstallationChange(+e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="quote-totals-card-tva" className="text-xs">
              TVA %
            </Label>
            <Input
              id="quote-totals-card-tva"
              type="number"
              inputMode="decimal"
              value={taxRate ?? ""}
              placeholder={defaultTaxRate == null ? "À saisir" : `${defaultTaxRate} (défaut)`}
              onChange={(e) => onTaxRateChange(e.target.value === "" ? null : +e.target.value)}
            />
          </div>
        </div>
        <div>
          <Label htmlFor="quote-totals-card-notes-internes">Notes internes</Label>
          <Textarea
            id="quote-totals-card-notes-internes"
            rows={2}
            value={notes}
            onChange={(e) => onNotesChange(e.target.value)}
          />
        </div>
        <div>
          <Label htmlFor="quote-totals-card-conditions-generales">Conditions générales</Label>
          <Textarea
            id="quote-totals-card-conditions-generales"
            rows={2}
            value={conditions}
            onChange={(e) => onConditionsChange(e.target.value)}
          />
        </div>
      </div>
      <div className="space-y-2 text-sm bg-muted/40 rounded-lg p-4">
        <div className="flex justify-between">
          <span>Sous-total HT</span>
          <span>{formatTND(totals.subtotal)}</span>
        </div>
        <div className="flex justify-between text-muted-foreground">
          <span>Remise</span>
          <span>-{formatTND(discount)}</span>
        </div>
        <div className="flex justify-between text-muted-foreground">
          <span>Transport + Pose</span>
          <span>{formatTND(Number(transport) + Number(installation))}</span>
        </div>
        <div className="flex justify-between text-muted-foreground">
          <span>TVA ({taxRate ?? defaultTaxRate ?? "?"}%)</span>
          <span>{formatTND(totals.taxAmount)}</span>
        </div>
        <div className="flex justify-between text-lg font-semibold font-display pt-2 border-t mt-2">
          <span>Total TTC</span>
          <span className="text-accent">{formatTND(totals.total)}</span>
        </div>
      </div>
    </div>
  );
}
