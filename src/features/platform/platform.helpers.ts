import { tnd } from "@/shared/lib/format";
import type { PlatformWorkshopRow } from "@/features/subscription/subscription.api";

// Plain helpers of the platform portal (kept out of component modules).

export const amount = (v: number, currency = "TND") => `${tnd(v)} ${currency}`;

/** "12,5" or "12.5" to a TND amount with at most 3 decimals; NaN when invalid. */
export function parseAmount(text: string) {
  const n = Number(text.replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? Math.round(n * 1000) / 1000 : Number.NaN;
}

/** A calendar date picked in Tunisia (UTC+1, no daylight saving) as the end of that day. */
export const endOfTunisDay = (date: string) => `${date}T23:59:59+01:00`;

/** Today in Tunisia as YYYY-MM-DD, for date inputs. */
export const tunisToday = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tunis" }).format(new Date());

/** The date that matters for a workshop's status. */
export function dueDate(w: Pick<PlatformWorkshopRow, "status" | "trial_ends_at" | "paid_through">) {
  return w.status === "trialing" ? w.trial_ends_at : w.paid_through;
}
