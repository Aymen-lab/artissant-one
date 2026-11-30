import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";
import { voidPayment } from "./payments.api";

export function useInvoicePayments(invoiceId: string) {
  const qc = useQueryClient();
  const { profile } = useAuth();
  const companyId = profile?.company_id;

  const invalidateInvoicePayments = () => {
    qc.invalidateQueries({ queryKey: ["invoices"] });
    qc.invalidateQueries({ queryKey: ["invoice", invoiceId] });
    qc.invalidateQueries({ queryKey: ["payments", invoiceId] });
    qc.invalidateQueries({ queryKey: ["invoice-pending", invoiceId] });
    qc.invalidateQueries({ queryKey: ["dashboard", companyId] });
    qc.invalidateQueries({ queryKey: ["dashboard-actions", companyId] });
  };

  const deletePayment = async (paymentId: string, reason?: string) => {
    try {
      await voidPayment(paymentId, reason);
      toast.success("Paiement annulé");
      invalidateInvoicePayments();
      return true;
    } catch (error: any) {
      toast.error(error?.message || "Erreur lors de l'annulation du paiement");
      return false;
    }
  };

  return { invalidateInvoicePayments, deletePayment };
}
