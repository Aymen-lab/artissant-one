import { Link } from "@tanstack/react-router";
import { Amount } from "@/components/ui/money-card";
import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileText,
  Truck,
  type LucideIcon,
} from "lucide-react";
import { TONE_TILE_CLASSES, type StateTone } from "@/shared/lib/state-tokens";
import type { DashboardActions } from "../dashboard.types";
import { DASHBOARD_COPY as C } from "../dashboard.copy";

type Row = {
  key: string;
  title: string;
  meta: string;
  amount?: number | null;
  link: { to: "/invoices/$id" | "/quotes/$id" | "/delivery-notes/$id"; id: string };
};

type Group = { key: string; title: string; icon: LucideIcon; tone: StateTone; rows: Row[] };

/** "À traiter": neutral priority groups with an icon; red only on the overdue fault (§6a #15). */
export function ActionCockpit({ actions }: { actions: DashboardActions }) {
  const groups: Group[] = [
    {
      key: "overdue",
      title: C.groups.overdue,
      icon: AlertTriangle,
      tone: "fault",
      rows: actions.overdueInvoices.map((f) => ({
        key: f.id,
        title: f.customers?.name ?? f.invoice_number,
        meta: `${f.invoice_number} · ${C.due(f.due_date ? new Date(f.due_date).toLocaleDateString("fr-FR") : "—")}`,
        amount: Number(f.balance ?? 0),
        link: { to: "/invoices/$id", id: f.id },
      })),
    },
    {
      key: "instruments",
      title: "Chèques et traites à encaisser",
      icon: Banknote,
      tone: "neutral",
      rows: (actions.pendingInstruments ?? [])
        .filter((p) => p.invoice_id || p.quote_id)
        .map((p) => ({
          key: p.id,
          title: p.customers?.name ?? "Client",
          meta: [
            p.method === "traite" ? "Traite" : "Chèque",
            p.reference && `N° ${p.reference}`,
            p.expected_collection_date &&
              `prévu le ${new Date(p.expected_collection_date).toLocaleDateString("fr-FR")}`,
          ]
            .filter(Boolean)
            .join(" · "),
          amount: Number(p.amount ?? 0),
          link: p.invoice_id
            ? { to: "/invoices/$id" as const, id: p.invoice_id }
            : { to: "/quotes/$id" as const, id: p.quote_id! },
        })),
    },
    {
      key: "accepted",
      title: C.groups.accepted,
      icon: CheckCircle2,
      tone: "neutral",
      rows: actions.acceptedQuotes.map((q) => ({
        key: q.id,
        title: q.customers?.name ?? q.quote_number,
        meta: [q.quote_number, q.project_name].filter(Boolean).join(" · "),
        amount: Number(q.total ?? 0),
        link: { to: "/quotes/$id", id: q.id },
      })),
    },
    {
      key: "pending",
      title: C.groups.pending,
      icon: Clock,
      tone: "neutral",
      rows: actions.pendingQuotes.map((q) => ({
        key: q.id,
        title: q.customers?.name ?? q.quote_number,
        meta: [q.quote_number, q.project_name].filter(Boolean).join(" · "),
        amount: Number(q.total ?? 0),
        link: { to: "/quotes/$id", id: q.id },
      })),
    },
    {
      key: "undelivered",
      title: C.groups.undelivered,
      icon: FileText,
      tone: "neutral",
      rows: actions.undeliveredInvoices.map((i) => ({
        key: i.id,
        title: i.customers?.name ?? i.invoice_number,
        meta: i.invoice_number,
        link: { to: "/invoices/$id", id: i.id },
      })),
    },
    {
      key: "partial",
      title: C.groups.partial,
      icon: FileText,
      tone: "neutral",
      rows: actions.partiallyDeliveredInvoices.map((i) => ({
        key: i.id,
        title: i.customers?.name ?? i.invoice_number,
        meta: i.invoice_number,
        link: { to: "/invoices/$id", id: i.id },
      })),
    },
    {
      key: "drafts",
      title: C.groups.drafts,
      icon: Truck,
      tone: "neutral",
      rows: actions.draftDeliveryNotes.map((n) => ({
        key: n.id,
        title: n.customers?.name ?? n.delivery_number,
        meta: n.delivery_number,
        link: { to: "/delivery-notes/$id", id: n.id },
      })),
    },
  ].filter((group) => group.rows.length > 0) as Group[];

  return (
    <section aria-labelledby="home-actions" className="rounded-sm border border-line bg-paper">
      <div className="flex items-baseline gap-3 px-4 pb-2.5 pt-3.5">
        <h2 id="home-actions" className="section-title">
          {C.actionsTitle}
        </h2>
      </div>
      {groups.length === 0 ? (
        <div className="border-t border-line px-4 py-6">
          <p className="font-semibold">{C.nothingToday}</p>
          <p className="text-sm text-muted-foreground">{C.nothingTodayHint}</p>
        </div>
      ) : (
        groups.map((group) => (
          <div key={group.key}>
            <h3 className="flex items-center gap-2 border-t border-line px-4 pb-2 pt-3.5 font-sans text-[13px] font-semibold uppercase leading-[18px] tracking-[0.06em] text-ink">
              <group.icon className="size-4" aria-hidden="true" />
              {group.title}
              <span className="font-display text-[13px] font-semibold tracking-normal text-muted-foreground">
                {group.rows.length}
              </span>
            </h3>
            <ul>
              {group.rows.map((row) => (
                <li
                  key={row.key}
                  className="relative grid grid-cols-[28px_minmax(0,1fr)_auto_16px] items-center gap-3 border-t border-line px-4 py-3 hover:bg-row-hover"
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "grid size-7 place-items-center rounded-sm",
                      TONE_TILE_CLASSES[group.tone],
                    )}
                  >
                    <group.icon className="size-4" />
                  </span>
                  <div className="min-w-0">
                    <Link
                      to={row.link.to}
                      params={{ id: row.link.id }}
                      className="block truncate font-semibold leading-5 text-ink after:absolute after:inset-0 hover:underline"
                    >
                      {row.title}
                    </Link>
                    <div className="truncate text-[13px] leading-[18px] text-muted-foreground">
                      {row.meta}
                    </div>
                  </div>
                  {row.amount != null ? (
                    <Amount value={row.amount} className="text-base" />
                  ) : (
                    <span />
                  )}
                  <ChevronRight
                    className="rtl-flip size-4 text-muted-foreground"
                    aria-hidden="true"
                  />
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
    </section>
  );
}
