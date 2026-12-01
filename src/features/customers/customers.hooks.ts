import { useQuery } from "@tanstack/react-query";
import { fetchCustomerListFigures, fetchCustomers, fetchCustomerWorkspace } from "./customers.api";

/** Customers list for a company. */
export function useCustomers(companyId: string | null | undefined) {
  return useQuery({
    queryKey: ["customers", companyId],
    enabled: !!companyId,
    queryFn: () => fetchCustomers(companyId!),
  });
}

/** Quote and invoice figures for the Clients list columns. */
export function useCustomerListFigures(companyId: string | null | undefined) {
  return useQuery({
    queryKey: ["customers", companyId, "figures"],
    enabled: !!companyId,
    queryFn: () => fetchCustomerListFigures(companyId!),
  });
}

/** Aggregate workspace for a single customer. */
export function useCustomerWorkspace(customerId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["customer", customerId],
    enabled,
    queryFn: () => fetchCustomerWorkspace(customerId),
  });
}
