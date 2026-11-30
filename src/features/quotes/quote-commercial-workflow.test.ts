import { describe, expect, it } from "vitest";

import { getQuoteCapabilities } from "./quote-capabilities";
import { canSendQuote, getRecommendedQuoteAction } from "./quote-commercial-workflow";

describe("quote commercial workflow", () => {
  it("allows a valid draft to be sent and recommends mark_sent", () => {
    const sendable = canSendQuote({
      quoteStatus: "draft",
      customerId: "customer-1",
      total: 1200,
      quoteLines: [{ quantity: 1, unit_price: 1200, total: 1200 }],
    });
    const capabilities = getQuoteCapabilities({
      quoteStatus: "draft",
      hasInvoice: false,
      readyToSend: sendable,
    });

    expect(sendable).toBe(true);
    expect(capabilities.canSendQuote).toBe(true);
    expect(
      getRecommendedQuoteAction({
        quoteStatus: "draft",
        capabilities,
        operationalDescription: "Démarrer le travail",
      }),
    ).toMatchObject({
      description: "Envoyer le devis au client",
      primary: "mark_sent",
      secondary: "edit",
    });
  });

  it("keeps an invalid draft on edit and does not allow sending", () => {
    const sendable = canSendQuote({
      quoteStatus: "draft",
      customerId: "customer-1",
      total: 0,
      quoteLines: [{ quantity: 1, unit_price: 0, total: 0 }],
    });
    const capabilities = getQuoteCapabilities({
      quoteStatus: "draft",
      hasInvoice: false,
      readyToSend: sendable,
    });

    expect(sendable).toBe(false);
    expect(capabilities.canSendQuote).toBe(false);
    expect(
      getRecommendedQuoteAction({
        quoteStatus: "draft",
        capabilities,
        operationalDescription: "Démarrer le travail",
      }),
    ).toMatchObject({
      description: "Finaliser le devis avant l'envoi",
      primary: "edit",
    });
  });

  it("recommends an explicit customer decision for sent quotes", () => {
    const capabilities = getQuoteCapabilities({
      quoteStatus: "sent",
      hasInvoice: false,
      readyToSend: false,
    });

    expect(
      getRecommendedQuoteAction({
        quoteStatus: "sent",
        capabilities,
        operationalDescription: "Démarrer le travail",
      }),
    ).toMatchObject({
      description: "Enregistrer la décision du client",
      primary: "accept",
      secondary: "reject",
    });
  });

  it("keeps rejected quotes commercially closed and duplicate-only", () => {
    const capabilities = getQuoteCapabilities({
      quoteStatus: "rejected",
      hasInvoice: false,
      readyToSend: false,
    });

    expect(capabilities.canStartWork).toBe(false);
    expect(
      getRecommendedQuoteAction({
        quoteStatus: "rejected",
        capabilities,
        operationalDescription: "Démarrer le travail",
      }),
    ).toMatchObject({
      description: "Aucune action commerciale requise",
      primary: "duplicate",
    });
  });
});
