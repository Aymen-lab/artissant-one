import { describe, expect, it } from "vitest";

import {
  DEFAULT_DOC_SETTINGS,
  a4Props,
  fromCompany,
  fromSnapshot,
  partyFromSnapshot,
} from "./doc-settings";

describe("doc settings", () => {
  it("reads the company doc_* columns", () => {
    const s = fromCompany({
      doc_template: "moderne",
      doc_accent: "#7A1F2B",
      doc_logo_path: "c1/logo/a.png",
      doc_stamp_path: null,
      doc_rc: "B0123",
      doc_bank_name: "BIAT",
      doc_rib: "",
      doc_preprinted: true,
      doc_margin_top_mm: 50,
      doc_margin_bottom_mm: 30,
      doc_amount_in_words: false,
    });
    expect(s).toEqual({
      template: "moderne",
      accent: "#7A1F2B",
      logoPath: "c1/logo/a.png",
      stampPath: null,
      rc: "B0123",
      bank: "BIAT",
      rib: null,
      preprinted: true,
      mt: 50,
      mb: 30,
      words: false,
    });
  });

  it("falls back to the defaults for a missing or invalid snapshot", () => {
    expect(fromSnapshot(null)).toEqual(DEFAULT_DOC_SETTINGS);
    expect(fromSnapshot({ template: "baroque", accent: "red", margin_top_mm: 500 })).toEqual({
      ...DEFAULT_DOC_SETTINGS,
      mt: 120,
    });
    expect(partyFromSnapshot({ template: "compact" })).toBeNull();
    expect(partyFromSnapshot({ name: "Atlas", tax_id: "123" })).toMatchObject({
      name: "Atlas",
      mf: "123",
    });
  });

  it("builds the A4 class and CSS variables like the prototype", () => {
    expect(a4Props(DEFAULT_DOC_SETTINGS)).toEqual({
      className: "a4 t-classique",
      style: { "--acc": "#0F1F3D" },
    });
    expect(a4Props({ ...DEFAULT_DOC_SETTINGS, template: "compact", preprinted: true })).toEqual({
      className: "a4 t-compact pre",
      style: { "--acc": "#0F1F3D", "--mt": "40mm", "--mb": "25mm" },
    });
  });
});
