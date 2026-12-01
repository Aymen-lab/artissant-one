import { createContext, useContext } from "react";

/** Shell drawers that pages may open (prototype ACT["pay-any"], ACT.search). */
export type ShellActions = {
  openPayAny: () => void;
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
