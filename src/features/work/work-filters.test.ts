import { describe, expect, it } from "vitest";
import { matchesWorkFilter } from "./work-filters";

describe("matchesWorkFilter", () => {
  it("keeps completed work out of active start and production filters", () => {
    expect(matchesWorkFilter("completed", "start")).toBe(false);
    expect(matchesWorkFilter("completed", "production")).toBe(false);
    expect(matchesWorkFilter("completed", "completed")).toBe(true);
  });

  it("groups ready work with production and scheduled work with installation", () => {
    expect(matchesWorkFilter("ready", "production")).toBe(true);
    expect(matchesWorkFilter("installation_scheduled", "install")).toBe(true);
  });

  it("hides cancelled work from the broad operational list", () => {
    expect(matchesWorkFilter("cancelled", "all")).toBe(false);
  });
});
