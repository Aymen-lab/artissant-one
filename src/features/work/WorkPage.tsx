import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/shared/components";
import { formatTND } from "@/shared/lib/format";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";
import { fetchAcceptedQuoteCases } from "@/features/quotes/quotes.api";
import {
  deriveQuoteWorkflow,
  normalizeWorkStatus,
  QUOTE_WORK_STATUS_LABELS,
  type QuoteWorkStatus,
} from "@/features/quotes/quote-workflow";
import { matchesWorkFilter, type WorkFilter } from "./work-filters";
import { CalendarDays, FileText, Hammer, Search, WalletCards } from "lucide-react";

const FILTERS: { value: WorkFilter; label: string }[] = [
  { value: "all", label: "Tous" },
  { value: "start", label: "A demarrer" },
  { value: "production", label: "En production" },
  { value: "install", label: "Pose prevue" },
  { value: "completed", label: "Termines" },
];

const STATUS_CLASS: Record<QuoteWorkStatus, string> = {
  not_started: "border-slate-300 bg-slate-100 text-slate-700",
  materials_purchase: "border-warning/30 bg-warning/15 text-warning",
  in_production: "border-warning/30 bg-warning/15 text-warning",
  ready: "border-primary/20 bg-primary/10 text-primary",
  installation_scheduled: "border-primary/20 bg-primary/10 text-primary",
  completed: "border-success/30 bg-success/15 text-success",
  cancelled: "border-destructive/30 bg-destructive/10 text-destructive",
};

function fmtDate(value?: string | null) {
  return value ? new Date(value).toLocaleDateString("fr-FR") : "-";
}

function pct(part: number, total: number) {
  return total > 0 ? Math.min(100, Math.max(0, (part / total) * 100)) : 0;
}

export function WorkPage() {
  const { profile } = useAuth();
  const cid = profile?.company_id;
  const nav = useNavigate();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<WorkFilter>("all");

  const { data: cases = [], isLoading } = useQuery({
    queryKey: ["quote-work-cases", cid],
    enabled: !!cid,
    queryFn: () => fetchAcceptedQuoteCases(cid!),
  });

  const enriched = useMemo(
    () =>
      cases.map((item) => {
        const workStatus = normalizeWorkStatus(item.quote.work_status);
        const workflow = deriveQuoteWorkflow({
          quoteStatus: item.quote.status,
          workStatus,
          plannedInstallationDate: item.quote.planned_installation_date,
          quoteLines: item.lines,
          deposits: item.deposits,
          deliveryNotes: item.deliveryNotes,
          invoice: item.invoice,
        });

        return { ...item, workStatus, workflow };
      }),
    [cases],
  );

  const counts = useMemo(
    () =>
      FILTERS.reduce(
        (acc, item) => ({
          ...acc,
          [item.value]: enriched.filter((row) => matchesWorkFilter(row.workStatus, item.value))
            .length,
        }),
        {} as Record<WorkFilter, number>,
      ),
    [enriched],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enriched.filter((row) => {
      const quote = row.quote;
      const textMatches =
        !q ||
        quote.quote_number?.toLowerCase().includes(q) ||
        quote.project_name?.toLowerCase().includes(q) ||
        quote.customers?.name?.toLowerCase().includes(q);

      return textMatches && matchesWorkFilter(row.workStatus, filter);
    });
  }, [enriched, filter, search]);

  return (
    <div className="mx-auto w-full max-w-[1540px] space-y-4 bg-muted/30 p-3 sm:p-6 lg:p-8">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="font-display text-2xl font-black tracking-tight">Travaux</h1>
          <p className="text-sm text-muted-foreground">
            Les devis acceptes a fabriquer, livrer ou poser.
          </p>
        </div>
        <Link to="/quotes">
          <Button variant="outline" className="w-full lg:w-auto">
            <FileText className="mr-2 size-4" />
            Voir les devis
          </Button>
        </Link>
      </div>

      <div className="grid gap-2 lg:grid-cols-[minmax(280px,420px)_1fr]">
        <div className="relative">
          <Search className="absolute left-4 top-1/2 size-[18px] -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Rechercher un client ou un travail..."
            className="h-11 rounded-[11px] bg-card pl-11 shadow-sm"
          />
        </div>
        <div className="flex gap-1 overflow-x-auto rounded-[11px] bg-muted p-1">
          {FILTERS.map((item) => (
            <Button
              key={item.value}
              type="button"
              variant={filter === item.value ? "secondary" : "ghost"}
              size="sm"
              onClick={() => setFilter(item.value)}
              className="h-9 shrink-0 rounded-[8px] px-3 text-xs font-extrabold"
            >
              {item.label}
              {counts[item.value] > 0 && (
                <span className="ml-2 rounded-full bg-background px-1.5 py-0.5 text-[10px]">
                  {counts[item.value]}
                </span>
              )}
            </Button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <div className="grid gap-3 lg:grid-cols-3">
          {[0, 1, 2].map((item) => (
            <Skeleton key={item} className="h-64 rounded-[15px]" />
          ))}
        </div>
      ) : cases.length === 0 ? (
        <EmptyState
          className="rounded-[15px] border bg-card p-10 text-center text-sm text-muted-foreground shadow-sm"
          title="Aucun travail en cours"
          description="Les devis acceptes apparaitront ici sans creer de dossier separe."
          action={
            <Link to="/quotes">
              <Button size="sm" variant="outline">
                Voir les devis
              </Button>
            </Link>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          className="rounded-[15px] border bg-card p-10 text-center text-sm text-muted-foreground shadow-sm"
          description={
            filter === "completed"
              ? "Aucun travail termine ne correspond a ce filtre."
              : "Aucun travail ne correspond a votre recherche."
          }
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map(({ quote, invoice, workflow, workStatus }) => {
            const deliveryPercent = pct(
              workflow.confirmedDeliveredQuantity,
              workflow.orderedQuantity,
            );
            const depositPercent = pct(workflow.depositTotal, Number(quote.total || 0));

            return (
              <article
                key={quote.id}
                role="button"
                tabIndex={0}
                onClick={() =>
                  nav({
                    to: "/quotes/$id",
                    params: { id: quote.id },
                    search: { from: "work", tab: "work" } as never,
                  })
                }
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    nav({
                      to: "/quotes/$id",
                      params: { id: quote.id },
                      search: { from: "work", tab: "work" } as never,
                    });
                  }
                }}
                className="grid min-h-[270px] cursor-pointer gap-4 rounded-[15px] border bg-card p-[18px] shadow-sm transition-all hover:-translate-y-px hover:bg-muted/20 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
              >
                <div className="flex min-w-0 items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="truncate text-lg font-black leading-tight">
                      {quote.customers?.name ?? "Client non renseigne"}
                    </h2>
                    <p className="truncate text-sm font-semibold text-muted-foreground">
                      {quote.project_name || "Projet sans titre"}
                    </p>
                    <p className="mt-2 text-xs text-muted-foreground">
                      {quote.quote_number} - Accepte le {fmtDate(quote.updated_at)}
                    </p>
                  </div>
                  <Badge className={cn("shrink-0 border text-[11px]", STATUS_CLASS[workStatus])}>
                    {QUOTE_WORK_STATUS_LABELS[workStatus]}
                  </Badge>
                </div>

                <div className="rounded-[12px] bg-muted/50 p-3">
                  <div className="flex items-center gap-3">
                    <div className="grid size-10 place-items-center rounded-[10px] bg-accent/15 text-accent">
                      <Hammer className="size-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-extrabold">{workflow.recommendedAction}</div>
                      <div className="text-xs text-muted-foreground">
                        {quote.planned_installation_date
                          ? `Pose prevue le ${fmtDate(quote.planned_installation_date)}`
                          : "Aucune date de pose prevue"}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-xs">
                  <Metric label="Acompte" value={`${formatTND(workflow.depositTotal)}`} />
                  <Metric
                    label="Livraison"
                    value={`${workflow.confirmedDeliveredQuantity}/${workflow.orderedQuantity}`}
                  />
                  <Metric
                    label="Facture"
                    value={invoice ? invoice.invoice_number : "Non creee"}
                    tone={invoice ? "success" : "warning"}
                  />
                </div>

                <div className="grid gap-2 text-xs">
                  <Progress value={depositPercent} className="h-[7px]" />
                  <div className="flex items-center justify-between gap-3 text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <WalletCards className="size-3.5" />
                      Total {formatTND(quote.total)}
                    </span>
                    <span>{Math.round(depositPercent)}% acompte</span>
                  </div>
                  <Progress value={deliveryPercent} className="h-[7px] [&>div]:bg-success" />
                  <div className="flex items-center justify-between gap-3 text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <CalendarDays className="size-3.5" />
                      Livraison confirmee
                    </span>
                    <span>{Math.round(deliveryPercent)}%</span>
                  </div>
                </div>

                <Button className="h-10 rounded-[10px] text-xs font-extrabold">
                  Ouvrir le suivi
                </Button>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Metric({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "success" | "warning";
}) {
  return (
    <div className="min-w-0 rounded-[10px] border bg-background p-2">
      <div className="text-[10px] font-extrabold uppercase text-muted-foreground">{label}</div>
      <div
        className={cn(
          "mt-1 truncate font-black",
          tone === "success" && "text-success",
          tone === "warning" && "text-warning",
        )}
      >
        {value}
      </div>
    </div>
  );
}
