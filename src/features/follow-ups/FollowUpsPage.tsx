import { useMemo, useState } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";

import { useAuth } from "@/hooks/use-auth";
import { usePageHeader } from "@/shared/components/PageHeader";
import { BTabs, CustCell, Kpi, Money } from "@/shared/bplus";
import { dfmt, tnd, todayIso } from "@/shared/lib/format";
import { fetchCompany } from "@/features/settings/settings.api";
import { useHomeData } from "@/features/dashboard/dashboard.hooks";
import { buildActions, buildMoney, type HomeAction } from "@/features/dashboard/home-model";
import { ActionFlow } from "@/features/dashboard/components/ActionFlow";
import { FOLLOW_UPS_COPY as C } from "./follow-ups.copy";
import type { ActionsTab, ActionsWhen } from "./follow-ups.helpers";

const GROUPS: [ActionsTab, string, (a: HomeAction) => boolean][] = [
  ["all", C.tabs.all, () => true],
  ["relance", C.tabs.relance, (a) => a.kind === "relance"],
  ["cheque", C.tabs.cheque, (a) => a.kind === "cheque" || a.kind === "rejet"],
  ["decision", C.tabs.decision, (a) => a.kind === "decision"],
  ["invoice", C.tabs.invoice, (a) => a.kind === "invoice"],
];

/** Actions (prototype app.js route "/actions"), ported 1:1 on the real ranked actions. */
export function FollowUpsPage() {
  const { profile } = useAuth();
  const cid = profile?.company_id;
  const { k = "all", w = "all" } = useSearch({ from: "/_app/follow-ups" });
  const nav = useNavigate();
  const { data, isLoading, error } = useHomeData(cid);
  const { data: company } = useQuery({
    queryKey: ["company", cid],
    enabled: !!cid,
    queryFn: () => fetchCompany(cid!),
  });
  const [selected, setSelected] = useState<HomeAction | null>(null);
  const [open, setOpen] = useState(false);

  usePageHeader({ title: C.title, ownHead: true, actions: undefined });

  const today = todayIso();
  const acts = useMemo(() => (data ? buildActions(data, today) : []), [data, today]);
  const M = useMemo(() => (data ? buildMoney(data, today) : null), [data, today]);

  const setSearch = (next: { k?: ActionsTab; w?: ActionsWhen }) => {
    const s = { k, w, ...next };
    void nav({
      to: "/follow-ups",
      search: { k: s.k === "all" ? undefined : s.k, w: s.w === "all" ? undefined : s.w },
      replace: true,
    });
  };
  const byWhen = (a: HomeAction) => w === "all" || a.bucket === w;
  const group = GROUPS.find(([key]) => key === k) ?? GROUPS[0];
  const list = acts.filter(group[2]).filter(byWhen);
  const W: [ActionsWhen, string][] = [
    ["all", C.when.all],
    ["today", C.when.today],
    ["week", C.when.week],
    ["later", C.when.later],
  ];

  const openAction = (a: HomeAction) => {
    setSelected(a);
    setOpen(true);
  };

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
          label={C.kpi.today}
          value={acts.filter((a) => a.bucket === "today").length}
          color="var(--ink)"
        />
        <Kpi
          label={C.kpi.late}
          value={acts.filter((a) => a.kind === "relance").length}
          color="var(--late)"
        />
        <Kpi
          label={C.kpi.noAnswer}
          value={acts.filter((a) => a.kind === "decision").length}
          color="var(--info)"
        />
        <Kpi
          label={C.kpi.overdue}
          value={<Money value={M?.overdue ?? 0} />}
          color="var(--late)"
          sub={M?.overduePending ? C.kpi.overduePending(tnd(M.overduePending)) : undefined}
        />
      </section>
      <BTabs
        label={C.title}
        items={GROUPS.map(([key, l, f]) => [key, l, acts.filter(f).filter(byWhen).length])}
        value={group[0]}
        onChange={(key) => setSearch({ k: key })}
      />
      <div className="toolbar">
        <div className="segc" role="group" aria-label={C.when.label}>
          {W.map(([key, l]) => (
            <button
              key={key}
              type="button"
              aria-pressed={key === w}
              onClick={() => setSearch({ w: key })}
            >
              {l}
              <span className="muted num" style={{ marginInlineStart: 6 }}>
                {key === "all" ? acts.length : acts.filter((a) => a.bucket === key).length}
              </span>
            </button>
          ))}
        </div>
      </div>
      <table className="tbl">
        <thead>
          <tr>
            <th>{C.cols.customer}</th>
            <th className="m-hide">{C.cols.document}</th>
            <th className="m-hide">{C.cols.priority}</th>
            <th className="m-hide">{C.cols.follow}</th>
            <th className="m-hide">{C.cols.next}</th>
            <th className="r">{C.cols.amount}</th>
          </tr>
        </thead>
        <tbody>
          {isLoading || (!data && !error) ? (
            <tr>
              <td colSpan={6} className="empty">
                {C.loading}
              </td>
            </tr>
          ) : error ? (
            <tr>
              <td colSpan={6} className="empty" style={{ color: "var(--late)" }}>
                {C.loadError}
              </td>
            </tr>
          ) : list.length === 0 ? (
            <tr>
              <td colSpan={6} className="empty">
                {C.empty}
              </td>
            </tr>
          ) : (
            list.map((a) => {
              const isToday = a.next <= today;
              return (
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
                      sub={
                        <>
                          {a.title}
                          <span className="m-only">
                            {a.prio[0]} · {isToday ? C.todayLower : dfmt(a.next)}
                          </span>
                        </>
                      }
                    />
                  </td>
                  <td className="m-hide doc">
                    {a.doc}
                    <small style={{ display: "block" }}>{a.short}</small>
                  </td>
                  <td className="m-hide">
                    <span className={`st ${a.prio[1]}`}>{a.prio[0]}</span>
                  </td>
                  <td className="m-hide">
                    {a.follow}
                    {a.promise && (
                      <small className="muted" style={{ display: "block" }}>
                        {C.promise(dfmt(a.promise))}
                      </small>
                    )}
                  </td>
                  <td
                    className="m-hide doc"
                    style={isToday ? { color: "var(--ink)", fontWeight: 550 } : undefined}
                  >
                    {isToday ? C.when.today : dfmt(a.next)}
                  </td>
                  <td className="amt num">{tnd(a.amount)}</td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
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
