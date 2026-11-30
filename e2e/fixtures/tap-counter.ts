import { test as base, type Page } from "@playwright/test";

// UXR-017: counts completed taps (trusted clicks) and route changes during a journey.
// Taps survive full reloads through sessionStorage; route changes include client-side navigation.
export type Budget = {
  taps(): Promise<number>;
  routes(): number;
  reset(): Promise<void>;
};

export const test = base.extend<{ budget: Budget }>({
  budget: async ({ page }, provide) => {
    await page.addInitScript(() => {
      document.addEventListener(
        "click",
        (event) => {
          if (!event.isTrusted) return;
          sessionStorage.setItem(
            "__taps",
            String(Number(sessionStorage.getItem("__taps") ?? 0) + 1),
          );
        },
        true,
      );
    });

    let routes = 0;
    let lastPath: string | null = null;
    page.on("framenavigated", (frame) => {
      if (frame !== page.mainFrame()) return;
      const path = new URL(frame.url()).pathname;
      if (lastPath !== null && path !== lastPath) routes += 1;
      lastPath = path;
    });

    await provide({
      taps: () => readTaps(page),
      routes: () => routes,
      reset: async () => {
        routes = 0;
        await page.evaluate(() => sessionStorage.setItem("__taps", "0"));
      },
    });
  },
});

async function readTaps(page: Page) {
  return page.evaluate(() => Number(sessionStorage.getItem("__taps") ?? 0));
}

export { expect } from "@playwright/test";
