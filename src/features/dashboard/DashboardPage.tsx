import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import {
  Check,
  Circle,
  ChevronRight,
  FileText,
  Plus,
  Settings,
  UserPlus,
  type LucideIcon,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { InlineError, usePageHeader } from "@/shared/components";
import { formatTND } from "@/shared/lib/format";
import { cn } from "@/lib/utils";
import { fetchCompany } from "@/features/settings/settings.api";
import { useDashboardActions, useDashboardStats } from "./dashboard.hooks";
import { KpiTile, type KpiTileProps } from "./components/KpiTile";
import { QuickActions } from "./components/QuickActions";
import { ActionCockpit } from "./components/ActionCockpit";
import { DASHBOARD_COPY as C } from "./dashboard.copy";

export function DashboardPage() {
  const { profile } = useAuth();
  const cid = profile?.company_id;

  const stats = useDashboardStats(cid);
  const actions = useDashboardActions(cid);
  const { data: company } = useQuery({
    queryKey: ["company", cid],
    enabled: !!cid,
    queryFn: () => fetchCompany(cid!),
  });

  const today = new Date().toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  usePageHeader({
    title: C.title,
    shortTitle: C.shortTitle,
    meta: [today.charAt(0).toUpperCase() + today.slice(1), company?.name]
      .filter(Boolean)
      .join(" · "),
    action: { label: C.newQuote, icon: Plus, to: "/quotes/new" },
  });

  const s = stats.data;
  const a = actions.data;
  const totalActions = a
    ? a.overdueInvoices.length +
      a.acceptedQuotes.length +
      a.pendingQuotes.length +
      (a.pendingInstruments?.length ?? 0)
    : 0;
  const loadingStats = stats.isLoading || !s;

  // Money first; the two counts and "À traiter" (listed just below) are desktop-only so the urgent
  // actions are above the fold on a phone (preview-review §6a).
  const tiles: KpiTileProps[] = [
    {
      label: C.kpi.overdue,
      value: s?.overdueAmt ?? 0,
      money: true,
      scope: C.kpi.overdueScope(s?.overdueCount ?? 0),
      to: "/invoices",
    },
    {
      label: C.kpi.cash,
      value: s?.cash ?? 0,
      money: true,
      scope: C.kpi.cashScope,
      to: "/invoices",
    },
    {
      label: C.kpi.open,
      value: s?.openCount ?? 0,
      scope: C.kpi.openScope(formatTND(s?.openAmount ?? 0)),
      to: "/invoices",
      desktopOnly: true,
    },
    {
      label: C.kpi.monthQuotes,
      value: s?.monthQuotes ?? 0,
      scope: C.kpi.monthQuotesScope,
      to: "/quotes",
      desktopOnly: true,
    },
    {
      label: C.kpi.accepted,
      value: s?.accepted ?? 0,
      scope: C.kpi.acceptedScope,
      to: "/quotes",
      desktopOnly: true,
    },
    {
      label: C.kpi.toTreat,
      value: totalActions,
      scope: C.kpi.toTreatScope,
      to: "/follow-ups",
      desktopOnly: true,
    },
  ];

  // UXR-014: a workshop without data gets its first steps, not "Tout est à jour".
  const isNewWorkshop = !!s && (s.activeCustomers === 0 || s.activeQuotes === 0);
  const profileComplete = Boolean(company?.phone && company?.address && company?.tax_id);

  return (
    <div className="grid grid-cols-1 gap-5">
      {stats.error ? (
        <InlineError
          title={C.statsError}
          onRetry={() => stats.refetch()}
          retrying={stats.isRefetching}
        />
      ) : (
        <section
          aria-label={C.kpis}
          aria-busy={loadingStats}
          className="grid grid-cols-2 rounded-sm border-[1.5px] border-ink bg-paper md:grid-cols-3 [&>*]:border-line max-md:[&>*:nth-child(even)]:border-s max-md:[&>*:nth-child(n+3)]:border-t md:[&>*:nth-child(n+4)]:border-t md:[&>*:not(:nth-child(3n+1))]:border-s"
        >
          {tiles.map((t) => (
            <KpiTile key={t.label} {...t} loading={loadingStats} />
          ))}
        </section>
      )}

      {isNewWorkshop && (
        <OnboardingChecklist
          steps={[
            {
              label: C.onboarding.profile,
              hint: C.onboarding.profileHint,
              done: profileComplete,
              to: "/settings",
              icon: Settings,
            },
            {
              label: C.onboarding.customer,
              hint: C.onboarding.customerHint,
              done: (s?.activeCustomers ?? 0) > 0,
              to: "/customers",
              icon: UserPlus,
            },
            {
              label: C.onboarding.quote,
              hint: C.onboarding.quoteHint,
              done: (s?.activeQuotes ?? 0) > 0,
              to: "/quotes/new",
              icon: FileText,
            },
          ]}
        />
      )}

      <div className="max-md:order-last">
        <QuickActions />
      </div>

      {actions.error ? (
        <InlineError
          title={C.actionsError}
          onRetry={() => actions.refetch()}
          retrying={actions.isRefetching}
        />
      ) : !a ? (
        <div aria-busy="true" className="grid gap-2 rounded-sm border border-line bg-paper p-4">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : isNewWorkshop && totalActions === 0 ? null : (
        <ActionCockpit actions={a} />
      )}
    </div>
  );
}

type Step = {
  label: string;
  hint: string;
  done: boolean;
  to: "/settings" | "/customers" | "/quotes/new";
  icon: LucideIcon;
};

function OnboardingChecklist({ steps }: { steps: Step[] }) {
  const done = steps.filter((step) => step.done).length;
  return (
    <section
      aria-labelledby="home-onboarding"
      className="rounded-sm border-[1.5px] border-ink bg-paper"
    >
      <div className="px-4 pb-2.5 pt-3.5">
        <h2 id="home-onboarding" className="section-title">
          {C.onboarding.title}
        </h2>
        <p className="text-sm text-muted-foreground">
          {C.onboarding.lead} {C.onboarding.progress(done, steps.length)}.
        </p>
      </div>
      <ol>
        {steps.map((step) => (
          <li
            key={step.label}
            className="relative flex items-center gap-3 border-t border-line px-4 py-3 hover:bg-row-hover"
          >
            <span
              aria-hidden="true"
              className={cn(
                "grid size-7 shrink-0 place-items-center rounded-sm",
                step.done ? "bg-teal-soft text-teal-ink" : "bg-ground text-ink",
              )}
            >
              {step.done ? <Check className="size-4" /> : <Circle className="size-4" />}
            </span>
            <div className="min-w-0 flex-1">
              <Link
                to={step.to}
                className={cn(
                  "block font-semibold leading-5 after:absolute after:inset-0 hover:underline",
                  step.done ? "text-muted-foreground line-through" : "text-ink",
                )}
              >
                {step.label}
              </Link>
              <span className="text-[13px] leading-[18px] text-muted-foreground">
                {step.done ? C.onboarding.done : C.onboarding.todo} · {step.hint}
              </span>
            </div>
            <step.icon className="size-5 text-muted-foreground" aria-hidden="true" />
            <ChevronRight className="rtl-flip size-4 text-muted-foreground" aria-hidden="true" />
          </li>
        ))}
      </ol>
    </section>
  );
}
