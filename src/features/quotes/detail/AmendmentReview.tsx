import { useQuery } from "@tanstack/react-query";
import { Amount } from "@/components/ui/money-card";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { UNITS } from "@/shared/lib/format";
import { subtractTnd } from "@/shared/lib/money";
import { diffAmendment, type ScopeLine } from "../amendment-diff";
import { fetchCurrentScopeQuoteId } from "../quotes.api";

type LineRow = {
  id: string;
  source_line_id: string | null;
  description: string | null;
  unit: string;
  width: number | null;
  height: number | null;
  width_mm: number | null;
  height_mm: number | null;
  length_mm: number | null;
  quantity: number;
  unit_price: number;
};

const toScope = (l: LineRow): ScopeLine => ({
  id: l.id,
  sourceLineId: l.source_line_id,
  description: l.description,
  unit: l.unit,
  widthMm: l.width_mm ?? (l.width != null ? Math.round(Number(l.width) * 1000) : null),
  heightMm: l.height_mm ?? (l.height != null ? Math.round(Number(l.height) * 1000) : null),
  lengthMm: l.length_mm,
  quantity: l.quantity,
  unitPrice: l.unit_price,
});

async function fetchReview(amendmentId: string, rootQuoteId: string) {
  const [amendment, root, amendmentLines] = await Promise.all([
    supabase
      .from("quotes")
      .select("total,tax_rate,discount,transport,installation,status")
      .eq("id", amendmentId)
      .single(),
    supabase.from("quotes").select("total,current_contract_amount").eq("id", rootQuoteId).single(),
    supabase.from("quote_lines").select("*").eq("quote_id", amendmentId).order("position"),
  ]);
  if (amendment.error) throw amendment.error;
  if (root.error) throw root.error;
  if (amendmentLines.error) throw amendmentLines.error;
  // The agreed scope this amendment was copied from (before it is accepted it is the current scope).
  const scopeId =
    amendment.data.status === "accepted" ? null : await fetchCurrentScopeQuoteId(rootQuoteId);
  const sourceIds = (amendmentLines.data ?? [])
    .map((l) => l.source_line_id)
    .filter(Boolean) as string[];
  const scope = scopeId
    ? await supabase.from("quote_lines").select("*").eq("quote_id", scopeId).order("position")
    : await supabase
        .from("quote_lines")
        .select("*")
        .in("id", sourceIds.length ? sourceIds : ["00000000-0000-0000-0000-000000000000"]);
  if (scope.error) throw scope.error;
  return {
    agreed: (scope.data ?? []) as unknown as LineRow[],
    proposed: (amendmentLines.data ?? []) as unknown as LineRow[],
    previousTotal: Number(root.data.current_contract_amount ?? root.data.total),
    resultingTotal: Number(amendment.data.total),
    taxRate: Number(amendment.data.tax_rate ?? 0),
    accepted: amendment.data.status === "accepted",
  };
}

/** "Vérifier l'avenant" (T078): what changes against the agreed scope, the net delta and the result. */
export function AmendmentReview({
  amendmentId,
  rootQuoteId,
}: {
  amendmentId: string;
  rootQuoteId: string;
}) {
  const { data } = useQuery({
    queryKey: ["amendment-review", amendmentId],
    queryFn: () => fetchReview(amendmentId, rootQuoteId),
  });
  if (!data) return null;

  const diff = diffAmendment({
    agreed: data.agreed.map(toScope),
    agreedTotals: { taxRate: data.taxRate },
    proposed: data.proposed.map(toScope),
    proposedTotals: { taxRate: data.taxRate },
  });
  const delta = data.accepted ? null : subtractTnd(data.resultingTotal, data.previousTotal);
  const label = (l: ScopeLine) =>
    `${l.description?.trim() || "Ligne"} · ${Number(l.quantity)} × ${UNITS[l.unit] ?? l.unit}`;

  return (
    <section
      aria-labelledby="amendment-review"
      className="rounded-sm border-[1.5px] border-ink bg-paper p-4"
    >
      <h2 id="amendment-review" className="section-title">
        Vérifier l'avenant
      </h2>
      <ul className="mt-3 grid gap-1.5 text-sm">
        {diff.added.map((l) => (
          <li key={l.id} className="flex gap-2">
            <span className="w-20 shrink-0 font-medium text-teal-ink">Ajout</span>
            <span className="min-w-0 truncate">{label(l)}</span>
          </li>
        ))}
        {diff.removed.map((l) => (
          <li key={l.id} className="flex gap-2">
            <span className="w-20 shrink-0 font-medium text-red">Retrait</span>
            <span className="min-w-0 truncate line-through">{label(l)}</span>
          </li>
        ))}
        {diff.changed.map((c) => (
          <li key={c.after.id} className="flex gap-2">
            <span className="w-20 shrink-0 font-medium text-amber-ink">Modifié</span>
            <span className="min-w-0 truncate">
              {label(c.after)} ({c.changes.map((ch) => String(ch.field)).join(", ")})
            </span>
          </li>
        ))}
        {diff.added.length + diff.removed.length + diff.changed.length === 0 && (
          <li className="text-muted-foreground">
            Aucune ligne modifiée (seules les remises, transport ou pose peuvent différer).
          </li>
        )}
      </ul>
      <dl className="mt-4 grid grid-cols-[1fr_auto] gap-y-1 border-t border-line pt-3 text-sm">
        <dt>Contrat actuel</dt>
        <dd className="text-end">
          <Amount value={data.previousTotal} />
        </dd>
        {delta != null && (
          <>
            <dt>Écart</dt>
            <dd className={cn("text-end font-semibold", delta < 0 ? "text-red" : "text-teal-ink")}>
              {delta > 0 ? "+ " : delta < 0 ? "− " : ""}
              <Amount value={Math.abs(delta)} />
            </dd>
          </>
        )}
        <dt className="font-semibold">
          {data.accepted ? "Contrat après avenant" : "Nouveau total si accepté"}
        </dt>
        <dd className="text-end font-semibold">
          <Amount value={data.resultingTotal} />
        </dd>
      </dl>
    </section>
  );
}
