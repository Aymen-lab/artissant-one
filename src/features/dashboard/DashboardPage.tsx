import { useAuth } from "@/hooks/use-auth";
import { formatTND } from "@/shared/lib/format";
import { FileText, TrendingUp, AlertCircle, Wallet, Users, Receipt } from "lucide-react";
import { useDashboardActions, useDashboardStats } from "./dashboard.hooks";
import { KpiTile, type KpiTileProps } from "./components/KpiTile";
import { QuickActions } from "./components/QuickActions";
import { ActionCockpit } from "./components/ActionCockpit";
import { useEffect } from "react";
import { toast } from "sonner";

export function DashboardPage() {
  const { profile } = useAuth();
  const cid = profile?.company_id;

  const { data: stats, error: statsError } = useDashboardStats(cid);
  const { data: actionItems, error: actionsError } = useDashboardActions(cid);

  useEffect(() => {
    if (!statsError) return;
    console.error("[dashboard] failed to load stats", statsError);
    toast.error(`Impossible de charger le tableau de bord: ${statsError.message}`);
  }, [statsError]);

  useEffect(() => {
    if (!actionsError) return;
    console.error("[dashboard] failed to load actions", actionsError);
    toast.error(`Impossible de charger les actions: ${actionsError.message}`);
  }, [actionsError]);

  const totalActions =
    (actionItems?.overdueInvoices.length ?? 0) +
    (actionItems?.acceptedQuotes.length ?? 0) +
    (actionItems?.pendingQuotes.length ?? 0);

  const tiles: KpiTileProps[] = [
    {
      label: "Devis ce mois",
      value: stats?.monthQuotes ?? 0,
      icon: FileText,
      hint: "Nouveaux devis créés",
      to: "/quotes",
    },
    {
      label: "Devis acceptés",
      value: stats?.accepted ?? 0,
      icon: TrendingUp,
      hint: "Au total",
      to: "/quotes",
    },
    {
      label: "Factures ouvertes",
      value: stats?.openCount ?? 0,
      icon: Receipt,
      hint: formatTND(stats?.openAmount ?? 0),
      to: "/invoices",
    },
    {
      label: "Montant en retard",
      value: formatTND(stats?.overdueAmt ?? 0),
      icon: AlertCircle,
      hint: `${stats?.overdueCount ?? 0} facture(s)`,
      to: "/invoices",
      urgent: (stats?.overdueAmt ?? 0) > 0,
    },
    {
      label: "Encaissé ce mois",
      value: formatTND(stats?.cash ?? 0),
      icon: Wallet,
      hint: "Paiements reçus",
      to: "/invoices",
    },
    {
      label: "À traiter",
      value: totalActions,
      icon: Users,
      hint: "Actions en attente",
      to: "/invoices",
      urgent: totalActions > 0,
    },
  ];

  return (
    <div className="space-y-6 max-w-7xl">
      {/* KPI tiles */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {tiles.map((t) => (
          <KpiTile key={t.label} {...t} />
        ))}
      </div>

      {/* Quick actions */}
      <QuickActions />

      {/* Action cockpit */}
      <ActionCockpit actions={actionItems} />
    </div>
  );
}
