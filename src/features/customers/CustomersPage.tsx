import { useEffect, useState } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { MessageCircle, Pencil, Phone, Plus, Search } from "lucide-react";

import { useAuth } from "@/hooks/use-auth";
import { usePageHeader } from "@/shared/components/PageHeader";
import { CustCell } from "@/shared/bplus";
import { tnd } from "@/shared/lib/format";
import { CustomerFormDrawer } from "./CustomerFormDrawer";
import { listFigures } from "./customer-money";
import { useCustomerListFigures, useCustomers } from "./customers.hooks";
import type { Customer } from "./customers.types";
import { CUSTOMERS_COPY as C } from "./customers.copy";

const waHref = (n: string) => `https://wa.me/${n.replace(/\D/g, "")}`;

/** Clients (prototype sales.js `#/clients`), ported 1:1 on real customers. */
export function CustomersPage() {
  const { profile, can } = useAuth();
  const cid = profile?.company_id;
  const nav = useNavigate();
  const { q = "", new: openOnLoad } = useSearch({ from: "/_app/customers/" });
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | undefined>(undefined);

  const openNew = () => {
    setEditing(undefined);
    setOpen(true);
  };
  usePageHeader({
    title: C.title,
    ownHead: true,
    crumbs: [{ label: C.title }],
    actions: can("customer.create")
      ? [{ label: C.newCustomer, icon: Plus, primary: true, onClick: openNew }]
      : [],
  });
  useEffect(() => {
    if (!openOnLoad) return;
    openNew();
    void nav({ to: "/customers", search: (s) => ({ ...s, new: undefined }), replace: true });
    // Runs once per arrival with ?new=1 (shell "Client" action, prototype ACT["new-client"]).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openOnLoad]);

  const { data: list = [], error, isLoading } = useCustomers(cid);
  const { data: raw } = useCustomerListFigures(cid);
  const figures = raw ? listFigures(raw.quotes, raw.invoices, raw.payments) : null;

  useEffect(() => {
    if (error) console.error("[customers] failed to load customers", error);
  }, [error]);

  const setQ = (value: string) =>
    nav({ to: "/customers", search: { q: value || undefined }, replace: true });

  const needle = q.toLowerCase();
  const filtered = list.filter((c) =>
    [c.name, c.phone, c.address].join(" ").toLowerCase().includes(needle),
  );
  const withBalance = figures ? list.filter((c) => (figures.get(c.id)?.rest ?? 0) > 0).length : 0;
  const open1 = (c: Customer) => nav({ to: "/customers/$id", params: { id: c.id } });

  return (
    <>
      <div className="head">
        <div>
          <h1>{C.title}</h1>
          <p className="sub">{isLoading ? "\u00a0" : C.sub(list.length, withBalance)}</p>
        </div>
      </div>
      <div className="toolbar">
        <label className="search">
          <Search className="i" aria-hidden="true" />
          <input
            id="cs"
            placeholder={C.search}
            value={q}
            aria-label={C.searchLabel}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
      </div>
      <table className="tbl">
        <thead>
          <tr>
            <th>{C.cols.customer}</th>
            <th className="m-hide">{C.cols.phone}</th>
            <th className="m-hide">{C.cols.type}</th>
            <th className="r m-hide">{C.cols.quotes}</th>
            <th className="r">{C.cols.balance}</th>
            <th className="m-hide">
              <span className="sr">{C.cols.actions}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {isLoading ? (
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
          ) : filtered.length === 0 ? (
            <tr>
              <td colSpan={6} className="empty">
                {list.length ? C.noMatch : C.empty}
                {can("customer.create") && (
                  <button
                    type="button"
                    className="btn"
                    style={{ marginInlineStart: 8 }}
                    onClick={openNew}
                  >
                    <Plus className="i" aria-hidden="true" />
                    {C.newCustomer}
                  </button>
                )}
              </td>
            </tr>
          ) : (
            filtered.map((c) => {
              const m = figures?.get(c.id);
              return (
                <tr
                  key={c.id}
                  className="row"
                  tabIndex={0}
                  onClick={(e) => {
                    if (!(e.target as HTMLElement).closest("button,a")) void open1(c);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && e.target === e.currentTarget) void open1(c);
                  }}
                >
                  <td>
                    <CustCell name={c.name} sub={c.address ?? ""} />
                  </td>
                  <td className="m-hide doc">{c.phone || "—"}</td>
                  <td className="m-hide">
                    {c.customer_type ? (
                      C.type[c.customer_type]
                    ) : (
                      <span className="st pending">{C.toConfirm}</span>
                    )}
                  </td>
                  <td className="r m-hide num">{m?.quotes ?? (figures ? 0 : "")}</td>
                  <td className="amt num">
                    {m?.rest ? (
                      <span style={{ color: m.late ? "var(--late)" : "inherit" }}>
                        {tnd(m.rest)}
                      </span>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td className="m-hide r">
                    {c.phone ? (
                      <a
                        className="btn btn-ghost btn-icon"
                        href={`tel:${c.phone}`}
                        aria-label={C.call(c.name)}
                      >
                        <Phone className="i" aria-hidden="true" />
                      </a>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        aria-label={C.call(c.name)}
                        disabled
                      >
                        <Phone className="i" aria-hidden="true" />
                      </button>
                    )}
                    {c.whatsapp ? (
                      <a
                        className="btn btn-ghost btn-icon"
                        href={waHref(c.whatsapp)}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={C.whatsapp(c.name)}
                      >
                        <MessageCircle className="i" aria-hidden="true" />
                      </a>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        aria-label={C.whatsapp(c.name)}
                        disabled
                      >
                        <MessageCircle className="i" aria-hidden="true" />
                      </button>
                    )}
                    {can("customer.edit") && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        aria-label={C.edit(c.name)}
                        onClick={() => {
                          setEditing(c);
                          setOpen(true);
                        }}
                      >
                        <Pencil className="i" aria-hidden="true" />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>

      <CustomerFormDrawer open={open} onOpenChange={setOpen} customer={editing} />
    </>
  );
}
