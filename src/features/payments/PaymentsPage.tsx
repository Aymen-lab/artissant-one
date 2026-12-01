import { useMemo } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";

import { useAuth } from "@/hooks/use-auth";
import { usePageHeader } from "@/shared/components/PageHeader";
import { useShellActions } from "@/shared/components/ShellActions";
import { BTabs, Kpi, Money } from "@/shared/bplus";
import { todayIso } from "@/shared/lib/format";
import { paymentState } from "./payment-states";
import { PaymentRows } from "./PaymentHistory";
import { fetchCompanyPayments, type PaymentRow } from "./company-payments.api";
import { PAYMENTS_COPY as C } from "./payments.copy";

export type PaymentsFilter = "all" | "collected" | "pending" | "rejected" | "voided";

const FILTERS: [PaymentsFilter, string, (p: PaymentRow) => boolean][] = [
  ["all", C.tabs.all, () => true],
  ["collected", C.tabs.collected, (p) => paymentState(p) === "collected"],
  ["pending", C.tabs.pending, (p) => paymentState(p) === "pending"],
  ["rejected", C.tabs.rejected, (p) => paymentState(p) === "rejected"],
  ["voided", C.tabs.voided, (p) => ["voided", "reversed"].includes(paymentState(p))],
];

/** Paiements (prototype finance.js `#/paiements`), ported 1:1 on real payments. */
export function PaymentsPage() {
  const { profile, can } = useAuth();
  const cid = profile?.company_id;
  const { f = "all" } = useSearch({ from: "/_app/payments" });
  const nav = useNavigate();
  const qc = useQueryClient();
  const { openPayAny } = useShellActions();

  usePageHeader({
    title: C.title,
    ownHead: true,
    actions: can("payment.record")
      ? [{ label: C.record, icon: Plus, primary: true, onClick: () => openPayAny() }]
      : [],
  });

  const {
    data: payments = [],
    isLoading,
    error,
  } = useQuery({
    queryKey: ["company-payments", cid],
    enabled: !!cid,
    queryFn: () => fetchCompanyPayments(cid!),
  });

  const m = useMemo(() => {
    const now = new Date();
    const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const pending = payments.filter((p) => paymentState(p) === "pending");
    return {
      monthName: now.toLocaleDateString("fr-FR", { month: "long" }),
      collected: payments
        .filter(
          (p) =>
            paymentState(p) === "collected" &&
            (p.collected_at ?? p.paid_at ?? "").startsWith(month),
        )
        .reduce((s, p) => s + p.amount, 0),
      pending: pending.reduce((s, p) => s + p.amount, 0),
      pendingCount: pending.length,
      dueToday: pending.filter((p) => (p.expected_collection_date ?? "") <= todayIso()).length,
      rejected: payments.filter((p) => paymentState(p) === "rejected").length,
    };
  }, [payments]);

  const filter = FILTERS.find(([k]) => k === f) ?? FILTERS[0];
  const list = payments.filter(filter[2]);

  const docLink = (p: PaymentRow) =>
    p.invoice_id
      ? {
          to: "/invoices/$id" as const,
          params: { id: p.invoice_id },
          label: p.invoiceNumber || C.draft,
        }
      : p.quote_id
        ? { to: "/quotes/$id" as const, params: { id: p.quote_id }, label: p.quoteNumber ?? "" }
        : null;

  return (
    <>
      <div className="head">
        <div>
          <h1>{C.title}</h1>
          <p className="sub">{C.sub}</p>
        </div>
      </div>
      <section className="kpis" aria-label={C.summary}>
        <Kpi
          label={C.kpi.collected(m.monthName)}
          value={<Money value={m.collected} />}
          color="var(--in)"
        />
        <Kpi
          label={C.kpi.pending}
          value={<Money value={m.pending} />}
          color="var(--pend-mark)"
          sub={C.kpi.instruments(m.pendingCount)}
        />
        <Kpi label={C.kpi.dueToday} value={m.dueToday} color="var(--ink)" />
        <Kpi label={C.kpi.rejected} value={m.rejected} color="var(--late)" />
      </section>
      <BTabs
        label={C.title}
        items={FILTERS.map(([k, l, fn]) => [k, l, payments.filter(fn).length])}
        value={filter[0]}
        onChange={(k) =>
          nav({ to: "/payments", search: k === "all" ? {} : { f: k }, replace: true })
        }
      />
      <div style={{ marginTop: 6 }}>
        <PaymentRows
          payments={list}
          showCustomer
          doc={(p) => {
            const d = docLink(p);
            return d ? (
              <Link to={d.to} params={d.params}>
                {d.label}
              </Link>
            ) : null;
          }}
          loading={isLoading}
          error={!!error}
          emptyText={C.empty}
          onChanged={() => void qc.invalidateQueries()}
        />
      </div>
    </>
  );
}
