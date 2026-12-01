import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

// Prototype `.btn` classes from bplus.css (D13), so buttons match the prototype 1:1, including
// the 44 px touch rules up to 860 px and the drawer footer sizes. One `default` (black) per view.
const buttonVariants = cva("btn [&_svg]:pointer-events-none [&_svg]:shrink-0", {
  variants: {
    variant: {
      default: "btn-dark",
      // Destructive outside a confirmation: red text. `danger` is the filled confirmation step.
      destructive: "btn-danger",
      danger: "border-red bg-red text-paper hover:bg-red/90",
      outline: "",
      secondary: "",
      ghost: "btn-ghost",
      link: "link h-auto rounded-none border-x-0 border-t-0 bg-transparent px-0 hover:bg-transparent",
    },
    size: {
      default: "",
      sm: "",
      lg: "min-[861px]:h-10",
      icon: "btn-icon",
    },
  },
  defaultVariants: {
    variant: "default",
    size: "default",
  },
});

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp className={cn(buttonVariants({ variant, size }), className)} ref={ref} {...props} />
    );
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
