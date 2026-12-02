// Launch authorization matrix (contracts/authorization-matrix.md, D06.7, FR-081).
// This mirrors the SQL `assert_company_role(...)` calls; the database stays authoritative.
export type AppRole = "owner" | "admin" | "sales";

const ALL: readonly AppRole[] = ["owner", "admin", "sales"];
const OWNER_ADMIN: readonly AppRole[] = ["owner", "admin"];
const OWNER: readonly AppRole[] = ["owner"];

export const PERMISSIONS = {
  "customer.create": ALL,
  "customer.edit": ALL,
  "customer.archive": ALL,
  "customer.restore": ALL,
  "customer.delete_unused": ALL,
  "quote.draft": ALL,
  "quote.offer": ALL,
  "quote.revise": ALL,
  "quote.accept": ALL,
  "quote.reject": ALL,
  "quote.archive": ALL,
  "amendment.propose": ALL,
  "amendment.accept": ALL,
  "amendment.reject": ALL,
  "amendment.withdraw": ALL,
  "payment.record": OWNER_ADMIN,
  "payment.confirm_collection": OWNER_ADMIN,
  "payment.reject": OWNER_ADMIN,
  "payment.void_pending": OWNER_ADMIN,
  "payment.reverse": OWNER_ADMIN,
  "fulfilment.record": OWNER_ADMIN,
  "transport.record": OWNER_ADMIN,
  "invoice.draft": OWNER_ADMIN,
  "invoice.issue": OWNER_ADMIN,
  "invoice.correct": OWNER_ADMIN,
  "invoice.abandon_draft": OWNER_ADMIN,
  "job.cancel": OWNER_ADMIN,
  "refund.create": OWNER_ADMIN,
  "refund.complete": OWNER_ADMIN,
  "settings.company_basic": OWNER_ADMIN,
  "settings.fiscal": OWNER_ADMIN,
  "members.manage": OWNER,
  "company.transfer_ownership": OWNER,
  "products.manage": OWNER_ADMIN,
  "followup.manage": ALL,
  "contact.record": ALL,
  "subscription.manage": OWNER_ADMIN,
} as const satisfies Record<string, readonly AppRole[]>;

export type ActionKey = keyof typeof PERMISSIONS;

/** Account management that stays available while the subscription is read-only (decision D15.4). */
const READ_ONLY_ACTIONS: ReadonlySet<ActionKey> = new Set<ActionKey>([
  "members.manage",
  "settings.company_basic",
  "settings.fiscal",
  "company.transfer_ownership",
  "subscription.manage",
]);

/**
 * Role check, then subscription access. Mirrors the database: `assert_company_role(...)` and the
 * subscription guard on every business table stay authoritative.
 */
export function can(
  action: ActionKey,
  role: AppRole | null | undefined,
  access: "full" | "read_only" | null = null,
): boolean {
  if (!role) return false;
  if (access === "read_only" && !READ_ONLY_ACTIONS.has(action)) return false;
  return (PERMISSIONS[action] as readonly AppRole[]).includes(role);
}

export function isAppRole(value: unknown): value is AppRole {
  return value === "owner" || value === "admin" || value === "sales";
}
