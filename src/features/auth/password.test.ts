import { describe, expect, it } from "vitest";
import { passwordProblem } from "./password";

describe("passwordProblem", () => {
  it("accepts 10+ characters with letters and digits", () => {
    expect(passwordProblem("atelier2026")).toBeNull();
    expect(passwordProblem("Artissant-Demo-2026!")).toBeNull();
  });
  it("refuses short passwords", () => {
    expect(passwordProblem("abc12345")).toBe("too_short");
  });
  it("requires letters and digits", () => {
    expect(passwordProblem("motdepasseseul")).toBe("letters_digits");
    expect(passwordProblem("1234567890")).toBe("letters_digits");
  });
});
