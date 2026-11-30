import { useQuery } from "@tanstack/react-query";
import { fetchInvoiceDetail, fetchInvoiceKpis, fetchInvoices } from "./invoices.api";

/** Invoices list for a company. Preserves the ["invoices", cid] query key. */
export function useInvoices(companyId: string | null | undefined) {
  return useQuery({
    queryKey: ["invoices", companyId],
    enabled: !!companyId,
    queryFn: () => fetchInvoices(companyId!),
  });
}

/** Aggregate detail for one invoice. Preserves the ["invoice", id] query key. */
export function useInvoiceDetail(invoiceId: string, companyId: string | null | undefined) {
  return useQuery({
    queryKey: ["invoice", invoiceId],
    enabled: !!companyId,
    queryFn: () => fetchInvoiceDetail(invoiceId, companyId!),
  });
}

export function useInvoiceKpis(companyId: string | null | undefined) {
  return useQuery({
    queryKey: ["invoice-kpis", companyId],
    enabled: !!companyId,
    queryFn: () => fetchInvoiceKpis(companyId!),
  });
}
