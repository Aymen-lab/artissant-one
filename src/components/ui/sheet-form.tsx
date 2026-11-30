import * as React from "react";

import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "./drawer";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "./sheet";

export type SheetFormProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  /** Actions row: one primary that names the action, plus Annuler. */
  footer?: React.ReactNode;
  className?: string;
};

/**
 * The default container for create, record and confirm tasks (design-system §8, UXR-003):
 * a vaul bottom sheet below 768 px, a radix side sheet at the logical end from 768 px.
 * Dialogs stay reserved for irreversible confirmations.
 */
export function SheetForm({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  className,
}: SheetFormProps) {
  const isMobile = useIsMobile();
  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={onOpenChange} shouldScaleBackground={false}>
        <DrawerContent className={className}>
          <DrawerHeader>
            <DrawerTitle>{title}</DrawerTitle>
            {description && <DrawerDescription>{description}</DrawerDescription>}
          </DrawerHeader>
          <div className="grid gap-4 overflow-y-auto px-4 pb-4">{children}</div>
          {footer && <DrawerFooter className="[&_button]:h-12">{footer}</DrawerFooter>}
        </DrawerContent>
      </Drawer>
    );
  }
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className={cn("w-full gap-0 p-0 sm:max-w-[440px]", className)}>
        <SheetHeader className="border-b border-line px-5 py-4">
          <SheetTitle>{title}</SheetTitle>
          {description && <SheetDescription>{description}</SheetDescription>}
        </SheetHeader>
        <div className="grid flex-1 content-start gap-4 overflow-y-auto p-5">{children}</div>
        {footer && (
          <div className="flex gap-2 border-t border-line px-5 py-4 [&>button:last-child]:flex-1">
            {footer}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
