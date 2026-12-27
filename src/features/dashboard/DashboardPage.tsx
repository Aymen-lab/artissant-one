import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Banknote } from "lucide-react";

import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";
import { usePageHeader } from "@/shared/components/PageHeader";
import { useShellActions } from "@/shared/components/ShellActions";
import { CustCell, Money } from "@/shared/bplus";
import { tnd, tndParts, todayIso } from "@/shared/lib/format";
import { fetchCompany } from "@/features/settings/settings.api";
import { useHomeData } from "./dashboard.hooks";
import { buildActions, buildMoney, type HomeAction } from "./home-model";
import { ActionFlow } from "./components/ActionFlow";
import { SubscriptionNotice } from "@/features/subscription/SubscriptionNotice";
import { DASHBOARD_COPY as C } from "./dashboard.copy";

/** Accueil (prototype app.js route "/"), ported 1:1 on real money and actions. */
export function DashboardPage() {
  const { profile, user, can, subscription } = useAuth();
  const cid = profile?.company_id;
  const { openPayAny } = useShellActions();
  const { data, isLoading, error, refetch } = useHomeData(cid);
  const { data: company } = useQuery({
    queryKey: ["company", cid],
    enabled: !!cid,
    queryFn: () => fetchCompany(cid!),
  });
  const [selected, setSelected] = useState<HomeAction | null>(null);
  const [open, setOpen] = useState(false);

  // Bar: Home tile crumb and the default Paiement / Client / Nouveau devis.
  usePageHeader({ title: C.title, ownHead: true, actions: undefined });

  const today = todayIso();
  const M = useMemo(() => (data ? buildMoney(data, today) : null), [data, today]);
  const acts = useMemo(() => (data ? buildActions(data, today) : []), [data, today]);

  const now = new Date();
  const dateLine = now.toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  const monthName = now.toLocaleDateString("fr-FR", { month: "long" });
  const who = profile?.full_name || user?.email || "";
  const firstName = who.split(/[\s@]/)[0] ?? "";

  const openAction = (a: HomeAction) => {
    setSelected(a);
    setOpen(true);
  };

  return (
    <>
      <h1>{C.hello(firstName)}</h1>
      <p className="sub">
        {dateLine.charAt(0).toUpperCase() + dateLine.slice(1)}
        {company?.name ? ` · ${company.name}` : ""}
      </p>
      <SubscriptionNotice subscription={subscription} />
      {M ? (
        <MoneyBlock
          M={M}
          monthName={monthName}
          onPay={can("payment.record") ? () => openPayAny() : undefined}
        />
      ) : (
        <section className="money-grid" aria-labelledby="bal" aria-busy={isLoading}>
          <div className="mcard balance">
            <div className="label" id="bal">
              {C.money.collected(monthName)}
            </div>
            {error ? (
              <p style={{ color: "var(--late)" }}>
                {C.loadError}{" "}
                <button type="button" className="link" onClick={() => void refetch()}>
                  {C.retry}
                </button>
              </p>
            ) : (
              <p className="muted">{C.loading}</p>
            )}
          </div>
        </section>
      )}
      <section aria-labelledby="todo" style={{ marginTop: 32 }}>
        <div className="section-t" style={{ marginTop: 0 }}>
          <h2 id="todo">{C.todo}</h2>
          <Link className="link" to="/follow-ups">
            {C.seeAll(acts.length)}
            <ArrowRight className="i" aria-hidden="true" />
          </Link>
        </div>
        <table className="tbl">
          <thead>
            <tr>
              <th>{C.cols.customer}</th>
              <th className="m-hide">{C.cols.action}</th>
              <th className="m-hide">{C.cols.document}</th>
              <th className="m-hide">{C.cols.situation}</th>
              <th className="r">{C.cols.amount}</th>
            </tr>
          </thead>
          <tbody>
            {!data ? (
              <tr>
                <td
                  colSpan={5}
                  className="empty"
                  style={error ? { color: "var(--late)" } : undefined}
                >
                  {error ? C.loadError : C.loading}
                </td>
              </tr>
            ) : acts.length === 0 ? (
              <tr>
                <td colSpan={5} className="empty">
                  {C.empty}
                </td>
              </tr>
            ) : (
              acts.slice(0, 5).map((a) => (
                <tr
                  key={a.id}
                  className="row"
                  tabIndex={0}
                  onClick={() => openAction(a)}
                  onKeyDown={(e) => e.key === "Enter" && openAction(a)}
                >
                  <td>
                    <CustCell
                      name={a.customer.name}
                      sub={<span className="m-only">{a.title}</span>}
                    />
                  </td>
                  <td className="m-hide" style={{ color: "var(--ink-2)" }}>
                    {a.title}
                  </td>
                  <td className="m-hide doc">{a.doc}</td>
                  <td className="m-hide">
                    <span className={`st ${a.tone}`}>{a.short}</span>
                  </td>
                  <td className="amt num">{tnd(a.amount)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>
      {cid && (
        <ActionFlow
          action={selected}
          open={open}
          onClose={() => setOpen(false)}
          companyId={cid}
          companyName={company?.name ?? ""}
        />
      )}
    </>
  );
}

type StatLink = { to: "/payments" | "/follow-ups" | "/work"; search?: { k: "relance" } };

function MoneyBlock({
  M,
  monthName,
  onPay,
}: {
  M: ReturnType<typeof buildMoney>;
  monthName: string;
  onPay?: () => void;
}) {
  const p = tndParts(M.collected);
  const parts: [string, number, string][] = [
    [C.money.lateUncovered, M.lateUncovered, "var(--late)"],
    [C.money.notDue, M.notDue, "var(--due)"],
    [C.money.pending, M.pending, "var(--pend-mark)"],
  ];
  const tot = parts.reduce((s, x) => s + x[1], 0);
  const cmax = Math.max(...M.cash.map((x) => x.v), 0.001);
  const stats: [string, string, number, string, string, StatLink][] = [
    [
      C.stats.pending,
      "var(--pend-mark)",
      M.pending,
      C.stats.pendingScope(M.pendingCount),
      C.stats.pendingLink,
      { to: "/payments" },
    ],
    [
      C.stats.overdue,
      "var(--late)",
      // Same figure as the bar's "En retard, non couvert": pending cheques/traites are not chased
      // (D01.2), so they are named separately instead of being added to the late amount.
      M.lateUncovered,
      C.stats.overdueScope(M.overdueCount, M.overduePending ? tnd(M.overduePending) : null),
      C.stats.overdueLink,
      { to: "/follow-ups", search: { k: "relance" } },
    ],
    [
      C.stats.toInvoice,
      "var(--ink)",
      M.toInvoice,
      C.stats.toInvoiceScope(M.toInvoiceCount),
      C.stats.toInvoiceLink,
      { to: "/work" },
    ],
  ];
  return (
    <section className="money-grid" aria-labelledby="bal">
      <div className="mcard balance">
        <div className="balance-top">
          <div>
            <div className="label" id="bal">
              {C.money.collected(monthName)}
            </div>
            <div className="big num">
              <span className="int">{p.int}</span>
              <span className="dec">,{p.dec}</span>
              <span className="cur">TND</span>
            </div>
            <div className="delta">
              <span>
                {C.money.prev}
                <b className="num" style={{ color: "var(--ink-2)", fontWeight: 550 }}>
                  {tnd(M.prev)} TND
                </b>
                {C.money.prevScope}
              </span>
            </div>
          </div>
          {onPay && (
            <button type="button" className="btn" onClick={onPay}>
              <Banknote className="i" aria-hidden="true" />
              {C.money.record}
            </button>
          )}
        </div>
        <div className="seg" aria-hidden="true">
          {tot > 0 &&
            parts.map((x) => <i key={x[0]} style={{ flex: x[1] / tot, background: x[2] }} />)}
        </div>
        <div className="legend num">
          <span>
            {C.money.rest} <b>{tnd(tot)} TND</b>
          </span>
          {parts.map((x) => (
            <span key={x[0]}>
              <i style={{ background: x[2] }} />
              {x[0]} <b>{tnd(x[1])}</b>
            </span>
          ))}
        </div>
        <div className="chart" role="group" aria-label={C.money.chart}>
          {M.cash.map((x) => (
            <div key={x.m} className={cn("cbar", x.current && "cur")}>
              <span className="tip num">
                {x.m} : {tnd(x.v)} TND{x.current ? C.money.current : ""}
              </span>
              <span className="area">
                <button
                  type="button"
                  aria-label={`${x.m} : ${tnd(x.v)} TND`}
                  style={{ height: `${Math.max(4, Math.round((x.v / cmax) * 100))}%` }}
                />
              </span>
              <span>{x.m}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="stats">
        {stats.map(([k, color, v, s, link, to]) => (
          <div key={k} className="mcard stat">
            <div className="k">
              <i style={{ background: color }} />
              {k}
            </div>
            <div className="v num">
              <Money value={v} />
            </div>
            <div className="s">{s}</div>
            <Link {...to}>
              {link}
              <ArrowRight className="i" aria-hidden="true" />
            </Link>
          </div>
        ))}
      </div>
    </section>
  );
}
