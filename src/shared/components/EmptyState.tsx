import type { ReactNode } from "react";

type EmptyStateProps = {
  title?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
};

export function EmptyState({ title, description, action, className }: EmptyStateProps) {
  return (
    <div className={className ?? "p-10 text-center text-sm text-muted-foreground"}>
      {title && <div className="font-medium text-foreground">{title}</div>}
      {description && <div className={title ? "mt-1" : undefined}>{description}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
