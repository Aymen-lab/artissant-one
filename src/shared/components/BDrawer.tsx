import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";

import { cn } from "@/lib/utils";
import { COMMON_COPY } from "@/shared/lib/copy";

export type BDrawerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** Optional lead line, rendered muted at the top of the body. */
  description?: string;
  children: React.ReactNode;
  /** Footer row (`.d-foot`): secondary actions first, the primary last. */
  footer?: React.ReactNode;
  /** 560 px on desktop (amendment diff, invoice issue). */
  wide?: boolean;
  className?: string;
};

/** Slide duration of `.drawer` in bplus.css. */
const SLIDE_MS = 250;

/**
 * The prototype drawer (design/full-ui/index.html `#drawer`): a 440 px side panel on desktop and
 * a bottom sheet up to 860 px, both from the same markup and CSS. Radix provides the modal
 * semantics (focus trap, Escape, aria); the element stays mounted for the slide-out.
 */
export function BDrawer({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  wide,
  className,
}: BDrawerProps) {
  const [mounted, setMounted] = React.useState(open);
  const [shown, setShown] = React.useState(false);
  const content = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (open) {
      setMounted(true);
      // One tick after mount so the slide-in transition runs (rAF is paused in hidden tabs).
      const timer = setTimeout(() => setShown(true), 20);
      return () => clearTimeout(timer);
    }
    setShown(false);
    const timer = setTimeout(() => setMounted(false), SLIDE_MS);
    return () => clearTimeout(timer);
  }, [open]);

  // Prototype drawer(): once visible, focus [autofocus], else the first field, else the primary.
  React.useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(() => {
      const d = content.current;
      const target =
        d?.querySelector<HTMLElement>("[autofocus], [data-autofocus]") ??
        d?.querySelector<HTMLElement>(
          ".d-body input, .d-body select, .d-body textarea, .d-foot .btn-dark, .d-body button, .d-body a",
        ) ??
        d?.querySelector<HTMLElement>(".d-head button");
      target?.focus();
    }, 60);
    return () => clearTimeout(timer);
  }, [shown]);

  if (!mounted) return null;
  return (
    <Dialog.Root open onOpenChange={(next) => !next && onOpenChange(false)}>
      <Dialog.Portal>
        <Dialog.Overlay className={cn("scrim", shown && "show")} />
        <Dialog.Content
          ref={content}
          className={cn("drawer", shown && "show", className)}
          style={wide ? { width: 560 } : undefined}
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => e.preventDefault()}
        >
          <div className="d-head">
            <Dialog.Title asChild>
              <h2>{title}</h2>
            </Dialog.Title>
            <Dialog.Close className="btn btn-icon" aria-label={COMMON_COPY.close}>
              <X className="i" aria-hidden="true" />
            </Dialog.Close>
          </div>
          <div className="d-body">
            {description && (
              <p className="muted" style={{ margin: "0 0 14px" }}>
                {description}
              </p>
            )}
            {children}
          </div>
          {footer && <div className="d-foot">{footer}</div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
