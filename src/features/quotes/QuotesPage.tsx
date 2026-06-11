import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useState, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatTND, formatDate } from "@/shared/lib/format";
import { Plus, FileText, Search, SlidersHorizontal } from "lucide-react";

const STATUS_META: Record<string, { label: string; cls: string; action: string }> = {
  draft: {
    label: "Brouillon",
    cls: "bg-muted text-muted-foreground",
    action: "Envoyer au client",
  },
  sent: {
    label: "Envoyé",
    cls: "bg-primary/10 text-primary",
    action: "En attente de réponse",
  },
  follow_up: {
    label: "Relance",
    cls: "bg-warning/15 text-warning",
    action: "Relancer le client",
  },
  accepted: {
    label: "Accepté",
    cls: "bg-success/15 text-success",
    action: "Créer la facture",
  },
  rejected: {
    label: "Refusé",
    cls: "bg-destructive/15 text-destructive",
    action: "Clôturé",
  },
};

type SortKey = "newest" | "oldest" | "highest" | "lowest";

export function QuotesPage() {
  const { profile } = useAuth();
  const cid = profile?.company_id;

  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [sort, setSort] = useState<SortKey>("newest");

  const { data: allQuotes = [], isLoading } = useQuery({
    queryKey: ["quotes", cid],
    enabled: !!cid,
    queryFn: async () =>
      (
        await supabase
          .from("quotes")
          .select("*, customers(name, phone)")
          .eq("company_id", cid!)
          .is("archived_at", null)
          .order("created_at", { ascending: false })
      ).data ?? [],
  });

  const filtered = useMemo(() => {
    let list = allQuotes as any[];

    // Search
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        (r) =>
          r.quote_number?.toLowerCase().includes(q) ||
          r.customers?.name?.toLowerCase().includes(q) ||
          r.project_name?.toLowerCase().includes(q) ||
          r.customers?.phone?.includes(q),
      );
    }

    // Status filter
    if (filterStatus !== "all") {
      list = list.filter((r) => r.status === filterStatus);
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
      case "lowest":
        list = [...list].sort((a, b) => Number(a.total) - Number(b.total));
        break;
      default:
        // newest — already default from Supabase
        break;
    }

    return list;
  }, [allQuotes, search, filterStatus, sort]);

  const totalAmount = filtered.reduce((s: number, q: any) => s + Number(q.total || 0), 0);

  return (
    <div className="space-y-5 max-w-6xl">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
        <div className="flex items-center gap-2 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
            <Input
              placeholder="Rechercher devis, client, projet…"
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
          <Select value={filterStatus} onValueChange={setFilterStatus}>
            <SelectTrigger className="w-36">
              <SelectValue placeholder="Statut" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tous les statuts</SelectItem>
              {Object.entries(STATUS_META).map(([k, v]) => (
                <SelectItem key={k} value={k}>
                  {v.label}
                </SelectItem>
              ))}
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
              <SelectItem value="lowest">Montant ↑</SelectItem>
            </SelectContent>
          </Select>
          <Link to="/quotes/new">
            <Button size="sm">
              <Plus className="size-4 mr-1" />
              Nouveau devis
            </Button>
          </Link>
        </div>
      </div>

      {/* Summary line */}
      {filtered.length > 0 && (
        <div className="text-xs text-muted-foreground">
          {filtered.length} devis{filterStatus !== "all" || search ? " (filtrés)" : ""} — total :{" "}
          <span className="font-medium">{formatTND(totalAmount)}</span>
        </div>
      )}

      {/* List */}
      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-10 text-center text-muted-foreground text-sm">Chargement…</div>
          ) : allQuotes.length === 0 ? (
            /* Empty state */
            <div className="p-12 text-center space-y-3">
              <FileText className="size-10 text-muted-foreground/40 mx-auto" />
              <div className="font-semibold text-muted-foreground">Aucun devis pour le moment</div>
              <div className="text-sm text-muted-foreground">
                Commencez par créer un devis pour un client.
              </div>
              <Link to="/quotes/new">
                <Button size="sm" className="mt-1">
                  <Plus className="size-4 mr-1" />
                  Créer un devis
                </Button>
              </Link>
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-10 text-center text-muted-foreground text-sm">
              Aucun devis ne correspond à votre recherche.
            </div>
          ) : (
            <div className="divide-y">
              {filtered.map((q: any) => {
                const meta = STATUS_META[q.status] ?? {
                  label: q.status,
                  cls: "bg-muted text-muted-foreground",
                  action: "",
                };
                return (
                  <Link
                    key={q.id}
                    to="/quotes/$id"
                    params={{ id: q.id }}
                    className="flex items-center gap-3 p-4 hover:bg-muted/30 group"
                  >
                    <div className="size-10 rounded-md bg-primary/10 text-primary grid place-items-center shrink-0">
                      <FileText className="size-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-medium">{q.quote_number}</span>
                        <Badge className={meta.cls}>{meta.label}</Badge>
                        {q.quote_type === "amendment" && (
                          <Badge className="bg-warning/15 text-warning border-warning/30 border text-[10px]">
                            Avenant
                          </Badge>
                        )}
                        {q.quote_type === "duplicate" && (
                          <Badge className="bg-muted text-muted-foreground text-[10px]">
                            Copie
                          </Badge>
                        )}
                        {meta.action && (
                          <span className="text-[10px] text-muted-foreground hidden sm:inline">
                            → {meta.action}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {q.customers?.name}
                        {q.project_name ? ` • ${q.project_name}` : ""}
                        {" • "}
                        {formatDate(q.created_at)}
                      </div>
                    </div>
                    <div className="font-semibold text-right shrink-0">{formatTND(q.total)}</div>
                  </Link>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
