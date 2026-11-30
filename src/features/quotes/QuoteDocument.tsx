import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatDate, formatTND, PRODUCT_TYPES, UNITS } from "@/shared/lib/format";
import { QUOTE_STATUSES, type QuoteStatus } from "./quote-status";

type QuoteDocumentProps = {
  quote: any;
  lines: any[];
  company: any;
  status: QuoteStatus;
};

export function QuoteDocument({ quote: q, lines, company, status }: QuoteDocumentProps) {
  return (
    <Card className="print-area">
      <CardContent className="p-8 space-y-6">
        <div className="flex justify-between items-start gap-6 flex-wrap">
          <div>
            <div className="text-2xl font-display font-semibold text-primary">{company?.name}</div>
            <div className="text-xs text-muted-foreground whitespace-pre-line">
              {company?.address}
              <br />
              {company?.phone}
              {company?.email ? ` • ${company.email}` : ""}
            </div>
          </div>
          <div className="text-end">
            <div className="font-display font-semibold text-xl">DEVIS</div>
            <div className="text-sm">{q.quote_number}</div>
            <div className="text-xs text-muted-foreground">{formatDate(q.created_at)}</div>
            <Badge className="mt-2">{QUOTE_STATUSES[status]}</Badge>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-4 text-sm">
          <div className="bg-muted/40 rounded-lg p-3">
            <div className="text-xs uppercase text-muted-foreground mb-1">Client</div>
            <div className="font-semibold">{q.customers?.name}</div>
            <div className="text-xs">
              {q.customers?.phone}
              {q.customers?.whatsapp ? ` • ${q.customers.whatsapp}` : ""}
            </div>
            <div className="text-xs">{q.customers?.address}</div>
          </div>
          <div className="bg-muted/40 rounded-lg p-3">
            <div className="text-xs uppercase text-muted-foreground mb-1">Projet</div>
            <div className="font-semibold">{q.project_name || "—"}</div>
          </div>
        </div>

        <table className="w-full text-sm">
          <thead className="bg-primary text-primary-foreground">
            <tr>
              <th className="p-2 text-start">Désignation</th>
              <th className="p-2 text-end">Dim.</th>
              <th className="p-2 text-end">Qté</th>
              <th className="p-2 text-end">PU</th>
              <th className="p-2 text-end">Total</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l: any) => (
              <tr key={l.id} className="border-b">
                <td className="p-2">
                  <div className="font-medium">
                    {PRODUCT_TYPES[l.product_type] ?? l.product_type} — {l.category}
                  </div>
                  <div className="text-xs text-muted-foreground">{l.description}</div>
                </td>
                <td className="p-2 text-end text-xs">
                  {l.unit === "m2"
                    ? `${l.width}×${l.height}`
                    : l.unit === "ml"
                      ? `${l.width}m`
                      : "—"}
                </td>
                <td className="p-2 text-end">
                  {l.quantity} {UNITS[l.unit] ?? l.unit}
                </td>
                <td className="p-2 text-end">{formatTND(l.unit_price)}</td>
                <td className="p-2 text-end font-medium">{formatTND(l.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="flex justify-end">
          <div className="w-full sm:w-72 text-sm space-y-1">
            <div className="flex justify-between">
              <span>Sous-total HT</span>
              <span>{formatTND(q.subtotal)}</span>
            </div>
            {!!q.discount && (
              <div className="flex justify-between text-muted-foreground">
                <span>Remise</span>
                <span>-{formatTND(q.discount)}</span>
              </div>
            )}
            {!!q.transport && (
              <div className="flex justify-between text-muted-foreground">
                <span>Transport</span>
                <span>{formatTND(q.transport)}</span>
              </div>
            )}
            {!!q.installation && (
              <div className="flex justify-between text-muted-foreground">
                <span>Pose</span>
                <span>{formatTND(q.installation)}</span>
              </div>
            )}
            <div className="flex justify-between text-muted-foreground">
              <span>TVA ({q.tax_rate}%)</span>
              <span>{formatTND(q.tax_amount)}</span>
            </div>
            <div className="flex justify-between text-lg font-semibold font-display pt-2 border-t">
              <span>Total TTC</span>
              <span className="text-accent">{formatTND(q.total)}</span>
            </div>
          </div>
        </div>

        {(q.customer_notes || q.conditions || q.valid_until || q.advance_request_amount) && (
          <div className="text-xs text-muted-foreground space-y-2 pt-4 border-t">
            {q.customer_notes && (
              <div className="whitespace-pre-line">
                <b>Notes :</b> {q.customer_notes}
              </div>
            )}
            {q.advance_request_amount != null && Number(q.advance_request_amount) > 0 && (
              <div>
                <b>Acompte demandé à la commande :</b> {formatTND(q.advance_request_amount)}
              </div>
            )}
            {q.valid_until && (
              <div>
                <b>Valable jusqu'au :</b> {new Date(q.valid_until).toLocaleDateString("fr-FR")}
              </div>
            )}
            {q.conditions && (
              <div>
                <b>Conditions :</b> {q.conditions}
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
