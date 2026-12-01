// Demo data and domain rules for the full UI prototype (Menuiserie Atlas Alu, QA demo workshop).
// Every figure on every screen is derived from these records, so actions update all screens.
(function () {
  const TODAY = "2026-12-01";
  const fmt = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  const tnd = (v) => fmt.format(Math.round(v * 1000) / 1000);
  const tndParts = (v) => { const s = tnd(v); const i = s.lastIndexOf(","); return { int: s.slice(0, i), dec: s.slice(i + 1) }; };
  const r3 = (v) => Math.round(v * 1000) / 1000;
  const MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
  const dfmt = (d) => { if (!d) return "—"; const [y, m, j] = d.split("-").map(Number); return `${j} ${MONTHS[m - 1]}${y !== 2026 ? " " + y : ""}`; };
  const days = (a, b = TODAY) => Math.round((new Date(b) - new Date(a)) / 864e5);

  const customers = [
    { id: "c1", name: "Société Immobilière Les Oliviers", type: "entreprise", legal: "SIO Les Oliviers SARL", mf: "1456789/A/M/000", phone: "+216 •• ••• 214", wa: true, address: "Les Berges du Lac, Tunis", status: "actif", risk: "eleve", notes: "Paie souvent avec retard. Demander un acompte de 40 %." },
    { id: "c2", name: "Clinique Ennour", type: "entreprise", legal: "Clinique Ennour SA", mf: "0987654/B/P/000", phone: "+216 •• ••• 871", wa: true, address: "Centre Urbain Nord, Tunis", status: "actif", risk: "moyen", notes: "" },
    { id: "c3", name: "Hôtel Kerkennah Palms", type: "entreprise", legal: "Kerkennah Palms SARL", mf: "1122334/C/M/000", phone: "+216 •• ••• 530", wa: true, address: "Sidi Fredj, Kerkennah", status: "actif", risk: "faible", notes: "Contact chantier : M. Jaziri." },
    { id: "c4", name: "Rania Ellouze", type: "particulier", legal: "", mf: "", phone: "+216 •• ••• 095", wa: true, address: "La Marsa", status: "prospect", risk: "faible", notes: "" },
    { id: "c5", name: "Mohamed Ali Karray", type: "particulier", legal: "", mf: "", phone: "+216 •• ••• 662", wa: true, address: "Route de Tunis, Sfax", status: "actif", risk: "faible", notes: "" },
    { id: "c6", name: "Nizar Feki", type: null, legal: "", mf: "", phone: "+216 •• ••• 418", wa: false, address: "Ennasr, Ariana", status: "actif", risk: "faible", notes: "Type de client à confirmer avant facture." },
  ];

  const products = [
    { id: "p1", name: "Fenêtre coulissante alu 2 vantaux", type: "Fenêtre", unit: "m2", price: 420, active: true },
    { id: "p2", name: "Fenêtre ouvrant à la française", type: "Fenêtre", unit: "m2", price: 465, active: true },
    { id: "p3", name: "Porte d'entrée alu isolée", type: "Porte", unit: "piece", price: 1850, active: true },
    { id: "p4", name: "Porte-fenêtre coulissante", type: "Porte-fenêtre", unit: "m2", price: 440, active: true },
    { id: "p5", name: "Volet roulant motorisé", type: "Volet", unit: "m2", price: 310, active: true },
    { id: "p6", name: "Moustiquaire enroulable", type: "Moustiquaire", unit: "piece", price: 95, active: true },
    { id: "p7", name: "Garde-corps verre et alu", type: "Accessoire", unit: "ml", price: 350, active: true },
    { id: "p8", name: "Pose et réglage", type: "Pose", unit: "forfait", price: 250, active: true },
    { id: "p9", name: "Transport chantier", type: "Transport", unit: "forfait", price: 80, active: true },
    { id: "p10", name: "Fenêtre PVC (ancienne gamme)", type: "Fenêtre", unit: "m2", price: 290, active: false },
  ];

  const L = (d, unit, q, pu, w, h, cat = "Fenêtre") => ({ d, unit, q, pu, w, h, cat });
  const quotes = [
    { id: "q1", no: "DEV-26-7402", customer: "c1", project: "Résidence Les Oliviers, bloc B", site: "Les Berges du Lac, Tunis", date: "2026-10-02", valid: "2026-11-01", status: "accepted", stage: "invoiced", revision: 1,
      lines: [L("Fenêtre coulissante alu 2 vantaux", "m2", 12, 420, 1400, 1200), L("Volet roulant motorisé", "m2", 12, 310, 1400, 1250, "Volet"), L("Porte-fenêtre coulissante", "m2", 2, 440, 2400, 2150, "Porte-fenêtre")],
      discount: 0, transport: 80, pose: 450, vat: 19, advance: { mode: "pct", val: 20 }, accepted: { by: "M. Ben Salah", how: "Devis signé", date: "2026-10-06", file: "devis-signe-7402.pdf" }, fulfil: { how: "Posé", date: "2026-10-30" } },
    { id: "q2", no: "DEV-26-7399", customer: "c2", project: "Clinique Ennour, façade est", site: "Centre Urbain Nord, Tunis", date: "2026-09-18", valid: "2026-10-18", status: "accepted", stage: "invoiced", revision: 0,
      lines: [L("Fenêtre ouvrant à la française", "m2", 10, 465, 1200, 1350), L("Moustiquaire enroulable", "piece", 10, 95, 0, 0, "Moustiquaire"), L("Garde-corps verre et alu", "ml", 3, 350, 2600, 0, "Accessoire")],
      discount: 120, transport: 80, pose: 300, vat: 19, advance: { mode: "none" }, accepted: { by: "Dr Mabrouk", how: "En personne", date: "2026-09-22" }, fulfil: { how: "Posé", date: "2026-10-24" } },
    { id: "q3", no: "DEV-26-7397", customer: "c2", project: "Clinique Ennour, bloc consultations", site: "Centre Urbain Nord, Tunis", date: "2026-10-20", valid: "2026-11-19", status: "accepted", stage: "invoiced", revision: 0,
      lines: [L("Fenêtre coulissante alu 2 vantaux", "m2", 5, 420, 1200, 1000)], discount: 0, transport: 80, pose: 250, vat: 19, advance: { mode: "none" }, accepted: { by: "Dr Mabrouk", how: "WhatsApp", date: "2026-10-23" }, fulfil: { how: "Posé", date: "2026-11-14" } },
    { id: "q4", no: "DEV-26-7406", customer: "c3", project: "12 baies coulissantes alu", site: "Sidi Fredj, Kerkennah", date: "2026-11-12", valid: "2026-12-12", status: "accepted", stage: "prod", poseDate: "2026-12-04", revision: 0,
      lines: [L("Porte-fenêtre coulissante", "m2", 12, 440, 2000, 2150, "Porte-fenêtre"), L("Moustiquaire enroulable", "piece", 12, 95, 0, 0, "Moustiquaire")],
      discount: 300, transport: 160, pose: 900, vat: 19, advance: { mode: "pct", val: 40 }, accepted: { by: "M. Jaziri", how: "Devis signé", date: "2026-11-27", file: "devis-signe-7406.pdf" } },
    { id: "q5", no: "DEV-26-7410", customer: "c5", project: "Villa Karray, fenêtres", site: "Route de Tunis, Sfax", date: "2026-11-03", valid: "2026-12-03", status: "accepted", stage: "start", revision: 0,
      lines: [L("Fenêtre ouvrant à la française", "m2", 3, 465, 1000, 1200)], discount: 0, transport: 0, pose: 150, vat: 19, advance: { mode: "amount", val: 600 }, accepted: { by: "Mohamed Ali Karray", how: "En personne", date: "2026-11-08" } },
    { id: "q6", no: "DEV-26-7415", customer: "c5", project: "Villa Karray, fenêtres", site: "Route de Tunis, Sfax", date: "2026-11-26", valid: "2026-12-26", status: "sent", parent: "q5", kind: "amendment", revision: 0, sentBy: "WhatsApp", sentOn: "2026-11-26",
      lines: [L("Fenêtre ouvrant à la française", "m2", 3, 465, 1000, 1200), L("Garde-corps verre et alu", "ml", 1, 350, 1000, 0, "Accessoire")], discount: 0, transport: 0, pose: 150, vat: 19, advance: { mode: "amount", val: 600 } },
    { id: "q7", no: "DEV-26-7408", customer: "c6", project: "Maison Feki, porte et fenêtres", site: "Ennasr, Ariana", date: "2026-11-05", valid: "2026-12-05", status: "accepted", stage: "done", revision: 0,
      lines: [L("Porte d'entrée alu isolée", "piece", 1, 650, 0, 0, "Porte"), L("Fenêtre coulissante alu 2 vantaux", "m2", 3, 420, 600, 800)], discount: 0, transport: 0, pose: 150, vat: 19, advance: { mode: "amount", val: 500 }, accepted: { by: "Nizar Feki", how: "En personne", date: "2026-11-07" }, fulfil: { how: "Posé", date: "2026-11-28" } },
    { id: "q8", no: "DEV-26-7412", customer: "c4", project: "Appartement La Marsa, 4 fenêtres", site: "La Marsa", date: "2026-11-21", valid: "2026-12-25", status: "sent", revision: 1, sentBy: "WhatsApp", sentOn: "2026-11-25",
      lines: [L("Fenêtre coulissante alu 2 vantaux", "m2", 4, 420, 1200, 1100), L("Volet roulant motorisé", "m2", 4, 310, 1200, 1150, "Volet")], discount: 0, transport: 80, pose: 300, vat: 19, advance: { mode: "pct", val: 30 } },
    { id: "q9", no: "DEV-26-7409", customer: "c3", project: "Moustiquaires restaurant", site: "Sidi Fredj, Kerkennah", date: "2026-11-24", valid: "2026-12-24", status: "sent", revision: 0, sentBy: "E-mail", sentOn: "2026-11-24",
      lines: [L("Moustiquaire enroulable", "piece", 8, 95, 0, 0, "Moustiquaire")], discount: 0, transport: 80, pose: 0, vat: 19, advance: { mode: "none" } },
    { id: "q10", no: "DEV-26-7413", customer: "c2", project: "Clinique Ennour, accueil", site: "Centre Urbain Nord, Tunis", date: "2026-11-29", valid: "2026-12-29", status: "draft", revision: 0,
      lines: [L("Porte d'entrée alu isolée", "piece", 1, 1850, 0, 0, "Porte"), L("Fenêtre ouvrant à la française", "m2", 1, 465, 1000, 800)], discount: 0, transport: 0, pose: 250, vat: 19, advance: { mode: "none" } },
    { id: "q11", no: "DEV-26-7414", customer: "c1", project: "Résidence Les Oliviers, bloc C", site: "Les Berges du Lac, Tunis", date: "2026-11-30", valid: "2026-12-30", status: "draft", revision: 0,
      lines: [L("Fenêtre coulissante alu 2 vantaux", "m2", 4, 420, 1400, 1200)], discount: 0, transport: 80, pose: 250, vat: 19, advance: { mode: "pct", val: 40 } },
    { id: "q12", no: "DEV-26-7395", customer: "c4", project: "Véranda La Marsa", site: "La Marsa", date: "2026-09-10", valid: "2026-10-10", status: "refused", revision: 0, refusal: "Budget trop élevé",
      lines: [L("Porte-fenêtre coulissante", "m2", 3, 440, 2400, 2200, "Porte-fenêtre")], discount: 0, transport: 80, pose: 300, vat: 19, advance: { mode: "none" } },
  ];

  const invoices = [
    { id: "f1", no: "FAC-26-3103", quote: "q1", customer: "c1", date: "2026-10-31", due: "2026-11-15", state: "issued", sentBy: "WhatsApp" },
    { id: "f2", no: "FAC-26-3101", quote: "q2", customer: "c2", date: "2026-10-25", due: "2026-11-16", state: "issued", sentBy: "E-mail" },
    { id: "f3", no: "FAC-26-3104", quote: "q3", customer: "c2", date: "2026-11-15", due: "2026-12-20", state: "issued", sentBy: "E-mail" },
  ];

  const payments = [
    { id: "pm1", invoice: "f1", quote: "q1", amount: 2000, method: "Chèque", date: "2026-10-10", expected: "2026-10-20", ref: "0455120", bank: "STB", state: "collected", kind: "acompte" },
    { id: "pm2", invoice: "f1", quote: "q1", amount: 2000, method: "Chèque", date: "2026-11-20", expected: "2026-11-28", ref: "0455188", bank: "STB", state: "rejected", kind: "paiement", note: "Provision insuffisante" },
    { id: "pm3", invoice: "f1", quote: "q1", amount: 3000, method: "Virement", date: "2026-12-01", state: "collected", kind: "paiement" },
    { id: "pm4", invoice: "f2", quote: "q2", amount: 3353.356, method: "Virement", date: "2026-12-01", state: "collected", kind: "paiement" },
    { id: "pm5", invoice: "f2", quote: "q2", amount: 1200, method: "Traite", date: "2026-11-25", expected: "2026-12-15", ref: "T-22871", bank: "Attijari", state: "pending", kind: "paiement" },
    { id: "pm6", invoice: "f3", quote: "q3", amount: 1000, method: "Espèces", date: "2026-11-15", state: "collected", kind: "paiement" },
    { id: "pm7", invoice: null, quote: "q4", amount: 4200, method: "Virement", date: "2026-12-01", state: "collected", kind: "acompte" },
    { id: "pm8", invoice: null, quote: "q4", amount: 1200, method: "Chèque", date: "2026-11-30", expected: "2026-12-01", ref: "0912337", bank: "BIAT", state: "pending", kind: "acompte" },
    { id: "pm9", invoice: null, quote: "q5", amount: 600, method: "Espèces", date: "2026-11-08", state: "collected", kind: "acompte" },
    { id: "pm10", invoice: null, quote: "q7", amount: 500, method: "Espèces", date: "2026-12-01", state: "collected", kind: "acompte" },
  ];

  const notes = [
    { id: "bl1", no: "BL-26-0412", quote: "q3", invoice: "f3", customer: "c2", date: "2026-11-14", state: "delivered", by: "Dr Mabrouk", address: "Centre Urbain Nord, Tunis" },
    { id: "bl2", no: "BL-26-0415", quote: "q7", invoice: null, customer: "c6", date: "2026-11-28", state: "delivered", by: "Nizar Feki", address: "Ennasr, Ariana" },
    { id: "bl3", no: "BL-26-0416", quote: "q4", invoice: null, customer: "c3", date: "2026-11-30", state: "draft", address: "Sidi Fredj, Kerkennah" },
  ];

  const followups = { f1: { status: "Promesse", promise: "2026-12-05", next: "2026-12-03", note: "Le comptable promet un virement vendredi." }, f2: { status: "En attente" } };

  const events = [
    { at: "2026-12-01T09:12", what: "Paiement encaissé", ref: "q7", detail: "Espèces · 500,000 TND", icon: "banknote" },
    { at: "2026-12-01T08:40", what: "Virement reçu", ref: "f1", detail: "3 000,000 TND", icon: "banknote" },
    { at: "2026-11-30T11:05", what: "Chèque reçu", ref: "q4", detail: "BIAT n° 0912337 · 1 200,000 TND", icon: "receipt" },
    { at: "2026-11-28T16:20", what: "Chèque rejeté", ref: "f1", detail: "Provision insuffisante · 2 000,000 TND", icon: "circle-x" },
    { at: "2026-11-28T15:00", what: "Pose terminée", ref: "q7", detail: "Posé · Ennasr, Ariana", icon: "hammer" },
    { at: "2026-11-27T10:30", what: "Devis accepté", ref: "q4", detail: "Devis signé · M. Jaziri", icon: "circle-check" },
    { at: "2026-11-26T17:40", what: "Avenant envoyé", ref: "q6", detail: "WhatsApp", icon: "send" },
    { at: "2026-11-25T17:40", what: "Devis envoyé", ref: "q8", detail: "WhatsApp · R1", icon: "send" },
  ];

  const company = { name: "Menuiserie Atlas Alu", legal: "", phone: "+216 •• ••• 300", email: "contact@atlas-alu.example", address: "Zone industrielle, Sfax", mf: "", currency: "TND", vat: 19, validity: 30, terms: "Paiement à 15 jours après pose." };
  const team = [{ name: "Karim", email: "owner.atlas@demo.artissant.test", role: "Propriétaire" }, { name: "Salma", email: "salma@atlas-alu.example", role: "Commercial" }];
  const cashHistory = [{ m: "Juil.", v: 8420 }, { m: "Août", v: 6980.5 }, { m: "Sept.", v: 12340 }, { m: "Oct.", v: 9870.2 }, { m: "Nov.", v: 14205.64 }];

  // ---- Domain rules -------------------------------------------------------
  const cust = (id) => customers.find((c) => c.id === id);
  const quote = (id) => quotes.find((q) => q.id === id);
  const invoice = (id) => invoices.find((f) => f.id === id);
  const lineTotal = (l) => r3(l.unit === "m2" ? (l.w * l.h) / 1e6 * l.q * l.pu : l.unit === "ml" ? (l.w / 1000) * l.q * l.pu : l.q * l.pu);
  const totals = (q) => {
    const sub = r3(q.lines.reduce((s, l) => s + lineTotal(l), 0));
    const ht = r3(sub - (q.discount || 0) + (q.transport || 0) + (q.pose || 0));
    const vat = r3((ht * q.vat) / 100);
    return { sub, ht, vat, ttc: r3(ht + vat) };
  };
  // Contract amount: the latest accepted amendment, else the root.
  const amendments = (root) => quotes.filter((q) => q.parent === root.id);
  const scope = (root) => amendments(root).filter((a) => a.status === "accepted").pop() || root;
  const contract = (root) => totals(scope(root)).ttc;
  const openAmendment = (root) => amendments(root).find((a) => a.status === "draft" || a.status === "sent");
  const advanceRequested = (q) => (q.advance?.mode === "pct" ? r3((totals(q).ttc * q.advance.val) / 100) : q.advance?.mode === "amount" ? q.advance.val : 0);
  const quotePayments = (q) => payments.filter((p) => p.quote === q.id);
  const sum = (a, f = (x) => x.amount) => r3(a.reduce((s, x) => s + f(x), 0));
  const invoiceOf = (q) => invoices.find((f) => f.quote === q.id && f.state !== "cancelled");
  const invPayments = (f) => payments.filter((p) => p.invoice === f.id || (p.quote === f.quote && p.kind === "acompte"));
  const invMoney = (f) => {
    const total = contract(quote(f.quote));
    const ps = invPayments(f);
    const paid = sum(ps.filter((p) => p.state === "collected"));
    const pending = sum(ps.filter((p) => p.state === "pending"));
    const advances = sum(ps.filter((p) => p.kind === "acompte" && p.state === "collected"));
    return { total, paid, pending, advances, rest: r3(total - paid), uncovered: r3(Math.max(0, total - paid - pending)) };
  };
  const invStatus = (f) => {
    if (f.state === "draft") return ["Brouillon", "ghost"];
    if (f.state === "cancelled") return ["Annulée", "neutral"];
    const m = invMoney(f);
    if (m.rest <= 0.0005) return ["Payée", "ok"];
    if (f.due < TODAY) return ["En retard", "fault"];
    if (m.paid > 0) return ["Paiement partiel", "pending"];
    return ["Envoyée", "info"];
  };
  const QS = { draft: ["Brouillon", "ghost"], sent: ["Envoyé", "info"], accepted: ["Accepté", "ok"], refused: ["Refusé", "neutral"], replaced: ["Remplacé", "neutral"], archived: ["Archivé", "neutral"], withdrawn: ["Retiré", "neutral"] };
  const STAGES = { start: "À démarrer", prod: "En production", ready: "Prêt", planned: "Pose prévue", done: "Réalisé", invoiced: "Facturé" };
  const PS = { collected: ["Encaissé", "ok"], pending: ["En attente", "pending"], rejected: ["Rejeté", "fault"], voided: ["Corrigé", "neutral"], reversed: ["Corrigé", "neutral"] };
  const UNITS = { m2: "m²", ml: "ml", piece: "pièce", forfait: "forfait" };
  const dims = (l) => (l.unit === "m2" ? `${l.w} × ${l.h} mm` : l.unit === "ml" ? `${l.w} mm` : "—");

  // Next step for a root quote (mirrors next-action.ts).
  const nextStep = (q) => {
    if (q.status === "draft") return { label: "Continuer le devis", act: "edit" };
    if (q.status === "sent") return { label: "Enregistrer l'acceptation", act: "accept" };
    if (q.status !== "accepted") return { label: "Dupliquer le devis", act: "duplicate" };
    const am = openAmendment(q); if (am) return { label: "Ouvrir l'avenant", act: "open-amendment", id: am.id };
    const f = invoiceOf(q);
    if (f) return f.state === "draft" ? { label: "Émettre la facture", act: "open-invoice", id: f.id } : invMoney(f).rest > 0 ? { label: "Encaisser", act: "pay-invoice", id: f.id } : { label: "Voir la facture", act: "open-invoice", id: f.id };
    const req = advanceRequested(q), got = sum(quotePayments(q).filter((p) => p.kind === "acompte" && p.state !== "rejected"));
    if (req > 0 && got < req && q.stage === "start") return { label: "Enregistrer un acompte", act: "pay-advance" };
    return { start: { label: "Démarrer le travail", act: "stage", to: "prod" }, prod: { label: "Marquer comme prêt", act: "stage", to: "ready" }, ready: { label: "Planifier la pose", act: "plan" }, planned: { label: "Enregistrer la réalisation", act: "fulfil" }, done: { label: "Préparer la facture finale", act: "prepare-invoice" } }[q.stage] || { label: "Voir le devis", act: "none" };
  };

  // Ranked actions for Home and À traiter.
  const actions = () => {
    const out = [];
    invoices.filter((f) => f.state === "issued").forEach((f) => {
      const m = invMoney(f);
      if (f.due < TODAY && m.rest > 0) out.push({ id: "a-" + f.id, kind: "relance", rank: 1, tone: "fault", title: "Relancer la facture", customer: f.customer, doc: f.no, detail: `Échue le ${dfmt(f.due)} · ${days(f.due)} jours de retard`, short: `${days(f.due)} j de retard`, amount: m.rest, cta: "Relancer sur WhatsApp", href: `#/factures/${f.id}`, ref: f.id });
    });
    payments.filter((p) => p.state === "pending").forEach((p) => {
      const due = p.expected <= TODAY;
      out.push({ id: "a-" + p.id, kind: "cheque", rank: due ? 2 : 6, tone: "pending", title: p.method === "Traite" ? "Encaisser la traite" : "Encaisser le chèque", customer: quote(p.quote).customer, doc: `${p.method} ${p.bank} n° ${p.ref}`, detail: due ? "Encaissement prévu aujourd'hui" : `Encaissement prévu le ${dfmt(p.expected)}`, short: due ? "Aujourd'hui" : dfmt(p.expected), amount: p.amount, cta: "Confirmer l'encaissement", href: p.invoice ? `#/factures/${p.invoice}` : `#/devis/${p.quote}`, ref: p.id });
    });
    // A rejected cheque or traite puts money back to "non couvert": the customer must be contacted until it is handled.
    payments.filter((p) => p.state === "rejected" && !p.handled).forEach((p) => {
      const f = p.method === "Traite";
      out.push({ id: "a-" + p.id, kind: "rejet", rank: 1, tone: "fault", title: `${p.method} ${f ? "rejetée" : "rejeté"} · contacter le client`, customer: quote(p.quote).customer, doc: `${p.method} ${p.bank} n° ${p.ref}`, detail: `${f ? "Rejetée" : "Rejeté"}${p.note ? " : " + p.note : ""}. Le montant est de nouveau non couvert.`, short: f ? "Rejetée" : "Rejeté", amount: p.amount, cta: "Ressaisir un paiement", href: p.invoice ? `#/factures/${p.invoice}` : `#/devis/${p.quote}?t=finance`, ref: p.id });
    });
    quotes.filter((q) => q.status === "sent").forEach((q) => {
      const am = q.kind === "amendment";
      out.push({ id: "a-" + q.id, kind: "decision", rank: am ? 4 : 3, tone: "neutral", title: am ? "Avenant en attente de réponse" : "Enregistrer la décision", customer: q.customer, doc: q.no + (am ? " · avenant" : q.revision ? ` · R${q.revision}` : ""), detail: `Envoyé par ${q.sentBy} il y a ${days(q.sentOn)} jours`, short: `Envoyé il y a ${days(q.sentOn)} j`, amount: totals(q).ttc, cta: am ? "Ouvrir l'avenant" : "Enregistrer l'acceptation", href: `#/devis/${am ? q.parent : q.id}`, ref: q.id });
    });
    quotes.filter((q) => q.status === "accepted" && !q.parent && q.stage === "done" && !invoiceOf(q)).forEach((q) => out.push({ id: "a-" + q.id, kind: "invoice", rank: 5, tone: "neutral", title: "Préparer la facture finale", customer: q.customer, doc: q.no, detail: `${q.fulfil?.how || "Réalisé"} le ${dfmt(q.fulfil?.date)}`, short: "Réalisé", amount: contract(q), cta: "Préparer la facture", href: `#/devis/${q.id}`, ref: q.id }));
    invoices.filter((f) => f.state === "draft").forEach((f) => out.push({ id: "a-" + f.id, kind: "invoice", rank: 5, tone: "neutral", title: "Émettre la facture", customer: f.customer, doc: "Brouillon · " + quote(f.quote).no, detail: "Brouillon non émis", short: "Brouillon", amount: invMoney(f).total, cta: "Émettre la facture", href: `#/factures/${f.id}`, ref: f.id }));
    // Follow-up fields: priority, follow-up status, next date and when-bucket.
    const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
    out.forEach((a) => {
      const fu = followups[a.ref] || {};
      a.next = a.kind === "relance" ? (fu.next && fu.next > TODAY ? fu.next : TODAY)
        : a.kind === "cheque" ? payments.find((p) => p.id === a.ref).expected
        : a.kind === "decision" ? (() => { const d = addDays(quote(a.ref).sentOn, 7); return d < TODAY ? TODAY : d; })()
        : TODAY;
      a.prio = a.kind === "relance" || a.kind === "rejet" || (a.kind === "cheque" && a.next <= TODAY) ? ["Haute", "fault"] : a.kind === "cheque" ? ["Basse", "neutral"] : ["Moyenne", "pending"];
      a.follow = a.kind === "relance" ? fu.status || "Nouveau" : a.kind === "decision" ? "Sans réponse" : a.kind === "cheque" ? "En attente" : a.kind === "rejet" ? "À contacter" : "À faire";
      a.promise = fu.promise || null;
      a.bucket = a.next <= TODAY ? "today" : a.next <= addDays(TODAY, 7) ? "week" : "later";
    });
    return out.sort((a, b) => a.rank - b.rank);
  };

  // One money selector for Home, Actions and Factures: "En retard" is always the full remaining amount of overdue invoices.
  const money = () => {
    const inDec = (d) => d && d.startsWith("2026-12");
    const collected = sum(payments.filter((p) => p.state === "collected" && inDec(p.collectedOn || p.date)));
    const pend = payments.filter((p) => p.state === "pending");
    const issued = invoices.filter((f) => f.state === "issued").map((f) => ({ f, m: invMoney(f) })).filter((x) => x.m.rest > 0);
    const late = issued.filter((x) => x.f.due < TODAY);
    const overdue = r3(late.reduce((s, x) => s + x.m.rest, 0));
    const overduePending = r3(late.reduce((s, x) => s + x.m.pending, 0));
    // Bar split: uncovered overdue, uncovered not yet due, and pending instruments, so the parts add up to "Reste à payer".
    const lateUncovered = r3(late.reduce((s, x) => s + x.m.uncovered, 0));
    const notDue = r3(issued.filter((x) => x.f.due >= TODAY).reduce((s, x) => s + x.m.uncovered, 0));
    const toInv = quotes.filter((q) => q.status === "accepted" && !q.parent && q.stage === "done" && !invoiceOf(q));
    const last = cashHistory[cashHistory.length - 1];
    return {
      collected, prevMonth: last.m, prev: last.v, pending: sum(pend), pendingCount: pend.length, overdue, overduePending, overdueCount: late.length, lateUncovered, notDue,
      toInvoice: r3(toInv.reduce((s, q) => s + contract(q) - sum(quotePayments(q).filter((p) => p.state === "collected")), 0)), toInvoiceCount: toInv.length,
      cash: [...cashHistory, { m: "Déc.", v: collected, current: true }],
    };
  };

  window.D = { TODAY, tnd, tndParts, r3, dfmt, days, customers, products, quotes, invoices, payments, notes, followups, events, company, team,
    cust, quote, invoice, lineTotal, totals, amendments, scope, contract, openAmendment, advanceRequested, quotePayments, sum, invoiceOf, invPayments, invMoney, invStatus,
    QS, STAGES, PS, UNITS, dims, nextStep, actions, money };
})();
