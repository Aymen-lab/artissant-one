import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/shared/components";
import { formatTND, formatDate } from "@/shared/lib/format";
import { cn } from "@/lib/utils";
import { Archive, Copy, FileText, Hammer, MoreHorizontal, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { duplicateQuote, fetchQuotes } from "./quotes.api";
import { QUOTE_WORK_STATUS_LABELS, normalizeWorkStatus } from "./quote-workflow";
import {
  getPrimaryQuoteListAction,
  matchesQuoteListFilter,
  type QuoteListFilter,
} from "./quote-list-helpers";

type QuoteListItem = Awaited<ReturnType<typeof fetchQuotes>>[number];

const STATUS_META: Record<string, { label: string; cls: string }> = {
  draft: { label: "Brouillon", cls: "border-slate-300 bg-slate-100 text-slate-700" },
  sent: { label: "Envoyé", cls: "border-primary/20 bg-primary/10 text-primary" },
  follow_up: { label: "Relance", cls: "border-warning/30 bg-warning/15 text-warning" },
  accepted: { label: "Accepté", cls: "border-success/30 bg-success/15 text-success" },
  rejected: { label: "Refusé", cls: "border-destructive/30 bg-destructive/10 text-destructive" },
};

const FILTERS: { value: QuoteListFilter; label: string }[] = [
  { value: "all", label: "Tous" },
  { value: "draft", label: "Brouillons" },
  { value: "sent", label: "Envoyés" },
  { value: "accepted", label: "Acceptés" },
  { value: "rejected", label: "Refusés" },
  { value: "archived", label: "Archivés" },
];

const QUOTE_GRID =
  "md:grid-cols-[minmax(240px,1.25fr)_minmax(135px,.62fr)_minmax(128px,.6fr)_minmax(190px,.9fr)_minmax(132px,.68fr)_132px_42px]";

function activeInvoice(quote: QuoteListItem) {
  return (quote as any).invoices?.find((invoice: any) => !invoice.cancelled_at) ?? null;
}

export function QuotesPage() {
  const { profile } = useAuth();
  const cid = profile?.company_id;
  const nav = useNavigate();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState<QuoteListFilter>("all");
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);

  const {
    data: allQuotes = [],
    isLoading,
    error,
  } = useQuery({
    queryKey: ["quotes", cid],
    enabled: !!cid,
    queryFn: () => fetchQuotes(cid!),
  });

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return allQuotes.filter((quote) => {
      const textMatches =
        !needle ||
        quote.quote_number?.toLowerCase().includes(needle) ||
        quote.customers?.name?.toLowerCase().includes(needle) ||
        quote.project_name?.toLowerCase().includes(needle) ||
        quote.customers?.phone?.includes(needle);

      return textMatches && matchesQuoteListFilter(quote, filterStatus);
    });
  }, [allQuotes, filterStatus, search]);

  const counts = useMemo(
    () =>
      FILTERS.reduce(
        (acc, item) => ({
          ...acc,
          [item.value]: allQuotes.filter((quote) => matchesQuoteListFilter(quote, item.value))
            .length,
        }),
        {} as Record<QuoteListFilter, number>,
      ),
    [allQuotes],
  );

  const openQuote = (quoteId: string, tab: "quote" | "work" | "finance" = "quote") => {
    nav({
      to: "/quotes/$id",
      params: { id: quoteId },
      search: { tab, from: "quotes" } as never,
    });
  };

  const handleDuplicate = async (quote: QuoteListItem) => {
    if (!cid) return;
    setDuplicatingId(quote.id);
    try {
      const id = await duplicateQuote({
        originalQuoteId: quote.id,
        companyId: cid,
        createdBy: profile?.id,
      });
      toast.success("Devis dupliqué");
      qc.invalidateQueries({ queryKey: ["quotes"] });
      nav({ to: "/quotes/$id/edit", params: { id } });
    } catch (error: any) {
      toast.error(error?.message ?? "Impossible de dupliquer le devis");
    } finally {
      setDuplicatingId(null);
    }
  };

  return (
    <div className="mx-auto w-full max-w-[1540px] space-y-4 bg-muted/30 p-3 sm:p-6 lg:p-8">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="font-display text-2xl font-black tracking-tight">Devis</h1>
          <p className="text-sm text-muted-foreground">
            Préparez, envoyez et suivez les propositions acceptées.
          </p>
        </div>
        <Link to="/quotes/new">
          <Button className="h-11 w-full rounded-[11px] px-4 text-xs font-extrabold lg:w-auto">
            <Plus className="mr-2 size-4" />
            Nouveau devis
          </Button>
        </Link>
      </div>

      <div className="grid gap-2 lg:grid-cols-[minmax(280px,420px)_1fr]">
        <div className="relative">
          <Search className="absolute left-4 top-1/2 size-[18px] -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Rechercher un client, un devis ou un projet..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="h-11 rounded-[11px] bg-card pl-11 shadow-sm"
          />
        </div>
        <div className="flex gap-1 overflow-x-auto rounded-[11px] bg-muted p-1">
          {FILTERS.map((item) => (
            <Button
              key={item.value}
              type="button"
              variant={filterStatus === item.value ? "secondary" : "ghost"}
              size="sm"
              onClick={() => setFilterStatus(item.value)}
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

      <section className="space-y-2">
        <div
          className={`hidden min-h-11 items-center gap-4 rounded-[12px] border bg-muted/40 px-5 text-[11px] font-extrabold uppercase tracking-[0.07em] text-muted-foreground shadow-sm md:grid ${QUOTE_GRID}`}
        >
          <div>Devis / Client</div>
          <div>Date</div>
          <div>Montant</div>
          <div>Suivi</div>
          <div>Statut</div>
          <div>Action</div>
          <div />
        </div>

        {isLoading ? (
          <div className="space-y-2">
            {[0, 1, 2].map((item) => (
              <Skeleton key={item} className="h-[98px] rounded-[12px]" />
            ))}
          </div>
        ) : error ? (
          <EmptyState
            className="rounded-[15px] border bg-card p-10 text-center text-sm text-destructive shadow-sm"
            description="Impossible de charger les devis. Veuillez réessayer."
          />
        ) : allQuotes.length === 0 ? (
          <EmptyState
            className="rounded-[15px] border bg-card p-10 text-center text-sm text-muted-foreground shadow-sm"
            title="Aucun devis pour le moment"
            description="Commencez par créer un devis pour un client."
            action={
              <Link to="/quotes/new">
                <Button size="sm">
                  <Plus className="mr-1 size-4" />
                  Créer un devis
                </Button>
              </Link>
            }
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            className="rounded-[15px] border bg-card p-10 text-center text-sm text-muted-foreground shadow-sm"
            description="Aucun devis ne correspond à votre recherche."
          />
        ) : (
          <div className="space-y-2">
            {filtered.map((quote) => {
              const invoice = activeInvoice(quote);
              const action = getPrimaryQuoteListAction(quote);
              const status = quote.archived_at ? "archived" : (quote.status ?? "draft");
              const meta = STATUS_META[quote.status ?? "draft"] ?? STATUS_META.draft;
              const workStatus = normalizeWorkStatus(quote.work_status);

              return (
                <article
                  key={quote.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => openQuote(quote.id, "quote")}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      openQuote(quote.id, "quote");
                    }
                  }}
                  className={`grid min-h-[98px] cursor-pointer grid-cols-1 gap-4 rounded-[15px] border bg-card p-[18px] shadow-sm transition-all hover:-translate-y-px hover:bg-muted/20 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35 md:items-center md:rounded-[12px] md:px-5 md:py-[15px] ${QUOTE_GRID}`}
                >
                  <div className="min-w-0">
                    <div className="mb-1.5 flex items-center gap-2">
                      <FileText className="size-4 shrink-0 text-primary" />
                      <h2 className="truncate text-lg font-black leading-tight">
                        {quote.project_name || quote.quote_number}
                      </h2>
                    </div>
                    <div className="truncate text-sm font-semibold">
                      {quote.customers?.name ?? "Client non renseigné"}
                    </div>
                    <div className="mt-1 truncate text-xs text-muted-foreground">
                      {quote.quote_number}
                    </div>
                  </div>

                  <div className="text-sm">
                    <div className="font-semibold">{formatDate(quote.created_at)}</div>
                    <div className="text-xs text-muted-foreground">Créé</div>
                  </div>

                  <div className="whitespace-nowrap text-lg font-black">
                    {formatTND(quote.total)}
                  </div>

                  <div className="min-w-0 text-sm">
                    {quote.status === "accepted" ? (
                      <div className="space-y-1">
                        <Badge variant="secondary" className="max-w-full truncate">
                          <Hammer className="mr-1 size-3.5" />
                          {QUOTE_WORK_STATUS_LABELS[workStatus]}
                        </Badge>
                        <div className="truncate text-xs text-muted-foreground">
                          {invoice ? `Facture ${invoice.invoice_number}` : "Facture non créée"}
                        </div>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">Commercial</span>
                    )}
                  </div>

                  <Badge
                    className={cn(
                      "inline-flex h-7 w-fit self-center rounded-full border px-2.5 text-[11px] font-extrabold",
                      status === "archived"
                        ? "border-border bg-muted text-muted-foreground"
                        : meta.cls,
                    )}
                  >
                    {status === "archived" ? "Archivé" : meta.label}
                  </Badge>

                  <div
                    className="flex items-center md:justify-end"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Button
                      size="sm"
                      disabled={duplicatingId === quote.id}
                      onClick={() => {
                        if (action.label === "Dupliquer") {
                          handleDuplicate(quote);
                          return;
                        }
                        if (action.label === "Voir la facture" && invoice) {
                          nav({ to: "/invoices/$id", params: { id: invoice.id } });
                          return;
                        }
                        openQuote(quote.id, action.tab);
                      }}
                      className="h-10 w-full rounded-[10px] text-xs font-extrabold md:w-32"
                    >
                      {action.label}
                    </Button>
                  </div>

                  <div
                    className="flex items-center justify-end"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="outline" size="icon" aria-label="Actions du devis">
                          <MoreHorizontal className="size-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => openQuote(quote.id, "quote")}>
                          <FileText className="mr-2 size-4" />
                          Voir le devis
                        </DropdownMenuItem>
                        {quote.status === "accepted" && (
                          <DropdownMenuItem onClick={() => openQuote(quote.id, "work")}>
                            <Hammer className="mr-2 size-4" />
                            Suivre le travail
                          </DropdownMenuItem>
                        )}
                        {invoice && (
                          <DropdownMenuItem onClick={() => openQuote(quote.id, "finance")}>
                            Voir finance
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem onClick={() => handleDuplicate(quote)}>
                          <Copy className="mr-2 size-4" />
                          Dupliquer
                        </DropdownMenuItem>
                        {quote.archived_at && (
                          <DropdownMenuItem disabled>
                            <Archive className="mr-2 size-4" />
                            Archivé
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
