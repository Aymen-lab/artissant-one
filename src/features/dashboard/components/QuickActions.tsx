import { Link } from "@tanstack/react-router";
import { buttonVariants } from "@/components/ui/button";
import { ListChecks, UserPlus } from "lucide-react";
import { DASHBOARD_COPY as C } from "../dashboard.copy";

/** Secondary shortcuts; "Nouveau devis" is the page's one primary, in the header. */
export function QuickActions() {
  return (
    <div className="flex flex-wrap gap-2">
      <Link to="/customers" className={buttonVariants({ variant: "outline" })}>
        <UserPlus aria-hidden="true" />
        {C.newCustomer}
      </Link>
      <Link to="/follow-ups" className={buttonVariants({ variant: "outline" })}>
        <ListChecks aria-hidden="true" />
        {C.seeActions}
      </Link>
    </div>
  );
}
