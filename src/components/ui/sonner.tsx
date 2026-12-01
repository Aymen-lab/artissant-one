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
            // Prototype `.toast`: black at the bottom; "Annuler" in light blue (see toastUndo).
            toast:
              "group toast group-[.toaster]:gap-2 group-[.toaster]:rounded-[9px] group-[.toaster]:border-0 group-[.toaster]:bg-black group-[.toaster]:px-3.5 group-[.toaster]:py-2.5 group-[.toaster]:font-sans group-[.toaster]:text-sm group-[.toaster]:font-medium group-[.toaster]:text-paper group-[.toaster]:shadow-overlay",
            description: "group-[.toast]:text-rail-text",
            actionButton:
              "group-[.toast]:!h-8 group-[.toast]:!bg-transparent group-[.toast]:!px-2 group-[.toast]:!text-sm group-[.toast]:!font-semibold group-[.toast]:!text-[#9DB8FF]",
            cancelButton: "group-[.toast]:bg-transparent group-[.toast]:text-rail-text",
            icon: "group-[.toast]:hidden",
          },
        }}
        {...props}
      />
    </div>
  );
};

export { Toaster };
