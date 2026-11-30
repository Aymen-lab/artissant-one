import {
  createFileRoute,
  Outlet,
  redirect,
  Link,
  useLocation,
  useNavigate,
} from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState, type ComponentType } from "react";
import {
  ArrowLeft,
  ChevronRight,
  Ellipsis,
  FileText,
  House,
  ListChecks,
  LogOut,
  Package,
  Receipt,
  Settings,
  Truck,
  Users,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { cn } from "@/lib/utils";
import { fetchCompany } from "@/features/settings/settings.api";
import { useDashboardActions } from "@/features/dashboard/dashboard.hooks";
import {
  PageHeaderProvider,
  useDeclaredPageHeader,
  type HeaderAction,
  type HeaderBack,
} from "@/shared/components/PageHeader";
import { BRAND, COMMON_COPY } from "@/shared/lib/copy";
import { SHELL_COPY } from "./-shell.copy";

export const Route = createFileRoute("/_app")({
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/login" });
  },
  component: AppLayout,
});

type NavItem = {
  to: "/dashboard" | "/customers" | "/quotes" | "/invoices" | "/follow-ups" | "/settings";
  label: string;
  icon: LucideIcon;
  /** Extra path prefixes that keep this item current. */
  also?: string[];
};

// FR-077/FR-078, UXR-001, D11.8: six rail items; five bottom-bar slots with "Plus".
const RAIL: NavItem[] = [
  { to: "/dashboard", label: "Accueil", icon: House },
  { to: "/customers", label: "Clients", icon: Users },
  { to: "/quotes", label: "Devis", icon: FileText },
  { to: "/invoices", label: "Factures", icon: Receipt },
  { to: "/follow-ups", label: "Actions", icon: ListChecks },
];
const SETTINGS: NavItem = { to: "/settings", label: "Paramètres", icon: Settings };
const BOTTOM = RAIL.slice(0, 4);

type MoreItem = {
  to: "/follow-ups" | "/settings/catalogue" | "/delivery-notes" | "/settings";
  label: string;
  hint: string;
  icon: LucideIcon;
  count?: boolean;
};
const MORE: MoreItem[] = [
  {
    to: "/follow-ups",
    label: "Actions",
    hint: SHELL_COPY.actionsHint,
    icon: ListChecks,
    count: true,
  },
  { to: "/settings/catalogue", label: "Catalogue", hint: SHELL_COPY.catalogueHint, icon: Package },
  { to: "/delivery-notes", label: "Documents", hint: SHELL_COPY.documentsHint, icon: Truck },
  { to: "/settings", label: "Paramètres", hint: SHELL_COPY.settingsHint, icon: Settings },
];

/** Title when a page declares none (list and module roots). */
const FALLBACK_TITLES: [string, string][] = [
  ["/dashboard", "Accueil"],
  ["/customers", "Clients"],
  ["/quotes/new", "Nouveau devis"],
  ["/quotes", "Devis"],
  ["/invoices", "Factures"],
  ["/follow-ups", "Actions"],
  ["/settings/catalogue", "Catalogue"],
  ["/settings", "Paramètres"],
  ["/delivery-notes", "Bons de livraison"],
];

function isCurrent(pathname: string, to: string) {
  return pathname === to || pathname.startsWith(`${to}/`);
}

function AppLayout() {
  const { profile, user, loading, refreshProfile } = useAuth();

  if (loading)
    return (
      <div className="bg-construction grid min-h-screen place-items-center text-muted-foreground">
        {COMMON_COPY.loading}
      </div>
    );
  if (!user) return null;

  // Onboarding: no company yet
  if (profile && !profile.company_id) {
    return <Onboarding onDone={refreshProfile} />;
  }

  return (
    <PageHeaderProvider>
      <Shell />
    </PageHeaderProvider>
  );
}

function Shell() {
  const { profile, user, signOut } = useAuth();
  const { pathname } = useLocation();
  const nav = useNavigate();
  const [moreOpen, setMoreOpen] = useState(false);
  const cid = profile?.company_id;

  const { data: company } = useQuery({
    queryKey: ["company", cid],
    enabled: !!cid,
    queryFn: () => fetchCompany(cid!),
  });
  const { data: actions } = useDashboardActions(cid);
  const actionCount = actions
    ? actions.overdueInvoices.length +
      actions.acceptedQuotes.length +
      actions.pendingQuotes.length +
      actions.undeliveredInvoices.length +
      actions.partiallyDeliveredInvoices.length +
      actions.draftDeliveryNotes.length
    : 0;

  const declared = useDeclaredPageHeader(pathname);
  const fallback = FALLBACK_TITLES.find(([prefix]) => isCurrent(pathname, prefix))?.[1] ?? BRAND;
  const header = declared ?? { title: fallback };
  const moreCurrent = MORE.some((item) => isCurrent(pathname, item.to));
  const who = profile?.full_name || user?.email || "";
  const workshop = company?.name ?? "";

  const logout = async () => {
    setMoreOpen(false);
    await signOut();
    nav({ to: "/login" });
  };

  return (
    <div className="bg-construction min-h-screen md:flex">
      <a
        href="#main"
        className="fixed start-2 top-2 z-[60] -translate-y-24 rounded-sm bg-ink px-4 py-3 font-semibold text-paper focus-visible:translate-y-0"
      >
        {SHELL_COPY.skip}
      </a>

      {/* Desktop and tablet rail */}
      <aside className="sticky top-0 hidden h-screen w-[72px] shrink-0 flex-col bg-graphite px-3 pb-4 pt-5 text-rail-text no-print md:flex lg:w-[220px]">
        <div className="px-1 lg:px-2.5">
          <div className="font-display text-[17px] font-semibold uppercase leading-5 tracking-[0.02em] text-paper">
            <span className="lg:hidden" aria-hidden="true">
              A1
            </span>
            <span className="sr-only lg:not-sr-only">{BRAND}</span>
          </div>
          {workshop && (
            <div className="hidden truncate pt-0.5 text-[13px] leading-[18px] lg:block">
              {workshop}
            </div>
          )}
        </div>
        <nav aria-label={SHELL_COPY.mainNav} className="mt-7 grid gap-0.5">
          {RAIL.map((item) => (
            <RailLink
              key={item.to}
              item={item}
              current={isCurrent(pathname, item.to)}
              count={item.to === "/follow-ups" ? actionCount : 0}
            />
          ))}
        </nav>
        <div className="mt-auto grid gap-0.5">
          <RailLink item={SETTINGS} current={isCurrent(pathname, SETTINGS.to)} />
          <div className="mt-2 border-t border-rail-rule px-1 pt-2.5 lg:px-2.5">
            <div className="hidden truncate text-[13px] leading-[18px] lg:block">{who}</div>
            <button
              type="button"
              onClick={logout}
              aria-label={SHELL_COPY.logout}
              className="mt-1 flex h-10 w-full items-center gap-3 rounded-sm px-2 text-[13px] font-medium text-rail-text hover:bg-graphite-2 hover:text-paper lg:-mx-2 lg:w-[calc(100%+1rem)]"
            >
              <LogOut className="size-5 shrink-0" aria-hidden="true" />
              <span className="hidden lg:inline">{SHELL_COPY.logout}</span>
            </button>
          </div>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <ShellHeader
          title={header.title}
          shortTitle={declared?.shortTitle}
          meta={declared?.meta}
          back={declared?.back}
          action={declared?.action}
        />
        <main
          id="main"
          tabIndex={-1}
          className="mx-auto w-full max-w-[1344px] px-4 pb-[calc(56px+24px+env(safe-area-inset-bottom))] pt-3 outline-none md:px-8 md:pb-12 md:pt-0"
        >
          <Outlet />
        </main>
      </div>

      {/* Mobile bottom bar (< 768 px): 56 px, 44 px targets, labels always visible */}
      <nav
        aria-label={SHELL_COPY.mainNav}
        className="fixed inset-x-0 bottom-0 z-40 grid h-[calc(56px+env(safe-area-inset-bottom))] grid-cols-5 border-t-[1.5px] border-ink bg-paper pb-[env(safe-area-inset-bottom)] no-print md:hidden"
      >
        {BOTTOM.map((item) => {
          const current = isCurrent(pathname, item.to) && !moreOpen;
          return (
            <Link
              key={item.to}
              to={item.to}
              aria-current={current ? "page" : undefined}
              className={cn(
                "relative grid min-h-11 content-center justify-items-center gap-0.5 text-xs font-medium leading-[14px] text-muted-foreground",
                current &&
                  "font-semibold text-ink before:absolute before:inset-x-[22%] before:-top-[1.5px] before:h-[3px] before:bg-teal",
              )}
            >
              <item.icon className="size-5" aria-hidden="true" />
              {item.label}
            </Link>
          );
        })}
        <button
          type="button"
          aria-expanded={moreOpen}
          aria-haspopup="dialog"
          aria-current={moreCurrent && !moreOpen ? "page" : undefined}
          onClick={() => setMoreOpen(true)}
          className={cn(
            "relative grid min-h-11 content-center justify-items-center gap-0.5 text-xs font-medium leading-[14px] text-muted-foreground",
            (moreOpen || moreCurrent) &&
              "font-semibold text-ink before:absolute before:inset-x-[22%] before:-top-[1.5px] before:h-[3px] before:bg-teal",
          )}
        >
          <Ellipsis className="size-5" aria-hidden="true" />
          {SHELL_COPY.more}
          {actionCount > 0 && (
            <>
              <span className="sr-only">{SHELL_COPY.toTreat(actionCount)}</span>
              <span
                aria-hidden="true"
                className="absolute start-[calc(50%+6px)] top-1 rounded-full bg-ink px-1.5 font-display text-xs font-semibold leading-[14px] text-paper tabular-nums"
              >
                {actionCount}
              </span>
            </>
          )}
        </button>
      </nav>

      <Drawer open={moreOpen} onOpenChange={setMoreOpen} shouldScaleBackground={false}>
        <DrawerContent className="md:hidden">
          <div className="flex items-center gap-3 border-b-[1.5px] border-ink px-4 pb-3.5 pt-2">
            <div className="min-w-0 flex-1">
              <DrawerTitle className="truncate text-lg leading-[22px]">
                {workshop || SHELL_COPY.more}
              </DrawerTitle>
              <DrawerDescription className="truncate text-[13px]">{who}</DrawerDescription>
            </div>
          </div>
          <nav aria-label={SHELL_COPY.more} className="px-4 pb-2">
            <ul>
              {MORE.map((item) => (
                <li key={item.to} className="[&+&]:border-t [&+&]:border-line">
                  <Link
                    to={item.to}
                    onClick={() => setMoreOpen(false)}
                    aria-current={isCurrent(pathname, item.to) ? "page" : undefined}
                    className="flex min-h-[52px] items-center gap-3.5 px-1 py-1.5 text-base font-medium text-ink aria-[current=page]:font-semibold"
                  >
                    <item.icon className="size-5 shrink-0" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      {item.label}
                      <span className="block text-[13px] font-normal leading-4 text-muted-foreground">
                        {item.hint}
                      </span>
                    </span>
                    {item.count && actionCount > 0 && (
                      <>
                        <span className="sr-only">{SHELL_COPY.toTreat(actionCount)}</span>
                        <span
                          aria-hidden="true"
                          className="rounded-full bg-ink px-2 font-display text-xs font-semibold leading-4 text-paper tabular-nums"
                        >
                          {actionCount}
                        </span>
                      </>
                    )}
                    <ChevronRight
                      className="rtl-flip size-4 text-muted-foreground"
                      aria-hidden="true"
                    />
                  </Link>
                </li>
              ))}
              <li className="border-t border-line">
                <button
                  type="button"
                  onClick={logout}
                  className="flex min-h-[52px] w-full items-center gap-3.5 px-1 text-start text-base font-medium text-muted-foreground"
                >
                  <LogOut className="size-5" aria-hidden="true" />
                  {SHELL_COPY.logout}
                </button>
              </li>
            </ul>
          </nav>
        </DrawerContent>
      </Drawer>
    </div>
  );
}

function RailLink({
  item,
  current,
  count = 0,
}: {
  item: NavItem;
  current: boolean;
  count?: number;
}) {
  return (
    <Link
      to={item.to}
      aria-current={current ? "page" : undefined}
      title={item.label}
      className={cn(
        "relative flex h-11 items-center gap-3 rounded-sm px-2.5 font-medium text-rail-text transition-colors hover:bg-graphite-2 hover:text-paper lg:h-10",
        current && "bg-graphite-2 text-paper shadow-[inset_0_0_0_1px_var(--rail-rule)]",
      )}
    >
      <item.icon className="size-5 shrink-0" aria-hidden="true" />
      <span className="sr-only lg:not-sr-only lg:truncate">{item.label}</span>
      {count > 0 && (
        <>
          <span className="sr-only">{SHELL_COPY.toTreat(count)}</span>
          <span
            aria-hidden="true"
            className="absolute end-1 top-1 rounded-full bg-paper px-1.5 font-display text-xs font-semibold leading-4 text-ink tabular-nums lg:static lg:ms-auto lg:px-2 lg:py-0.5"
          >
            {count}
          </span>
        </>
      )}
    </Link>
  );
}

/** The one page header: the mobile top bar below 768 px, the page title block above. */
function ShellHeader({
  title,
  shortTitle,
  meta,
  back,
  action,
}: {
  title: string;
  shortTitle?: string;
  meta?: string;
  back?: HeaderBack;
  action?: HeaderAction;
}) {
  return (
    <header className="sticky top-0 z-30 flex h-12 items-center gap-1 bg-graphite px-1 text-paper no-print md:static md:mx-auto md:h-auto md:max-w-[1344px] md:items-end md:gap-4 md:bg-transparent md:px-8 md:pb-4 md:pt-6 md:text-ink">
      {back && (
        <Link
          to={back.to as "/"}
          params={back.params as never}
          search={back.search as never}
          aria-label={`${COMMON_COPY.back} : ${back.label}`}
          className="grid size-11 shrink-0 place-items-center rounded-sm text-paper md:hidden"
        >
          <ArrowLeft className="rtl-flip size-5" aria-hidden="true" />
        </Link>
      )}
      <div className={cn("min-w-0 flex-1", !back && "ps-3 md:ps-0")}>
        {(back || meta) && (
          <div className="hidden items-center gap-2 text-[13px] leading-[18px] text-muted-foreground md:flex">
            {back && (
              <Link
                to={back.to as "/"}
                params={back.params as never}
                search={back.search as never}
                className="inline-flex items-center gap-1 hover:text-ink"
              >
                <ArrowLeft className="rtl-flip size-4" aria-hidden="true" />
                {back.label}
              </Link>
            )}
            {back && meta && <span aria-hidden="true">·</span>}
            {meta && <span className="truncate">{meta}</span>}
          </div>
        )}
        <h1 className="truncate font-display text-lg font-semibold leading-[22px] tracking-[0.01em] md:mt-1 md:text-[30px] md:leading-[34px] md:tracking-[0.005em]">
          {shortTitle ? (
            <>
              <span className="md:hidden">{shortTitle}</span>
              <span className="hidden md:inline">{title}</span>
            </>
          ) : (
            title
          )}
        </h1>
      </div>
      {action && <HeaderActionButton action={action} />}
    </header>
  );
}

function HeaderActionButton({ action }: { action: HeaderAction }) {
  const Icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }> = action.icon;
  const content = (
    <>
      <Icon className="size-5 md:size-4" aria-hidden />
      <span className="sr-only md:not-sr-only">{action.label}</span>
    </>
  );
  // Mobile: a 44 px white icon in the top bar. Desktop: the page's primary button.
  const className = cn(
    buttonVariants(),
    "size-11 shrink-0 border-transparent bg-transparent p-0 text-paper hover:bg-graphite-2 md:h-10 md:w-auto md:border-ink md:bg-ink md:px-4 md:hover:bg-ink-hover",
  );
  if (action.to) {
    return (
      <Link
        to={action.to as "/"}
        params={action.params as never}
        search={action.search as never}
        className={className}
      >
        {content}
      </Link>
    );
  }
  return (
    <button type="button" onClick={action.onClick} disabled={action.disabled} className={className}>
      {content}
    </button>
  );
}

function Onboarding({ onDone }: { onDone: () => Promise<void> }) {
  const { user } = useAuth();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false);

  const create = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc("create_company_with_owner", {
        p_address: address.trim() || undefined,
        p_email: user?.email ?? undefined,
        p_name: name.trim(),
        p_phone: phone.trim() || undefined,
      });

      if (error) {
        console.error("[onboarding] create_company_with_owner failed", error);
        throw new Error(`${SHELL_COPY.onboarding.failed} ${error.message}`);
      }

      toast.success(SHELL_COPY.onboarding.created);
      await onDone();
    } catch (e: any) {
      console.error("[onboarding] error", e);
      toast.error(e?.message ?? SHELL_COPY.onboarding.unexpected);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="bg-construction grid min-h-screen place-items-center p-4">
      <form
        className="grid w-full max-w-lg gap-4 rounded-sm border-[1.5px] border-ink bg-paper p-5 sm:p-6"
        onSubmit={(event) => {
          event.preventDefault();
          void create();
        }}
      >
        <div>
          <div className="font-display text-[17px] font-semibold uppercase tracking-[0.02em]">
            {BRAND}
          </div>
          <h1 className="mt-3 text-[26px] leading-[30px]">{SHELL_COPY.onboarding.title}</h1>
          <p className="mt-1 text-muted-foreground">{SHELL_COPY.onboarding.lead}</p>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="onboarding-name">{SHELL_COPY.onboarding.name}</Label>
          <Input
            id="onboarding-name"
            required
            autoComplete="organization"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={SHELL_COPY.onboarding.namePlaceholder}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="onboarding-phone">{SHELL_COPY.onboarding.phone}</Label>
          <Input
            id="onboarding-phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+216 …"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="onboarding-address">{SHELL_COPY.onboarding.address}</Label>
          <Input
            id="onboarding-address"
            autoComplete="street-address"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
          />
        </div>
        <Button type="submit" className="w-full" disabled={busy || !name.trim()}>
          {SHELL_COPY.onboarding.submit}
        </Button>
      </form>
    </main>
  );
}
