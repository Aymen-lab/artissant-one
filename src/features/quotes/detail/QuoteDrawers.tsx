import { useEffect, useId, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  CircleAlert,
  Hand,
  Info,
  Lock,
  Mail,
  MessageCircle,
  Printer,
  Upload,
  type LucideIcon,
} from "lucide-react";

import { BDrawer } from "@/shared/components/BDrawer";
import { Segmented } from "@/components/ui/segmented";
import { StateChip } from "@/components/ui/state-chip";
import { dfmt, tnd, todayIso, UNITS } from "@/shared/lib/format";
import { subtractTnd } from "@/shared/lib/money";
import type { StateTone } from "@/shared/lib/state-tokens";
import type { AcceptanceMethod, CommunicationMethod } from "../quote.types";
import type { FulfilmentKind } from "../quotes.api";
import { fetchAmendmentReview } from "../quotes.api";
import { diffAmendment, type ScopeLine } from "../amendment-diff";
import { lineDims, lineLabel } from "../quote-line-format";
import { QUOTE_DETAIL_COPY as D, METHOD_LABEL } from "../quotes.copy";

type Row = Record<string, any>;

/** The quote or amendment a commercial drawer acts on. */
export type DocTarget = {
  id: string;
  number: string;
  total: number;
  amendment: boolean;
  revisionId: string | null;
  project: string;
  lines: Row[];
  advance: number;
  status: string;
  customer: { name: string; type?: string | null; phone?: string | null; whatsapp?: string | null };
};

export type SendWay = "whatsapp" | "email" | "print" | "hand";

const WAY_METHOD: Record<SendWay, CommunicationMethod> = {
  whatsapp: "whatsapp",
  email: "email",
  print: "printed",
  hand: "in_person",
};

/** Resolves true when the drawer may close. */
type Submit<T> = (value: T) => Promise<boolean>;

function useBusy() {
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      return await fn();
    } finally {
      setBusy(false);
    }
  };
  return [busy, run] as const;
}

const Cancel = ({ onClose, label = D.cancel }: { onClose: () => void; label?: string }) => (
  <button type="button" className="btn" onClick={onClose}>
    {label}
  </button>
);

function Field({
  label,
  children,
  hint,
  error,
  hidden,
}: {
  label: string;
  children: (id: string) => ReactNode;
  hint?: ReactNode;
  error?: string | null;
  hidden?: boolean;
}) {
  const id = useId();
  return (
    <div className="field" hidden={hidden}>
      <label htmlFor={id}>{label}</label>
      {children(id)}
      {hint && <span className="hint">{hint}</span>}
      {error && <span className="err">{error}</span>}
    </div>
  );
}

// ---- Send (UXR-008): choose how, the app opens, then the user confirms -------------------------

export function SendDrawer({
  open,
  target,
  onClose,
  onWay,
}: {
  open: boolean;
  target: DocTarget | null;
  onClose: () => void;
  onWay: (way: SendWay) => void;
}) {
  const wa = target?.customer.whatsapp || target?.customer.phone;
  const ways: [SendWay, LucideIcon, string, string, boolean][] = [
    [
      "whatsapp",
      MessageCircle,
      D.ways.whatsapp,
      wa ? D.waySub.whatsapp(wa) : D.waySub.noWhatsapp,
      !wa,
    ],
    ["email", Mail, D.ways.email, D.waySub.email, false],
    ["print", Printer, D.ways.print, D.waySub.print, false],
    ["hand", Hand, D.ways.hand, D.waySub.hand, false],
  ];
  return (
    <BDrawer
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={D.sendTitle(!!target?.amendment)}
    >
      {target && (
        <>
          <p className="muted" style={{ margin: "0 0 12px" }}>
            {target.number} ·{" "}
            <b className="num" style={{ color: "var(--ink)" }}>
              {tnd(target.total)} TND
            </b>{" "}
            · {target.customer.name}
          </p>
          {ways.map(([k, Icon, label, sub, off]) => (
            <button
              key={k}
              type="button"
              className="btn"
              style={{
                width: "100%",
                justifyContent: "flex-start",
                height: "auto",
                minHeight: 56,
                marginBottom: 6,
                textAlign: "start",
                gap: 12,
              }}
              disabled={off}
              onClick={() => onWay(k)}
            >
              <Icon className="i" aria-hidden="true" />
              <span>
                <b style={{ fontWeight: 600 }}>{label}</b>
                <small className="muted" style={{ display: "block" }}>
                  {sub}
                </small>
              </span>
            </button>
          ))}
        </>
      )}
    </BDrawer>
  );
}

export function SentDrawer({
  open,
  target,
  way,
  onClose,
  onNotYet,
  onConfirm,
}: {
  open: boolean;
  target: DocTarget | null;
  way: SendWay | null;
  onClose: () => void;
  onNotYet: () => void;
  onConfirm: Submit<{ date: string; method: CommunicationMethod }>;
}) {
  const [date, setDate] = useState(todayIso());
  const [busy, run] = useBusy();
  useEffect(() => {
    if (open) setDate(todayIso());
  }, [open]);
  const am = !!target?.amendment;
  return (
    <BDrawer
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={D.sentTitle(am)}
      footer={
        <>
          <button type="button" className="btn" onClick={onNotYet}>
            {D.notYet}
          </button>
          <button
            type="button"
            className="btn btn-dark"
            disabled={busy}
            onClick={() =>
              way &&
              run(
                async () =>
                  (await onConfirm({ date: date || todayIso(), method: WAY_METHOD[way] })) &&
                  onClose(),
              )
            }
          >
            {D.sentYes(am)}
          </button>
        </>
      }
    >
      {target && way && (
        <>
          <p style={{ margin: "0 0 14px" }}>
            {way === "hand"
              ? D.sentHand(target.customer.name)
              : D.sentOpened(D.ways[way], target.number)}
            {D.sentNote}
          </p>
          <Field label={D.sentDate}>
            {(id) => (
              <input
                id={id}
                className="inp"
                type="date"
                max={todayIso()}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            )}
          </Field>
        </>
      )}
    </BDrawer>
  );
}

// ---- Acceptance: summary, who, how, when; it records the agreement, not a signature ------------

export type AcceptValues = {
  person: string;
  method: AcceptanceMethod;
  date: string;
  file: File | null;
};

const ACCEPT_METHODS: AcceptanceMethod[] = [
  "signed_paper",
  "in_person",
  "whatsapp",
  "phone",
  "email",
];

export function AcceptDrawer({
  open,
  target,
  needsReconfirm,
  onClose,
  onSubmit,
}: {
  open: boolean;
  target: DocTarget | null;
  needsReconfirm: boolean;
  onClose: () => void;
  onSubmit: Submit<AcceptValues>;
}) {
  const [person, setPerson] = useState("");
  const [method, setMethod] = useState<AcceptanceMethod>("signed_paper");
  const [date, setDate] = useState(todayIso());
  const [file, setFile] = useState<File | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, run] = useBusy();
  useEffect(() => {
    if (!open || !target) return;
    setPerson(target.customer.type === "particulier" ? target.customer.name : "");
    setMethod("signed_paper");
    setDate(todayIso());
    setFile(null);
    setErr(null);
  }, [open, target]);
  const lines = target?.lines ?? [];
  const submit = () => {
    if (!person.trim()) return setErr(D.acceptedByErr);
    if (file && file.size > 10 * 1024 * 1024) return setErr(D.evidenceTooBig);
    void run(
      async () => (await onSubmit({ person: person.trim(), method, date, file })) && onClose(),
    );
  };
  return (
    <BDrawer
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={D.acceptTitle(!!target?.amendment)}
      footer={
        <>
          <Cancel onClose={onClose} />
          <button type="button" className="btn btn-dark" disabled={busy} onClick={submit}>
            {needsReconfirm ? D.reconfirmBtn : D.acceptBtn}
          </button>
        </>
      }
    >
      {target && (
        <>
          <div className="mcard" style={{ padding: "12px 14px", marginBottom: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
              <span>
                {target.number} · {target.project}
              </span>
              <b className="num">{tnd(target.total)} TND</b>
            </div>
            <ul
              style={{
                margin: "8px 0 0",
                paddingInlineStart: 18,
                color: "var(--ink-2)",
                fontSize: 13,
              }}
            >
              {lines.slice(0, 4).map((l, i) => (
                <li key={l.id ?? i}>
                  {Number(l.quantity)} × {lineLabel(l)}
                  {l.unit === "m2" || l.unit === "ml" ? ` · ${lineDims(l)}` : ""}
                </li>
              ))}
              {lines.length > 4 && <li>{D.moreLines(lines.length - 4)}</li>}
            </ul>
            {target.advance > 0 && (
              <div className="muted" style={{ fontSize: 13, marginTop: 6 }}>
                {D.advanceAsked}
                <span className="num">{tnd(target.advance)} TND</span>
              </div>
            )}
          </div>
          <div className="form">
            <Field label={D.acceptedByLabel} error={err === D.acceptedByErr ? err : null}>
              {(id) => (
                <input
                  id={id}
                  className="inp"
                  value={person}
                  placeholder={D.acceptedByPh}
                  autoFocus
                  onChange={(e) => {
                    setPerson(e.target.value);
                    setErr(null);
                  }}
                />
              )}
            </Field>
            <div className="field">
              <span className="flabel">{D.how}</span>
              <Segmented
                label={D.how}
                value={method}
                onChange={setMethod}
                options={ACCEPT_METHODS.map((value) => ({ value, label: D.acceptMethods[value] }))}
              />
            </div>
            <Field label={D.acceptDate}>
              {(id) => (
                <input
                  id={id}
                  className="inp"
                  type="date"
                  max={todayIso()}
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              )}
            </Field>
            <div className="field">
              <span className="flabel">{D.evidence}</span>
              <label className="btn" style={{ width: "fit-content" }}>
                <Upload className="i" aria-hidden="true" />
                {D.evidenceBtn}
                <input
                  type="file"
                  hidden
                  accept="image/jpeg,image/png,image/webp,image/heic,application/pdf"
                  onChange={(e) => {
                    setFile(e.target.files?.[0] ?? null);
                    setErr(null);
                  }}
                />
              </label>
              <span className="hint">{file?.name ?? D.evidenceHint}</span>
              {err === D.evidenceTooBig && <span className="err">{err}</span>}
            </div>
            {needsReconfirm && (
              <div className="banner warn" style={{ margin: 0 }}>
                <CircleAlert className="i" aria-hidden="true" />
                <div className="grow">{D.reconfirm}</div>
              </div>
            )}
            <p className="hint muted" style={{ margin: 0 }}>
              {D.notSignature}
            </p>
          </div>
        </>
      )}
    </BDrawer>
  );
}

export function RefuseDrawer({
  open,
  target,
  onClose,
  onSubmit,
}: {
  open: boolean;
  target: DocTarget | null;
  onClose: () => void;
  onSubmit: Submit<string>;
}) {
  const [reason, setReason] = useState("");
  const [busy, run] = useBusy();
  useEffect(() => {
    if (open) setReason("");
  }, [open]);
  return (
    <BDrawer
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={D.refuseTitle(!!target?.amendment)}
      footer={
        <>
          <Cancel onClose={onClose} />
          <button
            type="button"
            className="btn btn-dark"
            disabled={busy}
            onClick={() => run(async () => (await onSubmit(reason)) && onClose())}
          >
            {D.refuse}
          </button>
        </>
      }
    >
      <div className="form">
        <Field label={D.refuseReason}>
          {(id) => (
            <textarea
              id={id}
              className="inp"
              autoFocus
              placeholder={D.refusePh}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          )}
        </Field>
      </div>
    </BDrawer>
  );
}

/** Short confirmation drawers (archive, create amendment, withdraw, blocked invoice). */
export function ConfirmDrawer({
  open,
  title,
  children,
  cancelLabel,
  okLabel,
  danger,
  onClose,
  onOk,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  cancelLabel?: string;
  okLabel: string;
  danger?: boolean;
  onClose: () => void;
  onOk: () => Promise<boolean> | void;
}) {
  const [busy, run] = useBusy();
  return (
    <BDrawer
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={title}
      footer={
        <>
          <Cancel onClose={onClose} label={cancelLabel} />
          <button
            type="button"
            className={danger ? "btn btn-danger" : "btn btn-dark"}
            disabled={busy}
            onClick={() =>
              run(async () => {
                const r = onOk();
                if (r && (await r)) onClose();
              })
            }
          >
            {okLabel}
          </button>
        </>
      }
    >
      {children}
    </BDrawer>
  );
}

export function InfoBanner({ tone, children }: { tone: "info" | "warn"; children: ReactNode }) {
  const Icon = tone === "warn" ? Lock : Info;
  return (
    <div className={`banner ${tone}`} style={{ margin: 0 }}>
      <Icon className="i" aria-hidden="true" />
      <div className="grow">{children}</div>
    </div>
  );
}

// ---- Suivi and réalisation ------------------------------------------------------------------

export type TrackStage = "not_started" | "in_production" | "ready" | "installation_scheduled";

export function TrackDrawer({
  open,
  stage,
  poseDate,
  onClose,
  onSubmit,
}: {
  open: boolean;
  stage: TrackStage;
  poseDate: string | null;
  onClose: () => void;
  onSubmit: Submit<{ stage: TrackStage; date: string | null }>;
}) {
  const [value, setValue] = useState<TrackStage>(stage);
  const [date, setDate] = useState(poseDate ?? "");
  const [err, setErr] = useState(false);
  const [busy, run] = useBusy();
  useEffect(() => {
    if (!open) return;
    setValue(stage);
    setDate(poseDate ?? "");
    setErr(false);
  }, [open, stage, poseDate]);
  const planned = value === "installation_scheduled";
  return (
    <BDrawer
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={D.trackTitle}
      footer={
        <>
          <Cancel onClose={onClose} />
          <button
            type="button"
            className="btn btn-dark"
            disabled={busy}
            onClick={() => {
              if (planned && !date) return setErr(true);
              void run(
                async () =>
                  (await onSubmit({ stage: value, date: planned ? date : poseDate })) && onClose(),
              );
            }}
          >
            {D.save}
          </button>
        </>
      }
    >
      <div className="form">
        <div className="field">
          <span className="flabel">{D.work.progress}</span>
          <Segmented
            label={D.work.progress}
            value={value}
            onChange={setValue}
            options={[
              { value: "not_started", label: D.stage.start },
              { value: "in_production", label: D.stage.prod },
              { value: "ready", label: D.stage.ready },
              { value: "installation_scheduled", label: D.stage.planned },
            ]}
          />
        </div>
        <Field label={D.poseDate} hidden={!planned} error={err ? D.poseDateErr : null}>
          {(id) => (
            <input
              id={id}
              className="inp"
              type="date"
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setErr(false);
              }}
            />
          )}
        </Field>
      </div>
    </BDrawer>
  );
}

export function FulfilDrawer({
  open,
  onClose,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  onSubmit: Submit<{ kind: FulfilmentKind; date: string; notes: string }>;
}) {
  const [kind, setKind] = useState<FulfilmentKind>("installation");
  const [date, setDate] = useState(todayIso());
  const [notes, setNotes] = useState("");
  const [busy, run] = useBusy();
  useEffect(() => {
    if (!open) return;
    setKind("installation");
    setDate(todayIso());
    setNotes("");
  }, [open]);
  return (
    <BDrawer
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={D.fulfilTitle}
      footer={
        <>
          <Cancel onClose={onClose} />
          <button
            type="button"
            className="btn btn-dark"
            disabled={busy}
            onClick={() => run(async () => (await onSubmit({ kind, date, notes })) && onClose())}
          >
            {D.fulfilTitle}
          </button>
        </>
      }
    >
      <div className="form">
        <div className="field">
          <span className="flabel">{D.fulfilHow}</span>
          <Segmented
            label={D.fulfilHow}
            value={kind}
            onChange={setKind}
            options={(["pickup", "delivery", "installation"] as const).map((value) => ({
              value,
              label: D.fulfilKinds[value],
            }))}
          />
        </div>
        <Field label={D.fulfilDate}>
          {(id) => (
            <input
              id={id}
              className="inp"
              type="date"
              max={todayIso()}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          )}
        </Field>
        <Field label={D.fulfilNotes}>
          {(id) => (
            <textarea
              id={id}
              className="inp"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          )}
        </Field>
      </div>
    </BDrawer>
  );
}

export function InvoiceDrawer({
  open,
  contract,
  collected,
  defaultDue,
  onClose,
  onSubmit,
}: {
  open: boolean;
  contract: number;
  collected: number;
  /** defaultInvoiceDue (I5): balance deadline, else payment terms; editable. */
  defaultDue: string;
  onClose: () => void;
  onSubmit: Submit<string>;
}) {
  const [date, setDate] = useState(defaultDue);
  const [busy, run] = useBusy();
  useEffect(() => {
    if (open) setDate(defaultDue);
  }, [open, defaultDue]);
  const rest = subtractTnd(contract, collected);
  return (
    <BDrawer
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={D.invoiceTitle}
      footer={
        <>
          <Cancel onClose={onClose} />
          <button
            type="button"
            className="btn btn-dark"
            disabled={busy || !date}
            onClick={() => run(async () => (await onSubmit(date)) && onClose())}
          >
            {D.invoiceBtn}
          </button>
        </>
      }
    >
      <p style={{ margin: "0 0 14px" }}>{D.invoiceText}</p>
      <dl className="dl" style={{ marginBottom: 14 }}>
        <div>
          <dt>{D.invoiceContract}</dt>
          <dd className="num">{tnd(contract)} TND</dd>
        </div>
        <div>
          <dt>{D.invoiceAdvances}</dt>
          <dd className="num">{tnd(collected)} TND</dd>
        </div>
        <div>
          <dt>
            <b>{rest >= 0 ? D.invoiceRest : D.invoiceOver}</b>
          </dt>
          <dd className="num">
            <b>{tnd(Math.abs(rest))} TND</b>
          </dd>
        </div>
      </dl>
      <Field label={D.invoiceDue} hint={D.invoiceDueHint}>
        {(id) => (
          <input
            id={id}
            className="inp"
            type="date"
            min={todayIso()}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        )}
      </Field>
    </BDrawer>
  );
}

// ---- Amendment review: the full diff against the agreed scope -------------------------------

const toScope = (l: Row): ScopeLine => ({
  id: l.id,
  sourceLineId: l.source_line_id,
  description: l.description,
  unit: l.unit,
  widthMm: l.width_mm ?? (l.width != null ? Math.round(Number(l.width) * 1000) : null),
  heightMm: l.height_mm ?? (l.height != null ? Math.round(Number(l.height) * 1000) : null),
  lengthMm: l.length_mm,
  quantity: l.quantity,
  unitPrice: l.unit_price,
});

type DiffRow = [
  label: string,
  tone: StateTone,
  item: string,
  detail: string,
  effect: number | null,
];

function amendmentRows(input: {
  agreed: Row[];
  proposed: Row[];
  agreedTotals: Row | null;
  proposedTotals: Row;
}): DiffRow[] {
  const R = D.review;
  const byId = new Map([...input.agreed, ...input.proposed].map((l) => [l.id, l]));
  const total = (l: ScopeLine) => Number(byId.get(l.id)?.total ?? 0);
  const row = (l: ScopeLine) => byId.get(l.id) ?? {};
  const diff = diffAmendment({
    agreed: input.agreed.map(toScope),
    agreedTotals: {
      taxRate: Number(input.agreedTotals?.tax_rate ?? input.proposedTotals.tax_rate ?? 0),
    },
    proposed: input.proposed.map(toScope),
    proposedTotals: { taxRate: Number(input.proposedTotals.tax_rate ?? 0) },
  });
  const what = (b: ScopeLine, a: ScopeLine, fields: string[]) =>
    [
      fields.includes("quantity") && R.qty(String(Number(b.quantity)), String(Number(a.quantity))),
      (fields.includes("widthMm") || fields.includes("heightMm") || fields.includes("lengthMm")) &&
        `${lineDims(row(b))} → ${lineDims(row(a))}`,
      fields.includes("unitPrice") && R.pu(tnd(b.unitPrice), tnd(a.unitPrice)),
      fields.includes("unit") && R.unit(UNITS[b.unit] ?? b.unit, UNITS[a.unit] ?? a.unit),
      fields.includes("description") && R.desc,
    ].filter(Boolean) as string[];
  const out: DiffRow[] = [
    ...diff.added.map(
      (l): DiffRow => [
        R.added,
        "collected",
        lineLabel(row(l)),
        `${Number(l.quantity)} × ${lineDims(row(l))}`,
        total(l),
      ],
    ),
    ...diff.changed.map(
      (c): DiffRow => [
        R.changed,
        "pending",
        lineLabel(row(c.after)),
        what(
          c.before,
          c.after,
          c.changes.map((x) => String(x.field)),
        ).join(" · "),
        subtractTnd(total(c.after), total(c.before)),
      ],
    ),
    ...diff.removed.map(
      (l): DiffRow => [
        R.removed,
        "fault",
        lineLabel(row(l)),
        `${Number(l.quantity)} × ${lineDims(row(l))}`,
        -total(l),
      ],
    ),
  ];
  const before = input.agreedTotals;
  if (before) {
    (
      [
        ["discount", R.discount, -1],
        ["transport", R.transport, 1],
        ["installation", R.pose, 1],
      ] as const
    ).forEach(([k, label, sign]) => {
      const a = Number(before[k] || 0);
      const b = Number(input.proposedTotals[k] || 0);
      if (a !== b)
        out.push([R.changed, "pending", label, `${tnd(a)} → ${tnd(b)}`, sign * subtractTnd(b, a)]);
    });
    if (Number(before.tax_rate) !== Number(input.proposedTotals.tax_rate))
      out.push([
        R.changed,
        "pending",
        R.vat,
        `${Number(before.tax_rate)} % → ${Number(input.proposedTotals.tax_rate)} %`,
        null,
      ]);
    if (Number(before.fodec_rate ?? 0) !== Number(input.proposedTotals.fodec_rate ?? 0))
      out.push([
        R.changed,
        "pending",
        R.fodec,
        `${Number(before.fodec_rate ?? 0)} % → ${Number(input.proposedTotals.fodec_rate ?? 0)} %`,
        null,
      ]);
  }
  return out;
}

const sgn = (v: number | null) => (v == null ? "" : `${v >= 0 ? "+" : "−"} ${tnd(Math.abs(v))}`);

export function ReviewDrawer({
  open,
  amendmentId,
  rootId,
  contract,
  customer,
  onClose,
  onWithdraw,
  onSend,
  onAccept,
  onRefuse,
}: {
  open: boolean;
  amendmentId: string | null;
  rootId: string;
  contract: number;
  customer: DocTarget["customer"];
  onClose: () => void;
  onWithdraw: (a: { id: string; number: string; sent: boolean }) => void;
  onSend: (t: DocTarget) => void;
  onAccept: (t: DocTarget) => void;
  onRefuse: (t: DocTarget) => void;
}) {
  const { data, isLoading, error } = useQuery({
    queryKey: ["amendment-review", amendmentId],
    enabled: open && !!amendmentId,
    queryFn: () => fetchAmendmentReview(amendmentId!, rootId),
  });
  const a = data?.amendment;
  const R = D.review;
  const nt = Number(a?.total ?? 0);
  const sent = a?.status === "sent" || a?.status === "follow_up";
  const t: DocTarget | null = a
    ? {
        id: a.id,
        number: a.quote_number,
        total: nt,
        amendment: true,
        revisionId: a.current_revision_id,
        project: a.project_name ?? "",
        lines: data!.lines,
        advance: Number(a.advance_request_amount || 0),
        status: a.status,
        customer,
      }
    : null;
  const rows = data
    ? amendmentRows({
        agreed: data.agreed,
        proposed: data.lines,
        agreedTotals: data.agreedTotals,
        proposedTotals: data.amendment,
      })
    : [];

  return (
    <BDrawer
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={R.title}
      wide
      footer={
        a && t ? (
          a.status === "draft" ? (
            <>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => onWithdraw({ id: a.id, number: a.quote_number, sent: false })}
              >
                {R.withdraw}
              </button>
              <Link className="btn" to="/quotes/$id/edit" params={{ id: a.id }}>
                {R.edit}
              </Link>
              <button type="button" className="btn btn-dark" onClick={() => onSend(t)}>
                {R.send}
              </button>
            </>
          ) : sent ? (
            <>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => onWithdraw({ id: a.id, number: a.quote_number, sent: true })}
              >
                {R.withdrawShort}
              </button>
              <button type="button" className="btn" onClick={() => onRefuse(t)}>
                {D.refuse}
              </button>
              <button type="button" className="btn btn-dark" onClick={() => onAccept(t)}>
                {D.acceptBtn}
              </button>
            </>
          ) : undefined
        ) : undefined
      }
    >
      {isLoading || !a ? (
        <p className="muted" style={{ margin: 0, color: error ? "var(--late)" : undefined }}>
          {error ? D.failed : R.loading}
        </p>
      ) : (
        <>
          <p className="muted" style={{ margin: "0 0 14px" }}>
            {a.quote_number} ·{" "}
            {sent
              ? R.sentBy(
                  METHOD_LABEL[data!.lastRevision?.communicated_method ?? ""] ?? "—",
                  dfmt(data!.lastRevision?.communicated_on),
                )
              : R.draft}
          </p>
          <table className="tbl">
            <thead>
              <tr>
                <th>{R.change}</th>
                <th>{R.item}</th>
                <th className="r">{R.effect}</th>
              </tr>
            </thead>
            <tbody>
              {rows.length ? (
                rows.map(([k, tone, label, det, v], i) => (
                  <tr key={i}>
                    <td>
                      <StateChip state={{ label: k, tone, icon: Info }} />
                    </td>
                    <td>
                      {label}
                      <small className="muted" style={{ display: "block" }}>
                        {det}
                      </small>
                    </td>
                    <td className="amt num">{sgn(v)}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={3} className="empty">
                    {R.none}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          <dl className="dl" style={{ marginTop: 16 }}>
            <div>
              <dt>{R.current}</dt>
              <dd className="num">{tnd(contract)} TND</dd>
            </div>
            <div>
              <dt>{R.delta}</dt>
              <dd className="num" style={{ color: nt >= contract ? "var(--in)" : "var(--late)" }}>
                {nt >= contract ? "+" : "−"} {tnd(Math.abs(subtractTnd(nt, contract)))} TND
              </dd>
            </div>
            <div>
              <dt>
                <b style={{ color: "var(--ink)" }}>{R.after}</b>
              </dt>
              <dd className="num">
                <b>{tnd(nt)} TND</b>
              </dd>
            </div>
          </dl>
        </>
      )}
    </BDrawer>
  );
}
