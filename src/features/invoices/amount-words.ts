// Amount in French words for TND documents (dinars and millimes), ported from the prototype
// (design/full-ui/docs.js amountWords).

const W0 = [
  "zéro",
  "un",
  "deux",
  "trois",
  "quatre",
  "cinq",
  "six",
  "sept",
  "huit",
  "neuf",
  "dix",
  "onze",
  "douze",
  "treize",
  "quatorze",
  "quinze",
  "seize",
];
const WT: Record<number, string> = {
  2: "vingt",
  3: "trente",
  4: "quarante",
  5: "cinquante",
  6: "soixante",
};

function below100(n: number): string {
  if (n < 17) return W0[n];
  if (n < 20) return "dix-" + W0[n - 10];
  const t = Math.floor(n / 10);
  const u = n % 10;
  if (t === 7 || t === 9) {
    const rest = n - (t === 7 ? 60 : 80);
    return (
      (t === 7 ? "soixante" : "quatre-vingt") +
      (t === 7 && rest === 11 ? " et " : "-") +
      below100(rest)
    );
  }
  if (t === 8) return u === 0 ? "quatre-vingts" : "quatre-vingt-" + W0[u];
  return WT[t] + (u === 0 ? "" : u === 1 ? " et un" : "-" + W0[u]);
}

// final=false when followed by "mille": "quatre-vingt mille", "deux cent mille".
function below1000(n: number, final: boolean) {
  const h = Math.floor(n / 100);
  const r = n % 100;
  let s = h === 0 ? "" : h === 1 ? "cent" : W0[h] + " cent" + (r === 0 && final ? "s" : "");
  if (r) {
    let w = below100(r);
    if (!final && r === 80) w = "quatre-vingt";
    s += (s ? " " : "") + w;
  }
  return s;
}

function frWords(n: number) {
  if (n === 0) return "zéro";
  const m = Math.floor(n / 1e6);
  const k = Math.floor(n / 1000) % 1000;
  const r = n % 1000;
  const out: string[] = [];
  if (m) out.push(below1000(m, true) + " million" + (m > 1 ? "s" : ""));
  if (k) out.push(k === 1 ? "mille" : below1000(k, false) + " mille");
  if (r) out.push(below1000(r, true));
  return out.join(" ");
}

/** "Mille deux cent trente-quatre dinars et cinq cents millimes". */
export function amountWords(v: number) {
  const d = Math.floor(v + 1e-9);
  const mil = Math.round((v - d) * 1000);
  const de = d >= 1e6 && d % 1e6 === 0 ? " de" : ""; // "un million de dinars"
  const s = `${frWords(d)}${de} dinar${d > 1 ? "s" : ""}${mil ? ` et ${frWords(mil)} millime${mil > 1 ? "s" : ""}` : ""}`;
  return s[0].toUpperCase() + s.slice(1);
}
