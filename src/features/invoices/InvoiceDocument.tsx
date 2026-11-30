/**
 * InvoiceDocument — printable invoice card.
 * Wrap this component in a <div className="print-area"> on the invoice detail page.
 */
import { formatTND, formatDate, PRODUCT_TYPES, UNITS } from "@/shared/lib/format";
import { format } from "date-fns";

interface Company {
  name: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  rib?: string | null;
  bank_name?: string | null;
  payment_instructions?: string | null;
}

interface Customer {
  name: string | null;
  phone: string | null;
  whatsapp?: string | null;
  address?: string | null;
}

interface Payment {
  id: string;
  amount: number;
  paid_at: string;
  method: string | null;
  notes?: string | null;
}

interface QuoteLine {
  id: string;
  product_type: string;
  category: string;
  description: string | null;
  width: number;
  height: number;
  quantity: number;
  unit: string;
  unit_price: number;
  total: number;
}

interface Invoice {
  invoice_number: string | null;
  created_at: string;
  due_date: string | null;
  total: number;
  paid: number;
  balance: number;
  status: string;
  quotes?: {
    quote_number: string;
    subtotal?: number;
    discount?: number;
    transport?: number;
    installation?: number;
    tax_rate?: number;
    tax_amount?: number;
    quote_lines?: QuoteLine[];
  } | null;
  customers?: Customer | null;
}

interface Props {
  invoice: Invoice;
  company: Company | null;
  payments: Payment[];
}

const fmtD = (d: string | null | undefined) => (d ? format(new Date(d), "dd/MM/yyyy") : "—");

const STATUS_LABEL: Record<string, string> = {
  unpaid: "Non payée",
  partial: "Partiellement payée",
  paid: "Payée",
  overdue: "En retard",
};

export function InvoiceDocument({ invoice, company, payments }: Props) {
  const inv = invoice;
  const customer = inv.customers;
  const q = inv.quotes;
  const lines: QuoteLine[] = q?.quote_lines ?? [];
  const remaining = Number(inv.balance);
  const isOverdue =
    inv.status !== "paid" &&
    inv.due_date &&
    new Date(inv.due_date) < new Date(new Date().toDateString());
  const effectiveStatus = isOverdue ? "overdue" : inv.status;

  return (
    <div className="bg-white text-foreground p-8 space-y-6 text-sm font-sans">
      {/* Header */}
      <div className="flex justify-between items-start gap-6 flex-wrap">
        <div>
          <div className="text-2xl font-display font-semibold text-primary">
            {company?.name ?? "—"}
          </div>
          {company?.address && (
            <div className="text-xs text-muted-foreground whitespace-pre-line mt-1">
              {company.address}
            </div>
          )}
          <div className="text-xs text-muted-foreground mt-0.5">
            {company?.phone}
            {company?.email ? ` • ${company.email}` : ""}
          </div>
        </div>
        <div className="text-end">
          <div className="font-display font-semibold text-2xl">FACTURE</div>
          <div className="text-base font-semibold mt-1">
            {inv.invoice_number ?? "BROUILLON - non valable comme facture"}
          </div>
          {q?.quote_number && (
            <div className="text-xs text-muted-foreground">Réf. devis : {q.quote_number}</div>
          )}
          <div className="text-xs text-muted-foreground mt-1">Date : {fmtD(inv.created_at)}</div>
          {inv.due_date && (
            <div className={`text-xs font-medium mt-0.5 ${isOverdue ? "text-destructive" : ""}`}>
              Échéance : {fmtD(inv.due_date)}
            </div>
          )}
          <div
            className={`inline-block mt-2 text-xs px-2 py-0.5 rounded font-medium ${
              effectiveStatus === "paid"
                ? "bg-success/15 text-success"
                : effectiveStatus === "overdue"
                  ? "bg-destructive/15 text-destructive"
                  : effectiveStatus === "partial"
                    ? "bg-warning/15 text-warning"
                    : "bg-muted text-muted-foreground"
            }`}
          >
            {STATUS_LABEL[effectiveStatus] ?? effectiveStatus}
          </div>
        </div>
      </div>

      {/* Client info */}
      <div className="grid sm:grid-cols-2 gap-4">
        <div className="bg-muted/40 rounded-lg p-3">
          <div className="text-xs uppercase text-muted-foreground font-semibold mb-1">Client</div>
          <div className="font-semibold">{customer?.name ?? "—"}</div>
          {customer?.phone && <div className="text-xs text-muted-foreground">{customer.phone}</div>}
          {customer?.address && (
            <div className="text-xs text-muted-foreground">{customer.address}</div>
          )}
        </div>
        <div className="bg-muted/40 rounded-lg p-3">
          <div className="text-xs uppercase text-muted-foreground font-semibold mb-1">
            Récapitulatif
          </div>
          <div className="space-y-1">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Total TTC</span>
              <span className="font-semibold">{formatTND(inv.total)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Montant payé</span>
              <span className="text-success font-medium">{formatTND(inv.paid)}</span>
            </div>
            <div className="flex justify-between border-t pt-1 mt-1">
              <span className="font-semibold">Reste à payer</span>
              <span
                className={`font-semibold ${remaining === 0 ? "text-success" : isOverdue ? "text-destructive" : "text-foreground"}`}
              >
                {formatTND(remaining)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Line items from quote */}
      {lines.length > 0 && (
        <div>
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-primary text-primary-foreground">
                <th className="p-2 text-start">Désignation</th>
                <th className="p-2 text-end">Dim.</th>
                <th className="p-2 text-end">Qté</th>
                <th className="p-2 text-end">PU</th>
                <th className="p-2 text-end">Total</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.id} className="border-b">
                  <td className="p-2">
                    <div className="font-medium">
                      {PRODUCT_TYPES[l.product_type] ?? l.product_type}
                      {l.category ? ` — ${l.category}` : ""}
                    </div>
                    {l.description && (
                      <div className="text-xs text-muted-foreground">{l.description}</div>
                    )}
                  </td>
                  <td className="p-2 text-end text-xs text-muted-foreground">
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

          {/* Totals summary */}
          {q && (
            <div className="flex justify-end mt-4">
              <div className="w-full sm:w-72 text-sm space-y-1">
                {q.subtotal !== undefined && (
                  <div className="flex justify-between">
                    <span>Sous-total HT</span>
                    <span>{formatTND(q.subtotal)}</span>
                  </div>
                )}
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
                {q.tax_rate !== undefined && (
                  <div className="flex justify-between text-muted-foreground">
                    <span>TVA ({q.tax_rate}%)</span>
                    <span>{formatTND(q.tax_amount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-lg font-semibold font-display pt-2 border-t">
                  <span>Total TTC</span>
                  <span className="text-accent">{formatTND(inv.total)}</span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* If no lines, just show totals */}
      {lines.length === 0 && (
        <div className="border rounded-lg p-4">
          <div className="flex justify-between text-base font-semibold">
            <span>Montant total TTC</span>
            <span className="text-accent">{formatTND(inv.total)}</span>
          </div>
        </div>
      )}

      {/* Payment history */}
      {payments.length > 0 && (
        <div>
          <div className="text-xs uppercase text-muted-foreground font-semibold mb-2">
            Historique des paiements
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-muted/50">
                <th className="text-start p-2">Date</th>
                <th className="text-start p-2">Méthode</th>
                <th className="text-end p-2">Montant</th>
                <th className="text-start p-2">Note</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((p) => (
                <tr key={p.id} className="border-t">
                  <td className="p-2">{fmtD(p.paid_at)}</td>
                  <td className="p-2">{p.method ?? "—"}</td>
                  <td className="p-2 text-end font-medium text-success">{formatTND(p.amount)}</td>
                  <td className="p-2 text-muted-foreground">{p.notes ?? "—"}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t bg-muted/30 font-semibold">
                <td className="p-2" colSpan={2}>
                  Total encaissé
                </td>
                <td className="p-2 text-end">{formatTND(inv.paid)}</td>
                <td className="p-2 text-end">
                  Reste :{" "}
                  <span className={remaining === 0 ? "text-success" : "text-destructive"}>
                    {formatTND(remaining)}
                  </span>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {/* Payment instructions */}
      {(company?.rib || company?.bank_name || company?.payment_instructions) && (
        <div className="border-t pt-4 text-xs text-muted-foreground space-y-1">
          <div className="font-semibold text-foreground">Instructions de paiement</div>
          {company.bank_name && <div>Banque : {company.bank_name}</div>}
          {company.rib && <div>RIB : {company.rib}</div>}
          {company.payment_instructions && <div>{company.payment_instructions}</div>}
        </div>
      )}

      {/* Footer */}
      <div className="border-t pt-4 text-center text-xs text-muted-foreground">
        <div className="font-semibold text-foreground">{company?.name}</div>
        {company?.address && <div>{company.address}</div>}
        {company?.phone && (
          <div>
            {company.phone}
            {company?.email ? ` — ${company.email}` : ""}
          </div>
        )}
        <div className="mt-2">Merci pour votre confiance.</div>
      </div>
    </div>
  );
}
