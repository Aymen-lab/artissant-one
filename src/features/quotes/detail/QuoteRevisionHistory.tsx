import { useQuery } from "@tanstack/react-query";
import { FileText, History } from "lucide-react";
import { toast } from "sonner";
import { Amount } from "@/components/ui/money-card";
import { cn } from "@/lib/utils";
import {
  acceptanceEvidenceUrl,
  fetchQuoteRevisionHistory,
  type QuoteRevision,
} from "../quote-revisions.api";

const STATUS: Record<QuoteRevision["status"], { label: string; tone: string }> = {
  offered: { label: "Envoyée", tone: "border-amber/50 bg-amber-soft text-amber-ink" },
  accepted: { label: "Acceptée", tone: "border-teal/40 bg-teal-soft text-teal-ink" },
  rejected: { label: "Refusée", tone: "border-red/40 bg-red-soft text-red" },
  superseded: { label: "Remplacée", tone: "border-line bg-muted text-muted-foreground" },
  withdrawn: { label: "Retirée", tone: "border-line bg-muted text-muted-foreground" },
};

const METHOD: Record<string, string> = {
  whatsapp: "WhatsApp",
  email: "e-mail",
  in_person: "en main propre",
  printed: "imprimé",
  phone: "téléphone",
  signed_paper: "devis signé",
  other: "autre",
  legacy: "historique",
};

const fmt = (d: string | null | undefined) => (d ? new Date(d).toLocaleDateString("fr-FR") : "—");

export function useRevisionHistory(quoteId: string) {
  return useQuery({
    queryKey: ["quote-revisions", quoteId],
    queryFn: () => fetchQuoteRevisionHistory(quoteId),
  });
}

/** Banner on a draft that revises an offered version (T060). */
export function RevisionBanner({ quoteId, status }: { quoteId: string; status: string }) {
  const { data } = useRevisionHistory(quoteId);
  const last = data?.revisions.at(-1);
  if (status !== "draft" || !last) return null;
  return (
    <div className="flex gap-3 rounded-sm border border-amber/50 bg-amber-soft p-3 text-sm text-amber-ink">
      <History className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <p>
        Version R{data!.nextRevisionNo} en préparation. Le client a reçu R{last.revision_no} le{" "}
        {fmt(last.communicated_on)} : elle reste consultable ci-dessous tant que R
        {data!.nextRevisionNo} n'est pas envoyée.
      </p>
    </div>
  );
}

/** Every version sent to the customer, and the acceptance with its evidence (FR-028, FR-031). */
export function RevisionHistory({ quoteId }: { quoteId: string }) {
  const { data, isLoading } = useRevisionHistory(quoteId);
  if (isLoading || !data || data.revisions.length === 0) return null;
  const { revisions, acceptance } = data;

  const openEvidence = async (path: string) => {
    try {
      window.open(await acceptanceEvidenceUrl(path), "_blank", "noopener");
    } catch (e: any) {
      toast.error(e?.message ?? "Justificatif introuvable");
    }
  };

  return (
    <section aria-labelledby="revision-history" className="rounded-sm border border-line bg-paper">
      <h2 id="revision-history" className="section-title px-4 pb-2 pt-3.5">
        Versions envoyées
      </h2>
      <ol className="divide-y divide-line border-t border-line">
        {[...revisions].reverse().map((r) => {
          const accepted = acceptance && acceptance.revision_id === r.id ? acceptance : null;
          return (
            <li key={r.id} className="grid gap-1 px-4 py-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-display font-semibold">R{r.revision_no}</span>
                <span
                  className={cn(
                    "rounded-sm border px-1.5 py-0.5 text-[12px] font-medium",
                    STATUS[r.status]?.tone,
                  )}
                >
                  {STATUS[r.status]?.label ?? r.status}
                </span>
                <Amount value={Number(r.totals_ttc)} className="ms-auto text-base" />
              </div>
              <div className="text-muted-foreground">
                {r.backfilled
                  ? "Reprise de l'historique (avant suivi des versions)"
                  : `Envoyée le ${fmt(r.communicated_on)}${r.communicated_method ? ` par ${METHOD[r.communicated_method] ?? r.communicated_method}` : ""}`}
                {r.valid_until && ` · valable jusqu'au ${fmt(r.valid_until)}`}
                {r.status_reason && ` · ${r.status_reason}`}
              </div>
              {accepted && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-ink">
                  <span>
                    Acceptée le {fmt(accepted.acceptance_date)} par {accepted.accepting_person} (
                    {METHOD[accepted.method] ?? accepted.method})
                    {accepted.reconfirmed_on && ` · reconfirmée le ${fmt(accepted.reconfirmed_on)}`}
                  </span>
                  {accepted.evidence_path && (
                    <button
                      type="button"
                      onClick={() => openEvidence(accepted.evidence_path!)}
                      className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                    >
                      <FileText className="size-4" aria-hidden="true" />
                      Voir le justificatif
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
