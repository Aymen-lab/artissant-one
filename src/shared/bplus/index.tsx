import * as React from "react";
import { Ellipsis, type LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";

// React versions of the prototype helpers (design/full-ui/app.js, sales.js, data.js) so ported
// screens render the same markup and classes as the prototype (bplus.css).

const FMT = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const MONTHS = [
  "janv.",
  "févr.",
  "mars",
  "avr.",
  "mai",
  "juin",
  "juil.",
  "août",
  "sept.",
  "oct.",
  "nov.",
  "déc.",
];

/** "12 345,678" (prototype D.tnd). */
export const tnd = (v: number | string | null | undefined) =>
  FMT.format(Math.round(Number(v ?? 0) * 1000) / 1000);

/** Integer and decimal parts for the large Home figure (prototype D.tndParts). */
export function tndParts(v: number) {
  const s = tnd(v);
  const i = s.lastIndexOf(",");
  return { int: s.slice(0, i), dec: s.slice(i + 1) };
}

/** "1 déc." or "1 déc. 2025" outside the current year (prototype D.dfmt). */
export function dfmt(d: string | null | undefined) {
  if (!d) return "—";
  const [y, m, j] = d.slice(0, 10).split("-").map(Number);
  return `${j} ${MONTHS[m - 1]}${y !== new Date().getFullYear() ? ` ${y}` : ""}`;
}

/** Local ISO date (YYYY-MM-DD) for "today" comparisons. */
export function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Days from `a` to `b` (default today), as in prototype D.days. */
export function days(a: string, b = todayIso()) {
  return Math.round((new Date(b).getTime() - new Date(a.slice(0, 10)).getTime()) / 864e5);
}

/** `12 345,678 <small>TND</small>` (prototype money()). */
export function Money({ value }: { value: number | string | null | undefined }) {
  return (
    <>
      {tnd(value)} <small>TND</small>
    </>
  );
}

const COLORS = ["#3E6AE1", "#E07A2E", "#1A9AA0", "#1F9D61", "#D64545", "#5B6676"];

export function initials(name: string) {
  return name
    .replace(/^(Société|Hôtel|Clinique)\s+/, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

export const colorFor = (name: string) =>
  COLORS[[...name].reduce((s, ch) => s + ch.charCodeAt(0), 0) % COLORS.length];

/** Customer logo tile (prototype logo()). */
export function Logo({ name, lg }: { name: string; lg?: boolean }) {
  return (
    <span
      className={cn("logo", lg && "lg")}
      style={{ background: colorFor(name) }}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}

/** Logo, name and an optional sub line (prototype custCell()). */
export function CustCell({ name, sub }: { name: string; sub?: React.ReactNode }) {
  return (
    <div className="cust">
      <Logo name={name} />
      <div>
        {name}
        {sub != null && sub !== "" && <small>{sub}</small>}
      </div>
    </div>
  );
}

/** KPI strip cell (prototype kpi()). */
export function Kpi({
  label,
  value,
  color,
  sub,
}: {
  label: string;
  value: React.ReactNode;
  color: string;
  sub?: React.ReactNode;
}) {
  return (
    <div className="kpi">
      <div className="k">
        <i style={{ background: color }} />
        {label}
      </div>
      <div className="v num">{value}</div>
      {sub && (
        <div className="muted" style={{ fontSize: 12.5 }}>
          {sub}
        </div>
      )}
    </div>
  );
}

export type TabItem<K extends string> = [key: K, label: string, count?: number | null];

/** Prototype tabs(): real tabs with an optional count, selection owned by the caller (URL). */
export function BTabs<K extends string>({
  items,
  value,
  onChange,
  label,
}: {
  items: TabItem<K>[];
  value: K;
  onChange: (key: K) => void;
  label?: string;
}) {
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {items.map(([k, l, c]) => (
        <button
          key={k}
          type="button"
          role="tab"
          aria-selected={k === value}
          onClick={() => onChange(k)}
        >
          {l}
          {c != null && <span className="c num">{c}</span>}
        </button>
      ))}
    </div>
  );
}

export type KebabItem = {
  label: string;
  icon: LucideIcon;
  onSelect: () => void;
  danger?: boolean;
};

/** Row menu (prototype kebab()). */
export function Kebab({ items, label = "Plus d'actions" }: { items: KebabItem[]; label?: string }) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("click", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  if (!items.length) return null;
  return (
    <div className="menu" style={{ display: "inline-block" }} ref={ref}>
      <button
        type="button"
        className="btn btn-ghost btn-icon"
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={label}
        onClick={() => setOpen((v) => !v)}
      >
        <Ellipsis className="i" aria-hidden="true" />
      </button>
      <div className={cn("menu-list", open && "show")} role="menu">
        {items.map(({ label: l, icon: Icon, onSelect, danger }) => (
          <button
            key={l}
            type="button"
            role="menuitem"
            className={danger ? "danger" : undefined}
            onClick={() => {
              setOpen(false);
              onSelect();
            }}
          >
            <Icon className="i" aria-hidden="true" />
            {l}
          </button>
        ))}
      </div>
    </div>
  );
}
