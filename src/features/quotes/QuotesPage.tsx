import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StateChip } from "@/components/ui/state-chip";
import { Amount } from "@/components/ui/money-card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState, InlineError, ListSkeleton, usePageHeader } from "@/shared/components";
import { formatDate } from "@/shared/lib/format";
import {
  FULFILMENT_STATE,
  QUOTE_STATE,
  TONE_TILE_CLASSES,
  stateToken,
} from "@/shared/lib/state-tokens";
import { cn } from "@/lib/utils";
import { Copy, FileText, Hammer, MoreHorizontal, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { duplicateQuote, fetchQuotes } from "./quotes.api";
import { normalizeWorkStatus } from "./quote-workflow";
import {
  getPrimaryQuoteListAction,
  matchesQuoteListFilter,
  type QuoteListFilter,
} from "./quote-list-helpers";
import { QUOTES_COPY } from "./quotes.copy";

type QuoteListItem = Awaited<ReturnType<typeof fetchQuotes>>[number];

const FILTERS: { value: QuoteListFilter; label: string }[] = [
  { value: "all", label: "Tous" },
  { value: "draft", label: "Brouillons" },
  { value: "sent", label: "Envoyés" },
  { value: "accepted", label: "Acceptés" },
  { value: "rejected", label: "Refusés" },
  { value: "archived", label: "Archivés" },
];

function activeInvoice(quote: QuoteListItem) {
  return (quote as any).invoices?.find((invoice: any) => !invoice.cancelled_at) ?? null;
}

export function QuotesPage() {
  const { profile } = useAuth();
  const cid = profile?.company_id;
  const nav = useNavigate();
  const qc = useQueryClient();
  const search = useSearch({ from: "/_app/quotes/" });
  const filterStatus = search.filter ?? "all";
  const text = search.q ?? "";
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);

  usePageHeader({
    title: QUOTES_COPY.title,
    action: { label: QUOTES_COPY.newQuote, icon: Plus, to: "/quotes/new" },
  });

  // Filters live in the URL: returning from a quote restores them (FR-079).
  const setSearch = (next: { filter?: QuoteListFilter; q?: string }) =>
    nav({
      to: "/quotes",
      search: (prev: Record<string, unknown>) => ({
        ...prev,
        ...next,
        filter: (next.filter ?? prev.filter) === "all" ? undefined : (next.filter ?? prev.filter),
        q: (next.q ?? prev.q) || undefined,
      }),
      replace: true,
    } as never);

  const {
    data: allQuotes = [],
    isLoading,
    error,
    refetch,
    isRefetching,
  } = useQuery({
    queryKey: ["quotes", cid],
    enabled: !!cid,
    queryFn: () => fetchQuotes(cid!),
  });

  const filtered = useMemo(() => {
    const needle = text.trim().toLowerCase();
    return allQuotes.filter((quote) => {
      const textMatches =
        !needle ||
        quote.quote_number?.toLowerCase().includes(needle) ||
        quote.customers?.name?.toLowerCase().includes(needle) ||
        quote.project_name?.toLowerCase().includes(needle) ||
        quote.customers?.phone?.includes(needle);

      return textMatches && matchesQuoteListFilter(quote, filterStatus);
    });
  }, [allQuotes, filterStatus, text]);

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
      toast.success(QUOTES_COPY.duplicated);
      qc.invalidateQueries({ queryKey: ["quotes"] });
      nav({ to: "/quotes/$id/edit", params: { id } });
    } catch (error: any) {
      toast.error(error?.message ?? QUOTES_COPY.duplicateFailed);
    } finally {
      setDuplicatingId(null);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="grid gap-2 lg:grid-cols-[minmax(280px,420px)_1fr] lg:items-center">
        <div className="relative">
          <Search
            className="pointer-events-none absolute start-3 top-1/2 size-[18px] -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            aria-label={QUOTES_COPY.search}
            placeholder={QUOTES_COPY.search}
            value={text}
            onChange={(event) => setSearch({ q: event.target.value })}
            className="ps-10"
          />
        </div>
        <div
          role="group"
          aria-label={QUOTES_COPY.filters}
          className="flex gap-1.5 overflow-x-auto pb-0.5 lg:justify-end"
        >
          {FILTERS.map((item) => {
            const pressed = filterStatus === item.value;
            return (
              <button
                key={item.value}
                type="button"
                aria-pressed={pressed}
                onClick={() => setSearch({ filter: item.value })}
                className={cn(
                  "inline-flex h-11 shrink-0 items-center gap-2 rounded-sm border px-3 text-sm font-medium md:h-9",
                  pressed
                    ? "border-ink bg-ink text-paper"
                    : "border-line-strong bg-paper text-ink hover:bg-hover",
                )}
              >
                {item.label}
                {counts[item.value] > 0 && (
                  <span
                    className={cn(
                      "rounded-full px-1.5 font-display text-xs font-semibold tabular-nums",
                      pressed ? "bg-paper text-ink" : "bg-ground text-ink",
                    )}
                  >
                    {counts[item.value]}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {isLoading ? (
        <ListSkeleton rows={5} />
      ) : error ? (
        <InlineError
          title={QUOTES_COPY.loadError}
          onRetry={() => refetch()}
          retrying={isRefetching}
        />
      ) : allQuotes.length === 0 ? (
        <EmptyState
          title={QUOTES_COPY.emptyTitle}
          description={QUOTES_COPY.emptyText}
          action={
            <Button asChild>
              <Link to="/quotes/new">
                <Plus aria-hidden="true" />
                {QUOTES_COPY.newQuote}
              </Link>
            </Button>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={QUOTES_COPY.noMatchTitle}
          description={QUOTES_COPY.noMatchText}
          action={
            <Button variant="outline" onClick={() => setSearch({ filter: "all", q: "" })}>
              {QUOTES_COPY.clearFilters}
            </Button>
          }
        />
      ) : (
        <section
          aria-label={QUOTES_COPY.listLabel}
          className="rounded-sm border border-line bg-paper"
        >
          <div className="hidden grid-cols-[28px_minmax(0,1fr)_120px_minmax(150px,200px)_140px_150px_44px] items-center gap-4 border-b border-line-strong px-4 py-2.5 text-xs font-medium uppercase tracking-[0.06em] text-muted-foreground lg:grid">
            <span />
            <span>{QUOTES_COPY.colQuote}</span>
            <span>{QUOTES_COPY.colDate}</span>
            <span>{QUOTES_COPY.colState}</span>
            <span className="text-end">{QUOTES_COPY.colAmount}</span>
            <span className="sr-only">{QUOTES_COPY.colAction}</span>
            <span className="sr-only">{QUOTES_COPY.colMore}</span>
          </div>
          <ul>
            {filtered.map((quote) => {
              const invoice = activeInvoice(quote);
              const action = getPrimaryQuoteListAction(quote);
              const state = quote.archived_at
                ? QUOTE_STATE.archived
                : stateToken(QUOTE_STATE, quote.status ?? "draft");
              const workStatus = normalizeWorkStatus(quote.work_status);
              const Icon = state.icon;

              return (
                <li
                  key={quote.id}
                  className="relative grid grid-cols-[28px_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 border-t border-line px-3.5 py-3 first:border-t-0 hover:bg-row-hover lg:grid-cols-[28px_minmax(0,1fr)_120px_minmax(150px,200px)_140px_150px_44px] lg:items-center lg:gap-4 lg:px-4"
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "grid size-7 place-items-center rounded-sm",
                      TONE_TILE_CLASSES[state.tone],
                    )}
                  >
                    <Icon className="size-4" />
                  </span>
                  <div className="min-w-0">
                    <Link
                      to="/quotes/$id"
                      params={{ id: quote.id }}
                      search={{ tab: "quote", from: "quotes" } as never}
                      className="block truncate font-semibold leading-5 text-ink after:absolute after:inset-0 hover:underline"
                    >
                      {quote.project_name || quote.quote_number}
                    </Link>
                    <div className="truncate text-[13px] leading-[18px] text-muted-foreground">
                      {quote.customers?.name ?? QUOTES_COPY.noCustomer} · {quote.quote_number}
                    </div>
                  </div>
                  <div className="col-start-3 row-start-1 text-end lg:hidden">
                    <Amount value={Number(quote.total || 0)} className="text-base leading-5" />
                  </div>
                  <div className="hidden text-sm lg:block">{formatDate(quote.created_at)}</div>
                  <div className="col-span-2 col-start-2 flex min-w-0 flex-wrap items-center gap-1.5 lg:col-span-1 lg:col-start-auto">
                    <StateChip state={state} />
                    {quote.status === "accepted" && !quote.archived_at && (
                      <StateChip
                        state={FULFILMENT_STATE[workStatus]}
                        className="hidden sm:inline-flex"
                      />
                    )}
                    <span className="text-[13px] text-muted-foreground lg:hidden">
                      {formatDate(quote.created_at)}
                      {quote.status === "accepted" &&
                        ` · ${invoice ? `Facture ${invoice.invoice_number}` : QUOTES_COPY.noInvoice}`}
                    </span>
                  </div>
                  <div className="hidden text-end lg:block">
                    <Amount value={Number(quote.total || 0)} className="text-[17px]" />
                  </div>
                  <div className="relative z-10 col-span-2 col-start-2 flex items-center gap-2 lg:col-span-1 lg:col-start-auto">
                    <Button
                      variant="outline"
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
                      className="flex-1 lg:w-full"
                    >
                      {action.label}
                    </Button>
                    <div className="lg:hidden">
                      <QuoteMenu
                        quote={quote}
                        invoice={invoice}
                        onOpen={openQuote}
                        onDuplicate={handleDuplicate}
                      />
                    </div>
                  </div>
                  <div className="relative z-10 hidden justify-end lg:flex">
                    <QuoteMenu
                      quote={quote}
                      invoice={invoice}
                      onOpen={openQuote}
                      onDuplicate={handleDuplicate}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

function QuoteMenu({
  quote,
  invoice,
  onOpen,
  onDuplicate,
}: {
  quote: QuoteListItem;
  invoice: { id: string } | null;
  onOpen: (id: string, tab?: "quote" | "work" | "finance") => void;
  onDuplicate: (quote: QuoteListItem) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="icon"
          aria-label={`${QUOTES_COPY.colMore} : ${quote.project_name || quote.quote_number}`}
        >
          <MoreHorizontal aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => onOpen(quote.id, "quote")}>
          <FileText className="size-4" aria-hidden="true" />
          {QUOTES_COPY.viewQuote}
        </DropdownMenuItem>
        {quote.status === "accepted" && (
          <DropdownMenuItem onClick={() => onOpen(quote.id, "work")}>
            <Hammer className="size-4" aria-hidden="true" />
            {QUOTES_COPY.followWork}
          </DropdownMenuItem>
        )}
        {invoice && (
          <DropdownMenuItem onClick={() => onOpen(quote.id, "finance")}>
            {QUOTES_COPY.viewFinance}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={() => onDuplicate(quote)}>
          <Copy className="size-4" aria-hidden="true" />
          {QUOTES_COPY.duplicate}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
