import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { CalendarIcon } from "lucide-react";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { formatTND } from "@/shared/lib/format";
import { createPayment, updatePayment } from "./payments.api";
import { calculatePaymentCeiling } from "./payment-calculations";
import { useInvoicePayments } from "./useInvoicePayments";

export interface PaymentRecord {
  id: string;
  amount: number;
  paid_at: string;
  method: string | null;
  notes: string | null;
  voided_at?: string | null;
  void_reason?: string | null;
}

interface Props {
  invoice: { id: string; total: number; paid: number };
  payment?: PaymentRecord;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
}

const METHODS = ["Espèces", "Chèque", "Virement bancaire", "Traite", "Carte bancaire", "Autre"];

export function PaymentDialog({ invoice, payment, open, onOpenChange, onSuccess }: Props) {
  const { invalidateInvoicePayments } = useInvoicePayments(invoice.id);
  const isEdit = !!payment;
  const ceiling = calculatePaymentCeiling({
    invoiceTotal: Number(invoice.total),
    invoicePaid: Number(invoice.paid),
    editingPaymentAmount: isEdit ? Number(payment!.amount) : 0,
  });

  const [amount, setAmount] = useState<number>(0);
  const [paidAt, setPaidAt] = useState<Date>(new Date());
  const [method, setMethod] = useState<string>("Espèces");
  const [note, setNote] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (payment) {
      setAmount(Number(payment.amount));
      setPaidAt(new Date(payment.paid_at));
      setMethod(payment.method ?? "Espèces");
      setNote(payment.notes ?? "");
    } else {
      setAmount(Math.max(0, Number(invoice.total) - Number(invoice.paid)));
      setPaidAt(new Date());
      setMethod("Espèces");
      setNote("");
    }
    setError(null);
  }, [open, payment, invoice.total, invoice.paid]);

  const setQuickAmount = (val: number) => {
    setAmount(parseFloat(val.toFixed(3)));
    setError(null);
  };

  const validate = () => {
    if (!amount || amount <= 0) return "Le montant doit être supérieur à 0";
    if (amount > ceiling + 0.0001)
      return `Le montant dépasse le reste à payer (${formatTND(ceiling)})`;
    return null;
  };

  const save = async () => {
    const v = validate();
    if (v) return setError(v);
    setBusy(true);
    const paid_at = format(paidAt, "yyyy-MM-dd");
    try {
      if (isEdit) {
        await updatePayment({ id: payment!.id, amount, paid_at, method, notes: note });
      } else {
        await createPayment({ invoiceId: invoice.id, amount, paid_at, method, notes: note });
      }
      toast.success(isEdit ? "Modifié" : "Paiement enregistré");
      invalidateInvoicePayments();
      onSuccess?.();
      onOpenChange(false);
    } catch (error: any) {
      toast.error(error?.message || "Erreur lors de la sauvegarde");
    }
    setBusy(false);
  };

  const half = ceiling / 2;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Modifier le paiement" : "Enregistrer un paiement"}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <div>
            <Label htmlFor="payment-amount">Montant (TND)</Label>
            {/* Quick amount buttons */}
            {!isEdit && ceiling > 0 && (
              <div className="flex gap-2 mt-1.5 mb-2">
                <button
                  type="button"
                  onClick={() => setQuickAmount(ceiling)}
                  className={cn(
                    "flex-1 text-xs border rounded-md py-1.5 px-2 hover:bg-primary/10 hover:border-primary transition-colors",
                    Math.abs(amount - ceiling) < 0.001
                      ? "bg-primary/10 border-primary font-medium"
                      : "",
                  )}
                >
                  Solde restant
                  <br />
                  <span className="font-semibold">{formatTND(ceiling)}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setQuickAmount(half)}
                  className={cn(
                    "flex-1 text-xs border rounded-md py-1.5 px-2 hover:bg-muted transition-colors",
                    Math.abs(amount - half) < 0.001
                      ? "bg-muted border-foreground/30 font-medium"
                      : "",
                  )}
                >
                  50 %<br />
                  <span className="font-semibold">{formatTND(half)}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setQuickAmount(0)}
                  className="flex-1 text-xs border rounded-md py-1.5 px-2 hover:bg-muted transition-colors"
                >
                  Personnalisé
                </button>
              </div>
            )}
            <Input
              id="payment-amount"
              type="number"
              inputMode="decimal"
              step="0.001"
              min={0}
              max={ceiling}
              value={amount}
              aria-invalid={error ? true : undefined}
              aria-describedby="payment-amount-help"
              onChange={(e) => {
                setAmount(+e.target.value);
                setError(null);
              }}
            />
            {error && (
              <p id="payment-amount-help" role="alert" className="mt-1 text-[13px] text-red">
                {error}
              </p>
            )}
            {!error && (
              <p id="payment-amount-help" className="mt-1 text-[13px] text-muted-foreground">
                Reste à payer : <span className="font-medium">{formatTND(ceiling)}</span>
              </p>
            )}
          </div>
          <div>
            <Label htmlFor="payment-date">Date du paiement</Label>
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  id="payment-date"
                  variant="outline"
                  className={cn(
                    "w-full justify-start text-start font-normal",
                    !paidAt && "text-muted-foreground",
                  )}
                >
                  <CalendarIcon className="me-2 size-4" />
                  {paidAt ? format(paidAt, "dd/MM/yyyy", { locale: fr }) : "Sélectionner"}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar
                  mode="single"
                  selected={paidAt}
                  onSelect={(d) => d && setPaidAt(d)}
                  initialFocus
                  className={cn("p-3 pointer-events-auto")}
                />
              </PopoverContent>
            </Popover>
          </div>
          <div>
            <Label htmlFor="payment-methode">Méthode</Label>
            <Select value={method} onValueChange={setMethod}>
              <SelectTrigger id="payment-methode">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {METHODS.map((m) => (
                  <SelectItem key={m} value={m}>
                    {m}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="payment-note-optionnel">Note (optionnel)</Label>
            <Textarea
              id="payment-note-optionnel"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Annuler
          </Button>
          <Button onClick={save} disabled={busy}>
            {busy ? "Enregistrement…" : "Enregistrer"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
