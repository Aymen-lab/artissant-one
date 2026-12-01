import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

// Prototype `.banner`: tinted notice with a matching 1 px border, 10 px radius.
const alertVariants = cva(
  "relative flex w-full gap-3 rounded-lg border px-3.5 py-3 text-sm leading-5 [&>svg]:mt-0.5 [&>svg]:size-4 [&>svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "border-line bg-paper text-ink",
        info: "border-[#D3DEF7] bg-info-soft text-ink [&>svg]:text-info",
        destructive: "border-[#F5C9C9] bg-red-soft text-ink [&>svg]:text-red",
        pending: "border-[#F6DDAE] bg-amber-soft text-ink [&>svg]:text-amber-ink",
        success: "border-[#C6E8D5] bg-teal-soft text-ink [&>svg]:text-teal",
        blocked: "border-dashed border-[#D4D4D4] bg-paper text-ink",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

const Alert = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & VariantProps<typeof alertVariants>
>(({ className, variant, ...props }, ref) => (
  <div ref={ref} role="alert" className={cn(alertVariants({ variant }), className)} {...props} />
));
Alert.displayName = "Alert";

const AlertTitle = React.forwardRef<HTMLParagraphElement, React.HTMLAttributes<HTMLHeadingElement>>(
  ({ className, ...props }, ref) => (
    <h5 ref={ref} className={cn("mb-1 font-sans font-semibold", className)} {...props} />
  ),
);
AlertTitle.displayName = "AlertTitle";

const AlertDescription = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(({ className, ...props }, ref) => (
  <div ref={ref} className={cn("text-sm [&_p]:leading-relaxed", className)} {...props} />
));
AlertDescription.displayName = "AlertDescription";

export { Alert, AlertTitle, AlertDescription };
