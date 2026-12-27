// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { Send, Trash2 } from "lucide-react";

import { ActionBar } from "./action-bar";
import { Cote } from "./cote";
import { DimensionInput } from "./dimension-input";
import { MoneyCard, SettlementLine } from "./money-card";
import { Segmented } from "./segmented";
import { SheetForm } from "./sheet-form";
import { StateChip } from "./state-chip";
import { INVOICE_STATE, PAYMENT_STATE, QUOTE_STATE } from "@/shared/lib/state-tokens";

// T133: render tests for the shared interaction components.

function setViewport(width: number) {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
}

beforeAll(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
  // vaul and radix measure and animate; jsdom lacks these.
  window.HTMLElement.prototype.scrollIntoView ??= () => {};
  (window as unknown as { ResizeObserver: unknown }).ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

afterEach(() => {
  cleanup();
  setViewport(1024);
});

describe("StateChip", () => {
  it("shows the label as a tinted status (prototype .st), accepted in green", () => {
    render(<StateChip state={QUOTE_STATE.accepted} />);
    const chip = screen.getByText("Accepté").parentElement!;
    expect(chip.className).toBe("st ok");
    expect(chip.querySelector("svg")).toBeNull();
  });

  it("uses the fault tone only for faults and prefixes the dimension", () => {
    render(<StateChip state={INVOICE_STATE.overdue} kind="Facture" />);
    const chip = screen.getByText("En retard").parentElement!;
    expect(chip.className).toBe("st fault");
    expect(within(chip).getByText("Facture")).toBeTruthy();
  });

  it('shows corrected money as a neutral "Corrigé"', () => {
    render(<StateChip state={PAYMENT_STATE.reversed} />);
    expect(screen.getByText("Corrigé").parentElement!.className).toBe("st neutral");
  });

  it("draws drafts as a dashed ghost", () => {
    render(<StateChip state={QUOTE_STATE.draft} />);
    expect(screen.getByText("Brouillon").parentElement!.className).toBe("st ghost");
  });
});

describe("Segmented", () => {
  function Harness() {
    const [value, setValue] = useState<"m2" | "ml" | "piece">("m2");
    return (
      <Segmented
        label="Unité de facturation"
        value={value}
        onChange={setValue}
        options={[
          { value: "m2", label: "m²" },
          { value: "ml", label: "ml" },
          { value: "piece", label: "pièce" },
        ]}
      />
    );
  }

  it("is a labelled group of pressed buttons and moves the selection", () => {
    render(<Harness />);
    const group = screen.getByRole("group", { name: "Unité de facturation" });
    const [m2, ml] = within(group).getAllByRole("button");
    expect(m2.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(ml);
    expect(ml.getAttribute("aria-pressed")).toBe("true");
    expect(m2.getAttribute("aria-pressed")).toBe("false");
  });
});

describe("DimensionInput", () => {
  it("binds labels, uses the numeric keypad, shows the mm suffix, cote and area", () => {
    render(
      <DimensionInput
        id="line-1"
        width="1200"
        height="1400"
        onWidthChange={() => {}}
        onHeightChange={() => {}}
      />,
    );
    const width = screen.getByLabelText("Largeur") as HTMLInputElement;
    expect(width.inputMode).toBe("numeric");
    expect(screen.getByLabelText("Hauteur")).toBeTruthy();
    expect(screen.getAllByText("mm").length).toBe(2);
    expect(screen.getByText(/1\s?200 mm/)).toBeTruthy();
    expect(screen.getByRole("status").textContent).toMatch(/= 1,680 m²/);
  });

  it("reports edits and marks piece mode as not billed", () => {
    const onWidth = vi.fn();
    render(
      <DimensionInput
        id="l"
        width=""
        height=""
        onWidthChange={onWidth}
        onHeightChange={() => {}}
        pieceMode
      />,
    );
    fireEvent.change(screen.getByLabelText("Largeur"), { target: { value: "900" } });
    expect(onWidth).toHaveBeenCalledWith("900");
    expect(screen.getByText("non facturé")).toBeTruthy();
  });
});

describe("Cote", () => {
  it("renders its real value with decorative end ticks", () => {
    const { container } = render(<Cote>1–30 nov.</Cote>);
    expect(screen.getByText("1–30 nov.")).toBeTruthy();
    expect(container.querySelectorAll('[aria-hidden="true"]').length).toBe(2);
  });
});

describe("MoneyCard", () => {
  it("lists collected, pending, uncovered and requested with the contract total", () => {
    render(
      <MoneyCard
        contract={9440}
        collected={4000}
        pending={2400}
        uncovered={3040}
        requested={3776}
        scope="Contrat TTC"
      />,
    );
    const card = screen.getByRole("region", { name: "Contrat" });
    for (const label of ["Encaissé", "En attente", "Reste à encaisser", "Demandé"]) {
      expect(within(card).getByText(label)).toBeTruthy();
    }
    expect(card.textContent).toMatch(/9\s?440,000/);
    expect(card.textContent).toMatch(/3\s?040,000/);
  });

  it("splits the contract into collected, pending and uncovered; a rejection is uncovered", () => {
    const { container } = render(<SettlementLine contract={100} collected={25} pending={50} />);
    const segments = [...container.firstElementChild!.children] as HTMLElement[];
    expect(segments.length).toBe(3);
    expect(segments.map((s) => s.style.flex.split(" ")[0])).toEqual(["25", "50", "25"]);
    expect(segments[1].className).toContain("hatch-pending");
  });
});

describe("ActionBar", () => {
  it("shows one primary and lists only valid other actions in the sheet", () => {
    const send = vi.fn();
    const remove = vi.fn();
    render(
      <ActionBar
        primary={{ id: "send", label: "Envoyer le devis", icon: Send, onSelect: send }}
        more={[
          { id: "delete", label: "Supprimer", icon: Trash2, onSelect: remove, destructive: true },
          { id: "hidden", label: "Indisponible", onSelect: () => {}, disabled: true },
        ]}
      />,
    );
    const bar = screen.getByRole("toolbar");
    fireEvent.click(within(bar).getByRole("button", { name: /Envoyer le devis/ }));
    expect(send).toHaveBeenCalledOnce();
    fireEvent.click(within(bar).getByRole("button", { name: /Autres actions/ }));
    expect(screen.getByRole("button", { name: "Supprimer" })).toBeTruthy();
    expect(screen.queryByText("Indisponible")).toBeNull();
  });

  it("omits the sheet button when no other action is valid", () => {
    render(<ActionBar primary={{ id: "a", label: "Encaisser", onSelect: () => {} }} />);
    expect(screen.queryByRole("button", { name: /Autres actions/ })).toBeNull();
  });
});

describe("SheetForm", () => {
  it("opens as a side sheet on desktop with its title and footer", () => {
    setViewport(1280);
    render(
      <SheetForm
        open
        onOpenChange={() => {}}
        title="Enregistrer un acompte"
        footer={<button>Enregistrer</button>}
      >
        <label htmlFor="amt">Montant</label>
        <input id="amt" />
      </SheetForm>,
    );
    const dialog = screen.getByRole("dialog", { name: "Enregistrer un acompte" });
    expect(within(dialog).getByLabelText("Montant")).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "Enregistrer" })).toBeTruthy();
  });

  it("uses the prototype drawer markup (side panel, bottom sheet up to 860 px via CSS)", () => {
    setViewport(390);
    render(
      <SheetForm open onOpenChange={() => {}} title="Nouveau client" footer={<button>OK</button>}>
        <p>Corps</p>
      </SheetForm>,
    );
    const dialog = screen.getByRole("dialog", { name: "Nouveau client" });
    expect(dialog.classList.contains("drawer")).toBe(true);
    expect(dialog.querySelector(".d-head h2")?.textContent).toBe("Nouveau client");
    expect(dialog.querySelector(".d-body .form")).not.toBeNull();
    expect(dialog.querySelector(".d-foot button")?.textContent).toBe("OK");
  });

  it("renders nothing focusable while closed", () => {
    render(
      <SheetForm open={false} onOpenChange={() => {}} title="Fermé">
        <input aria-label="caché" />
      </SheetForm>,
    );
    expect(screen.queryByLabelText("caché")).toBeNull();
  });
});
