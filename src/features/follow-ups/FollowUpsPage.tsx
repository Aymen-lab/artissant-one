import { useMemo, useState } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";

import { useAuth } from "@/hooks/use-auth";
import { usePageHeader } from "@/shared/components/PageHeader";
import { BTabs, CustCell, Kpi, Money } from "@/shared/bplus";
import { dfmt, tnd, todayIso } from "@/shared/lib/format";
import { fetchCompany } from "@/features/settings/settings.api";
import { useHomeData } from "@/features/dashboard/dashboard.hooks";
import {
  buildActions,
  buildMoney,
  type ActionGroup,
  type HomeAction,
} from "@/features/dashboard/home-model";
import { ActionFlow } from "@/features/dashboard/components/ActionFlow";
import { FOLLOW_UPS_COPY as C } from "./follow-ups.copy";
import type { ActionsTab } from "./follow-ups.helpers";

const KINDS: [ActionsTab, string, (a: HomeAction) => boolean][] = [
  ["all", C.tabs.all, () => true],
  ["relance", C.tabs.relance, (a) => a.kind === "relance"],
  ["cheque", C.tabs.cheque, (a) => a.kind === "cheque" || a.kind === "rejet"],
  ["decision", C.tabs.decision, (a) => a.kind === "decision"],
  ["invoice", C.tabs.invoice, (a) => a.kind === "invoice" || a.kind === "overpayment"],
];

const SECTIONS: [ActionGroup, string, string][] = [
  ["urgent", C.groups.urgent, C.groups.urgentHint],
  ["upcoming", C.groups.upcoming, C.groups.upcomingHint],
  ["routine", C.groups.routine, C.groups.routineHint],
];

/**
 * Actions: the daily work queue (D06.6, D17.8). One ranked list (home-model buildActions, the same
 * as Home and the sidebar badge), shown as Urgent (open) / À venir / Plus tard (collapsed).
 */
export function FollowUpsPage() {
  const { profile } = useAuth();
  const cid = profile?.company_id;
  const { k = "all" } = useSearch({ from: "/_app/follow-ups" });
  const nav = useNavigate();
  const { data, isLoading, error } = useHomeData(cid);
  const { data: company } = useQuery({
    queryKey: ["company", cid],
    enabled: !!cid,
    queryFn: () => fetchCompany(cid!),
  });
  const [selected, setSelected] = useState<HomeAction | null>(null);
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<Record<ActionGroup, boolean>>({
    urgent: true,
    upcoming: false,
    routine: false,
  });

  usePageHeader({ title: C.title, ownHead: true, actions: undefined });

  const today = todayIso();
  const acts = useMemo(() => (data ? buildActions(data, today) : []), [data, today]);
  const M = useMemo(() => (data ? buildMoney(data, today) : null), [data, today]);

  const kind = KINDS.find(([key]) => key === k) ?? KINDS[0];
  const list = acts.filter(kind[2]);

  const openAction = (a: HomeAction) => {
    setSelected(a);
    setOpen(true);
  };

  const rows = (items: HomeAction[]) =>
    items.map((a) => {
      const isToday = !a.undated && a.next <= today;
      const when = (lower: boolean) =>
        a.undated
          ? lower
            ? C.noDeadlineLower
            : C.noDeadline
          : isToday
            ? lower
              ? C.todayLower
              : C.groups.today
            : dfmt(a.next);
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
                    {a.doc} · {when(true)}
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
            {when(false)}
          </td>
          <td className="amt num">{tnd(a.amount)}</td>
        </tr>
      );
    });

  const status =
    isLoading || (!data && !error) ? C.loading : error ? C.loadError : list.length ? null : C.empty;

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
          value={acts.filter((a) => a.group === "urgent").length}
          color="var(--late)"
        />
        <Kpi
          label={C.kpi.late}
          value={acts.filter((a) => a.kind === "relance" && a.group === "urgent").length}
          color="var(--late)"
        />
        <Kpi
          label={C.kpi.noAnswer}
          value={acts.filter((a) => a.kind === "decision").length}
          color="var(--info)"
        />
        {/* Same figure as Home "Paiements en retard": pending cheques are named, not added. */}
        <Kpi
          label={C.kpi.overdue}
          value={<Money value={M?.lateUncovered ?? 0} />}
          color="var(--late)"
          sub={M?.overduePending ? C.kpi.overduePending(tnd(M.overduePending)) : undefined}
        />
      </section>
      <BTabs
        label={C.title}
        items={KINDS.map(([key, l, f]) => [key, l, acts.filter(f).length])}
        value={kind[0]}
        onChange={(key) =>
          void nav({
            to: "/follow-ups",
            search: { k: key === "all" ? undefined : key },
            replace: true,
          })
        }
      />
      {status ? (
        <p className="muted" style={error ? { color: "var(--late)" } : undefined}>
          {status}
        </p>
      ) : (
        SECTIONS.map(([group, title, hint]) => {
          const items = list.filter((a) => a.group === group);
          if (group !== "urgent" && items.length === 0) return null;
          const shown = expanded[group];
          return (
            <section
              key={group}
              className="mcard card-pad"
              style={{ marginTop: 14 }}
              aria-label={title}
            >
              <div className="card-h">
                <div>
                  <h2>
                    {title} <span className="muted num">{items.length}</span>
                  </h2>
                  <p className="muted" style={{ margin: "2px 0 0", fontSize: 13 }}>
                    {hint}
                  </p>
                </div>
                {group !== "urgent" && (
                  <button
                    type="button"
                    className="btn"
                    aria-expanded={shown}
                    onClick={() => setExpanded((e) => ({ ...e, [group]: !e[group] }))}
                  >
                    {shown ? C.groups.hide : C.groups.show(items.length)}
                  </button>
                )}
              </div>
              {group === "urgent" && items.length === 0 ? (
                <p className="muted" style={{ margin: 0 }}>
                  {C.groups.urgentEmpty}
                </p>
              ) : (
                shown && (
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>{C.cols.customer}</th>
                        <th className="m-hide">{C.cols.document}</th>
                        <th className="m-hide">{C.cols.follow}</th>
                        <th className="m-hide">{C.cols.next}</th>
                        <th className="r">{C.cols.amount}</th>
                      </tr>
                    </thead>
                    <tbody>{rows(items)}</tbody>
                  </table>
                )
              )}
            </section>
          );
        })
      )}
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
