import * as React from "react";
import { MoreHorizontal, type LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "./button";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from "./drawer";
import { COMMON_COPY } from "@/shared/lib/copy";

export type ActionBarAction = {
  id: string;
  label: string;
  icon?: LucideIcon;
  onSelect: () => void;
  disabled?: boolean;
  destructive?: boolean;
};

export type ActionBarProps = {
  /** The one primary action of the view, or none (PRODUCT principle 4). */
  primary?: ActionBarAction | null;
  secondary?: ActionBarAction | null;
  /** Other valid actions, listed in the "Autres actions" sheet. Pass only actions that apply. */
  more?: ActionBarAction[];
  /** Optional leading summary (e.g. the amount the primary action concerns). */
  summary?: React.ReactNode;
  /** Full-screen task (editor): no bottom navigation under the bar. */
  task?: boolean;
  className?: string;
};

/**
 * Sticky action bar for mobile workspaces and editors (design-system §8, UXR-002):
 * one primary, an optional secondary and an "Autres actions" sheet. From 768 px it renders
 * inline at the end of the content.
 */
export function ActionBar({
  primary,
  secondary,
  more = [],
  summary,
  task,
  className,
}: ActionBarProps) {
  const [open, setOpen] = React.useState(false);
  const extra = more.filter((action) => !action.disabled);
  const PrimaryIcon = primary?.icon;

  return (
    <>
      <div
        role="toolbar"
        aria-label="Actions"
        className={cn(
          "fixed inset-x-0 z-30 flex items-center gap-2 border-t border-line bg-paper px-4 py-2.5 md:static md:z-auto md:justify-end md:border-0 md:bg-transparent md:p-0",
          task
            ? "bottom-0 pb-[calc(10px+env(safe-area-inset-bottom))]"
            : "bottom-[calc(56px+env(safe-area-inset-bottom))]",
          className,
        )}
      >
        {summary && <div className="me-auto grid leading-tight md:hidden">{summary}</div>}
        {extra.length > 0 && (
          <Button
            type="button"
            variant="outline"
            className="h-12 shrink-0 px-3.5 md:h-10"
            onClick={() => setOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={open}
          >
            <MoreHorizontal aria-hidden="true" />
            <span className={cn(primary && "sr-only md:not-sr-only")}>
              {COMMON_COPY.moreActions}
            </span>
          </Button>
        )}
        {secondary && (
          <Button
            type="button"
            variant={secondary.destructive ? "destructive" : "outline"}
            className="h-12 md:h-10"
            disabled={secondary.disabled}
            onClick={secondary.onSelect}
          >
            {secondary.label}
          </Button>
        )}
        {primary && (
          <Button
            type="button"
            className="h-12 flex-1 text-base md:h-10 md:flex-none md:text-[15px]"
            disabled={primary.disabled}
            onClick={primary.onSelect}
          >
            {PrimaryIcon && <PrimaryIcon aria-hidden="true" />}
            {primary.label}
          </Button>
        )}
      </div>

      <Drawer open={open} onOpenChange={setOpen} shouldScaleBackground={false}>
        <DrawerContent>
          <DrawerHeader>
            <DrawerTitle>{COMMON_COPY.moreActions}</DrawerTitle>
          </DrawerHeader>
          <ul className="px-4 pb-4">
            {extra.map((action) => {
              const Icon = action.icon;
              return (
                <li key={action.id} className="[&+&]:border-t [&+&]:border-line">
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      action.onSelect();
                    }}
                    className={cn(
                      "flex min-h-[52px] w-full items-center gap-3.5 px-1 text-start text-base font-medium",
                      action.destructive ? "text-red" : "text-ink",
                    )}
                  >
                    {Icon && <Icon className="size-5" aria-hidden="true" />}
                    {action.label}
                  </button>
                </li>
              );
            })}
          </ul>
        </DrawerContent>
      </Drawer>
    </>
  );
}
