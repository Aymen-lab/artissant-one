import { Link } from "@tanstack/react-router";
import { Clock, ShieldAlert } from "lucide-react";

import type { MySubscription } from "./subscription.api";
import { SUBSCRIPTION_COPY as C, noticeText } from "./subscription.copy";

/**
 * Unobtrusive subscription notice (decision D15.12): shown on Home and on the subscription page only,
 * from the reminder window computed by the server. Nothing when there is nothing to say.
 */
export function SubscriptionNotice({
  subscription: s,
  detailed,
}: {
  subscription: MySubscription | null | undefined;
  detailed?: boolean;
}) {
  const n = s?.notice;
  if (!s || !n) return null;
  const blocking = s.access === "read_only";
  const Icon = blocking ? ShieldAlert : Clock;
  return (
    <div className={blocking ? "banner fault" : "banner warn"} role="status">
      <Icon className="i" aria-hidden="true" />
      <div className="grow">{noticeText(n)}</div>
      {!detailed && s.can_manage && n.kind !== "suspended" && (
        <Link className="btn" to="/settings/subscription">
          {C.activate}
        </Link>
      )}
    </div>
  );
}
