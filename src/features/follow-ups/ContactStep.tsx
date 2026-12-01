import { Logo } from "@/shared/bplus";
import type { ContactCustomer } from "./follow-ups.types";
import { FOLLOW_UPS_COPY } from "./follow-ups.copy";

const C = FOLLOW_UPS_COPY.contact;

export const CONTACT_TITLE = C.title;

/** Prototype contactSheet() body. */
export function ContactBody({ customer, text }: { customer: ContactCustomer; text: string }) {
  return (
    <>
      <div className="cust">
        <Logo name={customer.name} lg />
        <div style={{ fontSize: 15 }}>
          {customer.name}
          <small>{customer.whatsapp || customer.phone || "—"}</small>
        </div>
      </div>
      <p style={{ margin: "16px 0 10px" }}>{C.lead}</p>
      <blockquote
        style={{
          margin: 0,
          padding: "12px 14px",
          background: "var(--panel)",
          borderRadius: 10,
          color: "var(--ink-2)",
          whiteSpace: "pre-wrap",
        }}
      >
        {text}
      </blockquote>
    </>
  );
}

/** "Pas encore" records nothing; "Oui, message envoyé" records the contact. */
export function ContactFooter({
  onNo,
  onYes,
  busy,
  canRecord = true,
}: {
  onNo: () => void;
  onYes: () => void;
  busy?: boolean;
  canRecord?: boolean;
}) {
  return (
    <>
      <button type="button" className="btn" onClick={onNo}>
        {C.no}
      </button>
      <button type="button" className="btn btn-dark" onClick={onYes} disabled={busy || !canRecord}>
        {C.yes}
      </button>
    </>
  );
}
