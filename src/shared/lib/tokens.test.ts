import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// T125 (UXR-013): parse the colour tokens from src/styles.css and assert the WCAG 2.x pairs of
// design-system.md §3. Text ≥ 4.5:1; large text and UI components ≥ 3:1.
const SRC = resolve(__dirname, "../..");
const css = readFileSync(join(SRC, "styles.css"), "utf8");
const root = css.slice(css.indexOf(":root {"), css.indexOf("}", css.indexOf(":root {")));

function readTokens(block: string) {
  const tokens = new Map<string, string>();
  for (const match of block.matchAll(/--([\w-]+):\s*([^;]+);/g))
    tokens.set(match[1], match[2].trim());
  return tokens;
}
const tokens = readTokens(root);

type Rgb = [number, number, number];

function oklchToRgb(l: number, c: number, h: number): Rgb {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const linear = [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ];
  const encode = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
  return linear.map((v) => Math.round(Math.min(1, Math.max(0, encode(v))) * 255)) as Rgb;
}

function resolveColor(name: string, depth = 0): Rgb {
  const value = tokens.get(name);
  if (!value) throw new Error(`token --${name} missing from :root`);
  const ref = value.match(/^var\(--([\w-]+)\)$/);
  if (ref) {
    if (depth > 5) throw new Error(`token --${name} is circular`);
    return resolveColor(ref[1], depth + 1);
  }
  const ok = value.match(/^oklch\(([\d.]+)\s+([\d.]+)\s+([\d.]+)\)$/);
  if (!ok) throw new Error(`token --${name} is not oklch(): ${value}`);
  return oklchToRgb(Number(ok[1]), Number(ok[2]), Number(ok[3]));
}

function hex(rgb: Rgb) {
  return (
    "#" +
    rgb
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase()
  );
}

function luminance([r, g, b]: Rgb) {
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrast(fg: string, bg: string) {
  const [a, b] = [luminance(resolveColor(fg)), luminance(resolveColor(bg))].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
}

describe("design tokens (B+, D13: design/full-ui/app.css)", () => {
  // The prototype hex values; OKLCH in styles.css must round-trip to them exactly.
  const SPEC: Record<string, string> = {
    paper: "#FFFFFF",
    panel: "#FAFAFA",
    ink: "#0D0D0D",
    "ink-2": "#3D3D3D",
    black: "#111111",
    graphite: "#0F1F3D",
    "graphite-2": "#22386A",
    "rail-text": "#C7D1E3",
    "rail-muted": "#8D9BB8",
    "muted-foreground": "#737373",
    line: "#EBEBEB",
    "line-strong": "#DEDEDE",
    teal: "#0A7D4F",
    "teal-soft": "#E7F6EE",
    amber: "#F2A93B",
    "amber-ink": "#9A5B00",
    "amber-soft": "#FFF4DE",
    red: "#C22E2E",
    "red-soft": "#FDECEC",
    info: "#2F5FD0",
    "info-soft": "#EAF0FC",
  };
  for (const [name, value] of Object.entries(SPEC)) {
    it(`--${name} is ${value}`, () => expect(hex(resolveColor(name))).toBe(value));
  }

  const TEXT: [string, string][] = [
    ["ink", "paper"],
    ["ink", "panel"],
    ["ink-2", "neutral-soft"],
    ["muted-foreground", "paper"],
    ["muted-foreground", "panel"],
    ["rail-text", "graphite"],
    ["rail-text", "graphite-2"],
    ["rail-muted", "graphite"],
    ["rail-ink", "rail-hover"],
    ["paper", "black"],
    ["teal", "paper"],
    ["teal", "teal-soft"],
    ["amber-ink", "paper"],
    ["amber-ink", "amber-soft"],
    ["red", "paper"],
    ["red", "red-soft"],
    ["info", "info-soft"],
    ["paper", "red"],
    // shadcn mappings used by the primitives
    ["primary-foreground", "primary"],
    ["foreground", "background"],
    ["card-foreground", "card"],
    ["muted-foreground", "muted"],
    ["accent-foreground", "accent"],
    ["warning", "paper"],
    ["destructive", "paper"],
    ["sidebar-foreground", "sidebar"],
  ];
  for (const [fg, bg] of TEXT) {
    it(`text --${fg} on --${bg} ≥ 4.5:1`, () =>
      expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5));
  }

  // Input borders (#DEDEDE) and the amber pending mark follow the approved prototype and stay
  // below 3:1; fields are identified by their visible label, pending bars by their legend text.
  const UI: [string, string][] = [
    ["teal", "paper"],
    ["teal", "panel"],
    ["ring", "background"],
    ["red", "paper"],
    ["info", "paper"],
    ["ink", "paper"],
    ["rail-ink", "graphite"],
  ];
  for (const [fg, bg] of UI) {
    it(`UI --${fg} on --${bg} ≥ 3:1`, () => expect(contrast(fg, bg)).toBeGreaterThanOrEqual(3));
  }

  it("--amber alone fails text contrast, so it stays fill-only", () => {
    expect(contrast("amber", "paper")).toBeLessThan(4.5);
  });
});

describe("token usage rules", () => {
  function sourceFiles(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) return sourceFiles(path);
      return /\.(tsx?|css)$/.test(name) && !name.endsWith(".test.ts") ? [path] : [];
    });
  }
  const files = sourceFiles(SRC).map((path) => ({ path, text: readFileSync(path, "utf8") }));

  it("never uses --amber as a text colour", () => {
    const offenders = files.filter(
      ({ text }) =>
        /(?<![\w-])(?:[\w-]+:)*text-amber(?![\w-])/.test(text) ||
        /(?<![\w-])color:\s*var\(--amber\)/.test(text),
    );
    expect(offenders.map((f) => f.path)).toEqual([]);
  });

  it("has no dark-mode leftovers", () => {
    expect(files.filter(({ text }) => /(?<![\w-])dark:/.test(text)).map((f) => f.path)).toEqual([]);
  });

  it("has no font-black (R-15)", () => {
    expect(files.filter(({ text }) => /\bfont-black\b/.test(text)).map((f) => f.path)).toEqual([]);
  });
});
