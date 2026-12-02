import { supabase } from "@/integrations/supabase/client";
import { sqlNull } from "@/integrations/supabase/rpc-args";
import type { Database, Json } from "@/integrations/supabase/types";
import { throwRpcError } from "@/shared/lib/rpc-errors";

// Platform billing (decision D15). Every rule lives in the database; these wrappers only call the RPCs and
// type their JSON results. Workshop business payments live in features/payments and never mix with these.

export type SubscriptionStatus =
  | "trialing"
  | "active"
  | "past_due"
  | "expired"
  | "cancelled"
  | "suspended"
  | "complimentary";
export type SubscriptionAccess = "full" | "read_only";
export type BillingInterval = "month" | "year";
export type SubscriptionPaymentMethod = "bank_transfer" | "cash" | "cheque" | "other";
export type SubscriptionPaymentStatus =
  | "pending"
  | "confirmed"
  | "rejected"
  | "cancelled"
  | "reversed";
export type TaxTreatment = "included" | "excluded" | "not_subject" | null;

export type SubscriptionPayment = {
  id: string;
  status: SubscriptionPaymentStatus;
  billing_interval: BillingInterval;
  amount: number;
  currency: string;
  method: SubscriptionPaymentMethod;
  reference: string | null;
  paid_on?: string | null;
  requested_at: string;
  confirmed_at: string | null;
  period_start: string | null;
  period_end: string | null;
};

export type SubscriptionNotice = {
  kind: "trial_ending" | "renewal_due" | "expired" | "cancelled" | "suspended" | "past_due";
  days_left: number | null;
};

export type MySubscription = {
  status: SubscriptionStatus;
  access: SubscriptionAccess;
  can_manage: boolean;
  plan: { id: string; code: string; name: string; description: string | null } | null;
  currency: string;
  agreed_monthly_price: number;
  agreed_annual_price: number;
  billing_interval: BillingInterval | null;
  trial_started_at: string | null;
  trial_ends_at: string | null;
  paid_through: string | null;
  current_period_start: string | null;
  grace_ends_at: string | null;
  cancelled_at: string | null;
  complimentary_until: string | null;
  ends_at: string | null;
  days_left: number | null;
  notice: SubscriptionNotice | null;
  promotion: { code: string; name: string } | null;
  pending_payment: Omit<
    SubscriptionPayment,
    "status" | "confirmed_at" | "period_start" | "period_end"
  > | null;
  payments: SubscriptionPayment[];
  payment_instructions: string | null;
  payment_methods: SubscriptionPaymentMethod[];
  price_tax_treatment: TaxTreatment;
  support_email: string | null;
  support_phone: string | null;
};

type Fns = Database["public"]["Functions"];

/** Typed RPC call: names and arguments come from the generated types, the JSON result is typed here. */
async function rpc<T, F extends keyof Fns = keyof Fns>(name: F, args?: Fns[F]["Args"]): Promise<T> {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throwRpcError(error);
  return data as T;
}

// ---------------------------------------------------------------------------------------------------------
// Workshop side.

export const fetchMySubscription = () => rpc<MySubscription | null>("get_my_subscription");

export const requestSubscriptionPayment = (input: {
  interval: BillingInterval;
  method: SubscriptionPaymentMethod;
  reference: string;
  paidOn: string;
  requestId: string;
}) =>
  rpc<SubscriptionPayment>("request_subscription_payment", {
    p_interval: input.interval,
    p_method: input.method,
    p_reference: sqlNull(input.reference.trim() || null),
    p_paid_on: sqlNull(input.paidOn || null),
    p_request_id: input.requestId,
  });

export const cancelSubscriptionPaymentRequest = (paymentId: string) =>
  rpc<void>("cancel_subscription_payment_request", { p_payment_id: paymentId });

export const redeemSubscriptionPromotion = (code: string) =>
  rpc<unknown>("redeem_subscription_promotion", { p_code: code });

// ---------------------------------------------------------------------------------------------------------
// Platform administration (every call requires a platform administrator with an MFA session).

export type PlatformWhoami = { is_admin: boolean; aal: "aal1" | "aal2" };

export type PlatformDashboard = {
  as_of: string;
  currency: string;
  workshops: number;
  active: number;
  past_due: number;
  trialing: number;
  trials_ending_14d: number;
  expired: number;
  cancelled: number;
  suspended: number;
  complimentary: number;
  pending_payments: number;
  pending_amount: number;
  mrr: number;
  arr: number;
  collected_month: number;
  collected_total: number;
  trials_ended: number;
  trials_converted: number;
};

export type PlatformWorkshopRow = {
  company_id: string;
  name: string;
  registered_at: string;
  email: string | null;
  phone: string | null;
  owner_email: string | null;
  plan_name: string;
  status: SubscriptionStatus;
  trial_ends_at: string | null;
  paid_through: string | null;
  billing_interval: BillingInterval | null;
  agreed_monthly_price: number;
  agreed_annual_price: number;
  currency: string;
  cancelled: boolean;
  pending_payment: boolean;
  members: number;
};

export type PlatformPayment = SubscriptionPayment & {
  company_id: string;
  company_name?: string;
  closed_at: string | null;
  status_reason: string | null;
  note: string | null;
  requested_by_operator: boolean;
};

export type PlatformEvent = {
  id: number;
  occurred_at: string;
  action: string;
  reason: string | null;
  actor_email: string | null;
  company_id?: string | null;
  company_name?: string | null;
  previous: Record<string, unknown> | null;
  result: Record<string, unknown> | null;
};

export type PlatformWorkshop = {
  company: {
    id: string;
    name: string;
    registered_at: string;
    email: string | null;
    phone: string | null;
    address: string | null;
    owner_email: string | null;
    members: number;
  };
  subscription: {
    status: SubscriptionStatus;
    plan_id: string;
    plan_name: string;
    plan_code: string;
    currency: string;
    agreed_monthly_price: number;
    agreed_annual_price: number;
    billing_interval: BillingInterval | null;
    trial_started_at: string | null;
    trial_ends_at: string | null;
    paid_through: string | null;
    current_period_start: string | null;
    paid_grace_days: number;
    trial_grace_days: number;
    cancelled_at: string | null;
    cancel_reason: string | null;
    complimentary: boolean;
    complimentary_until: string | null;
    complimentary_reason: string | null;
    suspended_at: string | null;
    suspended_reason: string | null;
    price_overridden: boolean;
  };
  promotion: { code: string; name: string } | null;
  payments: PlatformPayment[];
  notes: { id: string; body: string; created_at: string; author_email: string | null }[];
  events: PlatformEvent[];
};

export type PlatformPlan = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  monthly_price: number;
  annual_price: number;
  currency: string;
  available: boolean;
  entitlements: Json;
  sort_order: number;
  subscriptions: number;
};

export type PlatformPromotion = {
  id: string;
  code: string;
  name: string;
  discount_percent: number | null;
  discount_amount: number | null;
  trial_bonus_days: number | null;
  plan_id: string | null;
  valid_from: string | null;
  valid_until: string | null;
  max_redemptions: number | null;
  redemption_count: number;
  active: boolean;
};

export type PlatformSettings = {
  currency: string;
  trial_enabled: boolean;
  trial_days: number;
  trial_grace_days: number;
  paid_grace_days: number;
  default_plan_id: string;
  reminder_days: number[];
  payment_methods: SubscriptionPaymentMethod[];
  price_tax_treatment: TaxTreatment;
  payment_instructions: string | null;
  support_email: string | null;
  support_phone: string | null;
  registration_mode: RegistrationMode;
  updated_at: string;
};

export type RegistrationMode = "open" | "invitation";
export type BetaAdmission = {
  email: string;
  note: string | null;
  created_at: string;
  used_at: string | null;
  company_name: string | null;
};
export type BetaAdmissions = { registration_mode: RegistrationMode; admissions: BetaAdmission[] };

export type PlatformConfig = {
  settings: PlatformSettings;
  plans: PlatformPlan[];
  promotions: PlatformPromotion[];
};

export type PlatformAdmin = { user_id: string; email: string; granted_at: string; mfa: boolean };

export const platformWhoami = () => rpc<PlatformWhoami>("platform_whoami");
export const fetchPlatformDashboard = () => rpc<PlatformDashboard>("platform_dashboard");
export const fetchPlatformWorkshops = (search: string, status: string | null) =>
  rpc<PlatformWorkshopRow[]>("platform_list_workshops", {
    p_search: sqlNull(search.trim() || null),
    p_status: sqlNull(status),
  });
export const fetchPlatformWorkshop = (companyId: string) =>
  rpc<PlatformWorkshop>("platform_workshop", { p_company: companyId });
export const fetchPlatformPayments = (status: string | null) =>
  rpc<PlatformPayment[]>("platform_list_payments", { p_status: sqlNull(status) });
export const fetchPlatformConfig = () => rpc<PlatformConfig>("platform_get_config");
export const fetchPlatformAudit = (before: number | null) =>
  rpc<PlatformEvent[]>("platform_audit_log", { p_limit: 100, p_before: sqlNull(before) });
export const fetchPlatformAdmins = () => rpc<PlatformAdmin[]>("platform_list_admins");

export const platformExtendTrial = (companyId: string, endsAt: string, reason: string) =>
  rpc("platform_extend_trial", { p_company: companyId, p_trial_ends_at: endsAt, p_reason: reason });
export const platformSetComplimentary = (
  companyId: string,
  enabled: boolean,
  until: string | null,
  reason: string,
) =>
  rpc("platform_set_complimentary", {
    p_company: companyId,
    p_enabled: enabled,
    p_until: sqlNull(until),
    p_reason: reason,
  });
export const platformSetPrice = (
  companyId: string,
  monthly: number,
  annual: number,
  reason: string,
) =>
  rpc("platform_set_price", {
    p_company: companyId,
    p_monthly: monthly,
    p_annual: annual,
    p_reason: reason,
  });
export const platformChangePlan = (
  companyId: string,
  planId: string,
  applyPlanPrices: boolean,
  reason: string,
) =>
  rpc("platform_change_plan", {
    p_company: companyId,
    p_plan: planId,
    p_apply_plan_prices: applyPlanPrices,
    p_reason: reason,
  });
export const platformSetSuspension = (companyId: string, suspended: boolean, reason: string) =>
  rpc("platform_set_suspension", {
    p_company: companyId,
    p_suspended: suspended,
    p_reason: reason,
  });
export const platformSetCancellation = (companyId: string, cancelled: boolean, reason: string) =>
  rpc("platform_set_cancellation", {
    p_company: companyId,
    p_cancelled: cancelled,
    p_reason: reason,
  });
export const platformAddNote = (companyId: string, body: string) =>
  rpc("platform_add_note", { p_company: companyId, p_body: body });

export const platformConfirmPayment = (paymentId: string, note: string) =>
  rpc<PlatformPayment>("platform_confirm_payment", {
    p_payment: paymentId,
    p_note: sqlNull(note.trim() || null),
  });
export const platformRejectPayment = (paymentId: string, reason: string) =>
  rpc<PlatformPayment>("platform_reject_payment", { p_payment: paymentId, p_reason: reason });
export const platformReversePayment = (paymentId: string, reason: string) =>
  rpc<PlatformPayment>("platform_reverse_payment", { p_payment: paymentId, p_reason: reason });
export const platformRecordPayment = (input: {
  companyId: string;
  interval: BillingInterval;
  amount: number;
  method: SubscriptionPaymentMethod;
  reference: string;
  paidOn: string;
  note: string;
  requestId: string;
}) =>
  rpc<PlatformPayment>("platform_record_payment", {
    p_company: input.companyId,
    p_interval: input.interval,
    p_amount: input.amount,
    p_method: input.method,
    p_reference: sqlNull(input.reference.trim() || null),
    p_paid_on: sqlNull(input.paidOn || null),
    p_note: sqlNull(input.note.trim() || null),
    p_request_id: input.requestId,
  });

export const platformUpdateSettings = (settings: Partial<PlatformSettings>, reason: string) =>
  rpc<PlatformSettings>("platform_update_settings", { p_settings: settings, p_reason: reason });
export const platformSavePlan = (
  plan: Pick<
    PlatformPlan,
    "code" | "name" | "description" | "monthly_price" | "annual_price" | "available" | "sort_order"
  > & { id: string | null; entitlements: Json },
  reason: string,
) =>
  rpc<string>("platform_save_plan", {
    p_id: sqlNull(plan.id),
    p_code: plan.code,
    p_name: plan.name,
    p_description: sqlNull(plan.description),
    p_monthly_price: plan.monthly_price,
    p_annual_price: plan.annual_price,
    p_available: plan.available,
    p_entitlements: plan.entitlements,
    p_sort_order: plan.sort_order,
    p_reason: reason,
  });
export const platformSavePromotion = (
  promo: Omit<PlatformPromotion, "id" | "redemption_count"> & { id: string | null },
  reason: string,
) =>
  rpc<string>("platform_save_promotion", {
    p_id: sqlNull(promo.id),
    p_code: promo.code,
    p_name: promo.name,
    p_discount_percent: sqlNull(promo.discount_percent),
    p_discount_amount: sqlNull(promo.discount_amount),
    p_trial_bonus_days: sqlNull(promo.trial_bonus_days),
    p_plan_id: sqlNull(promo.plan_id),
    p_valid_from: sqlNull(promo.valid_from),
    p_valid_until: sqlNull(promo.valid_until),
    p_max_redemptions: sqlNull(promo.max_redemptions),
    p_active: promo.active,
    p_reason: reason,
  });
export const platformGrantAdmin = (email: string, reason: string) =>
  rpc<string>("platform_grant_admin", { p_email: email, p_reason: reason });
export const platformRevokeAdmin = (userId: string, reason: string) =>
  rpc<void>("platform_revoke_admin", { p_user: userId, p_reason: reason });
export const fetchBetaAdmissions = () => rpc<BetaAdmissions>("platform_list_admissions");
export const platformAddAdmission = (email: string, note: string, reason: string) =>
  rpc<void>("platform_add_admission", { p_email: email, p_note: note, p_reason: reason });
export const platformRemoveAdmission = (email: string, reason: string) =>
  rpc<void>("platform_remove_admission", { p_email: email, p_reason: reason });
