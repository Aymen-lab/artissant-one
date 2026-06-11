import { useQuery } from "@tanstack/react-query";
import { fetchCustomers, fetchCustomerWorkspace } from "./customers.api";

/** Customers list for a company. */
export function useCustomers(companyId: string | null | undefined) {
  return useQuery({
    queryKey: ["customers", companyId],
    enabled: !!companyId,
    queryFn: () => fetchCustomers(companyId!),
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
