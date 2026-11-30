import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/shared/components";
import { formatTND } from "@/shared/lib/format";
import { WhatsAppRelanceComposer } from "@/features/follow-ups/WhatsAppRelanceComposer";
import { format } from "date-fns";
import { Download, MessageCircle, MoreHorizontal, Receipt, Search } from "lucide-react";
import { toast } from "sonner";
import { PaymentDialog } from "@/features/payments/PaymentDialog";
import {
  calculateInvoiceFinancialSummary,
  canRelanceInvoice,
  getInvoiceDisplayStatus,
  getOverdueDays,
  INVOICE_STATUS_META,
  type InvoiceDisplayStatus,
} from "./invoice-domain";
import { useInvoiceKpis, useInvoices } from "./invoices.hooks";
import type { InvoiceListItem } from "./invoices.types";

type FilterStatus = "all" | InvoiceDisplayStatus;
type InvoiceListRow = InvoiceListItem & {
  financial: ReturnType<typeof calculateInvoiceFinancialSummary>;
  displayStatus: InvoiceDisplayStatus;
};

const FILTERS: { value: FilterStatus; label: string }[] = [
  { value: "all", label: "Toutes" },
  { value: "draft", label: "Brouillons" },
  { value: "sent", label: "Envoyees" },
  { value: "partially_paid", label: "Partiellement payees" },
  { value: "paid", label: "Payees" },
  { value: "overdue", label: "En retard" },
  { value: "cancelled", label: "Annulees" },
];

const INVOICE_GRID = "md:grid-cols-[minmax(240px,1.25fr)_120px_130px_130px_130px_150px_82px]";

function fmtD(d: string | null | undefined) {
  return d ? format(new Date(d), "dd/MM/yyyy") : "-";
}

export function InvoicesPage() {
  const { profile } = useAuth();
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

  const { data: allInvoices = [], isLoading, error } = useInvoices(cid);
  const { data: kpis } = useInvoiceKpis(cid);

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
  const overdueTotal = rows
    .filter((row) => row.displayStatus === "overdue")
    .reduce((sum, row) => sum + row.financial.remainingBalance, 0);
  const paidInvoices = rows.filter((row) => row.displayStatus === "paid").length;

  const startPayment = (row: InvoiceListRow) => setPayFor(row);
  const startRelance = (row: InvoiceListRow) => {
    if (!row.customers?.whatsapp && !row.customers?.phone) {
      toast.error("Numero WhatsApp manquant");
      return;
    }
    setRelanceFor(row);
  };

  const openInvoice = (invoiceId: string) => {
    nav({
      to: "/invoices/$id",
      params: { id: invoiceId },
      search: {
        tab: "overview",
        ...(search.trim() ? { fromSearch: search.trim() } : {}),
        ...(filterStatus !== "all" ? { fromStatus: filterStatus } : {}),
      } as never,
    });
  };

  return (
    <div className="mx-auto w-full max-w-[1540px] space-y-5 bg-muted/30 p-3 sm:p-6 lg:p-8">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-black tracking-tight">Factures</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Suivez les factures emises, les paiements et les montants restant a encaisser.
          </p>
        </div>
        <Link to="/quotes">
          <Button variant="outline">Voir les devis acceptes</Button>
        </Link>
      </header>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="A encaisser" value={formatTND(receivableTotal)} />
        <Kpi label="En retard" value={formatTND(overdueTotal)} danger />
        <Kpi label="Encaisse ce mois" value={formatTND(kpis?.collectedThisMonth ?? 0)} success />
        <Kpi label="Factures payees" value={`${paidInvoices}`} success />
      </section>

      <section className="space-y-3 rounded-lg border bg-card p-3 shadow-sm">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative w-full lg:max-w-md">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Rechercher une facture, un client..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                updateSearchParams({ search: e.target.value });
              }}
              className="pl-9"
            />
          </div>
          <div className="flex gap-1 overflow-x-auto rounded-md border bg-background p-1">
            {FILTERS.map((filter) => (
              <button
                key={filter.value}
                type="button"
                onClick={() => {
                  setFilterStatus(filter.value);
                  updateSearchParams({ status: filter.value });
                }}
                className={`whitespace-nowrap rounded px-3 py-1.5 text-sm font-semibold ${
                  filterStatus === filter.value
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted"
                }`}
              >
                {filter.label}
              </button>
            ))}
          </div>
        </div>

        <div
          className={`hidden min-h-11 items-center gap-4 rounded-md bg-muted/50 px-4 text-xs font-bold uppercase text-muted-foreground md:grid ${INVOICE_GRID}`}
        >
          <div>Facture</div>
          <div>Date</div>
          <div className="text-right">Total</div>
          <div className="text-right">Paye</div>
          <div className="text-right">Reste</div>
          <div>Statut</div>
          <div className="text-right">Actions</div>
        </div>

        {isLoading ? (
          <div className="space-y-2">
            {[0, 1, 2].map((item) => (
              <Skeleton key={item} className="h-24 rounded-md" />
            ))}
          </div>
        ) : error ? (
          <EmptyState
            className="rounded-md border bg-background p-10 text-center text-sm text-destructive"
            title="Impossible de charger les factures"
            description="Veuillez reessayer."
          />
        ) : allInvoices.length === 0 ? (
          <EmptyState
            className="rounded-md border bg-background p-10 text-center"
            title="Aucune facture."
            description="Les factures creees a partir de devis acceptes apparaitront ici."
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            className="rounded-md border bg-background p-10 text-center"
            title="Aucun resultat"
            description="Aucune facture ne correspond a cette recherche."
          />
        ) : (
          <div className="space-y-2">
            {filtered.map((row) => {
              const meta = INVOICE_STATUS_META[row.displayStatus];
              const progress =
                row.financial.invoiceTotal > 0
                  ? Math.min(100, (row.financial.paidTotal / row.financial.invoiceTotal) * 100)
                  : 0;
              const relanceAllowed = canRelanceInvoice({
                invoice: row,
                financialSummary: row.financial,
                customer: row.customers,
              });

              return (
                <article
                  key={row.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => openInvoice(row.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      openInvoice(row.id);
                    }
                  }}
                  className={`grid cursor-pointer grid-cols-1 gap-3 rounded-md border bg-background p-4 transition hover:bg-muted/30 md:min-h-[86px] md:items-center md:gap-4 md:px-4 ${INVOICE_GRID}`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Receipt className="size-4 text-primary" />
                      <h2 className="truncate text-lg font-black">{row.invoice_number}</h2>
                    </div>
                    <div className="mt-1 truncate text-sm font-semibold">
                      {row.customers?.name ?? "Client non renseigne"}
                    </div>
                    <div className="truncate text-xs text-muted-foreground">
                      {row.quotes?.project_name || row.quotes?.quote_number || "Facture directe"}
                    </div>
                  </div>
                  <div className="text-sm text-muted-foreground">
                    <span className="md:hidden">Date: </span>
                    {fmtD(row.created_at)}
                  </div>
                  <Money value={row.financial.invoiceTotal} />
                  <Money value={row.financial.paidTotal} success />
                  <div>
                    <Money
                      value={row.financial.remainingBalance}
                      danger={row.displayStatus === "overdue"}
                    />
                    <Progress value={progress} className="mt-2 h-1.5" />
                  </div>
                  <div>
                    <Badge className={`border ${meta.badgeClass}`}>{meta.label}</Badge>
                    {row.displayStatus === "overdue" && (
                      <div className="mt-1 text-xs text-destructive">
                        {getOverdueDays(row.due_date)} j de retard
                      </div>
                    )}
                  </div>
                  <div
                    className="flex items-center justify-end gap-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button size="sm" variant="outline" className="h-9 px-2.5">
                          <MoreHorizontal className="size-4" />
                          <span className="sr-only">Actions</span>
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => openInvoice(row.id)}>
                          Ouvrir
                        </DropdownMenuItem>
                        {!["paid", "cancelled"].includes(row.displayStatus) && (
                          <DropdownMenuItem onClick={() => startPayment(row)}>
                            Encaisser
                          </DropdownMenuItem>
                        )}
                        {relanceAllowed && (
                          <DropdownMenuItem onClick={() => startRelance(row)}>
                            <MessageCircle className="mr-2 size-4" />
                            Relancer sur WhatsApp
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem onClick={() => window.print()}>
                          <Download className="mr-2 size-4" />
                          PDF
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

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
              ref: relanceFor.invoice_number,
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

function Kpi({
  label,
  value,
  success,
  danger,
}: {
  label: string;
  value: string;
  success?: boolean;
  danger?: boolean;
}) {
  return (
    <div className="rounded-md border bg-card p-4 shadow-sm">
      <div className="text-xs font-bold uppercase text-muted-foreground">{label}</div>
      <div
        className={`mt-2 text-2xl font-black tracking-tight ${
          success ? "text-success" : danger ? "text-destructive" : ""
        }`}
      >
        {value}
      </div>
    </div>
  );
}

function Money({ value, success, danger }: { value: number; success?: boolean; danger?: boolean }) {
  return (
    <div
      className={`text-sm font-black md:text-right ${
        success ? "text-success" : danger ? "text-destructive" : ""
      }`}
    >
      {formatTND(value)}
    </div>
  );
}
