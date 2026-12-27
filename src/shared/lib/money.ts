// Calculation contract `provisional-1` (contracts/calculation-contract.md). TypeScript mirror of the
// authoritative SQL functions round_tnd / calc_line_total / calc_quote_totals. Both are checked against
// supabase/tests/fixtures/golden-calculations.json. Arithmetic is exact decimal (BigInt), never float.
export const CONTRACT_VERSION = "provisional-1";

export type BillingUnit = "m2" | "ml" | "piece" | "forfait" | string;
type Numeric = number | string | null | undefined;

/** Exact decimal: value = int / 10^scale. */
type Dec = { int: bigint; scale: number };

const TEN = BigInt(10);
const pow10 = (n: number) => TEN ** BigInt(n);

function dec(value: Numeric, fallback: string = "0"): Dec {
  const raw = value === null || value === undefined || value === "" ? fallback : value;
  if (typeof raw === "number" && !Number.isFinite(raw)) return { int: BigInt(0), scale: 0 };
  const text = String(raw).trim().replace(",", ".");
  const match = text.match(/^([+-]?)(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i);
  if (!match || (!match[2] && !match[3])) return { int: BigInt(0), scale: 0 };
  const [, sign, whole, fraction = "", exponent = "0"] = match;
  let int = BigInt(`${whole || "0"}${fraction}` || "0");
  let scale = fraction.length - Number(exponent);
  if (scale < 0) {
    int *= pow10(-scale);
    scale = 0;
  }
  return { int: sign === "-" ? -int : int, scale };
}

const align = (a: Dec, b: Dec): [bigint, bigint, number] => {
  const scale = Math.max(a.scale, b.scale);
  return [a.int * pow10(scale - a.scale), b.int * pow10(scale - b.scale), scale];
};
const add = (a: Dec, b: Dec): Dec => {
  const [x, y, scale] = align(a, b);
  return { int: x + y, scale };
};
const neg = (a: Dec): Dec => ({ int: -a.int, scale: a.scale });
const mul = (a: Dec, b: Dec): Dec => ({ int: a.int * b.int, scale: a.scale + b.scale });
const shift = (a: Dec, places: number): Dec => ({ int: a.int, scale: a.scale + places });
const isNegative = (a: Dec) => a.int < BigInt(0);

/** Round to 3 decimals, half away from zero (provisional-1). */
function round3(a: Dec): Dec {
  if (a.scale <= 3) return { int: a.int * pow10(3 - a.scale), scale: 3 };
  const divisor = pow10(a.scale - 3);
  const negative = isNegative(a);
  const magnitude = negative ? -a.int : a.int;
  let quotient = magnitude / divisor;
  if ((magnitude % divisor) * BigInt(2) >= divisor) quotient += BigInt(1);
  return { int: negative ? -quotient : quotient, scale: 3 };
}

/** a × b / c rounded to 3 decimals, half away from zero (exact rational, c ≠ 0). */
function mulDivRound3(a: Dec, b: Dec, c: Dec): Dec {
  const n = a.int * b.int * pow10(c.scale + 3);
  const d = c.int * pow10(a.scale + b.scale);
  const negative = n < BigInt(0) !== d < BigInt(0);
  const mn = n < BigInt(0) ? -n : n;
  const md = d < BigInt(0) ? -d : d;
  let q = mn / md;
  if ((mn % md) * BigInt(2) >= md) q += BigInt(1);
  return { int: negative ? -q : q, scale: 3 };
}

function toNumber(a: Dec): number {
  const negative = isNegative(a);
  const digits = (negative ? -a.int : a.int).toString().padStart(a.scale + 1, "0");
  const text = a.scale ? `${digits.slice(0, -a.scale)}.${digits.slice(-a.scale)}` : digits;
  return Number(negative ? `-${text}` : text);
}

/** Exact billable measure: m² = w·h/1e6, ml = length (legacy: width)/1000, piece/forfait = 1. */
function measureDec(
  unit: BillingUnit,
  widthMm: Numeric,
  heightMm: Numeric,
  lengthMm: Numeric,
): Dec {
  if (unit === "m2") return shift(mul(dec(widthMm), dec(heightMm)), 6);
  if (unit === "ml") {
    const length =
      lengthMm === null || lengthMm === undefined || lengthMm === "" ? widthMm : lengthMm;
    return shift(dec(length), 3);
  }
  return dec(1);
}

export type LineInput = {
  unit: BillingUnit;
  widthMm?: Numeric;
  heightMm?: Numeric;
  lengthMm?: Numeric;
  quantity?: Numeric;
  unitPrice?: Numeric;
  /** In the FODEC base (goods). Absent: true, as in SQL. */
  fodec?: boolean | null;
};

function lineTotalDec(line: LineInput): Dec {
  const measure = measureDec(line.unit, line.widthMm, line.heightMm, line.lengthMm);
  return round3(mul(mul(measure, dec(line.quantity, "1")), dec(line.unitPrice)));
}

export function roundTnd(value: Numeric): number {
  return toNumber(round3(dec(value)));
}

export function calcLineMeasure(line: Omit<LineInput, "quantity" | "unitPrice">): number {
  return toNumber(measureDec(line.unit, line.widthMm, line.heightMm, line.lengthMm));
}

export function calcLineTotal(line: LineInput): number {
  return toNumber(lineTotalDec(line));
}

/** Current quote lines store metres; the conversion to millimetres is exact (decimal shift). */
export function metresToMm(metres: Numeric): string | null {
  if (metres === null || metres === undefined || metres === "") return null;
  const value = shift(dec(metres), -3);
  return value.scale < 0 ? String(value.int * pow10(-value.scale)) : toPlain(value);
}

function toPlain(a: Dec): string {
  if (a.scale <= 0) return String(a.int * pow10(-a.scale));
  const negative = isNegative(a);
  const digits = (negative ? -a.int : a.int).toString().padStart(a.scale + 1, "0");
  const text = `${digits.slice(0, -a.scale)}.${digits.slice(-a.scale)}`.replace(/\.?0+$/, "");
  return negative ? `-${text}` : text;
}

export type QuoteTotalsInput = {
  lines: LineInput[];
  discount?: Numeric;
  transport?: Numeric;
  installation?: Numeric;
  taxRate: Numeric;
  /** FODEC rate (0 or 1 %); absent = 0, the previous results. */
  fodecRate?: Numeric;
};

export type QuoteTotalsResult = {
  lineTotals: number[];
  subtotal: number;
  base: number;
  fodecBase: number;
  fodecAmount: number;
  taxAmount: number;
  total: number;
};

export function calcQuoteTotals(input: QuoteTotalsInput): QuoteTotalsResult {
  const lineTotals = input.lines.map(lineTotalDec);
  const subtotal = lineTotals.reduce(add, dec(0));
  const base = add(
    add(add(subtotal, neg(dec(input.discount))), dec(input.transport)),
    dec(input.installation),
  );
  // FODEC (D18): goods lines only, less their pro-rata share of the discount; part of the TVA base.
  const rate = dec(input.fodecRate);
  const fodecLines = lineTotals
    .filter((_, i) => input.lines[i].fodec !== false)
    .reduce(add, dec(0));
  let fodecBase = dec(0);
  let fodec = dec(0);
  if (rate.int !== BigInt(0) && fodecLines.int > BigInt(0)) {
    const discount = dec(input.discount);
    fodecBase =
      discount.int === BigInt(0)
        ? fodecLines
        : mulDivRound3(fodecLines, add(subtotal, neg(discount)), subtotal);
    if (isNegative(fodecBase)) fodecBase = dec(0);
    fodec = round3(shift(mul(fodecBase, rate), 2));
  }
  const taxAmount = round3(shift(mul(add(base, fodec), dec(input.taxRate)), 2));
  return {
    lineTotals: lineTotals.map(toNumber),
    subtotal: toNumber(subtotal),
    base: toNumber(base),
    fodecBase: toNumber(fodecBase),
    fodecAmount: toNumber(fodec),
    taxAmount: toNumber(taxAmount),
    total: toNumber(add(add(base, fodec), taxAmount)),
  };
}

/** Percentage advance request (FR-022): total TTC × pct / 100, rounded once. */
export function calcAdvanceRequest(totalTtc: Numeric, percent: Numeric): number {
  return toNumber(round3(shift(mul(dec(totalTtc), dec(percent)), 2)));
}

/** Exact sum of TND amounts, rounded to the millime. */
export function sumTnd(values: Numeric[]): number {
  return toNumber(round3(values.map((value) => dec(value)).reduce(add, dec(0))));
}

/** Exact `minuend − Σ subtrahends`, rounded to the millime. */
export function subtractTnd(minuend: Numeric, ...subtrahends: Numeric[]): number {
  return toNumber(round3(subtrahends.map((value) => neg(dec(value))).reduce(add, dec(minuend))));
}
