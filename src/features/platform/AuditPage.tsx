import { useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";

import { tnDateTime } from "@/shared/lib/format";
import { fetchPlatformAudit } from "@/features/subscription/subscription.api";
import { AUDIT_ACTION_LABEL, PLATFORM_COPY } from "@/features/subscription/subscription.copy";

const C = PLATFORM_COPY.audit;

/** Platform audit journal, newest first, 100 entries per page. */
export function AuditPage() {
  const [open, setOpen] = useState<number | null>(null);
  const { data, isLoading, error, fetchNextPage, hasNextPage, isFetchingNextPage } =
    useInfiniteQuery({
      queryKey: ["platform", "audit"],
      initialPageParam: null as number | null,
      queryFn: ({ pageParam }) => fetchPlatformAudit(pageParam),
      getNextPageParam: (last) => (last.length === 100 ? last[last.length - 1].id : undefined),
    });
  const rows = data?.pages.flat() ?? [];
  return (
    <>
      <div className="head">
        <div>
          <h1>{C.title}</h1>
          <p className="sub">{C.sub}</p>
        </div>
      </div>
      <table className="tbl" style={{ marginTop: 20 }}>
        <thead>
          <tr>
            <th>{C.cols.date}</th>
            <th>{C.cols.action}</th>
            <th className="m-hide">{C.cols.workshop}</th>
            <th className="m-hide">{C.cols.actor}</th>
            <th className="m-hide">{C.cols.reason}</th>
          </tr>
        </thead>
        <tbody>
          {isLoading ? (
            <tr>
              <td colSpan={5} className="empty">
                {PLATFORM_COPY.loading}
              </td>
            </tr>
          ) : error ? (
            <tr>
              <td colSpan={5} className="empty" style={{ color: "var(--late)" }}>
                {PLATFORM_COPY.loadError}
              </td>
            </tr>
          ) : rows.length === 0 ? (
            <tr>
              <td colSpan={5} className="empty">
                {C.empty}
              </td>
            </tr>
          ) : (
            rows.map((e) => (
              <tr
                key={e.id}
                className="row"
                tabIndex={0}
                onClick={() => setOpen(open === e.id ? null : e.id)}
              >
                <td className="doc">{tnDateTime(e.occurred_at)}</td>
                <td>
                  {AUDIT_ACTION_LABEL[e.action] ?? e.action}
                  {open === e.id && (e.previous || e.result) && (
                    <pre
                      className="num"
                      style={{ whiteSpace: "pre-wrap", fontSize: 12, margin: "8px 0 0" }}
                    >
                      {JSON.stringify({ avant: e.previous, après: e.result }, null, 1)}
                    </pre>
                  )}
                </td>
                <td className="m-hide">{e.company_name ?? "—"}</td>
                <td className="m-hide">{e.actor_email ?? C.system}</td>
                <td className="m-hide">{e.reason ?? ""}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
      {hasNextPage && (
        <button
          type="button"
          className="btn"
          style={{ marginTop: 12 }}
          disabled={isFetchingNextPage}
          onClick={() => fetchNextPage()}
        >
          {C.more}
        </button>
      )}
    </>
  );
}
