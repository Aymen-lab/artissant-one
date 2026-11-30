import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

// Badges carry text (and an icon where it is a state); full border plus tint, never a side bar.
// State badges should use <StateChip> (state-tokens.ts) so labels and tones stay consistent.
const badgeVariants = cva(
  "inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-sm border px-2 text-xs font-medium leading-none [&_svg]:size-3.5 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "border-ink bg-ink text-paper",
        secondary: "border-line-strong bg-paper text-ink",
        destructive: "border-red bg-red-soft text-red",
        outline: "border-line-strong bg-paper text-ink",
        count:
          "h-5 rounded-full border-transparent bg-ink px-2 font-display text-xs font-semibold tabular-nums text-paper",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
