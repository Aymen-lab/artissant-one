import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { CircleAlert } from "lucide-react";
import { toast } from "sonner";

import { BDrawer } from "@/shared/components/BDrawer";
import { tnd } from "@/shared/lib/format";
import { subtractTnd } from "@/shared/lib/money";
import { confirmCustomerType } from "@/features/customers/customers.api";
import {
  InvoiceIssueError,
  completeCustomerFiscal,
  issueInvoice,
  type InvoiceDetail,
} from "./invoices.api";
import { companyMissing, type InvoiceMoney } from "./invoice-domain";
import { INVOICES_COPY } from "./invoices.copy";

const C = INVOICES_COPY.issue;
type CustomerType = "particulier" | "entreprise";

const blank = (v: string | null | undefined) => !v || !v.trim();

/**
 * Prototype ACT.issue: consequences, inline customer type and MF (saved on the customer before
 * issuing), company readiness, early-invoicing confirmation. The checks rerun on every change;
 * the database re-checks everything in `issue_invoice`.
 */
export function InvoiceIssueDrawer({
  open,
  onOpenChange,
  detail,
  money,
  fulfilled,
  companyId,
  onIssued,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  detail: InvoiceDetail;
  money: InvoiceMoney;
  fulfilled: boolean;
  companyId: string;
  onIssued: () => void;
}) {
  const inv = detail.inv;
  const cust = inv.customers;
  const [type, setType] = useState<CustomerType | "">("");
  const [legal, setLegal] = useState(cust?.legal_name ?? "");
  const [mf, setMf] = useState("");
  const [early, setEarly] = useState(false);
  const [busy, setBusy] = useState(false);
  const [serverMissing, setServerMissing] = useState<string[]>([]);

  const knownType = (cust?.customer_type as CustomerType | null) ?? null;
  const effectiveType = knownType ?? (type || null);
  const ent = effectiveType === "entreprise";
  const needsMf = ent && blank(cust?.tax_id);
  const company = companyMissing(detail.company);
  const customerAddressMissing = ent && blank(cust?.billing_address) && blank(cust?.address);
  const isEarly = !fulfilled;
  // Advances are applied up to the invoice total (issue_invoice); any excess is trop-perçu, never a negative net.
  const deducted = Math.min(money.advances, money.total);
  const overpayment = Math.max(money.overpayment, subtractTnd(money.advances, money.total));
  const disabled =
    busy ||
    company.length > 0 ||
    !effectiveType ||
    (needsMf && !mf.trim()) ||
    customerAddressMissing ||
    (isEarly && !early);

  const issue = async () => {
    if (!cust) return;
    setBusy(true);
    setServerMissing([]);
    try {
      if (!knownType && type) await confirmCustomerType(cust.id, type);
      if (needsMf)
        await completeCustomerFiscal(companyId, cust.id, { tax_id: mf, legal_name: legal });
      const issued = await issueInvoice(inv.id, isEarly && early);
      toast(C.done(issued?.invoice_number ?? ""));
      onOpenChange(false);
      onIssued();
    } catch (e) {
      const err = e as InvoiceIssueError;
      if (err.code === "fiscal_readiness_incomplete") setServerMissing(err.missing);
      else toast.error(err.message || C.failed);
      // The customer may have been updated before the refusal.
      onIssued();
    } finally {
      setBusy(false);
    }
  };

  const missingList = (keys: string[]) => (
    <ul style={{ margin: "6px 0 0", paddingInlineStart: 18 }}>
      {keys.map((k) => (
        <li key={k}>{INVOICES_COPY.missing[k] ?? k}</li>
      ))}
    </ul>
  );
  const customerKeys = [
    ...(customerAddressMissing ? ["customer.address"] : []),
    ...serverMissing.filter((k) => k.startsWith("customer") && k !== "customer.address"),
  ];
  const companyKeys = [
    ...new Set([...company, ...serverMissing.filter((k) => k.startsWith("company"))]),
  ];

  return (
    <BDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={C.title}
      footer={
        <>
          <button type="button" className="btn" onClick={() => onOpenChange(false)}>
            {C.cancel}
          </button>
          <button
            type="button"
            className="btn btn-dark"
            disabled={disabled}
            onClick={() => void issue()}
          >
            {busy ? C.busy : C.confirm}
          </button>
        </>
      }
    >
      <dl className="dl">
        <div>
          <dt>{C.total}</dt>
          <dd className="num">{tnd(money.total)} TND</dd>
        </div>
        <div>
          <dt>{C.advances}</dt>
          <dd className="num">− {tnd(deducted)}</dd>
        </div>
        <div>
          <dt>{C.pending}</dt>
          <dd className="num">{tnd(money.pending)}</dd>
        </div>
        <div>
          <dt>
            <b style={{ color: "var(--ink)" }}>{C.net}</b>
          </dt>
          <dd className="num">
            <b>{tnd(subtractTnd(money.total, deducted))} TND</b>
          </dd>
        </div>
        {overpayment > 0 && (
          <div>
            <dt>{C.overpayment}</dt>
            <dd className="num">{tnd(overpayment)} TND</dd>
          </div>
        )}
      </dl>
      {!knownType && (
        <div className="field" style={{ marginTop: 16 }}>
          <span className="flabel">{C.customerType}</span>
          <div className="segc" role="group" aria-label={C.customerType}>
            {(["particulier", "entreprise"] as const).map((v) => (
              <button key={v} type="button" aria-pressed={type === v} onClick={() => setType(v)}>
                {C[v]}
              </button>
            ))}
          </div>
          <span className="hint">{C.typeHint(cust?.name ?? "")}</span>
        </div>
      )}
      {needsMf && (
        <div className="form" style={{ marginTop: 16 }}>
          <div className="row-2">
            <div className="field">
              <label htmlFor="iLegal">{C.legal}</label>
              <input
                className="inp"
                id="iLegal"
                value={legal}
                onChange={(e) => setLegal(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="iMf">{C.mf}</label>
              <input
                className="inp"
                id="iMf"
                placeholder={C.mfPlaceholder}
                value={mf}
                onChange={(e) => setMf(e.target.value)}
              />
              <span className="hint">{C.mfHint}</span>
            </div>
          </div>
        </div>
      )}
      {companyKeys.length > 0 && (
        <div className="banner fault">
          <CircleAlert className="i" aria-hidden="true" />
          <div className="grow">
            <b>{C.companyMissing}</b>
            {missingList(companyKeys)}
          </div>
          <Link className="btn" to="/settings">
            {C.companyFix}
          </Link>
        </div>
      )}
      {customerKeys.length > 0 && cust && (
        <div className="banner fault">
          <CircleAlert className="i" aria-hidden="true" />
          <div className="grow">
            <b>{C.customerMissing}</b>
            {missingList(customerKeys)}
          </div>
          <Link className="btn" to="/customers/$id" params={{ id: cust.id }}>
            {C.customerFix}
          </Link>
        </div>
      )}
      {isEarly && (
        <label className="check" style={{ marginTop: 16 }}>
          <input type="checkbox" checked={early} onChange={(e) => setEarly(e.target.checked)} />
          <span>{C.early}</span>
        </label>
      )}
      <p className="muted" style={{ margin: "16px 0 0", fontSize: 13 }}>
        {C.after}
      </p>
    </BDrawer>
  );
}
