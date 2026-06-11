import { Link, useNavigate } from "@tanstack/react-router";
import { useAuth } from "@/hooks/use-auth";
import { useState, useMemo } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatTND } from "@/shared/lib/format";
import { format } from "date-fns";
import { Receipt, Plus, Search, SlidersHorizontal } from "lucide-react";
import { PaymentDialog } from "@/features/payments/PaymentDialog";
import { useInvoices } from "./invoices.hooks";

const STATUS_META: Record<string, { label: string; cls: string; action: string }> = {
  unpaid: {
    label: "Non payée",
    cls: "bg-muted text-muted-foreground",
    action: "Enregistrer un paiement",
  },
  partial: {
    label: "Partiellement payée",
    cls: "bg-warning/15 text-warning",
    action: "Encaisser le solde",
  },
  paid: {
    label: "Payée",
    cls: "bg-success/15 text-success",
    action: "Soldée ✓",
  },
  overdue: {
    label: "En retard",
    cls: "bg-destructive/15 text-destructive",
    action: "Relancer d'urgence",
  },
};

const isOverdue = (inv: any) =>
  inv.status !== "paid" &&
  inv.due_date &&
  new Date(inv.due_date) < new Date(new Date().toDateString());

function fmtD(d: string | null) {
  return d ? format(new Date(d), "dd/MM/yyyy") : "—";
}

type SortKey = "newest" | "oldest" | "highest" | "most_overdue";
type FilterStatus = "all" | "unpaid" | "partial" | "paid" | "overdue";

export function InvoicesPage() {
  const { profile } = useAuth();
  const cid = profile?.company_id;
  const nav = useNavigate();
  const [payFor, setPayFor] = useState<any>(null);

  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState<FilterStatus>("all");
  const [sort, setSort] = useState<SortKey>("newest");

  const { data: allInvoices = [], isLoading } = useInvoices(cid);

  const filtered = useMemo(() => {
    let list = (allInvoices as any[]).map((inv) => ({
      ...inv,
      _overdue: isOverdue(inv),
      _effectiveStatus: isOverdue(inv) ? "overdue" : inv.status,
    }));

    // Search
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        (r) =>
          r.invoice_number?.toLowerCase().includes(q) ||
          r.customers?.name?.toLowerCase().includes(q) ||
          r.customers?.phone?.includes(q),
      );
    }

    // Status filter
    if (filterStatus !== "all") {
      list = list.filter((r) => r._effectiveStatus === filterStatus);
    }

    // Sort
    switch (sort) {
      case "oldest":
        list = [...list].sort(
          (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
        );
        break;
      case "highest":
        list = [...list].sort((a, b) => Number(b.total) - Number(a.total));
        break;
      case "most_overdue":
        list = [...list].sort((a, b) => {
          if (!a.due_date) return 1;
          if (!b.due_date) return -1;
          return new Date(a.due_date).getTime() - new Date(b.due_date).getTime();
        });
        break;
      default:
        // newest
        break;
    }

    return list;
  }, [allInvoices, search, filterStatus, sort]);

  const unpaidTotal = filtered
    .filter((i) => i._effectiveStatus !== "paid")
    .reduce((s: number, i: any) => s + Number(i.balance || 0), 0);

  return (
    <div className="space-y-5 max-w-6xl">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
        <div className="flex items-center gap-2 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
            <Input
              placeholder="Rechercher facture, client…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1 text-muted-foreground">
            <SlidersHorizontal className="size-4" />
          </div>
          <Select value={filterStatus} onValueChange={(v) => setFilterStatus(v as FilterStatus)}>
            <SelectTrigger className="w-40">
              <SelectValue placeholder="Statut" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tous les statuts</SelectItem>
              <SelectItem value="unpaid">Non payées</SelectItem>
              <SelectItem value="partial">Partiellement payées</SelectItem>
              <SelectItem value="overdue">En retard</SelectItem>
              <SelectItem value="paid">Payées</SelectItem>
            </SelectContent>
          </Select>
          <Select value={sort} onValueChange={(v) => setSort(v as SortKey)}>
            <SelectTrigger className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="newest">Plus récent</SelectItem>
              <SelectItem value="oldest">Plus ancien</SelectItem>
              <SelectItem value="highest">Montant ↓</SelectItem>
              <SelectItem value="most_overdue">Plus en retard</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Summary line */}
      {filtered.length > 0 && unpaidTotal > 0 && (
        <div className="text-xs text-muted-foreground">
          {filtered.filter((i) => i._effectiveStatus !== "paid").length} facture(s) non soldée(s) —
          reste à encaisser :{" "}
          <span className="font-medium text-warning">{formatTND(unpaidTotal)}</span>
        </div>
      )}

      {/* List */}
      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-10 text-center text-muted-foreground text-sm">Chargement…</div>
          ) : allInvoices.length === 0 ? (
            /* Empty state */
            <div className="p-12 text-center space-y-3">
              <Receipt className="size-10 text-muted-foreground/40 mx-auto" />
              <div className="font-semibold text-muted-foreground">
                Aucune facture pour le moment
              </div>
              <div className="text-sm text-muted-foreground">
                Les factures sont créées depuis les devis acceptés.
              </div>
              <Link to="/quotes">
                <Button size="sm" variant="outline" className="mt-1">
                  Voir les devis acceptés
                </Button>
              </Link>
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-10 text-center text-muted-foreground text-sm">
              Aucune facture ne correspond à votre recherche.
            </div>
          ) : (
            <div className="divide-y">
              {filtered.map((inv: any) => {
                const meta = STATUS_META[inv._effectiveStatus] ?? {
                  label: inv._effectiveStatus,
                  cls: "bg-muted text-muted-foreground",
                  action: "",
                };
                const isPaid = inv._effectiveStatus === "paid";
                return (
                  <div
                    key={inv.id}
                    role="button"
                    onClick={() => nav({ to: "/invoices/$id", params: { id: inv.id } })}
                    className="flex items-center gap-3 p-4 flex-wrap cursor-pointer hover:bg-muted/30"
                  >
                    <div className="size-10 rounded-md bg-accent/10 text-accent grid place-items-center shrink-0">
                      <Receipt className="size-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-medium">{inv.invoice_number}</span>
                        <Badge className={meta.cls}>{meta.label}</Badge>
                        {meta.action && (
                          <span className="text-[10px] text-muted-foreground hidden sm:inline">
                            → {meta.action}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {inv.customers?.name} • Émise {fmtD(inv.created_at)} • Échéance{" "}
                        <span className={inv._overdue ? "text-destructive font-medium" : ""}>
                          {fmtD(inv.due_date)}
                        </span>
                      </div>
                    </div>
                    <div className="text-right text-sm shrink-0">
                      <div className="font-semibold">{formatTND(inv.total)}</div>
                      <div className="text-xs text-muted-foreground">
                        Payé {formatTND(inv.paid)} • Reste{" "}
                        <span className={inv._overdue ? "text-destructive font-medium" : ""}>
                          {formatTND(inv.balance)}
                        </span>
                      </div>
                    </div>
                    {/* Action button — only for unpaid */}
                    {!isPaid && (
                      <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
                        <Button
                          size="sm"
                          variant={inv._overdue ? "destructive" : "default"}
                          onClick={() => setPayFor(inv)}
                        >
                          <Plus className="size-4 mr-1" />
                          {inv._overdue ? "Payer" : "Paiement"}
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Payment dialog */}
      {payFor && (
        <PaymentDialog
          invoice={{
            id: payFor.id,
            total: Number(payFor.total),
            paid: Number(payFor.paid),
          }}
          open={!!payFor}
          onOpenChange={(o) => !o && setPayFor(null)}
        />
      )}
    </div>
  );
}
