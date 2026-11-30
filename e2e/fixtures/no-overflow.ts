import type { Page } from "@playwright/test";

// UXR-012 / SC-010: the page must not scroll horizontally.
export async function horizontalOverflow(page: Page) {
  return page.evaluate(() => {
    const root = document.documentElement;
    return {
      scrollWidth: root.scrollWidth,
      clientWidth: root.clientWidth,
      overflows: root.scrollWidth > root.clientWidth,
    };
  });
}
