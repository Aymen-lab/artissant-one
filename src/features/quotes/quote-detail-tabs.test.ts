import { describe, expect, it } from "vitest";
import { resolveQuoteDetailTab } from "./quote-detail-tabs";

describe("resolveQuoteDetailTab", () => {
  it("persists explicit URL tab selection", () => {
    expect(resolveQuoteDetailTab({ requestedTab: "finance" })).toBe("finance");
  });

  it("opens Travaux entries on the work tab", () => {
    expect(resolveQuoteDetailTab({ entryPoint: "work" })).toBe("work");
  });

  it("opens on the overview by default, like the prototype", () => {
    expect(resolveQuoteDetailTab({})).toBe("overview");
    expect(resolveQuoteDetailTab({ requestedTab: "bogus" })).toBe("overview");
  });
});
