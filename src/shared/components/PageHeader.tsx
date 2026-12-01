import {
  createContext,
  useContext,
  useLayoutEffect,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useLocation } from "@tanstack/react-router";
import type { LucideIcon } from "lucide-react";

// T134 (UXR-001), D13: the shell owns the prototype top bar (`.bar`: breadcrumb + actions).
// Pages declare their title, breadcrumb and bar actions here. Pages ported 1:1 from the prototype
// render their own `.head` (h1) and set `ownHead`; for the others the shell renders the h1.

export type HeaderBack = {
  to: string;
  label: string;
  params?: Record<string, string>;
  search?: Record<string, unknown>;
};

export type HeaderAction = {
  label: string;
  icon: LucideIcon;
  to?: string;
  params?: Record<string, string>;
  search?: Record<string, unknown>;
  onClick?: () => void;
  disabled?: boolean;
  /** The one black button of the bar (`.btn-dark`). Secondary buttons move into the mobile kebab. */
  primary?: boolean;
};

/** One breadcrumb step; the last one is the current page and has no link. */
export type HeaderCrumb = {
  label: string;
  to?: string;
  params?: Record<string, string>;
  search?: Record<string, unknown>;
};

export type PageHeaderConfig = {
  title: string;
  /** Shorter title for the 48 px mobile top bar (e.g. "Accueil"). */
  shortTitle?: string;
  /** One short line above the title on desktop (date, workshop, document number). */
  meta?: string;
  back?: HeaderBack;
  /** Single primary action (older pages). Prefer `actions`. */
  action?: HeaderAction;
  /** Bar actions in prototype order; `undefined` shows the default Paiement / Client / Nouveau devis. */
  actions?: HeaderAction[];
  /** Breadcrumb; defaults to `back` then `title`. */
  crumbs?: HeaderCrumb[];
  /** The page renders its own `.head` with the h1 (ported screens). */
  ownHead?: boolean;
};

type Stored = PageHeaderConfig & { path: string };

const Ctx = createContext<{
  header: Stored | null;
  setHeader: (header: Stored | null) => void;
} | null>(null);

export function PageHeaderProvider({ children }: { children: ReactNode }) {
  const [header, setHeader] = useState<Stored | null>(null);
  return <Ctx.Provider value={{ header, setHeader }}>{children}</Ctx.Provider>;
}

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Declare the current page's header. Values are compared by content, so inline objects are fine. */
export function usePageHeader(config: PageHeaderConfig | null) {
  const ctx = useContext(Ctx);
  const { pathname } = useLocation();
  const plain = (a: HeaderAction) => ({
    ...a,
    icon: a.icon.displayName,
    onClick: !!a.onClick,
  });
  const key = config
    ? JSON.stringify({
        ...config,
        action: config.action && plain(config.action),
        actions: config.actions?.map(plain),
      })
    : "";
  // Click handlers change identity every render; the shell calls them through refs.
  const onClickRef = useRef(config?.action?.onClick);
  onClickRef.current = config?.action?.onClick;
  const actionsRef = useRef(config?.actions);
  actionsRef.current = config?.actions;
  useIsoLayoutEffect(() => {
    if (!ctx) return;
    if (!config) return ctx.setHeader(null);
    const action = config.action && {
      ...config.action,
      onClick: config.action.onClick ? () => onClickRef.current?.() : undefined,
    };
    const actions = config.actions?.map((a, i) => ({
      ...a,
      onClick: a.onClick ? () => actionsRef.current?.[i]?.onClick?.() : undefined,
    }));
    ctx.setHeader({ ...config, action, actions, path: pathname });
    // `key` captures the serialisable config.
  }, [key, pathname]);
  useIsoLayoutEffect(
    () => () => {
      ctx?.setHeader(null);
    },
    [],
  );
}

/** Component form of `usePageHeader`; renders nothing in place. */
export function PageHeader(props: PageHeaderConfig) {
  usePageHeader(props);
  return null;
}

/** Shell side: the header declared for the current path, if any. */
export function useDeclaredPageHeader(pathname: string): PageHeaderConfig | null {
  const ctx = useContext(Ctx);
  const header = ctx?.header;
  return header && header.path === pathname ? header : null;
}
