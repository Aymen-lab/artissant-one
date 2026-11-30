import {
  createContext,
  useContext,
  useLayoutEffect,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { useLocation } from "@tanstack/react-router";
import type { LucideIcon } from "lucide-react";

// T134 (UXR-001): one page header, owned by the shell. Pages declare their title, an optional
// back target and at most one header action; the shell renders them once (desktop page header,
// mobile top bar). Pages never render their own h1 or breadcrumb.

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
};

export type PageHeaderConfig = {
  title: string;
  /** One short line above the title on desktop (date, workshop, document number). */
  meta?: string;
  back?: HeaderBack;
  action?: HeaderAction;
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
  const key = config
    ? JSON.stringify({
        ...config,
        action: config.action && { ...config.action, icon: config.action.icon.displayName },
      })
    : "";
  const onClick = config?.action?.onClick;
  useIsoLayoutEffect(() => {
    if (!ctx) return;
    ctx.setHeader(config ? { ...config, path: pathname } : null);
    // `key` captures the serialisable config; the click handler is refreshed with it.
  }, [key, pathname, onClick]);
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
