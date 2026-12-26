import { useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchQuoteRefunds } from "@/features/payments/refunds.api";
import { RefundDialog } from "@/features/payments/RefundDialog";
import { subtractTnd, sumTnd } from "@/shared/lib/money";
import {
  Banknote,
  CircleAlert,
  FileCheck,
  FileText,
  GitBranch,
  Info,
  MessageCircle,
  Printer,
  Settings,
  Truck,
} from "lucide-react";
import { toast } from "sonner";

import { useAuth } from "@/hooks/use-auth";
import { StateChip } from "@/components/ui/state-chip";
import { usePageHeader } from "@/shared/components/PageHeader";
import { BDrawer } from "@/shared/components/BDrawer";
import { BTabs, Logo, Money } from "@/shared/bplus";
import { dfmt, days, tnd, todayIso } from "@/shared/lib/format";
import {
  DELIVERY_NOTE_STATE,
  FOLLOW_UP_STATE,
  INVOICE_STATE,
  QUOTE_STATE,
  stateToken,
} from "@/shared/lib/state-tokens";
import { RelanceDrawer } from "@/features/follow-ups/RelanceDrawer";
import { fetchFulfilment } from "@/features/quotes/quotes.api";
import { PaymentDialog, type PaymentRecord } from "@/features/payments/PaymentDialog";
import { PaymentHistory, PaymentRows } from "@/features/payments/PaymentHistory";
import { useInvoicePayments } from "@/features/payments/useInvoicePayments";
import { PAYMENTS_COPY } from "@/features/payments/payments.copy";
import { DocSheet, InvoiceDocument, PrintArea } from "./InvoiceDocument";
import { invoiceDocModel } from "./invoice-doc-model";
import { InvoiceIssueDrawer } from "./InvoiceIssueDrawer";
import { cancelInvoice } from "./invoices.api";
import { invoiceMoney, invoiceStatus, invoiceTotal } from "./invoice-domain";
import { useInvoiceDetail } from "./invoices.hooks";
import { INVOICES_COPY } from "./invoices.copy";

export type InvoiceTab = "overview" | "invoice" | "payments" | "documents";

const C = INVOICES_COPY.detail;
const flex = (v: number) => v || 0.0001;

/** Facture (prototype finance.js `#/factures/:id`). */
export function InvoiceDetailPage({ id }: { id: string }) {
  const { profile, can } = useAuth();
  const cid = profile?.company_id;
  const nav = useNavigate();
  const qc = useQueryClient();
  const { tab = "overview", pay } = useSearch({ from: "/_app/invoices/$id" });
  const { invalidateInvoicePayments } = useInvoicePayments(id);
  const [payOpen, setPayOpen] = useState(false);
  const [issueOpen, setIssueOpen] = useState(false);
  const [abandonOpen, setAbandonOpen] = useState(false);
  const [abandoning, setAbandoning] = useState(false);
  const [relanceOpen, setRelanceOpen] = useState(false);

  const { data, isLoading, error, refetch } = useInvoiceDetail(id, cid);
  const rootId = data?.inv.quote_id ?? null;
  const { data: fulfilment } = useQuery({
    queryKey: ["quote-fulfilment", rootId],
    enabled: !!rootId,
    queryFn: () => fetchFulfilment(rootId!),
  });
  // Refunds of the job (I2): paid back outside the invoice, which stays unchanged.
  const { data: refunds = [] } = useQuery({
    queryKey: ["quote-refunds", rootId],
    enabled: !!rootId,
    queryFn: () => fetchQuoteRefunds(rootId!),
  });
  const [refundOpen, setRefundOpen] = useState(false);
  const refundedDone = sumTnd(
    refunds.filter((r) => r.status === "completed").map((r) => Number(r.amount)),
  );
  const refundPlanned = sumTnd(
    refunds.filter((r) => r.status === "pending").map((r) => Number(r.amount)),
  );

  const inv = data?.inv;
  const no = inv?.invoice_number ?? null;
  usePageHeader({
    title: no ?? C.draftTitle,
    ownHead: true,
    crumbs: [{ label: INVOICES_COPY.title, to: "/invoices" }, { label: no ?? C.draft }],
    actions: [{ label: C.print, icon: Printer, onClick: () => window.print() }],
  });

  const money = useMemo(
    () =>
      data
        ? invoiceMoney({
            total: invoiceTotal(data.inv),
            payments: data.payments,
            deposits: data.deposits,
          })
        : null,
    [data],
  );
  const status = inv && money ? invoiceStatus(inv, money, todayIso()) : null;
  // Trop-perÃ§u still to pay back: refunds already planned or done are deducted (never the invoice).
  const toRefund = money
    ? Math.max(0, subtractTnd(money.overpayment, refundedDone, refundPlanned))
    : 0;
  const canCollect =
    !!money &&
    status !== "draft" &&
    status !== "cancelled" &&
    money.rest > 0 &&
    can("payment.record");

  // `?pay=1` (shell "Enregistrer un paiement") opens the payment drawer once, then leaves the URL.
  useEffect(() => {
    if (!pay || !data) return;
    if (canCollect) setPayOpen(true);
    nav({ to: "/invoices/$id", params: { id }, search: { tab }, replace: true });
  }, [pay, data, canCollect, nav, id, tab]);

  if (isLoading || !data || !inv || !money || !status) {
    return (
      <div className="head">
        <div>
          <h1>{error ? C.notFound : C.draftTitle}</h1>
          <p className="sub" style={error ? { color: "var(--late)" } : undefined}>
            {error ? C.loadError : INVOICES_COPY.loading}
          </p>
          {error && (
            <button type="button" className="btn" onClick={() => void refetch()}>
              {C.retry}
            </button>
          )}
        </div>
      </div>
    );
  }

  const cust = inv.customers;
  const q = inv.quotes;
  const draft = status === "draft";
  const late = status === "overdue";
  const name = cust?.name ?? "";
  const followup = data.followups[0];
  const docModel = invoiceDocModel(data, money);

  // Prototype invPayments(): invoice payments plus the quote's advances.
  const payments = [
    ...data.deposits,
    ...data.payments.filter((p) => p.payment_type !== "deposit"),
  ].sort((a, b) => (b.paid_at ?? "").localeCompare(a.paid_at ?? "")) as PaymentRecord[];
  const docOf = (p: PaymentRecord) =>
    p.payment_type === "deposit" ? (q?.quote_number ?? "") : (no ?? C.draft);

  const setTab = (next: InvoiceTab) =>
    nav({
      to: "/invoices/$id",
      params: { id },
      search: next === "overview" ? {} : { tab: next },
      replace: true,
    });

  const changed = () => {
    invalidateInvoicePayments();
    void qc.invalidateQueries({ queryKey: ["company-payments"] });
    void qc.invalidateQueries({ queryKey: ["work-jobs"] });
  };

  const startRelance = () => {
    if (!cust?.whatsapp && !cust?.phone) return toast.error(C.noPhone);
    setRelanceOpen(true);
  };

  const abandon = async () => {
    setAbandoning(true);
    try {
      await cancelInvoice(id);
      toast(INVOICES_COPY.abandon.done);
      setAbandonOpen(false);
      void qc.invalidateQueries({ queryKey: ["invoices"] });
      void qc.invalidateQueries({ queryKey: ["invoice", id] });
      if (rootId)
        nav({ to: "/quotes/$id", params: { id: rootId }, search: { tab: "finance" } as never });
    } catch (e) {
      toast.error((e as Error).message || INVOICES_COPY.abandon.failed);
    } finally {
      setAbandoning(false);
    }
  };

  const actions = draft ? (
    <>
      {can("invoice.abandon_draft") && (
        <button type="button" className="btn btn-danger" onClick={() => setAbandonOpen(true)}>
          {C.cancelDraft}
        </button>
      )}
      {can("invoice.issue") && (
        <button type="button" className="btn btn-dark" onClick={() => setIssueOpen(true)}>
          <FileCheck className="i" aria-hidden="true" />
          {C.issue}
        </button>
      )}
    </>
  ) : status === "cancelled" ? null : (
    <>
      {late && (
        <button type="button" className="btn" onClick={startRelance}>
          <MessageCircle className="i" aria-hidden="true" />
          {C.relance}
        </button>
      )}
      {canCollect && (
        <button type="button" className="btn btn-dark" onClick={() => setPayOpen(true)}>
          <Banknote className="i" aria-hidden="true" />
          {C.collect}
        </button>
      )}
    </>
  );

  const lateColor = late ? "var(--late)" : "#E5E5E5";
  const summary = (
    <div className="mcard card-pad">
      <div className="card-h">
        <h2>{draft ? C.draftAmount : C.totalInvoice}</h2>
        <StateChip state={INVOICE_STATE[status]} />
      </div>
      <div style={{ fontSize: 24, fontWeight: 700, letterSpacing: "-.02em" }} className="num">
        <Money value={money.total} />
      </div>
      <div className="moneybar" aria-hidden="true">
        <i style={{ flex: flex(money.paid), background: "var(--in)" }} />
        <i style={{ flex: flex(money.pending), background: "var(--pend-mark)" }} />
        <i style={{ flex: flex(money.uncovered), background: lateColor }} />
      </div>
      <div className="mrow">
        <span>
          <i className="dot" style={{ background: "var(--in)" }} />
          {C.alreadyCollected}
        </span>
        <b className="num">{tnd(money.paid)}</b>
      </div>
      <div className="mrow">
        <span>
          <i className="dot" style={{ background: "var(--pend-mark)" }} />
          {C.pending}
        </span>
        <b className="num">{tnd(money.pending)}</b>
      </div>
      <div className="mrow">
        <span>
          <i className="dot" style={{ background: late ? "var(--late)" : "#D4D4D4" }} />
          {C.uncovered}
        </span>
        <b className="num">{tnd(money.uncovered)}</b>
      </div>
      {toRefund > 0 && (
        <div className="mrow">
          <span>
            <i className="dot" style={{ background: "var(--pend-mark)" }} />
            {C.overpayment}
          </span>
          <b className="num">{tnd(toRefund)}</b>
        </div>
      )}
      {refundPlanned > 0 && (
        <div className="mrow">
          <span>{C.refundPlanned}</span>
          <b className="num">{tnd(refundPlanned)}</b>
        </div>
      )}
      {refundedDone > 0 && (
        <div className="mrow">
          <span>{C.refunded}</span>
          <b className="num">− {tnd(refundedDone)}</b>
        </div>
      )}
      {toRefund > 0 && rootId && can("refund.create") && (
        <button
          type="button"
          className="btn"
          style={{ marginTop: 10, width: "100%" }}
          onClick={() => setRefundOpen(true)}
        >
          {PAYMENTS_COPY.refundForm.title}
        </button>
      )}
      <div
        className="mrow"
        style={{ borderTop: "1px solid var(--line)", marginTop: 6, paddingTop: 10 }}
      >
        <span style={{ color: "var(--ink)", fontWeight: 600 }}>{C.rest}</span>
        <b className="num">{tnd(money.rest)} TND</b>
      </div>
    </div>
  );

  const paymentTable = (
    <PaymentRows
      payments={payments}
      readOnly={status === "cancelled"}
      onChanged={changed}
      doc={docOf}
      emptyText={PAYMENTS_COPY.empty}
    />
  );

  const rowNav = (go: () => void) => ({
    className: "row",
    tabIndex: 0,
    onClick: go,
    onKeyDown: (e: KeyboardEvent) => e.key === "Enter" && go(),
  });

  const body =
    tab === "invoice" ? (
      <>
        <div className="section-t" style={{ marginTop: 20 }}>
          <span className="muted">{draft ? C.draftPreview : C.issuedDoc}</span>
          <div className="head-actions">
            <Link className="btn" to="/settings">
              <Settings className="i" aria-hidden="true" />
              {C.layout}
            </Link>
            <button type="button" className="btn" onClick={() => window.print()}>
              <Printer className="i" aria-hidden="true" />
              {C.print}
            </button>
          </div>
        </div>
        <DocSheet>
          <InvoiceDocument model={docModel} heading={2} />
        </DocSheet>
      </>
    ) : tab === "payments" ? (
      <PaymentHistory
        payments={payments}
        readOnly={status === "cancelled"}
        onChanged={changed}
        doc={docOf}
      />
    ) : tab === "documents" ? (
      <table className="tbl" style={{ marginTop: 12 }}>
        <tbody>
          {q && (
            <tr {...rowNav(() => nav({ to: "/quotes/$id", params: { id: q.id } }))}>
              <td>
                <FileText className="i" aria-hidden="true" /> {C.quoteDoc(q.quote_number)}
              </td>
              <td>
                <StateChip state={stateToken(QUOTE_STATE, q.status)} />
              </td>
              <td className="amt num">{tnd(q.total)}</td>
            </tr>
          )}
          {q &&
            data.amendments.map((a) => (
              <tr
                key={a.id}
                {...rowNav(() =>
                  nav({
                    to: "/quotes/$id",
                    params: { id: q.id },
                    search: { tab: "quote" } as never,
                  }),
                )}
              >
                <td>
                  <GitBranch className="i" aria-hidden="true" /> {C.amendmentDoc(a.quote_number)}
                </td>
                <td>
                  <StateChip state={stateToken(QUOTE_STATE, a.status)} />
                </td>
                <td className="amt num">{tnd(a.total)}</td>
              </tr>
            ))}
          {data.deliveryNotes.map((b) => (
            <tr
              key={b.id}
              {...rowNav(() => nav({ to: "/delivery-notes/$id", params: { id: b.id } }))}
            >
              <td>
                <Truck className="i" aria-hidden="true" /> {C.noteDoc(b.delivery_number)}
              </td>
              <td>
                <StateChip state={stateToken(DELIVERY_NOTE_STATE, b.status)} />
              </td>
              <td className="r doc">{dfmt(b.delivery_date)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    ) : (
      <div className="grid-2">
        <div className="stack">
          {draft && (
            <div className="banner warn" style={{ marginTop: 0 }}>
              <Info className="i" aria-hidden="true" />
              <div className="grow">
                <b>{C.draftBanner}</b>
                {C.draftBannerText}
              </div>
            </div>
          )}
          {late && (
            <div className="banner fault" style={{ marginTop: 0 }}>
              <CircleAlert className="i" aria-hidden="true" />
              <div className="grow">
                <b>{C.lateBanner(days(inv.due_date!))}</b>
                {followup?.status
                  ? C.followUp(stateToken(FOLLOW_UP_STATE, followup.status).label) +
                    (followup.promised_date ? C.promise(dfmt(followup.promised_date)) : "")
                  : C.noFollowUp}
              </div>
              <button type="button" className="btn" onClick={startRelance}>
                {C.relanceShort}
              </button>
            </div>
          )}
          <div className="mcard card-pad">
            <h2 style={{ marginBottom: 10 }}>{C.paymentsCard}</h2>
            {paymentTable}
          </div>
        </div>
        <div className="stack">
          {summary}
          <div className="mcard card-pad">
            <div className="card-h">
              <h2>{C.customer}</h2>
              {cust && (
                <Link className="link" to="/customers/$id" params={{ id: cust.id }}>
                  {C.open}
                </Link>
              )}
            </div>
            <div className="cust">
              <Logo name={name} lg />
              <div>
                {name}
                <small>{cust?.phone}</small>
              </div>
            </div>
            {q && (
              <dl className="dl" style={{ marginTop: 12 }}>
                <div>
                  <dt>{C.linkedQuote}</dt>
                  <dd>
                    <Link className="link" to="/quotes/$id" params={{ id: q.id }}>
                      {q.quote_number}
                    </Link>
                  </dd>
                </div>
              </dl>
            )}
          </div>
        </div>
      </div>
    );

  return (
    <>
      <div className="dhead">
        <div className="dtitle">
          <Logo name={name} lg />
          <div>
            <h1>{no ?? C.draftTitle}</h1>
            <div className="meta">
              <StateChip state={INVOICE_STATE[status]} />
              {cust && (
                <Link className="link" to="/customers/$id" params={{ id: cust.id }}>
                  {name}
                </Link>
              )}
              {q?.project_name && (
                <>
                  <span>·</span>
                  <span>{q.project_name}</span>
                </>
              )}
            </div>
          </div>
        </div>
        <div className="head-actions">{actions}</div>
      </div>
      <BTabs
        label={no ?? C.draftTitle}
        items={[
          ["overview", C.tabs.overview],
          ["invoice", C.tabs.invoice],
          ["payments", C.tabs.payments, payments.length],
          ["documents", C.tabs.documents],
        ]}
        value={tab}
        onChange={setTab}
      />
      {body}

      <PrintArea>
        <InvoiceDocument model={docModel} />
      </PrintArea>

      {rootId && (
        <RefundDialog
          quoteId={rootId}
          open={refundOpen}
          onOpenChange={setRefundOpen}
          onSuccess={() => void qc.invalidateQueries()}
        />
      )}
      {canCollect && (
        <PaymentDialog
          invoice={{ id, total: money.total, paid: money.paid, pending: money.pending }}
          customer={name}
          docLabel={no ?? C.draft}
          open={payOpen}
          onOpenChange={setPayOpen}
          onSuccess={changed}
        />
      )}

      {draft && cid && (
        <InvoiceIssueDrawer
          open={issueOpen}
          onOpenChange={setIssueOpen}
          detail={data}
          money={money}
          fulfilled={!!fulfilment}
          companyId={cid}
          onIssued={() => {
            void qc.invalidateQueries({ queryKey: ["invoice", id] });
            void qc.invalidateQueries({ queryKey: ["invoices"] });
            void qc.invalidateQueries({ queryKey: ["quote", rootId] });
            void qc.invalidateQueries({ queryKey: ["work-jobs"] });
          }}
        />
      )}

      <BDrawer
        open={abandonOpen}
        onOpenChange={setAbandonOpen}
        title={INVOICES_COPY.abandon.title}
        footer={
          <>
            <button type="button" className="btn" onClick={() => setAbandonOpen(false)}>
              {INVOICES_COPY.abandon.keep}
            </button>
            <button
              type="button"
              className="btn btn-dark"
              disabled={abandoning}
              onClick={() => void abandon()}
            >
              {INVOICES_COPY.abandon.confirm}
            </button>
          </>
        }
      >
        <p style={{ margin: 0 }}>{INVOICES_COPY.abandon.body}</p>
      </BDrawer>

      {relanceOpen && cid && cust && inv.due_date && (
        <RelanceDrawer
          open={relanceOpen}
          onOpenChange={setRelanceOpen}
          target={{
            quoteId: inv.quote_id ?? null,
            invoiceId: inv.id,
            number: no,
            customer: { ...cust, name },
            // Pending cheques and traites already cover their share: relance the uncovered rest.
            rest: money.uncovered,
            dueDate: inv.due_date,
            issuedAt: inv.issued_at,
            kind: "invoice",
          }}
          latest={followup}
          companyId={cid}
          companyName={data.company?.name ?? ""}
          canManage={can("followup.manage")}
          canRecord={can("contact.record")}
          onSaved={() => {
            void qc.invalidateQueries({ queryKey: ["follow_ups", cid] });
            void qc.invalidateQueries({ queryKey: ["invoice", id] });
          }}
        />
      )}
    </>
  );
}
