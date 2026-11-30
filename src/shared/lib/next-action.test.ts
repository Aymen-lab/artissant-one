import { describe, expect, it } from "vitest";
import { getQuoteCapabilities } from "@/features/quotes/quote-capabilities";
import { QUOTE_WORK_STATUSES } from "@/features/quotes/quote-workflow";
import { can, type AppRole } from "./permissions";
import {
  NEXT_ACTION_LABEL,
  NEXT_ACTION_PERMISSION,
  NEXT_STEP_TEXT,
  nextAction,
  nextStep,
  type NextActionId,
} from "./next-action";

// T126 (UXR-002): for every quote, payment and invoice state × role there is exactly one primary
// action or none; it is never one the role or the state forbids; the label matches the action.
// Covers draft and offered states plus the existing accepted-work states; T144 extends it.

const ROLES: (AppRole | null)[] = ["owner", "admin", "sales", null];
const QUOTE_STATUSES = ["draft", "sent", "follow_up", "accepted", "rejected"] as const;
const INVOICES = [
  { hasInvoice: false, invoiceStatus: null, invoiceBalance: null },
  { hasInvoice: true, invoiceStatus: "unpaid", invoiceBalance: 500 },
  { hasInvoice: true, invoiceStatus: "partial", invoiceBalance: 200 },
  { hasInvoice: true, invoiceStatus: "paid", invoiceBalance: 0 },
] as const;

/** What the state alone permits for each action (independent restatement of the capabilities). */
function stateAllows(id: NextActionId, caps: ReturnType<typeof getQuoteCapabilities>) {
  const map: Record<NextActionId, boolean> = {
    continue_draft: caps.canEditQuote,
    offer: caps.canSendQuote,
    accept: caps.canAcceptQuote,
    duplicate: caps.canDuplicateQuote,
    start_work: caps.canStartWork,
    mark_ready: caps.canChangeWorkStatus,
    plan_installation: caps.canChangeWorkStatus,
    complete_work: caps.canCompleteWork,
    create_invoice: caps.canCreateInvoice,
    collect_payment: caps.canRecordPayment,
  };
  return map[id];
}

type Case = {
  name: string;
  quoteStatus: string;
  workStatus: string;
  archivedAt: string | null;
  readyToSend: boolean;
  invoice: (typeof INVOICES)[number];
  role: AppRole | null;
};

const cases: Case[] = [];
for (const quoteStatus of QUOTE_STATUSES)
  for (const workStatus of quoteStatus === "accepted"
    ? QUOTE_WORK_STATUSES
    : (["not_started"] as const))
    for (const invoice of quoteStatus === "accepted" ? INVOICES : INVOICES.slice(0, 1))
      for (const readyToSend of quoteStatus === "draft" ? [true, false] : [false])
        for (const archivedAt of [null, "2026-11-01"])
          for (const role of ROLES)
            cases.push({
              name: `${quoteStatus}/${workStatus}/${invoice.invoiceStatus ?? "no-invoice"}/${readyToSend ? "ready" : "-"}/${archivedAt ? "archived" : "live"}/${role ?? "no-role"}`,
              quoteStatus,
              workStatus,
              archivedAt,
              readyToSend,
              invoice,
              role,
            });

describe("nextAction()", () => {
  it("enumerates the state × role matrix", () => {
    expect(cases.length).toBeGreaterThan(200);
  });

  for (const c of cases) {
    it(c.name, () => {
      const capabilities = getQuoteCapabilities({
        quoteStatus: c.quoteStatus,
        workStatus: c.workStatus,
        archivedAt: c.archivedAt,
        hasInvoice: c.invoice.hasInvoice,
        invoiceStatus: c.invoice.invoiceStatus,
        invoiceBalance: c.invoice.invoiceBalance,
        readyToSend: c.readyToSend,
      });
      const input = {
        quoteStatus: c.quoteStatus,
        workStatus: c.workStatus,
        hasInvoice: c.invoice.hasInvoice,
        capabilities,
        role: c.role,
      };
      const action = nextAction(input);
      const step = nextStep({ ...input, archived: Boolean(c.archivedAt) });

      if (action) {
        expect(can(NEXT_ACTION_PERMISSION[action.id], c.role)).toBe(true);
        expect(stateAllows(action.id, capabilities)).toBe(true);
        expect(action.label).toBe(NEXT_ACTION_LABEL[action.id]);
      }
      // One call feeds the header: the button and the text agree.
      if (step.action) expect(step.text).toBe(step.action.label);
      else expect(step.text.length).toBeGreaterThan(0);
      expect(step.action?.id ?? null).toBe(c.archivedAt ? null : (action?.id ?? null));
      if (!c.role) expect(action).toBeNull();
      if (c.archivedAt) expect(action).toBeNull();
    });
  }
});

describe("nextAction() expectations per state", () => {
  const caps = (over: Partial<Parameters<typeof getQuoteCapabilities>[0]>) =>
    getQuoteCapabilities({ quoteStatus: "draft", hasInvoice: false, ...over });

  it("draft ready to send → offer; incomplete draft → continue", () => {
    expect(
      nextAction({
        quoteStatus: "draft",
        hasInvoice: false,
        capabilities: caps({ readyToSend: true }),
        role: "sales",
      })?.id,
    ).toBe("offer");
    expect(
      nextAction({ quoteStatus: "draft", hasInvoice: false, capabilities: caps({}), role: "sales" })
        ?.id,
    ).toBe("continue_draft");
  });

  it("offered → accept for every role", () => {
    for (const role of ["owner", "admin", "sales"] as const) {
      const capabilities = caps({ quoteStatus: "sent" });
      expect(nextAction({ quoteStatus: "sent", hasInvoice: false, capabilities, role })?.id).toBe(
        "accept",
      );
    }
  });

  it("accepted work is owner/admin only; sales sees why there is no button", () => {
    const capabilities = caps({ quoteStatus: "accepted", workStatus: "not_started" });
    const input = {
      quoteStatus: "accepted",
      workStatus: "not_started",
      hasInvoice: false,
      capabilities,
    };
    expect(nextAction({ ...input, role: "admin" })?.id).toBe("start_work");
    expect(nextAction({ ...input, role: "sales" })).toBeNull();
    expect(nextStep({ ...input, role: "sales" }).text).toBe(NEXT_STEP_TEXT.roleLimited);
  });

  it("completed work with an open invoice → collect; fully paid → none", () => {
    const open = caps({
      quoteStatus: "accepted",
      workStatus: "completed",
      hasInvoice: true,
      invoiceStatus: "unpaid",
      invoiceBalance: 10,
    });
    expect(
      nextAction({
        quoteStatus: "accepted",
        workStatus: "completed",
        hasInvoice: true,
        capabilities: open,
        role: "owner",
      })?.id,
    ).toBe("collect_payment");
    const paid = caps({
      quoteStatus: "accepted",
      workStatus: "completed",
      hasInvoice: true,
      invoiceStatus: "paid",
      invoiceBalance: 0,
    });
    expect(
      nextAction({
        quoteStatus: "accepted",
        workStatus: "completed",
        hasInvoice: true,
        capabilities: paid,
        role: "owner",
      }),
    ).toBeNull();
  });
});
