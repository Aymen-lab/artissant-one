import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { StateChip } from "@/components/ui/state-chip";
import { Cote } from "@/components/ui/cote";
import { Amount, SettlementLine } from "@/components/ui/money-card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState, InlineError, ListSkeleton, usePageHeader } from "@/shared/components";
import { INVOICE_STATE, TONE_TILE_CLASSES } from "@/shared/lib/state-tokens";
import { cn } from "@/lib/utils";
import { WhatsAppRelanceComposer } from "@/features/follow-ups/WhatsAppRelanceComposer";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import { Download, FileText, MessageCircle, MoreHorizontal, Search } from "lucide-react";
import { toast } from "sonner";
import { PaymentDialog } from "@/features/payments/PaymentDialog";
import {
  calculateInvoiceFinancialSummary,
  canRelanceInvoice,
  getInvoiceDisplayStatus,
  getOverdueDays,
  type InvoiceDisplayStatus,
} from "./invoice-domain";
import { useInvoiceKpis, useInvoices } from "./invoices.hooks";
import type { InvoiceListItem } from "./invoices.types";
import { INVOICES_COPY as C } from "./invoices.copy";

type FilterStatus = "all" | InvoiceDisplayStatus;
type InvoiceListRow = InvoiceListItem & {
  financial: ReturnType<typeof calculateInvoiceFinancialSummary>;
  displayStatus: InvoiceDisplayStatus;
};

const FILTERS: { value: FilterStatus; label: string }[] = [
  { value: "all", label: "Toutes" },
  { value: "draft", label: "Brouillons" },
  { value: "sent", label: "Envoyées" },
  { value: "partially_paid", label: "Paiement partiel" },
  { value: "paid", label: "Payées" },
  { value: "overdue", label: "En retard" },
  { value: "cancelled", label: "Annulées" },
];

const ROW_GRID =
  "lg:grid-cols-[28px_minmax(0,1fr)_96px_130px_130px_minmax(150px,170px)_minmax(130px,160px)_44px]";

function fmtD(d: string | null | undefined) {
  return d ? format(new Date(d), "dd/MM/yyyy") : "-";
}

export function InvoicesPage() {
  const { profile, can } = useAuth();
  const cid = profile?.company_id;
  const nav = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();
  const params = new URLSearchParams(location.searchStr);
  const [payFor, setPayFor] = useState<InvoiceListRow | null>(null);
  const [relanceFor, setRelanceFor] = useState<InvoiceListRow | null>(null);
  const [search, setSearch] = useState(params.get("search") ?? "");
  const [filterStatus, setFilterStatus] = useState<FilterStatus>(
    (params.get("status") as FilterStatus) || "all",
  );

  usePageHeader({
    title: C.title,
    action: {
      label: C.acceptedQuotes,
      icon: FileText,
      to: "/quotes",
      search: { filter: "accepted" },
    },
  });

  const { data: allInvoices = [], isLoading, error, refetch, isRefetching } = useInvoices(cid);
  const { data: kpis, isLoading: kpisLoading } = useInvoiceKpis(cid);

  const updateSearchParams = (next: { search?: string; status?: FilterStatus }) => {
    const nextSearch = next.search ?? search;
    const nextStatus = next.status ?? filterStatus;
    nav({
      to: "/invoices",
      search: {
        ...(nextSearch.trim() ? { search: nextSearch.trim() } : {}),
        ...(nextStatus !== "all" ? { status: nextStatus } : {}),
      } as never,
      replace: true,
    });
  };

  const rows = useMemo<InvoiceListRow[]>(() => {
    return allInvoices.map((inv) => {
      const financial = calculateInvoiceFinancialSummary({ invoice: inv });
      return {
        ...inv,
        financial,
        displayStatus: getInvoiceDisplayStatus(inv, financial),
      };
    });
  }, [allInvoices]);

  const filtered = useMemo(() => {
    const q = search.trim().toLocaleLowerCase("fr-FR");
    return rows.filter((row) => {
      const matchesSearch =
        !q ||
        row.invoice_number?.toLocaleLowerCase("fr-FR").includes(q) ||
        row.customers?.name?.toLocaleLowerCase("fr-FR").includes(q) ||
        row.quotes?.quote_number?.toLocaleLowerCase("fr-FR").includes(q) ||
        row.quotes?.project_name?.toLocaleLowerCase("fr-FR").includes(q);
      const matchesStatus = filterStatus === "all" || row.displayStatus === filterStatus;
      return matchesSearch && matchesStatus;
    });
  }, [filterStatus, rows, search]);

  const receivableTotal = rows
    .filter((row) => !["paid", "cancelled", "draft"].includes(row.displayStatus))
    .reduce((sum, row) => sum + row.financial.remainingBalance, 0);
  const overdueRows = rows.filter((row) => row.displayStatus === "overdue");
  const overdueTotal = overdueRows.reduce((sum, row) => sum + row.financial.remainingBalance, 0);
  const paidInvoices = rows.filter((row) => row.displayStatus === "paid").length;
  const today = new Date();
  const monthRange = `1–${format(today, "d MMM", { locale: fr })}`;

  const startPayment = (row: InvoiceListRow) => setPayFor(row);
  const startRelance = (row: InvoiceListRow) => {
    if (!row.customers?.whatsapp && !row.customers?.phone) {
      toast.error(C.missingPhone);
      return;
    }
    setRelanceFor(row);
  };

  const invoiceSearch = (row: InvoiceListRow) =>
    ({
      tab: "overview",
      ...(search.trim() ? { fromSearch: search.trim() } : {}),
      ...(filterStatus !== "all" ? { fromStatus: filterStatus } : {}),
    }) as never;

  const openInvoice = (row: InvoiceListRow) => {
    nav({ to: "/invoices/$id", params: { id: row.id }, search: invoiceSearch(row) });
  };

  const kpiReady = !isLoading && !kpisLoading;

  return (
    <div className="grid grid-cols-1 gap-4">
      <section
        aria-label={C.kpis}
        className="grid grid-cols-2 rounded-sm border-[1.5px] border-ink bg-paper lg:grid-cols-4"
      >
        <Kpi
          label={C.receivable}
          value={receivableTotal}
          ready={kpiReady}
          scope={C.scopeToday(format(today, "d MMM", { locale: fr }))}
        />
        <Kpi
          label={C.overdue}
          value={overdueTotal}
          ready={kpiReady}
          scope={C.scopeCount(overdueRows.length)}
        />
        <Kpi
          label={C.collectedMonth}
          value={kpis?.collectedThisMonth ?? 0}
          ready={kpiReady}
          scope={monthRange}
        />
        <Kpi
          label={C.paidCount}
          count={paidInvoices}
          ready={kpiReady}
          scope={C.scopeCount(rows.length)}
        />
      </section>

      <div className="grid gap-2 lg:grid-cols-[minmax(280px,420px)_1fr] lg:items-center">
        <div className="relative">
          <Search
            className="pointer-events-none absolute start-3 top-1/2 size-[18px] -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            aria-label={C.search}
            placeholder={C.search}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              updateSearchParams({ search: e.target.value });
            }}
            className="ps-10"
          />
        </div>
        <div
          role="group"
          aria-label={C.filters}
          className="flex gap-1.5 overflow-x-auto pb-0.5 lg:justify-end"
        >
          {FILTERS.map((filter) => {
            const pressed = filterStatus === filter.value;
            return (
              <button
                key={filter.value}
                type="button"
                aria-pressed={pressed}
                onClick={() => {
                  setFilterStatus(filter.value);
                  updateSearchParams({ status: filter.value });
                }}
                className={cn(
                  "inline-flex h-11 shrink-0 items-center rounded-sm border px-3 text-sm font-medium md:h-9",
                  pressed
                    ? "border-ink bg-ink text-paper"
                    : "border-line-strong bg-paper text-ink hover:bg-hover",
                )}
              >
                {filter.label}
              </button>
            );
          })}
        </div>
      </div>

      {isLoading ? (
        <ListSkeleton rows={5} />
      ) : error ? (
        <InlineError title={C.loadError} onRetry={() => refetch()} retrying={isRefetching} />
      ) : allInvoices.length === 0 ? (
        <EmptyState
          title={C.emptyTitle}
          description={C.emptyText}
          action={
            <Button asChild>
              <Link to="/quotes" search={{ filter: "accepted" }}>
                {C.emptyAction}
              </Link>
            </Button>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={C.noMatchTitle}
          description={C.noMatchText}
          action={
            <Button
              variant="outline"
              onClick={() => {
                setSearch("");
                setFilterStatus("all");
                updateSearchParams({ search: "", status: "all" });
              }}
            >
              {C.clearFilters}
            </Button>
          }
        />
      ) : (
        <section aria-label={C.listLabel} className="rounded-sm border border-line bg-paper">
          <div
            className={`hidden items-center gap-4 border-b border-line-strong px-4 py-2.5 text-xs font-medium uppercase tracking-[0.06em] text-muted-foreground lg:grid ${ROW_GRID}`}
          >
            <span />
            <span>{C.colInvoice}</span>
            <span>{C.colDate}</span>
            <span className="text-end">{C.colTotal}</span>
            <span className="text-end">{C.colPaid}</span>
            <span className="text-end">{C.colLeft}</span>
            <span>{C.colState}</span>
            <span />
          </div>
          <ul>
            {filtered.map((row) => {
              const state = INVOICE_STATE[row.displayStatus];
              const Icon = state.icon;
              const relanceAllowed = canRelanceInvoice({
                invoice: row,
                financialSummary: row.financial,
                customer: row.customers,
              });

              return (
                <li
                  key={row.id}
                  className={`relative grid grid-cols-[28px_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1.5 border-t border-line px-3.5 py-3 first:border-t-0 hover:bg-row-hover lg:items-center lg:gap-4 lg:px-4 ${ROW_GRID}`}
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
                      to="/invoices/$id"
                      params={{ id: row.id }}
                      search={invoiceSearch(row)}
                      className="money block truncate text-[17px] leading-5 text-ink after:absolute after:inset-0 hover:underline"
                    >
                      {row.invoice_number}
                    </Link>
                    <div className="truncate text-[13px] leading-[18px] text-muted-foreground">
                      {row.customers?.name ?? C.noCustomer} ·{" "}
                      {row.quotes?.project_name || row.quotes?.quote_number || C.direct}
                    </div>
                  </div>
                  <div className="col-start-3 row-start-1 text-end lg:hidden">
                    <Amount
                      value={row.financial.remainingBalance}
                      className="text-base leading-5"
                    />
                    <div className="text-xs text-muted-foreground">{C.colLeft.toLowerCase()}</div>
                  </div>
                  <div className="hidden text-sm lg:block">{fmtD(row.created_at)}</div>
                  <div className="hidden text-end lg:block">
                    <Amount value={row.financial.invoiceTotal} className="text-[15px]" />
                  </div>
                  <div className="hidden text-end lg:block">
                    <Amount value={row.financial.paidTotal} className="text-[15px]" />
                  </div>
                  <div className="col-span-2 col-start-2 grid gap-1.5 lg:col-span-1 lg:col-start-auto">
                    <div className="hidden text-end lg:block">
                      <Amount value={row.financial.remainingBalance} className="text-[15px]" />
                    </div>
                    <SettlementLine
                      contract={row.financial.invoiceTotal}
                      collected={row.financial.paidTotal}
                      pending={0}
                    />
                  </div>
                  <div className="col-span-2 col-start-2 flex flex-wrap items-center gap-1.5 lg:col-span-1 lg:col-start-auto">
                    <StateChip state={state} />
                    {row.displayStatus === "overdue" && (
                      <span className="text-xs font-medium text-red">
                        {C.daysLate(getOverdueDays(row.due_date))}
                      </span>
                    )}
                    <span className="text-[13px] text-muted-foreground lg:hidden">
                      {fmtD(row.created_at)}
                    </span>
                  </div>
                  <div className="relative z-10 col-start-3 row-start-2 flex justify-end lg:col-start-auto lg:row-start-auto">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          size="icon"
                          variant="outline"
                          aria-label={C.more(row.invoice_number ?? "Brouillon")}
                        >
                          <MoreHorizontal aria-hidden="true" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => openInvoice(row)}>
                          {C.open}
                        </DropdownMenuItem>
                        {!["paid", "cancelled"].includes(row.displayStatus) && (
                          <DropdownMenuItem
                            disabled={!can("payment.record")}
                            onClick={() => startPayment(row)}
                          >
                            {C.collect}
                          </DropdownMenuItem>
                        )}
                        {relanceAllowed && (
                          <DropdownMenuItem onClick={() => startRelance(row)}>
                            <MessageCircle className="size-4" aria-hidden="true" />
                            {C.relance}
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem onClick={() => window.print()}>
                          <Download className="size-4" aria-hidden="true" />
                          {C.pdf}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {payFor && (
        <PaymentDialog
          invoice={{
            id: payFor.id,
            total: payFor.financial.invoiceTotal,
            paid: payFor.financial.paidTotal,
          }}
          open={!!payFor}
          onOpenChange={(o) => !o && setPayFor(null)}
        />
      )}

      <Dialog open={!!relanceFor} onOpenChange={(open) => !open && setRelanceFor(null)}>
        {relanceFor && cid && (
          <WhatsAppRelanceComposer
            companyId={cid}
            target={{
              kind: "invoice",
              id: relanceFor.id,
              ref: relanceFor.invoice_number ?? "Brouillon",
              customer: {
                id: relanceFor.customers?.id ?? relanceFor.customer_id,
                name: relanceFor.customers?.name ?? "Client",
                phone: relanceFor.customers?.phone,
                whatsapp: relanceFor.customers?.whatsapp,
              },
              amount: relanceFor.financial.remainingBalance,
              partialPaid: relanceFor.financial.paidTotal,
              date: relanceFor.due_date,
              daysOverdue: getOverdueDays(relanceFor.due_date),
              priority:
                getOverdueDays(relanceFor.due_date) >= 30 ||
                relanceFor.financial.remainingBalance > 5000
                  ? "high"
                  : "medium",
              suggested: "Relancer la facture",
            }}
            history={[]}
            onSaved={() => {
              qc.invalidateQueries({ queryKey: ["follow_ups", cid] });
              qc.invalidateQueries({ queryKey: ["invoice", relanceFor.id] });
            }}
            onClose={() => setRelanceFor(null)}
          />
        )}
      </Dialog>
    </div>
  );
}

/** One measured KPI cell: label, figure (skeleton until loaded, never a fake zero) and its cote. */
function Kpi({
  label,
  value,
  count,
  scope,
  ready,
}: {
  label: string;
  value?: number;
  count?: number;
  scope: string;
  ready: boolean;
}) {
  return (
    <div className="grid content-start gap-0.5 border-line px-3 py-2.5 [&:nth-child(n+2)]:border-s max-lg:[&:nth-child(3)]:border-s-0 max-lg:[&:nth-child(n+3)]:border-t md:gap-1.5 md:px-[18px] md:py-3.5">
      <span className="text-xs font-medium leading-4 text-muted-foreground md:text-[13px] md:leading-[18px]">
        {label}
      </span>
      {ready ? (
        count != null ? (
          <span className="money text-[clamp(20px,6.2vw,26px)] leading-[1.2] md:text-[32px] md:leading-9">
            {count}
          </span>
        ) : (
          <Amount
            value={value ?? 0}
            className="text-[clamp(20px,6.2vw,26px)] leading-[1.2] md:text-[32px] md:leading-9"
          />
        )
      ) : (
        <Skeleton className="h-7 w-28 md:h-9" />
      )}
      <Cote align="start" className="truncate">
        {scope}
      </Cote>
    </div>
  );
}
