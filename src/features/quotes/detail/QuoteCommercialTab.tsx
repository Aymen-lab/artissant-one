import { Link } from "@tanstack/react-router";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { QUOTE_STATE, stateToken } from "@/shared/lib/state-tokens";
import { formatTND, PRODUCT_TYPES, UNITS } from "@/shared/lib/format";
import { Archive, Copy, FileText, GitBranch, Info, MoreHorizontal, Printer } from "lucide-react";
import type { QuoteStatus } from "../quote-status";
import type { QuoteRef, QuoteType } from "../quote.types";
import type { QuoteCapabilities } from "../quote-capabilities";

export function QuoteCommercialTab({
  q,
  lines,
  status,
  quoteType,
  capabilities,
  childAmendments,
  onDuplicate,
  onAmendment,
  onArchive,
  onPrint,
}: {
  q: any;
  lines: any[];
  status: QuoteStatus;
  quoteType: QuoteType;
  capabilities: QuoteCapabilities;
  childAmendments: QuoteRef[];
  onDuplicate: () => void;
  onAmendment: () => void;
  onArchive: () => void;
  onPrint: () => void;
}) {
  return (
    <div className="space-y-3">
      <section className="rounded-sm border bg-card p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <div className="grid size-11 shrink-0 place-items-center rounded-sm bg-primary/10 text-primary">
              <FileText className="size-5" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-base font-semibold">{q.quote_number}</div>
              <div className="text-xs text-muted-foreground">
                {stateToken(QUOTE_STATE, status).label} · {versionLabel(quoteType)}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={onPrint}>
              <Printer className="me-2 size-4" />
              Imprimer / PDF
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label="Actions document">
                  <MoreHorizontal className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={onDuplicate}>
                  <Copy className="me-2 size-4" />
                  Dupliquer
                </DropdownMenuItem>
                <DropdownMenuItem disabled={!capabilities.canCreateAmendment} onClick={onAmendment}>
                  <GitBranch className="me-2 size-4" />
                  Créer un avenant
                </DropdownMenuItem>
                <DropdownMenuItem disabled={!capabilities.canArchiveQuote} onClick={onArchive}>
                  <Archive className="me-2 size-4" />
                  Archiver
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        <div className="mt-4 overflow-hidden rounded-sm border">
          <div className="grid grid-cols-[1.35fr_.7fr_.55fr_.65fr] gap-3 bg-muted/50 px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.06em] text-muted-foreground max-sm:grid-cols-[1.35fr_.55fr_.65fr]">
            <div>Désignation</div>
            <div className="max-sm:hidden">Dimensions</div>
            <div className="text-end">Quantité</div>
            <div className="text-end">Total</div>
          </div>
          {lines.map((line) => (
            <div
              key={line.id}
              className="grid grid-cols-[1.35fr_.7fr_.55fr_.65fr] gap-3 border-t px-3 py-3 text-sm max-sm:grid-cols-[1.35fr_.55fr_.65fr]"
            >
              <div className="min-w-0">
                <div className="truncate font-semibold">
                  {PRODUCT_TYPES[line.product_type] ?? line.product_type}
                  {line.category ? ` · ${line.category}` : ""}
                </div>
                {line.description && (
                  <div className="mt-1 truncate text-xs text-muted-foreground">
                    {line.description}
                  </div>
                )}
              </div>
              <div className="text-end text-xs text-muted-foreground max-sm:hidden">
                {formatDimensions(line)}
              </div>
              <div className="text-end text-sm">
                {line.quantity} {UNITS[line.unit] ?? line.unit}
              </div>
              <div className="text-end font-semibold">{formatTND(line.total)}</div>
            </div>
          ))}
        </div>

        <div className="mt-4 ms-auto w-full max-w-sm">
          <TotalRow label="Sous-total" value={q.subtotal} />
          {Number(q.discount || 0) > 0 && <TotalRow label="Remise" value={-Number(q.discount)} />}
          {Number(q.transport || 0) > 0 && <TotalRow label="Transport" value={q.transport} />}
          {Number(q.installation || 0) > 0 && <TotalRow label="Pose" value={q.installation} />}
          {Number(q.tax_amount || 0) > 0 && (
            <TotalRow label={`TVA ${q.tax_rate ?? ""}%`} value={q.tax_amount} />
          )}
          <div className="mt-2 flex justify-between border-t-2 border-foreground pt-2 text-sm font-semibold">
            <span>Total TTC</span>
            <span>{formatTND(q.total)}</span>
          </div>
        </div>

        {(q.customer_notes || q.internal_notes || q.conditions) && (
          <details className="mt-4 rounded-sm border bg-muted/25 p-3 text-sm">
            <summary className="cursor-pointer font-semibold">Notes et conditions</summary>
            <div className="mt-3 grid gap-3 text-muted-foreground">
              {q.customer_notes && <p className="whitespace-pre-line">{q.customer_notes}</p>}
              {q.internal_notes && (
                <p className="whitespace-pre-line">
                  <b className="text-foreground">Note interne (non imprimée) :</b>{" "}
                  {q.internal_notes}
                </p>
              )}
              {q.conditions && <p className="whitespace-pre-line">{q.conditions}</p>}
            </div>
          </details>
        )}
      </section>

      {status === "accepted" && (
        <div className="flex gap-3 rounded-sm border border-success/20 bg-success/5 p-3 text-sm text-success">
          <Info className="mt-0.5 size-4 shrink-0" />
          <div>
            Le devis accepté est verrouillé. Une modification commerciale doit passer par un
            avenant.
          </div>
        </div>
      )}

      {childAmendments.length > 0 && (
        <section className="rounded-sm border bg-card">
          <div className="flex items-center justify-between border-b px-4 py-3">
            <div className="text-sm font-semibold">Avenants</div>
            <Badge variant="secondary">{childAmendments.length}</Badge>
          </div>
          <div className="divide-y">
            {childAmendments.map((child) => (
              <Link
                key={child.id}
                to="/quotes/$id"
                params={{ id: child.id }}
                search={{ tab: "quote" } as never}
                className="flex items-center gap-3 px-4 py-3 text-sm hover:bg-muted/30"
              >
                <FileText className="size-4 text-warning" />
                <span className="flex-1 font-semibold">{child.quote_number}</span>
                <span className="font-semibold">{formatTND(child.total)}</span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function TotalRow({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="flex justify-between border-b py-1.5 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-semibold">{formatTND(value ?? 0)}</span>
    </div>
  );
}

function versionLabel(quoteType: QuoteType) {
  if (quoteType === "amendment") return "Avenant";
  if (quoteType === "duplicate") return "Copie";
  return "Version initiale";
}

function formatDimensions(line: any) {
  if (line.unit === "m2") return `${line.width ?? 0}×${line.height ?? 0}`;
  if (line.unit === "ml") return `${line.width ?? 0} m`;
  return "—";
}
