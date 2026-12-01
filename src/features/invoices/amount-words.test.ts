import { describe, expect, it } from "vitest";
import { amountWords } from "./amount-words";

describe("amountWords", () => {
  it("writes dinars and millimes in French", () => {
    expect(amountWords(1)).toBe("Un dinar");
    expect(amountWords(71)).toBe("Soixante et onze dinars");
    expect(amountWords(80)).toBe("Quatre-vingts dinars");
    expect(amountWords(80000)).toBe("Quatre-vingt mille dinars");
    expect(amountWords(200)).toBe("Deux cents dinars");
    expect(amountWords(1234.5)).toBe("Mille deux cent trente-quatre dinars et cinq cents millimes");
    expect(amountWords(1_000_000)).toBe("Un million de dinars");
  });
});
