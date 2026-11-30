import { cn } from "@/lib/utils";

// Loading placeholder in the ground tone; screen readers get the label from the surrounding
// region (aria-busy) rather than from each block.
function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden="true"
      className={cn("animate-pulse rounded-sm bg-hover motion-reduce:animate-none", className)}
      {...props}
    />
  );
}

export { Skeleton };
