import { useEffect, useRef } from "react";
import { Toaster as Sonner } from "sonner";

type ToasterProps = React.ComponentProps<typeof Sonner>;

// Toasts confirm completed actions only; errors belong inline (design-system §8).
// Sonner's region is aria-live="polite"; it also gets role="status" so it is announced as one (T138).
const Toaster = ({ ...props }: ToasterProps) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = ref.current;
    if (!host) return;
    const tag = () =>
      host
        .querySelectorAll("section[aria-live]")
        .forEach((el) => el.setAttribute("role", "status"));
    tag();
    const observer = new MutationObserver(tag);
    observer.observe(host, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} className="contents">
      <Sonner
        className="toaster group"
        containerAriaLabel="Notifications"
        toastOptions={{
          classNames: {
            toast:
              "group toast group-[.toaster]:rounded-sm group-[.toaster]:border-[1.5px] group-[.toaster]:border-ink group-[.toaster]:bg-paper group-[.toaster]:text-ink group-[.toaster]:font-sans group-[.toaster]:shadow-overlay",
            description: "group-[.toast]:text-muted-foreground",
            actionButton: "group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
            cancelButton: "group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
            error: "group-[.toaster]:border-red",
            success: "group-[.toaster]:border-teal",
          },
        }}
        {...props}
      />
    </div>
  );
};

export { Toaster };
