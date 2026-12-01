import type { ContactCustomer } from "./follow-ups.types";

/** Digits of the customer's WhatsApp number (falls back to the phone). */
export function waPhone(customer: Pick<ContactCustomer, "phone" | "whatsapp">) {
  return (customer.whatsapp || customer.phone || "").replace(/\D/g, "");
}

/** Opens WhatsApp with the message. Records nothing (UXR-008): the contact step asks first. */
export function openWhatsApp(customer: Pick<ContactCustomer, "phone" | "whatsapp">, text: string) {
  const phone = waPhone(customer);
  if (!phone) return false;
  window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, "_blank", "noopener");
  return true;
}

/** Actions page URL state (prototype `#/actions?w=&k=`). */
export type ActionsTab = "all" | "relance" | "cheque" | "decision" | "invoice";
export type ActionsWhen = "all" | "today" | "week" | "later";
export const ACTIONS_TABS: readonly ActionsTab[] = [
  "all",
  "relance",
  "cheque",
  "decision",
  "invoice",
];
export const ACTIONS_WHEN: readonly ActionsWhen[] = ["all", "today", "week", "later"];
