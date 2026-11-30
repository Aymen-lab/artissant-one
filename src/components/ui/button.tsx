import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

// design-system §8 Buttons: one primary per view. 44 px on touch widths, 40 px from md.
const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-sm text-[15px] font-semibold leading-none cursor-pointer transition-[background-color,color,border-color,translate] duration-150 ease-out active:translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 disabled:cursor-not-allowed [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "border-[1.5px] border-ink bg-ink text-paper hover:border-ink-hover hover:bg-ink-hover",
        // Destructive outside a confirmation: red outline. `danger` is the filled confirmation step.
        destructive:
          "border-[1.5px] border-red bg-paper text-red hover:bg-red-soft focus-visible:outline-red",
        danger:
          "border-[1.5px] border-red bg-red text-paper hover:bg-red/90 focus-visible:outline-red",
        outline: "border-[1.5px] border-ink bg-paper text-ink hover:bg-hover",
        secondary: "border-[1.5px] border-ink bg-paper text-ink hover:bg-hover",
        ghost: "text-teal hover:bg-teal-soft hover:text-teal-ink",
        link: "h-auto px-0 text-teal underline-offset-[3px] hover:underline",
      },
      size: {
        default: "h-11 px-4 md:h-10",
        // Dense desktop tables only; still 44 px on touch widths (UXR-013).
        sm: "h-11 px-3 text-sm md:h-8",
        lg: "h-12 px-6 text-base",
        icon: "size-11 md:size-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />
    );
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
