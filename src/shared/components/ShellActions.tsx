import { createContext, useContext } from "react";

/** Shell drawers that pages may open (prototype ACT["pay-any"], ACT.search). */
export type ShellActions = {
  /** With a customer id, only that customer's invoices and accepted quotes are offered. */
  openPayAny: (customerId?: string) => void;
  openSearch: () => void;
};

const noop = () => {};

export const ShellActionsContext = createContext<ShellActions>({
  openPayAny: noop,
  openSearch: noop,
});

export function useShellActions() {
  return useContext(ShellActionsContext);
}
