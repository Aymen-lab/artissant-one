import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatTND } from "@/shared/lib/format";
import { format } from "date-fns";
import { Ban, Pencil, Plus } from "lucide-react";
import type { PaymentRecord } from "./PaymentDialog";

const FOLLOWUP_STATUS: Record<string, string> = {
  new: "Nouveau",
  waiting: "En attente",
  promise: "Promesse",
  partial: "Partiel",
  escalated: "Escalade",
  closed: "Cloture",
};

const fmtD = (d: string | null | undefined) => (d ? format(new Date(d), "dd/MM/yyyy") : "-");

type PaymentHistoryProps = {
  payments: PaymentRecord[];
  followups: any[];
  invoicePaid: number;
  remaining: number;
  isFullyPaid: boolean;
  readOnly?: boolean;
  onAddPayment: () => void;
  onEditPayment: (payment: PaymentRecord) => void;
  onDeletePayment: (payment: PaymentRecord) => void;
};

export function PaymentHistory({
  payments,
  followups,
  invoicePaid,
  remaining,
  isFullyPaid,
  readOnly = false,
  onAddPayment,
  onEditPayment,
  onDeletePayment,
}: PaymentHistoryProps) {
  return (
    <>
      <Card className="no-print">
        <CardContent className="p-0">
          <div className="p-4 border-b font-medium text-sm flex items-center justify-between">
            <span>Historique des paiements</span>
            {!isFullyPaid && !readOnly && (
              <Button size="sm" variant="outline" onClick={onAddPayment}>
                <Plus className="size-4 mr-1" />
                Ajouter
              </Button>
            )}
          </div>
          {payments.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">
              Aucun paiement enregistre pour cette facture.
              {!isFullyPaid && !readOnly && (
                <div className="mt-3">
                  <Button size="sm" onClick={onAddPayment}>
                    <Plus className="size-4 mr-1" />
                    Enregistrer un paiement
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/40 text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="text-left p-3">Date</th>
                    <th className="text-left p-3">Methode</th>
                    <th className="text-right p-3">Montant</th>
                    <th className="text-left p-3">Note</th>
                    <th className="text-right p-3">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((p) => {
                    const isVoided = !!p.voided_at;
                    return (
                      <tr key={p.id} className={`border-t ${isVoided ? "opacity-65" : ""}`}>
                        <td className="p-3">{fmtD(p.paid_at)}</td>
                        <td className="p-3">{p.method ?? "-"}</td>
                        <td
                          className={`p-3 text-right font-medium ${
                            isVoided ? "text-muted-foreground line-through" : "text-success"
                          }`}
                        >
                          {formatTND(p.amount)}
                          {isVoided && (
                            <div className="text-[11px] text-muted-foreground">Annule</div>
                          )}
                        </td>
                        <td className="p-3 text-muted-foreground">
                          {isVoided ? p.void_reason || "Paiement annule" : p.notes || "-"}
                        </td>
                        <td className="p-3 text-right">
                          {!readOnly && !isVoided && (
                            <div className="inline-flex gap-1">
                              <button
                                className="size-8 grid place-items-center rounded hover:bg-muted"
                                onClick={() => onEditPayment(p)}
                              >
                                <Pencil className="size-4" />
                              </button>
                              <button
                                className="size-8 grid place-items-center rounded hover:bg-muted text-destructive"
                                onClick={() => onDeletePayment(p)}
                                title="Annuler ce paiement"
                              >
                                <Ban className="size-4" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t bg-muted/30 font-medium">
                    <td className="p-3" colSpan={2}>
                      Total actif paye
                    </td>
                    <td className="p-3 text-right text-success">{formatTND(invoicePaid)}</td>
                    <td className="p-3 text-muted-foreground text-xs">Reste a payer</td>
                    <td className="p-3 text-right font-bold">
                      <span className={remaining === 0 ? "text-success" : "text-destructive"}>
                        {formatTND(remaining)}
                      </span>
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="no-print">
        <CardContent className="p-0">
          <div className="p-4 border-b font-medium text-sm">Historique des relances</div>
          {followups.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">
              Aucune relance enregistree pour cette facture.
            </div>
          ) : (
            <div className="divide-y">
              {followups.map((f: any) => (
                <div key={f.id} className="p-3 text-sm flex gap-3">
                  <div className="text-muted-foreground w-24 shrink-0">{fmtD(f.created_at)}</div>
                  <div className="w-28 shrink-0">
                    <Badge variant="secondary">{FOLLOWUP_STATUS[f.status] ?? f.status}</Badge>
                  </div>
                  <div className="flex-1 text-muted-foreground truncate">
                    {(f.message ?? "").slice(0, 80)}
                    {(f.message?.length ?? 0) > 80 ? "..." : ""}
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="p-3 border-t text-right">
            <Link to="/follow-ups" className="text-sm text-primary hover:underline">
              Voir toutes les relances
            </Link>
          </div>
        </CardContent>
      </Card>
    </>
  );
}
