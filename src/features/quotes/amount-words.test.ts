import { describe, expect, it } from "vitest";
import { amountWords } from "./amount-words";

describe("amountWords", () => {
  it("writes dinars and millimes", () => {
    expect(amountWords(1)).toBe("Un dinar");
    expect(amountWords(71.5)).toBe("Soixante et onze dinars et cinq cents millimes");
    expect(amountWords(80)).toBe("Quatre-vingts dinars");
    expect(amountWords(80000)).toBe("Quatre-vingt mille dinars");
    expect(amountWords(1000000)).toBe("Un million de dinars");
    expect(amountWords(12345.678)).toBe(
      "Douze mille trois cent quarante-cinq dinars et six cent soixante-dix-huit millimes",
    );
  });
});
