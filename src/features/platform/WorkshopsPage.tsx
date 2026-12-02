import { useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";

import { StateChip } from "@/components/ui/state-chip";
import { BTabs, CustCell } from "@/shared/bplus";
import { tnDate } from "@/shared/lib/format";
import { SUBSCRIPTION_STATE, stateToken } from "@/shared/lib/state-tokens";
import {
  fetchPlatformWorkshops,
  type SubscriptionStatus,
} from "@/features/subscription/subscription.api";
import { INTERVAL_PER, PLATFORM_COPY } from "@/features/subscription/subscription.copy";
import { amount, dueDate } from "./platform.helpers";

const C = PLATFORM_COPY.workshops;
const STATUSES: SubscriptionStatus[] = [
  "trialing",
  "active",
  "past_due",
  "expired",
  "cancelled",
  "suspended",
  "complimentary",
];

export function WorkshopsPage({ status }: { status?: SubscriptionStatus }) {
  const nav = useNavigate();
  const [search, setSearch] = useState("");
  const { data, isLoading, error } = useQuery({
    queryKey: ["platform", "workshops", search],
    queryFn: () => fetchPlatformWorkshops(search, null),
  });
  const rows = useMemo(() => data ?? [], [data]);
  const list = status ? rows.filter((w) => w.status === status) : rows;
  const message = (text: string, fault?: boolean) => (
    <tr>
      <td colSpan={6} className="empty" style={fault ? { color: "var(--late)" } : undefined}>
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
      <div className="toolbar">
        <label className="search">
          <Search className="i" aria-hidden="true" />
          <span className="sr">{C.search}</span>
          <input
            type="search"
            placeholder={C.search}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      </div>
      <BTabs
        label={C.title}
        items={[
          ["all", C.all, rows.length] as [string, string, number],
          ...STATUSES.map(
            (s) =>
              [s, SUBSCRIPTION_STATE[s].label, rows.filter((w) => w.status === s).length] as [
                string,
                string,
                number,
              ],
          ),
        ]}
        value={status ?? "all"}
        onChange={(k) =>
          nav({
            to: "/platform/workshops",
            search: k === "all" ? {} : { s: k as SubscriptionStatus },
            replace: true,
          })
        }
      />
      <table className="tbl" style={{ marginTop: 6 }}>
        <thead>
          <tr>
            <th>{C.cols.name}</th>
            <th className="m-hide">{C.cols.registered}</th>
            <th>{C.cols.status}</th>
            <th className="m-hide">{C.cols.plan}</th>
            <th className="m-hide">{C.cols.until}</th>
            <th className="r m-hide">{C.cols.price}</th>
          </tr>
        </thead>
        <tbody>
          {isLoading
            ? message(PLATFORM_COPY.loading)
            : error
              ? message(PLATFORM_COPY.loadError, true)
              : list.length === 0
                ? message(C.empty)
                : list.map((w) => {
                    const open = () =>
                      nav({ to: "/platform/workshops/$id", params: { id: w.company_id } });
                    return (
                      <tr
                        key={w.company_id}
                        className="row"
                        tabIndex={0}
                        onClick={open}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") open();
                        }}
                      >
                        <td>
                          <CustCell name={w.name} sub={w.owner_email ?? w.email ?? ""} />
                        </td>
                        <td className="m-hide doc">{tnDate(w.registered_at)}</td>
                        <td>
                          <StateChip state={stateToken(SUBSCRIPTION_STATE, w.status)} />
                          {w.pending_payment && (
                            <small className="muted" style={{ display: "block" }}>
                              {C.pending}
                            </small>
                          )}
                        </td>
                        <td className="m-hide">{w.plan_name}</td>
                        <td className="m-hide doc">{tnDate(dueDate(w))}</td>
                        <td className="r m-hide num">
                          {w.billing_interval === "year"
                            ? `${amount(w.agreed_annual_price, w.currency)} ${INTERVAL_PER.year}`
                            : `${amount(w.agreed_monthly_price, w.currency)} ${INTERVAL_PER.month}`}
                        </td>
                      </tr>
                    );
                  })}
        </tbody>
      </table>
    </>
  );
}
