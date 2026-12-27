import { useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Banknote,
  CircleAlert,
  CreditCard,
  ExternalLink,
  FileText,
  Info,
  Landmark,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  Receipt,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";

import { useAuth } from "@/hooks/use-auth";
import { StateChip } from "@/components/ui/state-chip";
import { usePageHeader } from "@/shared/components/PageHeader";
import { useShellActions } from "@/shared/components/ShellActions";
import { BTabs, Kebab, Kpi, Logo, Money } from "@/shared/bplus";
import { dfmt, tnd } from "@/shared/lib/format";
import { subtractTnd } from "@/shared/lib/money";
import {
  INVOICE_STATE,
  PAYMENT_STATE,
  QUOTE_STATE,
  stateToken,
  type StateToken,
} from "@/shared/lib/state-tokens";
import { canRelanceInvoice } from "@/features/invoices/invoice-domain";
import {
  methodLabel,
  normalizeMethod,
  paymentState,
  type PaymentMethod,
} from "@/features/payments/payment-states";
import { confirmPaymentCollection } from "@/features/payments/payments.api";
import { RelanceDrawer } from "@/features/follow-ups/RelanceDrawer";
import { fetchCompany } from "@/features/settings/settings.api";
import { CustomerFormDrawer } from "./CustomerFormDrawer";
import {
  contractAmount,
  customerMoney,
  invoiceMoney,
  isRootQuote,
  quoteStep,
} from "./customer-money";
import { useCustomerWorkspace } from "./customers.hooks";
import type { Customer, CustomerPayment, CustomerWorkspace } from "./customers.types";
import { CUSTOMERS_COPY as C } from "./customers.copy";

export type CustomerTab = "devis" | "factures" | "paiements" | "infos";

const PICON: Record<PaymentMethod, LucideIcon> = {
  cash: Banknote,
  cheque: Receipt,
  traite: FileText,
  transfer: Landmark,
  card: CreditCard,
  other: Wallet,
};

const waHref = (n: string) => `https://wa.me/${n.replace(/\D/g, "")}`;

type QuoteRow = CustomerWorkspace["quotes"][number];
type InvoiceRow = CustomerWorkspace["invoices"][number];

const typeLabel = (c: Customer) => (c.customer_type ? C.type[c.customer_type] : null);

/** Client detail (prototype sales.js `#/clients/:id`), ported 1:1 on the customer workspace. */
export function CustomerDetailPage({
  id,
  tab,
  onTab,
}: {
  id: string;
  tab: CustomerTab;
  onTab: (tab: CustomerTab) => void;
}) {
  const { profile, can } = useAuth();
  const cid = profile?.company_id;
  const nav = useNavigate();
  const qc = useQueryClient();
  const { openPayAny } = useShellActions();
  const [editOpen, setEditOpen] = useState(false);
  const [relanceFor, setRelanceFor] = useState<InvoiceRow | null>(null);

  const { data, isLoading, error } = useCustomerWorkspace(id, !!cid);
  const { data: company } = useQuery({
    queryKey: ["company", cid],
    enabled: !!cid,
    queryFn: () => fetchCompany(cid!),
  });
  const customer = data?.customer ?? null;

  usePageHeader({
    title: customer?.name ?? C.notFound,
    ownHead: true,
    crumbs: [{ label: C.title, to: "/customers" }, { label: customer?.name ?? "…" }],
    actions: customer
      ? [
          ...(can("customer.edit")
            ? [{ label: C.editShort, icon: Pencil, onClick: () => setEditOpen(true) }]
            : []),
          ...(can("quote.draft")
            ? [
                {
                  label: C.newQuote,
                  icon: Plus,
                  primary: true,
                  to: "/quotes/new",
                  search: { c: customer.id },
                },
              ]
            : []),
        ]
      : [],
  });

  const collect = useMutation({
    mutationFn: (p: CustomerPayment) => confirmPaymentCollection(p.id),
    onSuccess: (_, p) => {
      toast(C.collectedToast(methodLabel(p.method), tnd(p.amount)));
      void qc.invalidateQueries();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading || (!data && !error)) {
    return (
      <div className="head">
        <div>
          <h1>{C.title}</h1>
          <p className="sub">{C.loading}</p>
        </div>
      </div>
    );
  }
  if (error || !data || !customer) {
    return (
      <>
        <h1>{C.notFound}</h1>
        <p className="sub" style={error ? { color: "var(--late)" } : undefined}>
          {error ? `${C.loadError} ` : ""}
          <Link className="link" to="/customers">
            {C.backToList}
          </Link>
        </p>
      </>
    );
  }

  const { quotes, invoices, payments, refunds } = data;
  const roots = quotes.filter(isRootQuote);
  const quoteNo = new Map(quotes.map((q) => [q.id, q.quote_number]));
  const m = customerMoney({ quotes, invoices, payments, refunds });
  const inv = invoices.map((f) => ({ f, ...invoiceMoney(f, payments) }));
  const lateInv = inv.find((x) => x.status === "overdue");
  const type = typeLabel(customer);

  const relanceOk =
    !!lateInv &&
    can("followup.manage") &&
    canRelanceInvoice({ invoice: lateInv.f, financialSummary: lateInv.summary, customer });
  const reco: [string, ReactNode, "fault" | "info" | "warn"] | null = lateInv
    ? [
        C.recoLate(tnd(lateInv.summary.remainingBalance)),
        <button
          key="r"
          type="button"
          className="btn btn-dark"
          disabled={!relanceOk}
          onClick={() => setRelanceFor(lateInv.f)}
        >
          <MessageCircle className="i" aria-hidden="true" />
          {C.relance}
        </button>,
        "fault",
      ]
    : m.rest > 0
      ? [
          C.recoCollect(tnd(m.rest)),
          can("payment.record") ? (
            <button
              key="p"
              type="button"
              className="btn btn-dark"
              onClick={() => openPayAny(customer.id)}
            >
              <Banknote className="i" aria-hidden="true" />
              {C.collect}
            </button>
          ) : null,
          "info",
        ]
      : !customer.customer_type
        ? [
            C.recoType,
            can("customer.edit") ? (
              <button key="t" type="button" className="btn" onClick={() => setEditOpen(true)}>
                {C.completeRecord}
              </button>
            ) : null,
            "warn",
          ]
        : null;

  const rowNav = (go: () => void) => ({
    className: "row",
    tabIndex: 0,
    onClick: (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest("button,a")) go();
    },
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key === "Enter" && e.target === e.currentTarget) go();
    },
  });

  const quoteState = (q: QuoteRow): StateToken =>
    quotes.some(
      (a) => a.parent_quote_id === q.id && a.quote_type === "amendment" && a.status === "sent",
    )
      ? { ...QUOTE_STATE.sent, label: C.amendmentSent }
      : stateToken(QUOTE_STATE, q.status);

  const quoteTable = (
    <table className="tbl">
      <thead>
        <tr>
          <th>{C.quoteCols.quote}</th>
          <th className="m-hide">{C.quoteCols.date}</th>
          <th className="m-hide">{C.quoteCols.state}</th>
          <th className="r">{C.quoteCols.amount}</th>
          <th className="m-hide r">{C.quoteCols.action}</th>
        </tr>
      </thead>
      <tbody>
        {roots.length === 0 ? (
          <tr>
            <td colSpan={5} className="empty">
              {C.noQuotes}
            </td>
          </tr>
        ) : (
          roots.map((q) => {
            const s = quoteState(q);
            const act = quoteStep(q, quotes, invoices, payments, refunds);
            return (
              <tr
                key={q.id}
                {...rowNav(() => void nav({ to: "/quotes/$id", params: { id: q.id } }))}
              >
                <td>
                  <div className="cust">
                    <Logo name={customer.name} />
                    <div>
                      {q.project_name || q.project_label || q.quote_number}
                      <small>
                        {q.quote_number} · {customer.name}
                      </small>
                      <span className="m-only m-sub">
                        {s.label} · {dfmt(q.created_at)}
                      </span>
                    </div>
                  </div>
                </td>
                <td className="m-hide doc">{dfmt(q.created_at)}</td>
                <td className="m-hide">
                  <StateChip state={s} />
                </td>
                <td className="amt num">{tnd(contractAmount(q))}</td>
                <td className="m-hide r">
                  <Link
                    className="btn"
                    style={{ height: 30 }}
                    to="/quotes/$id"
                    params={{ id: q.id }}
                    search={{ tab: act.tab } as never}
                  >
                    {act.label}
                  </Link>
                </td>
              </tr>
            );
          })
        )}
      </tbody>
    </table>
  );

  const invoiceTable = (
    <table className="tbl">
      <thead>
        <tr>
          <th>{C.invoiceCols.invoice}</th>
          <th className="m-hide">{C.invoiceCols.date}</th>
          <th className="m-hide">{C.invoiceCols.due}</th>
          <th className="r m-hide">{C.invoiceCols.total}</th>
          <th className="r m-hide">{C.invoiceCols.paid}</th>
          <th className="r">{C.invoiceCols.balance}</th>
          <th className="m-hide">{C.invoiceCols.state}</th>
        </tr>
      </thead>
      <tbody>
        {inv.length === 0 ? (
          <tr>
            <td colSpan={7} className="empty">
              {C.noInvoices}
            </td>
          </tr>
        ) : (
          inv.map(({ f, summary, status }) => {
            const s = stateToken(INVOICE_STATE, status);
            return (
              <tr
                key={f.id}
                {...rowNav(() => void nav({ to: "/invoices/$id", params: { id: f.id } }))}
              >
                <td>
                  <div className="cust">
                    <Logo name={customer.name} />
                    <div>
                      {f.invoice_number || C.draftOf((f.quote_id && quoteNo.get(f.quote_id)) || "")}
                      <small>{customer.name}</small>
                      <span className="m-only m-sub">
                        <StateChip state={s} />
                      </span>
                    </div>
                  </div>
                </td>
                <td className="m-hide doc">{dfmt(f.issued_at ?? f.created_at)}</td>
                <td
                  className="m-hide doc"
                  style={status === "overdue" ? { color: "var(--late)" } : undefined}
                >
                  {dfmt(f.due_date)}
                </td>
                <td className="r m-hide num">{tnd(summary.invoiceTotal)}</td>
                <td className="r m-hide num" style={{ color: "var(--in)" }}>
                  {tnd(summary.paidTotal)}
                </td>
                <td className="amt num">
                  {tnd(summary.remainingBalance)}
                  {summary.pendingTotal > 0 && (
                    <small className="muted" style={{ display: "block", fontWeight: 400 }}>
                      {C.pendingPart(tnd(summary.pendingTotal))}
                    </small>
                  )}
                </td>
                <td className="m-hide">
                  <StateChip state={s} />
                </td>
              </tr>
            );
          })
        )}
      </tbody>
    </table>
  );

  const paymentTable = (
    <table className="tbl">
      <thead>
        <tr>
          <th>{C.paymentCols.payment}</th>
          <th className="m-hide">{C.paymentCols.date}</th>
          <th className="m-hide">{C.paymentCols.reference}</th>
          <th className="m-hide">{C.paymentCols.state}</th>
          <th className="r">{C.paymentCols.amount}</th>
          <th className="m-hide">
            <span className="sr">{C.paymentCols.actions}</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {payments.length === 0 ? (
          <tr>
            <td colSpan={6} className="empty">
              {C.noPayments}
            </td>
          </tr>
        ) : (
          payments.map((p) => {
            const state = paymentState(p);
            const Icon = PICON[normalizeMethod(p.method)];
            const token = stateToken(PAYMENT_STATE, state);
            const doc = p.invoice_id
              ? {
                  to: "/invoices/$id" as const,
                  id: p.invoice_id,
                  label: p.invoices?.invoice_number || C.draft,
                }
              : p.quote_id
                ? {
                    to: "/quotes/$id" as const,
                    id: p.quote_id,
                    label: p.quotes?.quote_number ?? "",
                  }
                : null;
            const acts = (
              <>
                {state === "pending" && can("payment.confirm_collection") && (
                  <button
                    type="button"
                    className="btn"
                    style={{ height: 30 }}
                    disabled={collect.isPending}
                    onClick={() => collect.mutate(p)}
                  >
                    {C.confirmCollection}
                  </button>
                )}{" "}
                {doc && (
                  <Kebab
                    items={[
                      {
                        label: p.invoice_id ? C.openInvoice : C.openQuote,
                        icon: ExternalLink,
                        onSelect: () => void nav({ to: doc.to, params: { id: doc.id } }),
                      },
                    ]}
                  />
                )}
              </>
            );
            const struck = state === "rejected" || state === "voided" || state === "reversed";
            return (
              <tr key={p.id}>
                <td>
                  <div className="cust">
                    <span className="logo" style={{ background: "#F1F1F1", color: "var(--ink-2)" }}>
                      <Icon className="i" aria-hidden="true" />
                    </span>
                    <div>
                      {methodLabel(p.method)} ·{" "}
                      {p.payment_type === "deposit" ? C.advance : C.payment}
                      <small>
                        {doc ? (
                          <Link to={doc.to} params={{ id: doc.id }}>
                            {doc.label}
                          </Link>
                        ) : null}
                      </small>
                      <span className="m-only m-sub">
                        <StateChip state={token} />
                        {state === "pending" &&
                          ` · ${C.expected(dfmt(p.expected_collection_date))}`}
                      </span>
                    </div>
                  </div>
                  {state === "pending" && <div className="m-acts">{acts}</div>}
                </td>
                <td className="m-hide doc">
                  {dfmt(p.paid_at)}
                  {state === "pending" && (
                    <small className="muted" style={{ display: "block" }}>
                      {C.expected(dfmt(p.expected_collection_date))}
                    </small>
                  )}
                </td>
                <td className="m-hide doc">
                  {p.reference ? `${p.bank_name ?? ""} n° ${p.reference}`.trim() : "—"}
                  {p.rejection_reason && (
                    <small style={{ display: "block", color: "var(--late)" }}>
                      {p.rejection_reason}
                    </small>
                  )}
                </td>
                <td className="m-hide">
                  <StateChip state={token} />
                </td>
                <td
                  className="amt num"
                  style={
                    struck
                      ? { textDecoration: "line-through", color: "var(--muted-foreground)" }
                      : undefined
                  }
                >
                  {tnd(p.amount)}
                  {state !== "pending" && doc && <span className="m-only m-kebab">{acts}</span>}
                </td>
                <td className="m-hide r">{acts}</td>
              </tr>
            );
          })
        )}
      </tbody>
    </table>
  );

  const infoTab = (
    <div className="grid-2" style={{ marginTop: 16 }}>
      <div className="mcard card-pad">
        <dl className="dl">
          <div>
            <dt>{C.info.type}</dt>
            <dd>{type ?? C.toConfirm}</dd>
          </div>
          <div>
            <dt>{C.info.legalName}</dt>
            <dd>{customer.legal_name || "—"}</dd>
          </div>
          <div>
            <dt>{C.info.taxId}</dt>
            <dd>{customer.tax_id || "—"}</dd>
          </div>
          <div>
            <dt>{C.info.phone}</dt>
            <dd>{customer.phone || "—"}</dd>
          </div>
          <div>
            <dt>{C.info.whatsapp}</dt>
            <dd>
              {!customer.whatsapp
                ? C.info.no
                : customer.whatsapp.replace(/\D/g, "") === (customer.phone ?? "").replace(/\D/g, "")
                  ? C.info.yes
                  : customer.whatsapp}
            </dd>
          </div>
          <div>
            <dt>{C.info.address}</dt>
            <dd>{customer.address || "—"}</dd>
          </div>
        </dl>
      </div>
      <div className="mcard card-pad">
        <h2>{C.info.notes}</h2>
        <p className={customer.notes ? "" : "muted"} style={{ margin: "10px 0 0" }}>
          {customer.notes || C.info.noNotes}
        </p>
      </div>
    </div>
  );

  return (
    <>
      <div className="dhead">
        <div className="dtitle">
          <Logo name={customer.name} lg />
          <div>
            <h1>{customer.name}</h1>
            <div className="meta">
              {type ?? <span className="st pending">{C.typeToConfirm}</span>}
              <span>·</span>
              {customer.phone || "—"}
              <span>·</span>
              {customer.address || "—"}
            </div>
          </div>
        </div>
        <div className="head-actions">
          {customer.phone ? (
            <a className="btn" href={`tel:${customer.phone}`}>
              <Phone className="i" aria-hidden="true" />
              {C.callShort}
            </a>
          ) : (
            <button type="button" className="btn" disabled>
              <Phone className="i" aria-hidden="true" />
              {C.callShort}
            </button>
          )}
          {customer.whatsapp ? (
            <a
              className="btn"
              href={waHref(customer.whatsapp)}
              target="_blank"
              rel="noopener noreferrer"
            >
              <MessageCircle className="i" aria-hidden="true" />
              {C.whatsappShort}
            </a>
          ) : (
            <button type="button" className="btn" disabled>
              <MessageCircle className="i" aria-hidden="true" />
              {C.whatsappShort}
            </button>
          )}
        </div>
      </div>
      <section className="kpis k5" aria-label={C.figures}>
        <Kpi label={C.kpi.quoted} value={<Money value={m.quoted} />} color="var(--ink)" />
        <Kpi label={C.kpi.invoiced} value={<Money value={m.invoiced} />} color="var(--info)" />
        <Kpi label={C.kpi.collected} value={<Money value={m.collected} />} color="var(--in)" />
        <Kpi label={C.kpi.balance} value={<Money value={m.rest} />} color="var(--pend-mark)" />
        <Kpi label={C.kpi.late} value={<Money value={m.late} />} color="var(--late)" />
      </section>
      {reco && (
        <div className={`banner ${reco[2]}`}>
          {reco[2] === "fault" ? (
            <CircleAlert className="i" aria-hidden="true" />
          ) : (
            <Info className="i" aria-hidden="true" />
          )}
          <div className="grow">
            <b>{C.reco}</b>
            {reco[0]}
          </div>
          {reco[1]}
        </div>
      )}
      <BTabs<CustomerTab>
        label={customer.name}
        items={[
          ["devis", C.tabs.quotes, roots.length],
          ["factures", C.tabs.invoices, invoices.length],
          ["paiements", C.tabs.payments, payments.length],
          ["infos", C.tabs.info],
        ]}
        value={tab}
        onChange={onTab}
      />
      <div style={{ marginTop: 6 }}>
        {tab === "devis"
          ? quoteTable
          : tab === "factures"
            ? invoiceTable
            : tab === "paiements"
              ? paymentTable
              : infoTab}
      </div>

      <CustomerFormDrawer open={editOpen} onOpenChange={setEditOpen} customer={customer} />

      {relanceFor && lateInv && cid && relanceFor.due_date && (
        <RelanceDrawer
          open={!!relanceFor}
          onOpenChange={(o) => !o && setRelanceFor(null)}
          target={{
            quoteId: relanceFor.quote_id ?? null,
            invoiceId: relanceFor.id,
            number: relanceFor.invoice_number,
            customer: {
              id: customer.id,
              name: customer.name,
              address: customer.address,
              phone: customer.phone,
              whatsapp: customer.whatsapp,
            },
            // Pending cheques and traites already cover their share: relance the uncovered rest.
            rest: Math.max(
              0,
              subtractTnd(lateInv.summary.remainingBalance, lateInv.summary.pendingTotal),
            ),
            dueDate: relanceFor.due_date,
            issuedAt: relanceFor.issued_at,
            kind: "invoice",
          }}
          companyId={cid}
          companyName={company?.name ?? ""}
          canManage={can("followup.manage")}
          canRecord={can("contact.record")}
          onSaved={() => {
            void qc.invalidateQueries({ queryKey: ["follow_ups", cid] });
            void qc.invalidateQueries({ queryKey: ["customer", id] });
          }}
        />
      )}
    </>
  );
}
