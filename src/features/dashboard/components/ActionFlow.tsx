import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { MessageCircle } from "lucide-react";
import { toast } from "sonner";

import { useAuth } from "@/hooks/use-auth";
import { BDrawer } from "@/shared/components/BDrawer";
import { Logo } from "@/shared/bplus";
import { tnd, tndParts } from "@/shared/lib/format";
import { toastUndo } from "@/shared/lib/toast";
import {
  confirmPaymentCollection,
  markRejectedPaymentHandled,
  revertPaymentCollection,
} from "@/features/payments/payments.api";
import { methodLabel, normalizeMethod } from "@/features/payments/payment-states";
import { PAYMENTS_COPY } from "@/features/payments/payments.copy";
import { RelanceDrawer } from "@/features/follow-ups/RelanceDrawer";
import { ContactBody, ContactFooter, CONTACT_TITLE } from "@/features/follow-ups/ContactStep";
import { openWhatsApp, waPhone } from "@/features/follow-ups/follow-ups.helpers";
import { recordContact } from "@/features/follow-ups/follow-ups.api";
import { FOLLOW_UPS_COPY } from "@/features/follow-ups/follow-ups.copy";
import { type ActionTarget, type HomeAction } from "../home-model";
import { DASHBOARD_COPY } from "../dashboard.copy";

const C = DASHBOARD_COPY;
const CC = FOLLOW_UPS_COPY.contact;

type Props = {
  action: HomeAction | null;
  open: boolean;
  onClose: () => void;
  companyId: string;
  companyName: string;
};

/** Prototype openAction(): the relance composer for overdue invoices, else the action drawer. */
export function ActionFlow({ action, open, onClose, companyId, companyName }: Props) {
  const { can } = useAuth();
  const qc = useQueryClient();
  if (!action) return null;
  const refresh = () => void qc.invalidateQueries();
  const onOpenChange = (o: boolean) => !o && onClose();

  if (action.kind === "relance" && action.obligation) {
    const o = action.obligation;
    return (
      <RelanceDrawer
        key={action.id}
        open={open}
        onOpenChange={onOpenChange}
        target={{
          quoteId: o.quoteId,
          invoiceId: o.invoiceId,
          number: o.label,
          customer: action.customer,
          rest: action.amount,
          dueDate: o.deadline,
          issuedAt: action.invoice?.issuedAt ?? action.quote?.invoice?.issuedAt ?? null,
          kind: o.invoiceId ? "invoice" : o.kind,
        }}
        latest={action.followUp}
        companyId={companyId}
        companyName={companyName}
        canManage={can("followup.manage")}
        canRecord={can("contact.record")}
        onSaved={refresh}
      />
    );
  }
  return (
    <ActionDrawer
      key={action.id}
      a={action}
      open={open}
      onOpenChange={onOpenChange}
      companyId={companyId}
      companyName={companyName}
      onSaved={refresh}
    />
  );
}

/** Router props for an action target ("Ouvrir le dossier", follow-up steps). */
function targetLink(t: ActionTarget, extra?: Record<string, unknown>) {
  return t.to === "/invoices/$id"
    ? { to: t.to, params: { id: t.id }, search: extra as never }
    : {
        to: t.to,
        params: { id: t.id },
        search: { ...(t.tab ? { tab: t.tab } : {}), ...extra } as never,
      };
}

function ActionDrawer({
  a,
  open,
  onOpenChange,
  companyId,
  companyName,
  onSaved,
}: {
  a: HomeAction;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  companyId: string;
  companyName: string;
  onSaved: () => void;
}) {
  const { can } = useAuth();
  const nav = useNavigate();
  const [step, setStep] = useState<"detail" | "contact">("detail");
  const [busy, setBusy] = useState(false);
  const p = tndParts(a.amount);
  const pay = a.payment;
  const traite = normalizeMethod(pay?.method) === "traite";

  const collect = useMutation({
    mutationFn: (id: string) => confirmPaymentCollection(id),
    onSuccess: (_, id) => {
      toastUndo(C.actions.cheque.collected(methodLabel(pay?.method), traite, tnd(a.amount)), () =>
        revertPaymentCollection(id, PAYMENTS_COPY.revertForm.immediate).then(
          () => {
            toast(PAYMENTS_COPY.revertForm.done);
            onSaved();
          },
          (e: Error) => {
            toast.error(e.message);
            onSaved();
          },
        ),
      );
      onSaved();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const handle = useMutation({
    mutationFn: (id: string) => markRejectedPaymentHandled(id),
    onSuccess: () => {
      close();
      toast(C.actions.rejet.handled);
      onSaved();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const close = () => onOpenChange(false);
  const go = (extra?: Record<string, unknown>) => {
    close();
    void nav(targetLink(a.target, extra));
  };

  // "le chèque BIAT n° 0912337" in the prototype WhatsApp message.
  const waText = pay
    ? C.actions.rejet.message(
        [
          methodLabel(pay.method).toLowerCase(),
          pay.bank,
          pay.reference ? `n° ${pay.reference}` : null,
        ]
          .filter(Boolean)
          .join(" "),
        tnd(pay.amount),
        companyName,
      )
    : "";

  const confirmContact = async () => {
    if (!pay || !a.customer.id) return;
    setBusy(true);
    try {
      await recordContact({
        company_id: companyId,
        customer_id: a.customer.id,
        invoice_id: pay.invoiceId,
        quote_id: pay.invoiceId ? null : pay.quoteId,
        status: "waiting",
        channel: "whatsapp",
        message: waText,
        note: C.actions.rejet.note(methodLabel(pay.method), traite),
        language: "fr",
      });
      onSaved();
      close();
      toast(CC.done);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const primary = () => {
    if (a.kind === "cheque" && pay) {
      collect.mutate(pay.id);
      close();
    } else if (a.kind === "rejet") {
      // Prototype pay-invoice / pay-advance form: the dossier opens its payment drawer.
      go(a.target.to === "/invoices/$id" ? { tab: "payments", pay: 1 } : { pay: 1 });
    } else {
      go();
    }
  };
  const canPrimary =
    a.kind === "cheque"
      ? can("payment.confirm_collection")
      : a.kind === "rejet"
        ? can("payment.record")
        : a.kind === "decision"
          ? can("quote.accept")
          : a.kind === "overpayment"
            ? true
            : can("invoice.draft");

  if (step === "contact") {
    return (
      <BDrawer
        open={open}
        onOpenChange={onOpenChange}
        title={CONTACT_TITLE}
        footer={
          <ContactFooter
            busy={busy}
            canRecord={can("contact.record")}
            onNo={() => {
              close();
              toast(CC.nothing);
            }}
            onYes={confirmContact}
          />
        }
      >
        <ContactBody customer={a.customer} text={waText} />
      </BDrawer>
    );
  }

  const primaryBtn = canPrimary && (
    <button type="button" className="btn btn-dark" onClick={primary} disabled={collect.isPending}>
      {a.cta}
    </button>
  );
  return (
    <BDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={a.doc}
      footer={
        a.kind === "rejet" ? (
          <>
            {pay && can("payment.reject") && (
              <button
                type="button"
                className="btn"
                disabled={handle.isPending}
                onClick={() => handle.mutate(pay.id)}
              >
                {C.actions.rejet.handle}
              </button>
            )}
            <button
              type="button"
              className="btn"
              disabled={!waPhone(a.customer)}
              onClick={() => {
                if (openWhatsApp(a.customer, waText)) setStep("contact");
              }}
            >
              <MessageCircle className="i" aria-hidden="true" />
              {C.actions.rejet.whatsapp}
            </button>
            {primaryBtn}
          </>
        ) : (
          <>
            <Link className="btn" {...targetLink(a.target)} onClick={close}>
              {C.drawer.open}
            </Link>
            {primaryBtn}
          </>
        )
      }
    >
      <div className="cust">
        <Logo name={a.customer.name} lg />
        <div style={{ fontSize: 15 }}>
          {a.customer.name}
          {a.customer.address && <small>{a.customer.address}</small>}
        </div>
      </div>
      <div
        style={{ fontSize: 28, fontWeight: 700, letterSpacing: "-.03em", margin: "18px 0 4px" }}
        className="num"
      >
        {p.int},{p.dec}{" "}
        <small style={{ fontSize: 14, color: "var(--muted-foreground)", fontWeight: 500 }}>
          TND
        </small>
      </div>
      <span className={`st ${a.tone}`}>{a.title}</span>
      <dl className="dl" style={{ marginTop: 16, borderTop: "1px solid var(--line)" }}>
        <div>
          <dt>{C.drawer.situation}</dt>
          <dd>{a.detail}</dd>
        </div>
        <div>
          <dt>{C.drawer.document}</dt>
          <dd>{a.doc}</dd>
        </div>
      </dl>
    </BDrawer>
  );
}
