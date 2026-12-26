import { useState } from "react";
import { MessageCircle } from "lucide-react";
import { toast } from "sonner";

import { BDrawer } from "@/shared/components/BDrawer";
import { Logo } from "@/shared/bplus";
import { days, dfmt, tnd, todayIso } from "@/shared/lib/format";
import { ContactBody, ContactFooter, CONTACT_TITLE } from "./ContactStep";
import { openWhatsApp, waPhone } from "./follow-ups.helpers";
import { createFollowUp, recordContact } from "./follow-ups.api";
import { FOLLOW_UP_STATUS_LABEL, FOLLOW_UPS_COPY, type RelanceTone } from "./follow-ups.copy";
import type { ContactCustomer, FollowUpRow, FollowUpStatus } from "./follow-ups.types";

const C = FOLLOW_UPS_COPY.relance;
const CC = FOLLOW_UPS_COPY.contact;
const TONES: RelanceTone[] = ["friendly", "firm", "final"];

/**
 * What a relance is about: the root quote's obligation, with its invoice once issued. The
 * follow-up is logged on the root quote (and the invoice when present), so its history survives
 * the invoice issue.
 */
export type RelanceTarget = {
  /** Root quote (null only for an invoice without a quote). */
  quoteId: string | null;
  invoiceId: string | null;
  /** Document number shown and quoted in the message. */
  number: string | null;
  customer: ContactCustomer;
  /** Amount still to obtain (collected money and pending instruments excluded). */
  rest: number;
  /** Applicable deadline, if any. */
  dueDate: string | null;
  issuedAt?: string | null;
  /** "invoice": an issued invoice; otherwise the quote obligation before its invoice. */
  kind: "invoice" | "advance" | "balance" | "promise";
};

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  target: RelanceTarget;
  /** Latest logged follow-up of the obligation. */
  latest?: FollowUpRow | null;
  companyId: string;
  companyName: string;
  canManage: boolean;
  canRecord: boolean;
  onSaved: () => void;
};

const addDays = (iso: string, n: number) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

/**
 * Prototype WhatsApp relance composer (app.js ACT.relance) then contactSheet(): opening WhatsApp
 * records nothing; the follow-up is logged only after "Contact effectué ? Oui".
 */
export function RelanceDrawer({
  open,
  onOpenChange,
  target: f,
  latest,
  companyId,
  companyName,
  canManage,
  canRecord,
  onSaved,
}: Props) {
  const late = f.dueDate ? Math.max(0, days(f.dueDate)) : 0;
  const no = f.number ?? "—";
  const message = (t: RelanceTone) => {
    if (f.kind === "invoice") {
      return t === "friendly"
        ? C.templates.friendly(no, tnd(f.rest), dfmt(f.dueDate), companyName)
        : C.templates[t](no, tnd(f.rest), late, companyName);
    }
    const subject = C.subject[f.kind](no);
    return t === "friendly"
      ? C.quoteTemplates.friendly(
          subject,
          tnd(f.rest),
          f.dueDate ? dfmt(f.dueDate) : null,
          companyName,
        )
      : C.quoteTemplates[t](subject, tnd(f.rest), late, companyName);
  };
  const initialTone: RelanceTone = late > 30 ? "firm" : "friendly";

  const [step, setStep] = useState<"compose" | "contact">("compose");
  const [tone, setTone] = useState<RelanceTone>(initialTone);
  const [msg, setMsg] = useState(() => message(initialTone));
  const [status, setStatus] = useState<FollowUpStatus>((latest?.status as FollowUpStatus) ?? "new");
  const [promise, setPromise] = useState(latest?.promised_date ?? "");
  const [next, setNext] = useState(latest?.next_action_date ?? addDays(todayIso(), 3));
  const [note, setNote] = useState(latest?.note ?? "");
  const [busy, setBusy] = useState(false);

  const base = () => ({
    company_id: companyId,
    customer_id: f.customer.id,
    invoice_id: f.invoiceId,
    quote_id: f.quoteId,
    channel: "whatsapp",
    promised_date: promise || null,
    next_action_date: next || null,
    note: note || null,
  });

  const run = async (write: () => Promise<unknown>, done: string) => {
    if (!f.customer.id) return;
    setBusy(true);
    try {
      await write();
      onSaved();
      onOpenChange(false);
      toast(done);
    } catch (e) {
      toast.error((e as Error)?.message || C.saveError);
    } finally {
      setBusy(false);
    }
  };

  const save = () => run(() => createFollowUp({ ...base(), status }), C.saved);

  const openWa = () => {
    if (!openWhatsApp(f.customer, msg)) return toast.error(C.noPhone);
    setStep("contact");
  };

  const confirmContact = () =>
    run(
      () =>
        recordContact({
          ...base(),
          status: status === "new" ? "waiting" : status,
          message: msg,
          tone,
          language: "fr",
        }),
      CC.done,
    );

  const contact = step === "contact";
  return (
    <BDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={contact ? CONTACT_TITLE : C.title(no)}
      wide={!contact}
      footer={
        contact ? (
          <ContactFooter
            busy={busy}
            canRecord={canRecord}
            onNo={() => {
              onOpenChange(false);
              toast(CC.nothing);
            }}
            onYes={confirmContact}
          />
        ) : (
          <>
            <button type="button" className="btn" onClick={save} disabled={busy || !canManage}>
              {C.save}
            </button>
            <button
              type="button"
              className="btn btn-dark"
              onClick={openWa}
              disabled={!msg.trim() || !waPhone(f.customer)}
            >
              <MessageCircle className="i" aria-hidden="true" />
              {C.open}
            </button>
          </>
        )
      }
    >
      {contact ? (
        <ContactBody customer={f.customer} text={msg} />
      ) : (
        <>
          <div className="cust">
            <Logo name={f.customer.name} lg />
            <div style={{ fontSize: 15 }}>
              {f.customer.name}
              <small>{f.customer.whatsapp ? C.hasWhatsapp : C.noWhatsapp}</small>
            </div>
          </div>
          <dl className="dl" style={{ margin: "16px 0", borderBlock: "1px solid var(--line)" }}>
            <div>
              <dt>{C.amount}</dt>
              <dd className="num">{tnd(f.rest)} TND</dd>
            </div>
            <div>
              <dt>{late > 0 ? C.late : C.deadline}</dt>
              <dd>
                {late > 0 ? (
                  <span className="st fault">{C.lateDays(late)}</span>
                ) : f.dueDate ? (
                  dfmt(f.dueDate)
                ) : (
                  C.noDeadline
                )}
              </dd>
            </div>
            {f.issuedAt && (
              <div>
                <dt>{C.sent}</dt>
                <dd>{C.sentOn(dfmt(f.issuedAt))}</dd>
              </div>
            )}
          </dl>
          <div className="form">
            <div className="field">
              <span className="flabel">{C.tone}</span>
              <div className="segc" role="group" aria-label={C.tone}>
                {TONES.map((t) => (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={t === tone}
                    onClick={() => {
                      setTone(t);
                      setMsg(message(t));
                    }}
                  >
                    {C.tones[t]}
                  </button>
                ))}
              </div>
            </div>
            <div className="field">
              <label htmlFor="waMsg">{C.message}</label>
              <textarea
                className="inp"
                id="waMsg"
                rows={5}
                value={msg}
                onChange={(e) => setMsg(e.target.value)}
              />
              <span className="hint">{C.messageHint}</span>
            </div>
            <div className="row-2">
              <div className="field">
                <label htmlFor="fuSt">{C.status}</label>
                <select
                  className="inp"
                  id="fuSt"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as FollowUpStatus)}
                >
                  {(Object.keys(FOLLOW_UP_STATUS_LABEL) as FollowUpStatus[]).map((s) => (
                    <option key={s} value={s}>
                      {FOLLOW_UP_STATUS_LABEL[s]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="fuP">{C.promise}</label>
                <input
                  className="inp"
                  id="fuP"
                  type="date"
                  value={promise}
                  onChange={(e) => setPromise(e.target.value)}
                />
              </div>
            </div>
            <div className="row-2">
              <div className="field">
                <label htmlFor="fuN">{C.next}</label>
                <input
                  className="inp"
                  id="fuN"
                  type="date"
                  value={next}
                  onChange={(e) => setNext(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="fuNote">{C.note}</label>
                <input
                  className="inp"
                  id="fuNote"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </div>
            </div>
          </div>
        </>
      )}
    </BDrawer>
  );
}
