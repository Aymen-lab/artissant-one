// Renders every preview at its shipping widths with the Taste skill's headless shooter.
// Usage: node shoot-all.mjs <round>   (run from the repository root)
import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";

const round = process.argv[2] ?? "r1";
const shoot = "C:/Users/z004brnc/.agents/skills/design-taste-frontend/scripts/shoot.mjs";
const rel = "Artissant-One-Specification/docs/design/previews";
const pages = ["home", "customer", "quote-editor", "accepted", "invoice"];
const jobs = [
  ...pages.flatMap((n) => [
    [n, 1440, 900],
    [n, 390, 844],
  ]),
  ["mobile-nav", 390, 844],
  ["mobile-nav", 360, 780],
];
mkdirSync(`${rel}/shots/${round}`, { recursive: true });
for (const [n, w, h] of jobs) {
  const r = spawnSync(
    "node",
    [
      shoot,
      "--url",
      `${rel}/${n}.html`,
      "--w",
      String(w),
      "--h",
      String(h),
      "--out",
      `${rel}/shots/${round}/${n}-${w}.png`,
      "--profile",
      ".taste-skill/chrome-shoot",
    ],
    { encoding: "utf8" },
  );
  console.log(n, w, r.status, (r.stdout || r.stderr).split("\n")[0]);
}
