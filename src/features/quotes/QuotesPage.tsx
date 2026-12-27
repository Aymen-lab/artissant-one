import { useMemo } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Plus, Search } from "lucide-react";

import { useAuth } from "@/hooks/use-auth";
import { usePageHeader } from "@/shared/components/PageHeader";
import { BTabs, Kpi, Logo, Money } from "@/shared/bplus";
import { dfmt, tnd } from "@/shared/lib/format";
import { StateChip } from "@/components/ui/state-chip";
import { paymentState } from "@/features/payments/payment-states";
import { fetchQuotes, isOpenAmendment } from "./quotes.api";
import { matchesQuoteListFilter, type QuoteListFilter } from "./quote-list-helpers";
import { quoteSettlement } from "@/features/payments/quote-settlement";
import { quoteListState, quoteNextStep } from "./quote-next-step";
import { QUOTES_COPY as C } from "./quotes.copy";

type QuoteListItem = Awaited<ReturnType<typeof fetchQuotes>>[number];

const FILTERS: QuoteListFilter[] = ["all", "draft", "sent", "accepted", "rejected", "archived"];

const contract = (q: QuoteListItem) => Number(q.current_contract_amount ?? q.total ?? 0);

/** Devis (prototype sales.js `#/devis`), ported 1:1 on real quotes. */
export function QuotesPage() {
  const { profile, role, can } = useAuth();
  const cid = profile?.company_id;
  const nav = useNavigate();
  const search = useSearch({ from: "/_app/quotes/" });
  const filter = search.filter ?? "all";
  const text = search.q ?? "";

  usePageHeader({
    title: C.title,
    ownHead: true,
    actions: can("quote.draft")
      ? [{ label: C.newQuote, icon: Plus, to: "/quotes/new", primary: true }]
      : [],
  });

  const {
    data: rows = [],
    isLoading,
    error,
  } = useQuery({
    queryKey: ["quotes", cid],
    enabled: !!cid,
    queryFn: () => fetchQuotes(cid!),
  });

  // Filters live in the URL: returning from a quote restores them (FR-079).
  const setSearch = (next: { filter?: QuoteListFilter; q?: string }) =>
    nav({
      to: "/quotes",
      search: (prev: Record<string, unknown>) => {
        const f = next.filter ?? (prev.filter as QuoteListFilter | undefined);
        const q = next.q ?? (prev.q as string | undefined);
        return { filter: f === "all" ? undefined : f, q: q || undefined };
      },
      replace: true,
    } as never);

  const m = useMemo(() => {
    // Amendments live inside their root quote (prototype roots()).
    const roots = rows.filter((q) => q.quote_type !== "amendment");
    const openAmendment = new Map<string, QuoteListItem>();
    for (const a of rows)
      if (a.quote_type === "amendment" && a.parent_quote_id && isOpenAmendment(a))
        openAmendment.set(a.parent_quote_id, a);
    const live = roots.filter((q) => !q.archived_at);
    const sent = live.filter((q) => matchesQuoteListFilter(q, "sent"));
    const acc = live.filter((q) => q.status === "accepted");
    const refused = live.filter((q) => q.status === "rejected").length;
    const now = new Date();
    const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    return {
      roots,
      openAmendment,
      month: roots.filter((q) => q.created_at.startsWith(month)).length,
      sent: sent.reduce((s, q) => s + Number(q.total || 0), 0),
      sentCount: sent.length,
      acc: acc.reduce((s, q) => s + contract(q), 0),
      accCount: acc.length,
      rate:
        acc.length + refused ? `${Math.round((acc.length / (acc.length + refused)) * 100)} %` : "—",
    };
  }, [rows]);

  const needle = text.trim().toLowerCase();
  const all = m.roots.filter(
    (q) =>
      !needle ||
      `${q.quote_number} ${q.project_name ?? ""} ${q.customers?.name ?? ""}`
        .toLowerCase()
        .includes(needle),
  );
  const list = all.filter((q) => matchesQuoteListFilter(q, filter));

  const open = (id: string) => nav({ to: "/quotes/$id", params: { id } });

  return (
    <>
      <div className="head">
        <div>
          <h1>{C.title}</h1>
          <p className="sub">{C.sub}</p>
        </div>
      </div>
      <section className="kpis" aria-label={C.summary}>
        <Kpi label={C.kpi.month} value={m.month} color="var(--ink)" />
        <Kpi
          label={C.kpi.waiting}
          value={<Money value={m.sent} />}
          color="var(--info)"
          sub={C.kpi.count(m.sentCount)}
        />
        <Kpi
          label={C.kpi.accepted}
          value={<Money value={m.acc} />}
          color="var(--in)"
          sub={C.kpi.count(m.accCount)}
        />
        <Kpi
          label={C.kpi.rate}
          value={m.rate}
          color="var(--muted-foreground)"
          sub={C.kpi.rateSub}
        />
      </section>
      <BTabs
        label={C.title}
        items={FILTERS.map((k) => [
          k,
          C.tabs[k],
          all.filter((q) => matchesQuoteListFilter(q, k)).length,
        ])}
        value={filter}
        onChange={(k) => setSearch({ filter: k })}
      />
      <div className="toolbar">
        <label className="search">
          <Search className="i" aria-hidden="true" />
          <input
            placeholder={C.search}
            value={text}
            aria-label={C.searchLabel}
            onChange={(e) => setSearch({ q: e.target.value })}
          />
        </label>
      </div>
      <table className="tbl">
        <thead>
          <tr>
            <th>{C.cols.quote}</th>
            <th className="m-hide">{C.cols.date}</th>
            <th className="m-hide">{C.cols.state}</th>
            <th className="r">{C.cols.amount}</th>
            <th className="m-hide r">{C.cols.action}</th>
          </tr>
        </thead>
        <tbody>
          {isLoading ? (
            <tr>
              <td colSpan={5} className="empty">
                {C.loading}
              </td>
            </tr>
          ) : error ? (
            <tr>
              <td colSpan={5} className="empty" style={{ color: "var(--late)" }}>
                {C.loadError}
              </td>
            </tr>
          ) : list.length === 0 ? (
            <tr>
              <td colSpan={5} className="empty">
                {C.empty}
              </td>
            </tr>
          ) : (
            list.map((q) => {
              const name = q.customers?.name ?? C.noCustomer;
              const am = m.openAmendment.get(q.id) ?? null;
              const invoice = q.invoices.find((f) => !f.cancelled_at) ?? null;
              const n = quoteNextStep({
                status: q.status,
                archived: !!q.archived_at,
                workStatus: q.work_status,
                openAmendmentId: am?.id,
                openAmendmentStatus: am?.status,
                invoice,
                advanceRequested: q.advance_request_amount,
                advanceRecorded: q.deposits
                  .filter((p) => ["collected", "pending"].includes(paymentState(p)))
                  .reduce((s, p) => s + Number(p.amount || 0), 0),
                // A cancelled job has no invoice: its advances and refunds give what is owed back.
                ...(q.cancelled_at
                  ? (() => {
                      const s = quoteSettlement({
                        contract: 0,
                        payments: q.deposits,
                        refunds: q.refunds,
                        retained: q.retained_amount ?? 0,
                      });
                      return { cancelled: true, refundable: s.refundable };
                    })()
                  : {}),
                role,
              });
              return (
                <tr
                  key={q.id}
                  className="row"
                  tabIndex={0}
                  onClick={() => open(q.id)}
                  onKeyDown={(e) => e.key === "Enter" && open(q.id)}
                >
                  <td>
                    <div className="cust">
                      <Logo name={name} />
                      <div>
                        {q.project_name || q.quote_number}
                        <small>
                          {q.quote_number} · {name}
                        </small>
                        <span className="m-only m-sub">
                          {quoteListState(q, am).label} · {dfmt(q.created_at)}
                        </span>
                      </div>
                    </div>
                  </td>
                  <td className="m-hide doc">{dfmt(q.created_at)}</td>
                  <td className="m-hide">
                    <StateChip state={quoteListState(q, am)} />
                  </td>
                  <td className="amt num">{tnd(contract(q))}</td>
                  <td className="m-hide r">
                    <Link
                      className="btn"
                      to="/quotes/$id"
                      params={{ id: q.id }}
                      style={{ height: 30 }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {n.label}
                    </Link>
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </>
  );
}
