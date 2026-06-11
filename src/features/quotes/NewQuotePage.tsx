import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { QuoteForm } from "./QuoteForm";
import { fetchQuoteCustomers } from "./quotes.api";

export function NewQuotePage() {
  const { profile, user } = useAuth();
  const cid = profile?.company_id;

  const { data: customers = [] } = useQuery({
    queryKey: ["customers", cid],
    enabled: !!cid,
    queryFn: async () => fetchQuoteCustomers(cid!),
  });

  return <QuoteForm companyId={cid} userId={user?.id} customers={customers} />;
}
