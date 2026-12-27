import {
  createFileRoute,
  Outlet,
  redirect,
  Link,
  useLocation,
  useNavigate,
} from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Banknote,
  ChevronDown,
  Ellipsis,
  FileText,
  Hammer,
  House,
  Inbox,
  LayoutGrid,
  LogOut,
  Plus,
  Receipt,
  Search,
  Settings,
  Truck,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";
import { fetchCompany } from "@/features/settings/settings.api";
import { useHomeData } from "@/features/dashboard/dashboard.hooks";
import { buildActions } from "@/features/dashboard/home-model";
import { BDrawer } from "@/shared/components/BDrawer";
import { AuthFrame } from "@/features/auth/AuthFrame";
import { ShellActionsContext } from "@/shared/components/ShellActions";
import { initials, todayIso } from "@/shared/lib/format";
import {
  PageHeaderProvider,
  useDeclaredPageHeader,
  type HeaderAction,
  type HeaderCrumb,
} from "@/shared/components/PageHeader";
import { useNavCounts, type NavCounts } from "@/shared/lib/nav-counts";
import { fetchPayTargets, searchEverything } from "@/shared/lib/shell-data";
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

const N = SHELL_COPY.nav;

type NavKey =
  | "home"
  | "actions"
  | "customers"
  | "quotes"
  | "work"
  | "invoices"
  | "payments"
  | "deliveryNotes"
  | "catalogue"
  | "settings";

type NavItem = {
  key: NavKey;
  to:
    | "/dashboard"
    | "/follow-ups"
    | "/customers"
    | "/quotes"
    | "/work"
    | "/invoices"
    | "/payments"
    | "/delivery-notes"
    | "/settings/catalogue"
    | "/settings";
  label: string;
  icon: LucideIcon;
  /** Object colour tile (prototype `.obj`), Dossiers only. */
  tile?: string;
  count?: keyof NavCounts | "actions";
};

// D13.2: prototype sidebar (design/full-ui/index.html), same order, icons and tiles.
const TOP: NavItem[] = [
  { key: "home", to: "/dashboard", label: N.home, icon: House },
  { key: "actions", to: "/follow-ups", label: N.actions, icon: Inbox, count: "actions" },
];
const FILES: NavItem[] = [
  {
    key: "customers",
    to: "/customers",
    label: N.customers,
    icon: Users,
    tile: "var(--o-blue)",
    count: "customers",
  },
  {
    key: "quotes",
    to: "/quotes",
    label: N.quotes,
    icon: FileText,
    tile: "var(--o-orange)",
    count: "quotes",
  },
  { key: "work", to: "/work", label: N.work, icon: Hammer, tile: "var(--o-teal)", count: "work" },
  {
    key: "invoices",
    to: "/invoices",
    label: N.invoices,
    icon: Receipt,
    tile: "var(--o-green)",
    count: "invoices",
  },
  {
    key: "payments",
    to: "/payments",
    label: N.payments,
    icon: Wallet,
    tile: "var(--o-red)",
    count: "pendingPayments",
  },
  {
    key: "deliveryNotes",
    to: "/delivery-notes",
    label: N.deliveryNotes,
    icon: Truck,
    tile: "var(--o-slate)",
    count: "deliveryNotes",
  },
];
const WORKSHOP: NavItem[] = [
  { key: "catalogue", to: "/settings/catalogue", label: N.catalogue, icon: LayoutGrid },
  { key: "settings", to: "/settings", label: N.settings, icon: Settings },
];
/** Bottom bar (D13.2): Accueil, Clients, Devis, Factures, Plus. */
const BOTTOM: NavItem[] = [TOP[0], FILES[0], FILES[1], FILES[3]];
const MORE_KEYS: NavKey[] = [
  "actions",
  "work",
  "payments",
  "deliveryNotes",
  "catalogue",
  "settings",
];
const MORE: { item: NavItem; hint: string }[] = [
  { item: TOP[1], hint: SHELL_COPY.moreItems.actions },
  { item: FILES[2], hint: SHELL_COPY.moreItems.work },
  { item: FILES[4], hint: SHELL_COPY.moreItems.payments },
  { item: FILES[5], hint: SHELL_COPY.moreItems.deliveryNotes },
  { item: WORKSHOP[0], hint: SHELL_COPY.moreItems.catalogue },
  { item: WORKSHOP[1], hint: SHELL_COPY.moreItems.settings },
];

/** Which sidebar entry owns a path. */
function navKeyFor(pathname: string): NavKey | null {
  const under = (p: string) => pathname === p || pathname.startsWith(`${p}/`);
  if (under("/settings/catalogue") || under("/products")) return "catalogue";
  if (under("/settings")) return "settings";
  if (under("/dashboard") || under("/home") || pathname === "/") return "home";
  if (under("/follow-ups") || under("/actions")) return "actions";
  if (under("/customers")) return "customers";
  if (under("/quotes")) return "quotes";
  if (under("/work")) return "work";
  if (under("/invoices")) return "invoices";
  if (under("/payments")) return "payments";
  if (under("/delivery-notes")) return "deliveryNotes";
  return null;
}

/** Title when a page declares none (list and module roots). */
const FALLBACK_TITLES: Record<NavKey, string> = {
  home: N.home,
  actions: N.actions,
  customers: N.customers,
  quotes: N.quotes,
  work: N.work,
  invoices: N.invoices,
  payments: N.payments,
  deliveryNotes: N.deliveryNotes,
  catalogue: N.catalogue,
  settings: N.settings,
};

const TND = new Intl.NumberFormat("fr-TN", { minimumFractionDigits: 3, maximumFractionDigits: 3 });

function AppLayout() {
  const { profile, user, loading, refreshProfile } = useAuth();
  const nav = useNavigate();
  // beforeLoad does not run on the server render, and the session can also end later (sign-out in
  // another tab, expiry): once auth has resolved without a user, go to the login page.
  useEffect(() => {
    if (!loading && !user) nav({ to: "/login", replace: true });
  }, [loading, user, nav]);

  if (loading)
    return (
      <div className="grid min-h-screen place-items-center text-muted-foreground">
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
  const { profile, user, role, can, signOut } = useAuth();
  const { pathname } = useLocation();
  const nav = useNavigate();
  const cid = profile?.company_id;
  const [drawer, setDrawer] = useState<null | "search" | "more" | "pay">(null);
  const [payCustomer, setPayCustomer] = useState<string | undefined>(undefined);
  const [menu, setMenu] = useState<null | "bar" | "user">(null);

  const { data: company } = useQuery({
    queryKey: ["company", cid],
    enabled: !!cid,
    queryFn: () => fetchCompany(cid!),
  });
  const { data: counts } = useNavCounts(cid);
  // Same ranked list as Home and Actions: the badge counts what is urgent today.
  const { data: homeData } = useHomeData(cid);
  const actionCount = useMemo(
    () =>
      homeData ? buildActions(homeData, todayIso()).filter((a) => a.group === "urgent").length : 0,
    [homeData],
  );

  const current = navKeyFor(pathname);
  const declared = useDeclaredPageHeader(pathname);
  const title = declared?.title ?? (current ? FALLBACK_TITLES[current] : BRAND);
  const workshop = company?.name ?? "";
  const who = profile?.full_name || user?.email || "";
  const firstName = who.split(/[\s@]/)[0] ?? "";

  // Ctrl K opens the search, as in the prototype.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setDrawer("search");
      }
      if (e.key === "Escape") setMenu(null);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);
  // Menus close on any outside click (prototype data-menu behaviour).
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest(".menu")) setMenu(null);
    };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [menu]);
  useEffect(() => {
    setMenu(null);
    setDrawer(null);
  }, [pathname]);

  const logout = async () => {
    setMenu(null);
    setDrawer(null);
    await signOut();
    nav({ to: "/login" });
  };

  const countOf = (item: NavItem): number | null => {
    if (!item.count) return null;
    if (item.count === "actions") return actionCount || null;
    const v = counts?.[item.count];
    return v ? v : null;
  };

  // Bar actions: page-declared, else the prototype defaults (Paiement, Client, Nouveau devis).
  const defaults: HeaderAction[] = [
    ...(can("payment.record")
      ? [{ label: SHELL_COPY.defaults.payment, icon: Banknote, onClick: () => setDrawer("pay") }]
      : []),
    ...(can("customer.create")
      ? [{ label: SHELL_COPY.defaults.customer, icon: Users, to: "/customers", search: { new: 1 } }]
      : []),
    ...(can("quote.draft")
      ? [{ label: SHELL_COPY.defaults.newQuote, icon: Plus, to: "/quotes/new", primary: true }]
      : []),
  ];
  // `actions: []` means no buttons; no `actions` and no `action` means the prototype defaults.
  const barActions: HeaderAction[] =
    declared?.actions ?? (declared?.action ? [{ ...declared.action, primary: true }] : defaults);
  const secondary = barActions.filter((a) => !a.primary);
  const primary = barActions.filter((a) => a.primary);

  const crumbs: HeaderCrumb[] =
    declared?.crumbs ??
    (declared?.back
      ? [
          {
            label: declared.back.label,
            to: declared.back.to,
            params: declared.back.params,
            search: declared.back.search,
          },
          { label: title },
        ]
      : [{ label: title }]);

  const shellActions = useMemo(
    () => ({
      openPayAny: (customerId?: string) => {
        setPayCustomer(customerId);
        setDrawer("pay");
      },
      openSearch: () => setDrawer("search"),
    }),
    [],
  );

  return (
    <ShellActionsContext.Provider value={shellActions}>
      <a className="skip" href="#main">
        {SHELL_COPY.skip}
      </a>
      <div className="app">
        <aside className="side on-navy no-print" aria-label={SHELL_COPY.mainNav}>
          <Link className="ws" to="/dashboard">
            <span className="ws-mark">{initials(workshop || BRAND)}</span>
            <span
              style={{
                minWidth: 0,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {workshop || BRAND}
            </span>
            <ChevronDown className="i c" aria-hidden="true" />
          </Link>
          <button type="button" className="s-search" onClick={() => setDrawer("search")}>
            <Search className="i" aria-hidden="true" />
            {SHELL_COPY.search}
            <kbd>{SHELL_COPY.searchHint}</kbd>
          </button>
          <nav className="nav">
            {TOP.map((item) => (
              <SideLink
                key={item.key}
                item={item}
                current={current === item.key}
                count={countOf(item)}
              />
            ))}
          </nav>
          <div className="grp">{SHELL_COPY.groups.files}</div>
          <nav className="nav">
            {FILES.map((item) => (
              <SideLink
                key={item.key}
                item={item}
                current={current === item.key}
                count={countOf(item)}
                late={item.key === "invoices" && (counts?.lateInvoices ?? 0) > 0}
              />
            ))}
          </nav>
          <div className="grp">{SHELL_COPY.groups.workshop}</div>
          <nav className="nav">
            {WORKSHOP.map((item) => (
              <SideLink key={item.key} item={item} current={current === item.key} count={null} />
            ))}
          </nav>
          <div className="menu" style={{ marginTop: "auto" }}>
            <button
              type="button"
              className="side-foot"
              style={{
                width: "100%",
                background: "none",
                border: 0,
                borderTop: "1px solid var(--s-line)",
                color: "inherit",
                textAlign: "start",
                borderRadius: 0,
              }}
              aria-haspopup="true"
              aria-expanded={menu === "user"}
              onClick={() => setMenu(menu === "user" ? null : "user")}
            >
              <span className="av">{initials(who || "?").slice(0, 1)}</span>
              <div style={{ fontWeight: 550, fontSize: 13 }}>
                {firstName}
                <small>{role ? SHELL_COPY.roles[role] : ""}</small>
              </div>
            </button>
            <div
              className={cn("menu-list", menu === "user" && "show")}
              role="menu"
              style={{
                top: "auto",
                bottom: "calc(100% + 6px)",
                insetInlineStart: 0,
                insetInlineEnd: "auto",
                color: "var(--ink)",
              }}
            >
              <button type="button" role="menuitem" onClick={logout}>
                <LogOut className="i" aria-hidden="true" />
                {SHELL_COPY.logout}
              </button>
            </div>
          </div>
        </aside>

        <div className="main">
          <header className="bar no-print">
            <Crumb crumbs={crumbs} home={current === "home" && !declared?.crumbs} />
            <div className="bar-actions">
              <button
                type="button"
                className="btn btn-icon m-search"
                aria-label={SHELL_COPY.search}
                onClick={() => setDrawer("search")}
              >
                <Search className="i" aria-hidden="true" />
              </button>
              {secondary.length > 0 && (
                <div className="menu m-more">
                  <button
                    type="button"
                    className="btn btn-icon"
                    aria-haspopup="true"
                    aria-expanded={menu === "bar"}
                    aria-label={SHELL_COPY.moreActions}
                    onClick={() => setMenu(menu === "bar" ? null : "bar")}
                  >
                    <Ellipsis className="i" aria-hidden="true" />
                  </button>
                  <div className={cn("menu-list", menu === "bar" && "show")} role="menu">
                    {secondary.map((a) => (
                      <BarAction key={a.label} action={a} menuItem onDone={() => setMenu(null)} />
                    ))}
                  </div>
                </div>
              )}
              {[...secondary, ...primary].map((a) => (
                <BarAction key={a.label} action={a} />
              ))}
            </div>
          </header>
          <main className="content" id="main" tabIndex={-1}>
            {!declared?.ownHead && (
              <div className="head" style={{ marginBottom: 20 }}>
                <div>
                  <h1>{title}</h1>
                  {declared?.meta && <p className="sub">{declared.meta}</p>}
                </div>
              </div>
            )}
            <Outlet />
          </main>
        </div>
      </div>

      <nav className="mbar no-print" aria-label={SHELL_COPY.mobileNav}>
        {BOTTOM.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.key}
              to={item.to}
              aria-current={current === item.key ? "page" : undefined}
            >
              <Icon className="i" aria-hidden="true" />
              {item.label}
            </Link>
          );
        })}
        <a
          href="#"
          role="button"
          aria-haspopup="dialog"
          aria-expanded={drawer === "more"}
          aria-current={current && MORE_KEYS.includes(current) ? "page" : undefined}
          onClick={(e) => {
            e.preventDefault();
            setDrawer("more");
          }}
        >
          <Ellipsis className="i" aria-hidden="true" />
          {SHELL_COPY.more}
        </a>
      </nav>

      <SearchDrawer open={drawer === "search"} onClose={() => setDrawer(null)} companyId={cid} />
      <BDrawer
        open={drawer === "more"}
        onOpenChange={() => setDrawer(null)}
        title={SHELL_COPY.more}
      >
        {can("payment.record") && (
          <button
            type="button"
            className="btn btn-dark"
            style={{ width: "100%", height: 48, marginBottom: 8 }}
            onClick={() => setDrawer("pay")}
          >
            <Banknote className="i" aria-hidden="true" />
            {SHELL_COPY.recordPayment}
          </button>
        )}
        {MORE.map(({ item, hint }) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.key}
              to={item.to}
              onClick={() => setDrawer(null)}
              style={{
                display: "flex",
                gap: 12,
                alignItems: "center",
                padding: "12px 6px",
                borderBottom: "1px solid var(--line-2)",
                minHeight: 56,
              }}
            >
              <Icon className="i" aria-hidden="true" />
              <span>
                <b style={{ fontWeight: 600 }}>{item.label}</b>
                <small className="muted" style={{ display: "block" }}>
                  {hint}
                </small>
              </span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={logout}
          style={{
            display: "flex",
            gap: 12,
            alignItems: "center",
            padding: "12px 6px",
            minHeight: 56,
            width: "100%",
            background: "none",
            border: 0,
            textAlign: "start",
          }}
          className="muted"
        >
          <LogOut className="i" aria-hidden="true" />
          {SHELL_COPY.logout}
        </button>
      </BDrawer>
      <PayAnyDrawer
        open={drawer === "pay"}
        onClose={() => setDrawer(null)}
        companyId={cid}
        customerId={payCustomer}
      />
    </ShellActionsContext.Provider>
  );
}

function SideLink({
  item,
  current,
  count,
  late,
}: {
  item: NavItem;
  current: boolean;
  count: number | null;
  late?: boolean;
}) {
  const Icon = item.icon;
  return (
    <Link to={item.to} aria-current={current ? "page" : undefined}>
      {item.tile ? (
        <span className="obj" style={{ background: item.tile }}>
          <Icon className="i" aria-hidden="true" />
        </span>
      ) : (
        <Icon className="i" aria-hidden="true" />
      )}
      {item.label}
      {item.count && (
        <span className={cn("n num", late && "late")}>
          {count != null && (
            <>
              {count}
              {item.count === "actions" && <span className="sr">{SHELL_COPY.toTreat(count)}</span>}
            </>
          )}
        </span>
      )}
    </Link>
  );
}

/** Prototype `crumb()`: links to the parents, the current page last; Home shows its tile. */
function Crumb({ crumbs, home }: { crumbs: HeaderCrumb[]; home: boolean }) {
  if (home) {
    return (
      <div className="crumb">
        <span className="obj" style={{ background: "var(--black)" }}>
          <House className="i" aria-hidden="true" />
        </span>
        <span>{crumbs[crumbs.length - 1]?.label}</span>
      </div>
    );
  }
  return (
    <nav className="crumb" aria-label={SHELL_COPY.crumb}>
      {crumbs.map((c, i) =>
        i < crumbs.length - 1 && c.to ? (
          <span key={i} style={{ display: "contents" }}>
            <Link to={c.to as "/"} params={c.params as never} search={c.search as never}>
              {c.label}
            </Link>
            <span className="sep">/</span>
          </span>
        ) : (
          <span key={i} className="cur">
            {c.label}
          </span>
        ),
      )}
    </nav>
  );
}

function BarAction({
  action,
  menuItem,
  onDone,
}: {
  action: HeaderAction;
  menuItem?: boolean;
  onDone?: () => void;
}) {
  const Icon = action.icon;
  const className = menuItem ? undefined : cn("btn", action.primary && "btn-dark");
  const content = (
    <>
      <Icon className="i" aria-hidden="true" />
      {action.label}
    </>
  );
  if (action.to) {
    return (
      <Link
        to={action.to as "/"}
        params={action.params as never}
        search={action.search as never}
        className={className}
        role={menuItem ? "menuitem" : undefined}
        onClick={onDone}
      >
        {content}
      </Link>
    );
  }
  return (
    <button
      type="button"
      className={className}
      role={menuItem ? "menuitem" : undefined}
      disabled={action.disabled}
      onClick={() => {
        onDone?.();
        action.onClick?.();
      }}
    >
      {content}
    </button>
  );
}

const HIT_LINK = {
  customer: "/customers/$id",
  quote: "/quotes/$id",
  invoice: "/invoices/$id",
} as const;

function SearchDrawer({
  open,
  onClose,
  companyId,
}: {
  open: boolean;
  onClose: () => void;
  companyId: string | null | undefined;
}) {
  const [text, setText] = useState("");
  const [debounced, setDebounced] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(text.trim()), 200);
    return () => clearTimeout(t);
  }, [text]);
  useEffect(() => {
    if (!open) setText("");
  }, [open]);
  const { data: hits = [], isFetching } = useQuery({
    queryKey: ["shell-search", companyId, debounced],
    enabled: open && !!companyId && debounced.length > 0,
    queryFn: () => searchEverything(companyId!, debounced),
  });
  return (
    <BDrawer open={open} onOpenChange={onClose} title={SHELL_COPY.search}>
      <div className="search" style={{ height: 42 }}>
        <Search className="i" aria-hidden="true" />
        <input
          ref={input}
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={SHELL_COPY.searchPlaceholder}
          aria-label={SHELL_COPY.search}
        />
      </div>
      <div style={{ marginTop: 12 }} aria-live="polite">
        {!debounced ? (
          <p className="muted">{SHELL_COPY.searchIdle}</p>
        ) : hits.length ? (
          hits.map((h) => (
            <Link
              key={`${h.kind}-${h.id}-${h.label}`}
              to={HIT_LINK[h.kind]}
              params={{ id: h.id }}
              onClick={onClose}
              className="nav-hit"
              style={{
                display: "flex",
                justifyContent: "space-between",
                padding: "10px 8px",
                borderRadius: 8,
                minHeight: 44,
                alignItems: "center",
              }}
            >
              <span>{h.label}</span>
              <span className="muted">{SHELL_COPY.searchKinds[h.kind]}</span>
            </Link>
          ))
        ) : (
          !isFetching && <p className="muted">{SHELL_COPY.searchEmpty}</p>
        )}
      </div>
    </BDrawer>
  );
}

/** "Enregistrer un paiement" from anywhere: pick the invoice or accepted quote first. */
function PayAnyDrawer({
  open,
  onClose,
  companyId,
  customerId,
}: {
  open: boolean;
  onClose: () => void;
  companyId: string | null | undefined;
  /** From a customer page: only that customer's items. */
  customerId?: string;
}) {
  const nav = useNavigate();
  const { data: all = [], isLoading } = useQuery({
    queryKey: ["pay-targets", companyId],
    enabled: open && !!companyId,
    queryFn: () => fetchPayTargets(companyId!),
  });
  const targets = customerId ? all.filter((t) => t.customerId === customerId) : all;
  const P = SHELL_COPY.payAny;
  const go = (t: (typeof targets)[number]) => {
    onClose();
    if (t.kind === "invoice")
      nav({
        to: "/invoices/$id",
        params: { id: t.id },
        search: { tab: "payments", pay: 1 } as never,
      });
    else
      nav({
        to: "/quotes/$id",
        params: { id: t.id },
        search: { tab: "finance", pay: 1 } as never,
      });
  };
  // One open item for this customer: no choice to make, open its payment drawer directly.
  const single = open && !!customerId && !isLoading && targets.length === 1 ? targets[0] : null;
  useEffect(() => {
    if (single) go(single);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [single?.id]);
  return (
    <BDrawer open={open} onOpenChange={onClose} title={SHELL_COPY.recordPayment}>
      <p className="muted" style={{ margin: "0 0 12px" }}>
        {P.lead}
      </p>
      {isLoading ? (
        <p className="muted">{COMMON_COPY.loading}</p>
      ) : targets.length ? (
        targets.map((t) => (
          <button
            key={`${t.kind}-${t.id}`}
            type="button"
            className="btn"
            style={{
              width: "100%",
              justifyContent: "space-between",
              height: "auto",
              minHeight: 52,
              marginBottom: 6,
              textAlign: "start",
            }}
            onClick={() => go(t)}
          >
            <span>
              {t.customer}
              <small className="muted" style={{ display: "block" }}>
                {t.kind === "quote" ? `${t.number} \u00b7 ${P.advance}` : t.number}
              </small>
            </span>
            <span className="num">
              {P.uncovered} {TND.format(t.uncovered)}
            </span>
          </button>
        ))
      ) : (
        <>
          <p className="empty" style={{ margin: 0 }}>
            {P.empty}
          </p>
          <Link
            className="btn"
            to="/quotes"
            search={{ filter: "accepted" }}
            style={{ marginTop: 12 }}
            onClick={onClose}
          >
            {P.acceptedQuotes}
          </Link>
        </>
      )}
    </BDrawer>
  );
}

function Onboarding({ onDone }: { onDone: () => Promise<void> }) {
  const { user, signOut } = useAuth();
  const nav = useNavigate();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const O = SHELL_COPY.onboarding;

  const create = async () => {
    if (!name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const { error: rpcError } = await supabase.rpc("create_company_with_owner", {
        p_address: address.trim() || undefined,
        p_email: user?.email ?? undefined,
        p_name: name.trim(),
        p_phone: phone.trim() || undefined,
      });
      if (rpcError) {
        console.error("[onboarding] create_company_with_owner failed", rpcError);
        if (rpcError.details === "admission_required") throw new Error(O.admission);
        throw new Error(`${O.failed} ${rpcError.message}`);
      }
      toast(O.created);
      await onDone();
    } catch (e) {
      console.error("[onboarding] error", e);
      setError((e as Error)?.message ?? O.unexpected);
    } finally {
      setBusy(false);
    }
  };

  const logout = async () => {
    await signOut();
    nav({ to: "/login" });
  };

  return (
    <AuthFrame>
      <h1>{O.title}</h1>
      <p className="sub">{O.lead}</p>
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault();
          void create();
        }}
      >
        {error && (
          <div className="banner fault" role="alert" style={{ marginTop: 0 }}>
            <AlertCircle className="i" aria-hidden="true" />
            <div className="grow">{error}</div>
          </div>
        )}
        <div className="field">
          <label htmlFor="onboarding-name">{O.name}</label>
          <input
            id="onboarding-name"
            className="inp"
            required
            autoComplete="organization"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={O.namePlaceholder}
          />
        </div>
        <div className="field">
          <label htmlFor="onboarding-phone">{O.phone}</label>
          <input
            id="onboarding-phone"
            className="inp"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+216 …"
          />
        </div>
        <div className="field">
          <label htmlFor="onboarding-address">{O.address}</label>
          <input
            id="onboarding-address"
            className="inp"
            autoComplete="street-address"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
          />
        </div>

        <button type="submit" className="btn btn-dark" disabled={busy || !name.trim()}>
          {busy ? O.busy : O.submit}
        </button>
      </form>
      <p className="auth-foot">
        {user?.email ? `${O.account(user.email)} ` : ""}
        <button
          type="button"
          className="link"
          onClick={logout}
          style={{ background: "none", borderTop: 0, borderInline: 0, padding: 0 }}
        >
          {SHELL_COPY.logout}
        </button>
      </p>
    </AuthFrame>
  );
}
