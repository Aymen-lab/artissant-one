import * as React from "react";

import { BDrawer } from "@/shared/components/BDrawer";

export type SheetFormProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  /** Actions row: Annuler, then one primary that names the action. */
  footer?: React.ReactNode;
  /** 560 px on desktop for multi-column tasks (amendment diff, invoice issue). */
  wide?: boolean;
  className?: string;
};

/**
 * The default container for create, record and confirm tasks (UXR-003): the prototype drawer,
 * a side panel on desktop and a bottom sheet up to 860 px. The body is a `.form` grid.
 */
export function SheetForm({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  wide,
  className,
}: SheetFormProps) {
  return (
    <BDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      footer={footer}
      wide={wide}
      className={className}
    >
      <div className="form">{children}</div>
    </BDrawer>
  );
}
