// Renders every preview with Playwright (repo dev dependency): first screen plus full page,
// fixed bars kept in place. Usage from the repository root: node <this file> <round>
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const round = process.argv[2] ?? "r2";
const out = join(here, "shots", round);
mkdirSync(out, { recursive: true });

const types = {
  ".html": "text/html",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};
const server = createServer(async (req, res) => {
  try {
    const path = join(here, decodeURIComponent(new URL(req.url, "http://x").pathname));
    if (!path.startsWith(here)) throw new Error("outside");
    res.writeHead(200, { "content-type": types[extname(path)] ?? "application/octet-stream" });
    res.end(await readFile(path));
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;

const pages = ["home", "customer", "quote-editor", "accepted", "invoice"];
const jobs = [
  ...pages.flatMap((n) => [
    [n, 1440, 900],
    [n, 390, 844],
  ]),
  ["mobile-nav", 390, 844],
  ["mobile-nav", 360, 780],
  ["home", 360, 780],
];
const browser = await chromium.launch();
for (const [name, width, height] of jobs) {
  const mobile = width < 768;
  const ctx = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: mobile ? 2 : 1,
    isMobile: mobile,
    hasTouch: mobile,
    locale: "fr-FR",
  });
  const page = await ctx.newPage();
  await page.goto(`${base}/${name}.html`, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  const small = await page.evaluate(
    () =>
      [...document.querySelectorAll("a, button, .btn, .seg span")].filter((el) => {
        const r = el.getBoundingClientRect();
        return (
          r.width > 0 &&
          r.height > 0 &&
          (r.height < 44 || r.width < 44) &&
          getComputedStyle(el).visibility !== "hidden"
        );
      }).length,
  );
  await page.screenshot({ path: join(out, `${name}-${width}.png`) });
  await page.screenshot({ path: join(out, `${name}-${width}-full.png`), fullPage: true });
  console.log(`${name} ${width}: overflow ${overflow}px · targets under 44px: ${small}`);
  await ctx.close();
}
await browser.close();
server.close();
