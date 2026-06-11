import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { AlertCircle, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useAuth } from "@/hooks/use-auth";
import { fetchQuoteCustomers, getQuoteWithLines, updateQuoteWithLines } from "./quotes.api";
import { QuoteForm } from "./QuoteForm";
import type { QuoteFormValues } from "./quote.types";

export function EditQuotePage({ quoteId }: { quoteId: string }) {
  const { profile, loading: authLoading } = useAuth();
  const cid = profile?.company_id;
  const qc = useQueryClient();

  const { data: customers = [] } = useQuery({
    queryKey: ["customers", cid],
    enabled: !!cid,
    queryFn: async () => fetchQuoteCustomers(cid!),
  });

  const {
    data: quote,
    isLoading: quoteLoading,
    isError,
    error,
  } = useQuery({
    queryKey: ["quote-edit", quoteId],
    enabled: !!cid,
    queryFn: async () => getQuoteWithLines(quoteId),
  });

  if (authLoading || quoteLoading) {
    return <div className="text-muted-foreground p-4">Chargement du devis...</div>;
  }

  if (!cid) {
    return (
      <div className="space-y-3 p-4">
        <p className="font-medium">Profil entreprise introuvable.</p>
        <p className="text-sm text-muted-foreground">
          Reconnectez-vous ou terminez la configuration de votre entreprise avant de modifier un
          devis.
        </p>
        <Button asChild variant="outline">
          <Link to="/quotes">Retour aux devis</Link>
        </Button>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="space-y-3 p-4">
        <p className="font-medium">Impossible de charger le devis.</p>
        <p className="text-sm text-muted-foreground">
          {error instanceof Error ? error.message : "Une erreur inconnue est survenue."}
        </p>
        <Button asChild variant="outline">
          <Link to="/quotes">Retour aux devis</Link>
        </Button>
      </div>
    );
  }

  if (!quote) return <div className="text-muted-foreground p-4">Devis introuvable</div>;

  if (quote.archivedAt) {
    return (
      <BlockedEdit
        title="Ce devis est archive"
        description="Les devis archives restent consultables, mais ne peuvent plus etre modifies."
        quoteId={quoteId}
      />
    );
  }

  if (quote.hasInvoice) {
    return (
      <BlockedEdit
        title="Ce devis est déjà facturé"
        description="Les devis déjà convertis en facture ne peuvent pas être modifiés."
        quoteId={quoteId}
      />
    );
  }

  if (quote.status === "accepted") {
    return (
      <BlockedEdit
        title="Ce devis est accepté"
        description="Pour ne pas casser la création de facture, les devis acceptés ne sont pas modifiables dans cette étape."
        quoteId={quoteId}
      />
    );
  }

  const submit = async (values: QuoteFormValues) => {
    const updated = await updateQuoteWithLines({ quoteId, values });
    qc.invalidateQueries({ queryKey: ["quote", quoteId] });
    qc.invalidateQueries({ queryKey: ["quote-edit", quoteId] });
    qc.invalidateQueries({ queryKey: ["quotes"] });
    qc.invalidateQueries({ queryKey: ["dashboard-actions", cid] });
    return updated;
  };

  return (
    <div className="space-y-5">
      <Link
        to="/quotes/$id"
        params={{ id: quoteId }}
        className="inline-flex items-center text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4 mr-1" />
        Retour au devis
      </Link>
      <QuoteForm
        mode="edit"
        companyId={cid}
        customers={customers}
        initialValues={quote}
        onSubmit={submit}
      />
    </div>
  );
}

function BlockedEdit({
  title,
  description,
  quoteId,
}: {
  title: string;
  description: string;
  quoteId: string;
}) {
  return (
    <Card className="max-w-xl">
      <CardContent className="p-6 space-y-4">
        <div className="flex gap-3">
          <AlertCircle className="size-5 text-warning shrink-0 mt-0.5" />
          <div>
            <h1 className="font-semibold">{title}</h1>
            <p className="text-sm text-muted-foreground mt-1">{description}</p>
          </div>
        </div>
        <Button asChild variant="outline">
          <Link to="/quotes/$id" params={{ id: quoteId }}>
            Retour au devis
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}
