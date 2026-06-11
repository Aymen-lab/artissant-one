import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { deletePayment as deletePaymentApi } from "./payments.api";

export function useInvoicePayments(invoiceId: string) {
  const qc = useQueryClient();

  const invalidateInvoicePayments = () => {
    qc.invalidateQueries({ queryKey: ["invoices"] });
    qc.invalidateQueries({ queryKey: ["invoice", invoiceId] });
    qc.invalidateQueries({ queryKey: ["payments", invoiceId] });
  };

  const deletePayment = async (paymentId: string) => {
    const { error } = await deletePaymentApi(paymentId);
    if (error) {
      toast.error(error.message);
      return false;
    }
    toast.success("Paiement supprimé");
    invalidateInvoicePayments();
    return true;
  };

  return { invalidateInvoicePayments, deletePayment };
}
