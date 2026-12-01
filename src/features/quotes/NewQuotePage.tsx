import { useQuery } from "@tanstack/react-query";
import { useSearch } from "@tanstack/react-router";

import { useAuth } from "@/hooks/use-auth";
import { QuoteForm } from "./QuoteForm";
import { QUOTE_EDITOR_COPY as C } from "./quote-editor.copy";
import { fetchQuoteCustomers } from "./quotes.api";

/** Prototype "#/devis/nouveau" (optional `?c=` customer). */
export function NewQuotePage() {
  const { profile, user } = useAuth();
  const cid = profile?.company_id;
  const { c } = useSearch({ from: "/_app/quotes/new" });

  const { data: customers = [] } = useQuery({
    queryKey: ["customers", cid],
    enabled: !!cid,
    queryFn: async () => fetchQuoteCustomers(cid!),
  });

  return (
    <QuoteForm
      companyId={cid}
      userId={user?.id}
      customers={customers}
      defaultCustomerId={c}
      heading={C.newTitle}
      crumbs={[{ label: C.crumbQuotes, to: "/quotes" }, { label: C.newTitle }]}
      cancelTo={{ to: "/quotes" }}
    />
  );
}
