import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { can, PERMISSIONS, type ActionKey, type AppRole } from "./permissions";

// T016: iterate the authorization matrix exactly as written in the contract.
const contract = readFileSync(
  resolve(
    __dirname,
    "../../../Artissant-One-Specification/specs/001-commercial-readiness/contracts/authorization-matrix.md",
  ),
  "utf8",
);

type Row = { keys: string[]; owner: boolean; admin: boolean; sales: boolean };

function parseMatrix(text: string): Row[] {
  const allowed = (cell: string) => cell.trim().startsWith("✅");
  return text
    .split("\n")
    .filter((line) => line.startsWith("| `"))
    .map((line) => {
      const cells = line.split("|").slice(1, -1);
      // "`amendment.accept` / `reject` / `withdraw`" → amendment.accept, amendment.reject, amendment.withdraw
      const tokens = cells[0]
        .replace(/\([^)]*\)/g, "")
        .split("/")
        .map((token) => token.replace(/`/g, "").trim())
        .filter(Boolean);
      const prefix = tokens[0].split(".")[0];
      const expanded = tokens.map((token) => (token.includes(".") ? token : `${prefix}.${token}`));
      return {
        keys: expanded,
        owner: allowed(cells[2]),
        admin: allowed(cells[3]),
        sales: allowed(cells[4]),
      };
    });
}

const rows = parseMatrix(contract);

describe("authorization matrix (contracts/authorization-matrix.md)", () => {
  it("parses every action row", () => {
    expect(rows.length).toBeGreaterThanOrEqual(20);
  });

  for (const row of rows) {
    for (const key of row.keys) {
      it(`${key}: owner ${row.owner}, admin ${row.admin}, sales ${row.sales}`, () => {
        expect(key in PERMISSIONS, `${key} missing from permissions.ts`).toBe(true);
        const expected: Record<AppRole, boolean> = row;
        for (const role of ["owner", "admin", "sales"] as const) {
          expect(can(key as ActionKey, role)).toBe(expected[role]);
        }
      });
    }
  }

  it("covers no action the contract does not list", () => {
    const listed = new Set(rows.flatMap((row) => row.keys));
    expect(Object.keys(PERMISSIONS).filter((key) => !listed.has(key))).toEqual([]);
  });

  it("denies everything without a role", () => {
    for (const key of Object.keys(PERMISSIONS) as ActionKey[]) expect(can(key, null)).toBe(false);
  });
});
