import { useQuery } from "@tanstack/react-query";
import {
  fetchCustomerDeliveryNotes,
  fetchDeliveryCandidates,
  fetchDeliveryNote,
  fetchDeliveryNotes,
  fetchInvoiceDeliveryNotes,
  fetchQuoteDeliveryCandidates,
  fetchQuoteDeliveryNotes,
} from "./delivery-notes.api";

export function useDeliveryNotes(companyId: string | null | undefined) {
  return useQuery({
    queryKey: ["delivery-notes", companyId],
    enabled: !!companyId,
    queryFn: () => fetchDeliveryNotes(companyId!),
  });
}

export function useDeliveryNote(id: string) {
  return useQuery({
    queryKey: ["delivery-note", id],
    queryFn: () => fetchDeliveryNote(id),
  });
}

export function useInvoiceDeliveryNotes(invoiceId: string) {
  return useQuery({
    queryKey: ["delivery-notes", "invoice", invoiceId],
    queryFn: () => fetchInvoiceDeliveryNotes(invoiceId),
  });
}

export function useQuoteDeliveryNotes(quoteId: string, enabled = true) {
  return useQuery({
    queryKey: ["delivery-notes", "quote", quoteId],
    enabled,
    queryFn: () => fetchQuoteDeliveryNotes(quoteId),
  });
}

export function useCustomerDeliveryNotes(customerId: string) {
  return useQuery({
    queryKey: ["delivery-notes", "customer", customerId],
    queryFn: () => fetchCustomerDeliveryNotes(customerId),
  });
}

export function useDeliveryCandidates(invoiceId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["delivery-candidates", invoiceId],
    enabled,
    queryFn: () => fetchDeliveryCandidates(invoiceId),
  });
}

export function useQuoteDeliveryCandidates(quoteId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["delivery-candidates", "quote", quoteId],
    enabled,
    queryFn: () => fetchQuoteDeliveryCandidates(quoteId),
  });
}
