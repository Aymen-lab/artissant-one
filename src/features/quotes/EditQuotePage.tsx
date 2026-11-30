import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Lock } from "lucide-react";
import { usePageHeader } from "@/shared/components";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useAuth } from "@/hooks/use-auth";
import { fetchQuoteCustomers, getQuoteWithLines, updateQuoteWithLines } from "./quotes.api";
import { toast } from "sonner";
import { QuoteForm } from "./QuoteForm";
import { startQuoteRevision } from "./quote-revisions.api";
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

  usePageHeader({
    title: "Modifier le devis",
    back: { to: "/quotes/$id", params: { id: quoteId }, label: "Retour au devis" },
  });

  if (authLoading || quoteLoading) {
    return (
      <div className="text-muted-foreground p-4" role="status">
        Chargement du devis…
      </div>
    );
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
        title="Ce devis est archivé"
        description="Les devis archivés restent consultables, mais ne peuvent plus être modifiés."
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
        description="Le devis accepté est verrouillé. Une modification commerciale passe par un avenant depuis la fiche du devis."
        quoteId={quoteId}
      />
    );
  }

  if (quote.status !== "draft") {
    const reopen = async () => {
      try {
        await startQuoteRevision(quoteId);
        qc.invalidateQueries({ queryKey: ["quote", quoteId] });
        await qc.invalidateQueries({ queryKey: ["quote-edit", quoteId] });
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Impossible de créer une nouvelle version");
      }
    };
    return (
      <BlockedEdit
        title="Ce devis a déjà été envoyé"
        description="La version envoyée reste figée. Créez une nouvelle version pour la modifier ; vous l'enverrez ensuite au client."
        quoteId={quoteId}
        action={{ label: "Créer une nouvelle version", run: reopen }}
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
  action,
}: {
  title: string;
  description: string;
  quoteId: string;
  action?: { label: string; run: () => void };
}) {
  return (
    <Card className="max-w-xl border-[1.5px] border-dashed border-line-strong bg-ground">
      <CardContent className="space-y-4 p-5">
        <div className="flex gap-3">
          <Lock className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <div>
            <h2 className="font-sans text-base font-semibold">{title}</h2>
            <p className="text-sm text-muted-foreground mt-1">{description}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {action && <Button onClick={action.run}>{action.label}</Button>}
          <Button asChild variant="outline">
            <Link to="/quotes/$id" params={{ id: quoteId }}>
              Retour au devis
            </Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
