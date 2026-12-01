import { useMemo } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { Banknote, FileText } from "lucide-react";

import { useAuth } from "@/hooks/use-auth";
import { StateChip } from "@/components/ui/state-chip";
import { usePageHeader } from "@/shared/components/PageHeader";
import { useShellActions } from "@/shared/components/ShellActions";
import { BTabs, Kpi, Logo, Money } from "@/shared/bplus";
import { dfmt, tnd, todayIso } from "@/shared/lib/format";
import { INVOICE_STATE } from "@/shared/lib/state-tokens";
import {
  invoiceMoney,
  invoiceStatus,
  invoiceTotal,
  type InvoiceMoney,
  type InvoiceStatusKey,
} from "./invoice-domain";
import { useInvoiceKpis, useInvoices } from "./invoices.hooks";
import type { InvoiceListItem } from "./invoices.types";
import { INVOICES_COPY as C } from "./invoices.copy";

export type InvoicesFilter = "all" | "draft" | "sent" | "partial" | "paid" | "late" | "cancelled";

type Row = InvoiceListItem & { m: InvoiceMoney; s: InvoiceStatusKey };

const FILTERS: [InvoicesFilter, string, (r: Row) => boolean][] = [
  ["all", C.tabs.all, (r) => r.s !== "cancelled"],
  ["draft", C.tabs.draft, (r) => r.s === "draft"],
  ["sent", C.tabs.sent, (r) => r.s === "sent"],
  ["partial", C.tabs.partial, (r) => r.s === "partially_paid"],
  ["paid", C.tabs.paid, (r) => r.s === "paid"],
  ["late", C.tabs.late, (r) => r.s === "overdue"],
  ["cancelled", C.tabs.cancelled, (r) => r.s === "cancelled"],
];

/** Factures (prototype finance.js `#/factures`). */
export function InvoicesPage() {
  const { profile, can } = useAuth();
  const cid = profile?.company_id;
  const nav = useNavigate();
  const { f = "all" } = useSearch({ from: "/_app/invoices/" });
  const { openPayAny } = useShellActions();

  usePageHeader({
    title: C.title,
    ownHead: true,
    actions: [
      { label: C.acceptedQuotes, icon: FileText, to: "/quotes", search: { filter: "accepted" } },
      ...(can("payment.record")
        ? [{ label: C.recordPayment, icon: Banknote, primary: true, onClick: () => openPayAny() }]
        : []),
    ],
  });

  const { data: invoices = [], isLoading, error } = useInvoices(cid);
  const { data: kpis } = useInvoiceKpis(cid);

  const rows = useMemo<Row[]>(() => {
    const today = todayIso();
    return invoices.map((inv) => {
      const m = invoiceMoney({
        total: invoiceTotal(inv),
        payments: inv.payments,
        deposits: inv.deposits,
      });
      return { ...inv, m, s: invoiceStatus(inv, m, today) };
    });
  }, [invoices]);

  const k = useMemo(() => {
    const issued = rows.filter((r) => r.issue_state === "issued" && !r.cancelled_at);
    const late = issued.filter((r) => r.s === "overdue");
    return {
      rest: issued.reduce((s, r) => s + r.m.rest, 0),
      overdue: late.reduce((s, r) => s + r.m.rest, 0),
      overduePending: late.reduce((s, r) => s + r.m.pending, 0),
      paid: issued.filter((r) => r.s === "paid").length,
    };
  }, [rows]);

  const filter = FILTERS.find(([key]) => key === f) ?? FILTERS[0];
  const list = rows.filter(filter[2]);
  const open = (r: Row) => nav({ to: "/invoices/$id", params: { id: r.id } });

  const message = (text: string, fault?: boolean) => (
    <tr>
      <td colSpan={7} className="empty" style={fault ? { color: "var(--late)" } : undefined}>
        {text}
      </td>
    </tr>
  );

  return (
    <>
      <div className="head">
        <div>
          <h1>{C.title}</h1>
          <p className="sub">{C.sub}</p>
        </div>
      </div>
      <section className="kpis" aria-label={C.summary}>
        <Kpi label={C.kpi.rest} value={<Money value={k.rest} />} color="var(--info)" />
        <Kpi
          label={C.kpi.overdue}
          value={<Money value={k.overdue} />}
          color="var(--late)"
          sub={k.overduePending ? C.kpi.pendingPart(tnd(k.overduePending)) : undefined}
        />
        <Kpi
          label={C.kpi.collectedMonth}
          value={<Money value={kpis?.collectedThisMonth ?? 0} />}
          color="var(--in)"
        />
        <Kpi label={C.kpi.paidCount} value={k.paid} color="var(--muted-foreground)" />
      </section>
      <BTabs
        label={C.title}
        items={FILTERS.map(([key, label, fn]) => [key, label, rows.filter(fn).length])}
        value={filter[0]}
        onChange={(key) =>
          nav({ to: "/invoices", search: key === "all" ? {} : { f: key }, replace: true })
        }
      />
      <div style={{ marginTop: 6 }}>
        <table className="tbl">
          <thead>
            <tr>
              <th>{C.cols.invoice}</th>
              <th className="m-hide">{C.cols.date}</th>
              <th className="m-hide">{C.cols.due}</th>
              <th className="r m-hide">{C.cols.total}</th>
              <th className="r m-hide">{C.cols.paid}</th>
              <th className="r">{C.cols.rest}</th>
              <th className="m-hide">{C.cols.state}</th>
            </tr>
          </thead>
          <tbody>
            {isLoading
              ? message(C.loading)
              : error
                ? message(C.loadError, true)
                : list.length === 0
                  ? message(C.empty)
                  : list.map((r) => {
                      const name = r.customers?.name ?? "";
                      const chip = <StateChip state={INVOICE_STATE[r.s]} />;
                      return (
                        <tr
                          key={r.id}
                          className="row"
                          tabIndex={0}
                          onClick={(e) => {
                            if (!(e.target as HTMLElement).closest("button,a")) open(r);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && e.target === e.currentTarget) open(r);
                          }}
                        >
                          <td>
                            <div className="cust">
                              <Logo name={name} />
                              <div>
                                {r.invoice_number || C.draftOf(r.quotes?.quote_number ?? "")}
                                <small>{name}</small>
                                <span className="m-only m-sub">{chip}</span>
                              </div>
                            </div>
                          </td>
                          <td className="m-hide doc">{dfmt(r.issued_at ?? r.created_at)}</td>
                          <td
                            className="m-hide doc"
                            style={r.s === "overdue" ? { color: "var(--late)" } : undefined}
                          >
                            {dfmt(r.due_date)}
                          </td>
                          <td className="r m-hide num">{tnd(r.m.total)}</td>
                          <td className="r m-hide num" style={{ color: "var(--in)" }}>
                            {tnd(r.m.paid)}
                          </td>
                          <td className="amt num">
                            {tnd(r.m.rest)}
                            {r.m.pending > 0 && (
                              <small
                                className="muted"
                                style={{ display: "block", fontWeight: 400 }}
                              >
                                {C.pendingPart(tnd(r.m.pending))}
                              </small>
                            )}
                          </td>
                          <td className="m-hide">{chip}</td>
                        </tr>
                      );
                    })}
          </tbody>
        </table>
      </div>
    </>
  );
}
