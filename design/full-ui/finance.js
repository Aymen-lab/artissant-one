// Factures, Paiements, Bons de livraison, Catalogue, Paramètres and payment dialogs.
const BLS = { draft: ["Brouillon", "ghost"], delivered: ["Livré", "ok"], cancelled: ["Annulé", "neutral"] };

function invoiceTable(list, empty) {
  return `<table class="tbl"><thead><tr><th>Facture / client</th><th class="m-hide">Date</th><th class="m-hide">Échéance</th><th class="r m-hide">Total TTC</th><th class="r m-hide">Payé</th><th class="r">Reste à payer</th><th class="m-hide">État</th></tr></thead><tbody>${list.map((f) => { const c = D.cust(f.customer), m = D.invMoney(f), s = D.invStatus(f); return `
    <tr class="row" tabindex="0" data-href="#/factures/${f.id}"><td><div class="cust">${logo(c)}<div>${f.no || "Brouillon · " + D.quote(f.quote).no}<small>${esc(c.name)}</small><span class="m-only m-sub">${st(s)}</span></div></div></td>
    <td class="m-hide doc">${D.dfmt(f.date)}</td><td class="m-hide doc" style="${s[0] === "En retard" ? "color:var(--late)" : ""}">${D.dfmt(f.due)}</td><td class="r m-hide num">${D.tnd(m.total)}</td><td class="r m-hide num" style="color:var(--in)">${D.tnd(m.paid)}</td>
    <td class="amt num">${D.tnd(m.rest)}${m.pending ? `<small class="muted" style="display:block;font-weight:400">dont ${D.tnd(m.pending)} en attente</small>` : ""}</td><td class="m-hide">${st(s)}</td></tr>`; }).join("") || `<tr><td colspan="7" class="empty">${empty}</td></tr>`}</tbody></table>`;
}
route(/^\/factures$/, () => {
  const f = current.q.get("f") || "all", all = D.invoices;
  const F = [["all", "Toutes", (x) => x.state !== "cancelled"], ["draft", "Brouillons", (x) => x.state === "draft"], ["sent", "Envoyées", (x) => D.invStatus(x)[0] === "Envoyée"], ["partial", "Paiement partiel", (x) => D.invStatus(x)[0] === "Paiement partiel"], ["paid", "Payées", (x) => D.invStatus(x)[0] === "Payée"], ["late", "En retard", (x) => D.invStatus(x)[0] === "En retard"], ["cancelled", "Annulées", (x) => x.state === "cancelled"]];
  const issued = all.filter((x) => x.state === "issued"), M = D.money();
  return {
    title: "Factures",
    bar: crumb([["Factures"]]) + barActions(`<a class="btn" href="#/devis?f=accepted">Devis acceptés</a><button class="btn btn-dark" data-do="pay-any">${ic("banknote")}Enregistrer un paiement</button>`),
    html: `<div class="head"><div><h1>Factures</h1><p class="sub">Les factures finales et leur encaissement.</p></div></div>
      <section class="kpis" aria-label="Résumé">${kpi("Reste à payer", money(D.sum(issued, (x) => D.invMoney(x).rest)), "var(--info)")}${kpi("En retard", money(M.overdue), "var(--late)", M.overduePending ? `dont ${D.tnd(M.overduePending)} en attente` : "")}${kpi("Encaissé ce mois", money(M.collected), "var(--in)")}${kpi("Factures payées", issued.filter((x) => D.invStatus(x)[0] === "Payée").length, "var(--muted)")}</section>
      ${tabs(F.map(([k, l, fn]) => [k, l, all.filter(fn).length]), f, "ff")}
      <div style="margin-top:6px">${invoiceTable(all.filter(F.find((x) => x[0] === f)[2]), "Aucune facture dans cette catégorie.")}</div>`,
    after() { $$("[data-ff]").forEach((b) => (b.onclick = () => go(`#/factures?f=${b.dataset.ff}`))); },
  };
}, "factures");

route(/^\/factures\/(f\w+)$/, (id) => {
  const f = D.invoice(id); if (!f) return { title: "Facture introuvable", html: `<h1>Facture introuvable</h1>` };
  const q = D.quote(f.quote), sc = D.scope(q), c = D.cust(f.customer), m = D.invMoney(f), s = D.invStatus(f), tab = current.q.get("t") || "apercu", ps = D.invPayments(f);
  const draft = f.state === "draft";
  const actions = draft ? `<button class="btn btn-danger" data-do="cancel-draft" data-id="${f.id}">Abandonner ce brouillon</button><button class="btn btn-dark" data-do="issue" data-id="${f.id}">${ic("file-check")}Émettre la facture</button>`
    : f.state === "cancelled" ? "" : `${s[0] === "En retard" ? `<button class="btn" data-do="relance" data-id="${f.id}">${ic("message-circle")}Relancer la facture</button>` : ""}${m.rest > 0 ? `<button class="btn btn-dark" data-do="pay-invoice" data-id="${f.id}">${ic("banknote")}Encaisser</button>` : ""}`;
  const bar = (v) => `<div class="moneybar" aria-hidden="true"><i style="flex:${m.paid || 0.0001};background:var(--in)"></i><i style="flex:${m.pending || 0.0001};background:var(--pend-mark)"></i><i style="flex:${m.uncovered || 0.0001};background:${s[0] === "En retard" ? "var(--late)" : "#E5E5E5"}"></i></div>`;
  const summary = `<div class="mcard card-pad"><div class="card-h"><h2>${draft ? "Montant du brouillon" : "Total facture"}</h2>${st(s)}</div><div style="font-size:24px;font-weight:700;letter-spacing:-.02em" class="num">${money(m.total)}</div>${bar()}
      <div class="mrow"><span><i class="dot" style="background:var(--in)"></i>Déjà encaissé</span><b class="num">${D.tnd(m.paid)}</b></div><div class="mrow"><span><i class="dot" style="background:var(--pend-mark)"></i>En attente</span><b class="num">${D.tnd(m.pending)}</b></div>
      <div class="mrow"><span><i class="dot" style="background:${s[0] === "En retard" ? "var(--late)" : "#D4D4D4"}"></i>Non couvert</span><b class="num">${D.tnd(m.uncovered)}</b></div>
      <div class="mrow" style="border-top:1px solid var(--line);margin-top:6px;padding-top:10px"><span style="color:var(--ink);font-weight:600">Reste à payer</span><b class="num">${D.tnd(m.rest)} TND</b></div></div>`;
  const doc = `<div class="paper" style="${draft ? "background:repeating-linear-gradient(135deg,#fff 0 22px,#FCFCFC 22px 23px)" : ""}">
    <div class="paper-h"><div><b>${esc(D.company.legal || D.company.name)}</b><div class="muted">${esc(D.company.address)}<br>MF ${D.company.mf || "—"}</div></div><div style="text-align:end"><b>${draft ? "Facture · brouillon non émis" : "Facture " + f.no}</b><div class="muted">Date : ${D.dfmt(f.date)}<br>Échéance : ${D.dfmt(f.due)}<br>Devis : ${q.no}</div></div></div>
    <div style="margin:20px 0"><div class="muted">Facturé à</div><b>${esc(c.legal || c.name)}</b><div>${esc(c.address)}${c.mf ? `<br>MF ${esc(c.mf)}` : ""}</div></div>
    <table class="tbl lines"><thead><tr><th>Désignation</th><th class="m-hide">Dimensions</th><th class="r">Quantité</th><th class="r">Total</th></tr></thead><tbody>${sc.lines.map((l) => `<tr><td class="desc"><b>${esc(l.d)}</b><span>${D.UNITS[l.unit]}</span></td><td class="m-hide doc">${D.dims(l)}</td><td class="r num">${l.q}</td><td class="amt num">${D.tnd(D.lineTotal(l))}</td></tr>`).join("")}</tbody></table>
    ${(() => { const t = D.totals(sc); return `<div class="totals num"><div><span>Total HT</span><span>${D.tnd(t.ht)}</span></div><div><span>TVA ${sc.vat} %</span><span>${D.tnd(t.vat)}</span></div><div class="t"><span>Total TTC</span><span>${D.tnd(t.ttc)}</span></div><div><span>Acomptes déduits</span><span>− ${D.tnd(m.advances)}</span></div><div style="font-weight:700"><span>Net à payer après acomptes</span><span>${D.tnd(t.ttc - m.advances)} TND</span></div></div>`; })()}</div>`;
  const body = {
    apercu: `<div class="grid-2"><div class="stack">
        ${draft ? `<div class="banner warn" style="margin-top:0">${ic("info")}<div class="grow"><b>Brouillon · non émise</b>Vérifiez le contenu puis émettez la facture : elle reçoit alors son numéro et ne peut plus être modifiée.</div></div>` : ""}
        ${s[0] === "En retard" ? `<div class="banner fault" style="margin-top:0">${ic("circle-alert")}<div class="grow"><b>En retard de ${D.days(f.due)} jours</b>${D.followups[f.id]?.status ? `Suivi : ${D.followups[f.id].status}${D.followups[f.id].promise ? ` · promesse le ${D.dfmt(D.followups[f.id].promise)}` : ""}` : "Aucune relance enregistrée."}</div><button class="btn" data-do="relance" data-id="${f.id}">Relancer</button></div>` : ""}
        <div class="mcard card-pad"><h2 style="margin-bottom:10px">Paiements</h2>${paymentTable(ps)}</div></div>
      <div class="stack">${summary}<div class="mcard card-pad"><div class="card-h"><h2>Client</h2><a class="link" href="#/clients/${c.id}">Ouvrir</a></div><div class="cust">${logo(c, true)}<div>${esc(c.name)}<small>${c.phone}</small></div></div><dl class="dl" style="margin-top:12px"><div><dt>Devis lié</dt><dd><a class="link" href="#/devis/${q.id}">${q.no}</a></dd></div>${f.sentBy ? `<div><dt>Envoyée par</dt><dd>${f.sentBy}</dd></div>` : ""}</dl></div></div></div>`,
    facture: `<div class="section-t" style="margin-top:20px"><span class="muted">${draft ? "Aperçu du brouillon : le numéro est attribué à l'émission" : "Document émis : contenu figé"}</span><div class="head-actions"><a class="btn" href="#/parametres/documents">${ic("settings")}Mise en page</a><button class="btn" data-do="print" data-doc="f:${f.id}">${ic("printer")}Imprimer / PDF</button></div></div>${docSheet(docModel("f", f.id))}`,
    paiements: `<div style="margin-top:12px">${paymentTable(ps)}</div>`,
    docs: `<table class="tbl" style="margin-top:12px"><tbody><tr class="row" data-href="#/devis/${q.id}" tabindex="0"><td>${ic("file-text")} Devis ${q.no}</td><td>${st(D.QS[q.status])}</td><td class="amt num">${D.tnd(D.totals(q).ttc)}</td></tr>${D.amendments(q).map((a) => `<tr class="row" data-href="#/devis/${q.id}?t=devis" tabindex="0"><td>${ic("git-branch")} Avenant ${a.no}</td><td>${st(D.QS[a.status])}</td><td class="amt num">${D.tnd(D.totals(a).ttc)}</td></tr>`).join("")}${D.notes.filter((b) => b.quote === q.id).map((b) => `<tr class="row" data-href="#/livraisons/${b.id}" tabindex="0"><td>${ic("truck")} Bon ${b.no}</td><td>${st(BLS[b.state])}</td><td class="r doc">${D.dfmt(b.date)}</td></tr>`).join("")}</tbody></table>`,
  }[tab];
  return {
    title: f.no || "Brouillon de facture",
    bar: crumb([["Factures", "#/factures"], [f.no || "Brouillon"]]) + barActions(`<button class="btn" data-do="print">${ic("printer")}Imprimer / PDF</button>`),
    html: `<div class="dhead"><div class="dtitle">${logo(c, true)}<div><h1>${f.no || "Brouillon de facture"}</h1><div class="meta">${st(s)}<a class="link" href="#/clients/${c.id}">${esc(c.name)}</a><span>·</span><span>${esc(q.project)}</span></div></div></div><div class="head-actions">${actions}</div></div>
      ${tabs([["apercu", "Aperçu"], ["facture", "Facture"], ["paiements", "Paiements", ps.length], ["docs", "Documents liés"]], tab, "itab")}${body}`,
    after() { $$("[data-itab]").forEach((b) => (b.onclick = () => go(`#/factures/${f.id}?t=${b.dataset.itab}`))); },
  };
}, "factures");

ACT["cancel-draft"] = (el) => { const f = D.invoice(el.dataset.id); drawer({ title: "Abandonner ce brouillon ?", body: `<p style="margin:0">Le brouillon est supprimé. Aucun numéro de facture n'a été utilisé. Vous pourrez en préparer un nouveau depuis le devis.</p>`, foot: `<button class="btn" data-do="close">Garder</button><button class="btn btn-dark" id="ok">Abandonner le brouillon</button>`, onOpen() { $("#ok").onclick = () => { D.invoices.splice(D.invoices.indexOf(f), 1); closeDrawer(); toast("Brouillon abandonné"); go(`#/devis/${f.quote}?t=finance`); }; } }); };
ACT["issue"] = (el) => {
  const f = D.invoice(el.dataset.id), q = D.quote(f.quote), c = D.cust(f.customer), m = D.invMoney(f);
  // Company data is completed in Paramètres; the customer's type and MF can be completed here, so the check reruns on every change.
  const company = [!D.company.legal && "Raison sociale de l'entreprise", !D.company.mf && "Matricule fiscal de l'entreprise"].filter(Boolean);
  const early = q.stage !== "done" && q.stage !== "invoiced";
  drawer({ title: "Émettre la facture finale ?", body: `
      <dl class="dl"><div><dt>Total TTC</dt><dd class="num">${D.tnd(m.total)} TND</dd></div><div><dt>Acomptes encaissés déduits</dt><dd class="num">− ${D.tnd(m.advances)}</dd></div><div><dt>En attente (non déduits)</dt><dd class="num">${D.tnd(m.pending)}</dd></div><div><dt><b style="color:var(--ink)">Net à payer après acomptes</b></dt><dd class="num"><b>${D.tnd(m.total - m.advances)} TND</b></dd></div></dl>
      ${!c.type ? `<div class="field" style="margin-top:16px"><span class="flabel">Type de client *</span>${seg("ct", [["particulier", "Particulier"], ["entreprise", "Entreprise"]], "")}<span class="hint">Obligatoire pour émettre. Enregistré sur la fiche de ${esc(c.name)}.</span></div>` : ""}
      <div id="mfF" class="form" style="margin-top:16px" hidden><div class="row-2">${field("Raison sociale du client", inp("iLegal", c.legal || ""))}<div class="field"><label for="iMf">Matricule fiscal du client *</label>${inp("iMf", c.mf || "", 'placeholder="1234567/A/M/000"')}<span class="hint">Obligatoire pour une entreprise. Enregistré sur la fiche client.</span></div></div></div>
      ${company.length ? `<div class="banner fault">${ic("circle-alert")}<div class="grow"><b>Informations de votre entreprise manquantes</b><ul style="margin:6px 0 0;padding-inline-start:18px">${company.map((x) => `<li>${x}</li>`).join("")}</ul></div><a class="btn" href="#/parametres">Compléter dans Paramètres</a></div>` : ""}
      ${early ? `<label class="check" style="margin-top:16px"><input type="checkbox" id="early"><span>Le travail n'est pas encore enregistré comme réalisé. Je confirme facturer avant la réalisation.</span></label>` : ""}
      <p class="muted" style="margin:16px 0 0;font-size:13px">Après émission, la facture reçoit son numéro et son contenu est figé.</p>`,
    foot: `<button class="btn" data-do="close">Annuler</button><button class="btn btn-dark" id="ok">Émettre</button>`,
    onOpen(d) {
      const type = () => c.type || segVal("ct", d);
      const check = () => {
        const ent = type() === "entreprise"; $("#mfF").hidden = !(ent && !c.mf);
        $("#ok").disabled = company.length > 0 || !type() || (ent && !c.mf && !$("#iMf").value.trim()) || (early && !$("#early").checked);
      };
      d.onchange = d.oninput = check; check();
      $("#ok").onclick = () => {
        if (!c.type) c.type = type();
        if (c.type === "entreprise" && !c.mf) Object.assign(c, { mf: $("#iMf").value.trim(), legal: $("#iLegal").value.trim() || c.legal });
        const n = Math.max(...D.invoices.filter((x) => x.no).map((x) => +x.no.slice(-4))) + 1;
        Object.assign(f, { state: "issued", no: "FAC-26-" + n, date: D.TODAY, snap: { doc: { ...D.company.doc }, company: { ...D.company } } }); q.stage = "invoiced";
        D.events.unshift({ at: "2026-12-01T10:00", what: "Facture émise", ref: f.id, detail: f.no, icon: "file-check" });
        closeDrawer(); toast(`Facture ${f.no} émise`); render();
      };
    } });
};

// ---- Payments ------------------------------------------------------------------
// Payment cap: contract (or invoice) total minus collected minus pending instruments.
const payBase = (q, f) => f ? D.invMoney(f) : (() => { const ps = D.quotePayments(q), ct = D.contract(q); const coll = D.sum(ps.filter((p) => p.state === "collected")), pend = D.sum(ps.filter((p) => p.state === "pending")); return { total: ct, paid: coll, pending: pend, rest: D.r3(ct - coll) }; })();
const payCap = (q, f) => { const b = payBase(q, f); return D.r3(b.total - b.paid - b.pending); };
function paymentForm({ title, quote: q, invoice: f, kind }) {
  const c = D.cust(q.customer);
  const base = payBase(q, f);
  const cap = payCap(q, f);
  const sugg = kind === "acompte" ? Math.min(cap, Math.max(0, D.advanceRequested(D.scope(q)) - D.sum(D.quotePayments(q).filter((p) => p.kind === "acompte" && p.state !== "rejected")))) : cap;
  drawer({ title, body: `<div class="cust" style="margin-bottom:14px">${logo(c)}<div>${esc(c.name)}<small>${f ? f.no || "Brouillon" : q.no} · non couvert ${D.tnd(cap)} TND</small></div></div>
      <div class="form"><div class="field"><span class="flabel">Mode de paiement</span>${seg("pm", ["Espèces", "Chèque", "Virement", "Traite", "Carte", "Autre"], "Espèces")}</div>
      <div class="field"><label for="pa">Montant (TND)</label><input class="inp num" id="pa" inputmode="decimal" value="${sugg > 0 ? D.tnd(sugg).replace(/\s/g, "") : ""}" autofocus>
        <div style="display:flex;gap:6px"><button type="button" class="chip" id="qAll">Tout le non couvert</button><button type="button" class="chip" id="qHalf">50 % du total</button></div><span class="err" id="paErr" hidden></span></div>
      <div class="row-2">${field("Reçu le", inp("pd", D.TODAY, 'type="date"'))}<div class="field" id="expF" hidden><label for="pe">Encaissement prévu *</label>${inp("pe", "", 'type="date"')}<span class="err" id="peErr" hidden>Indiquez la date d'encaissement prévue.</span></div></div>
      <div class="row-2" id="instF" hidden>${field("N° de chèque/traite", inp("pr", "", 'inputmode="numeric"'))}${field("Banque", inp("pb", "", 'placeholder="BIAT, STB, Attijari…"'))}</div>
      ${field("Note (optionnel)", inp("pn"))}
      <p class="hint muted" id="pHint" style="margin:0;font-size:12.5px">Espèces, virement et carte comptent comme encaissés tout de suite.</p></div>`,
    foot: `<button class="btn" data-do="close">Annuler</button><button class="btn btn-dark" id="ok">Enregistrer</button>`,
    onOpen(d) {
      const num = () => parseFloat($("#pa").value.replace(/\s/g, "").replace(",", ".")) || 0;
      const inst = () => { const v = ["Chèque", "Traite"].includes(segVal("pm", d)); $("#expF").hidden = !v; $("#instF").hidden = !v; $("#pHint").textContent = v ? "Un chèque ou une traite reste « en attente » jusqu'à la confirmation de l'encaissement." : "Espèces, virement et carte comptent comme encaissés tout de suite."; };
      $("[data-seg=pm]", d).addEventListener("change", inst); inst();
      $("#qAll").onclick = () => ($("#pa").value = D.tnd(cap).replace(/\s/g, "")); $("#qHalf").onclick = () => ($("#pa").value = D.tnd(Math.min(cap, D.r3(base.total / 2))).replace(/\s/g, ""));
      $("#ok").onclick = () => {
        const a = num(), meth = segVal("pm", d), inI = ["Chèque", "Traite"].includes(meth), e = $("#paErr");
        e.hidden = true; $("#peErr").hidden = true;
        if (a <= 0) { e.textContent = "Indiquez un montant."; e.hidden = false; return; }
        if (a > cap + 0.0005) { e.textContent = `Le montant dépasse le montant non couvert (${D.tnd(cap)} TND, chèques et traites en attente déjà déduits).`; e.hidden = false; return; }
        if (inI && !$("#pe").value) { $("#peErr").hidden = false; return; }
        D.payments.push({ id: "pm" + Date.now() % 100000, invoice: f?.id || null, quote: q.id, amount: D.r3(a), method: meth, date: $("#pd").value, expected: $("#pe").value, ref: $("#pr").value, bank: $("#pb").value, state: inI ? "pending" : "collected", kind, note: $("#pn").value });
        D.events.unshift({ at: "2026-12-01T10:00", what: inI ? `${meth} reçu` : "Paiement encaissé", ref: f?.id || q.id, detail: `${meth} · ${D.tnd(a)} TND`, icon: "banknote" });
        closeDrawer(); toast(inI ? `${meth} enregistré · en attente d'encaissement` : "Paiement encaissé"); render();
      };
    } });
}
ACT["pay-invoice"] = (el) => { const f = D.invoice(el.dataset.id); paymentForm({ title: "Enregistrer un paiement", quote: D.quote(f.quote), invoice: f, kind: "paiement" }); };
ACT["pay-advance"] = (el) => paymentForm({ title: "Enregistrer un acompte", quote: D.quote(el.dataset.id), kind: "acompte" });
ACT["pay-any"] = () => {
  const open = [...D.invoices.filter((f) => f.state === "issued" && D.invMoney(f).rest > D.invMoney(f).pending).map((f) => ["f", f.id, f.no, D.cust(f.customer).name, D.invMoney(f).rest - D.invMoney(f).pending]),
    ...D.quotes.filter((q) => q.status === "accepted" && !q.parent && !D.invoiceOf(q)).map((q) => { const ps = D.quotePayments(q); return ["q", q.id, q.no + " · acompte", D.cust(q.customer).name, D.contract(q) - D.sum(ps.filter((p) => p.state !== "rejected" && p.state !== "voided"))]; }).filter((x) => x[4] > 0)];
  drawer({ title: "Enregistrer un paiement", body: `<p class="muted" style="margin:0 0 12px">Pour quelle facture ou quel devis ?</p>${open.map(([k, id, no, name, rest]) => `<button class="btn" style="width:100%;justify-content:space-between;height:auto;min-height:52px;margin-bottom:6px;text-align:start" data-k="${k}" data-id="${id}"><span>${esc(name)}<small class="muted" style="display:block">${no}</small></span><span class="num">non couvert ${D.tnd(rest)}</span></button>`).join("") || `<p class="empty" style="margin:0">Aucune facture ni aucun devis accepté n'attend de paiement.</p><a class="btn" href="#/devis?f=accepted" style="margin-top:12px">Voir les devis acceptés</a>`}`,
    onOpen(d) { $("#dBody").onclick = (e) => { const b = e.target.closest("[data-k]"); if (!b) return; b.dataset.k === "f" ? ACT["pay-invoice"]({ dataset: { id: b.dataset.id } }) : ACT["pay-advance"]({ dataset: { id: b.dataset.id } }); }; } });
};
// Collected money is final only after confirmation; the received date stays, the collection date is added. Undo for 6 s.
ACT["collect"] = (el) => { const p = D.payments.find((x) => x.id === el.dataset.id); p.state = "collected"; p.collectedOn = D.TODAY;
  const ev = { at: "2026-12-01T10:00", what: `${p.method} encaissé${p.method === "Traite" ? "e" : ""}`, ref: p.invoice || p.quote, detail: `${p.bank} n° ${p.ref} · ${D.tnd(p.amount)} TND`, icon: "circle-check" }; D.events.unshift(ev); render();
  toast(`${p.method} encaissé${p.method === "Traite" ? "e" : ""} · ${D.tnd(p.amount)} TND`, () => { p.state = "pending"; delete p.collectedOn; D.events.splice(D.events.indexOf(ev), 1); render(); toast("Encaissement annulé"); }); };
const instr = (p) => (p.method === "Traite" ? { the: "la traite", rej: "rejetée" } : { the: "le chèque", rej: "rejeté" });
ACT["reject"] = (el) => { const p = D.payments.find((x) => x.id === el.dataset.id), w = instr(p);
  drawer({ title: `Marquer ${w.the} comme ${w.rej}`, body: `<p style="margin:0 0 12px">${p.bank} n° ${p.ref} · <b class="num">${D.tnd(p.amount)} TND</b>. Le montant revient en « non couvert » et une action « contacter le client » est créée.</p>${field("Motif", inp("rj", "Provision insuffisante", "autofocus"))}`, foot: `<button class="btn" data-do="close">Annuler</button><button class="btn btn-danger" id="ok">Marquer ${w.rej}</button>`,
    onOpen() { $("#ok").onclick = () => { p.state = "rejected"; p.note = $("#rj").value; p.rejectedOn = D.TODAY; D.events.unshift({ at: "2026-12-01T10:00", what: `${p.method} ${w.rej}`, ref: p.invoice || p.quote, detail: p.note, icon: "circle-x" }); closeDrawer(); toast(`${p.method} ${w.rej} · action créée`); render(); }; } }); };
// A correction voids the entry (kept in history) and can re-enter amount, method and date. The replacement keeps the original state unless the method changes the rule.
ACT["correct"] = (el) => { const p = D.payments.find((x) => x.id === el.dataset.id), q = D.quote(p.quote), f = p.invoice && D.invoice(p.invoice);
  const cap = D.r3(payCap(q, f) + p.amount);
  drawer({ title: "Corriger le paiement", body: `<p style="margin:0 0 12px">La saisie de ${D.tnd(p.amount)} TND (${p.method}, ${D.PS[p.state][0].toLowerCase()}) est annulée et reste visible dans l'historique.</p><div class="form"><div class="field"><label for="cm">Motif de la correction *</label>${inp("cm", "", "autofocus")}<span class="err" id="cmErr" hidden>Indiquez le motif.</span></div>
      <label class="check"><input type="checkbox" id="cr" checked><span>Ressaisir le bon paiement</span></label>
      <div id="crF" class="form"><div class="field"><span class="flabel">Mode de paiement</span>${seg("cmth", ["Espèces", "Chèque", "Virement", "Traite", "Carte", "Autre"], p.method)}</div>
        <div class="row-2"><div class="field"><label for="ca">Montant correct (TND)</label>${inp("ca", D.tnd(p.amount).replace(/\s/g, ""), 'inputmode="decimal"')}<span class="err" id="caErr" hidden></span></div>${field("Reçu le", inp("cd", p.date, 'type="date"'))}</div></div></div>`,
    foot: `<button class="btn" data-do="close">Annuler</button><button class="btn btn-dark" id="ok">Corriger</button>`,
    onOpen(d) { $("#cr").onchange = () => ($("#crF").hidden = !$("#cr").checked); $("#ok").onclick = () => {
      if (!$("#cm").value.trim()) { $("#cmErr").hidden = false; return; }
      const a = parseFloat($("#ca").value.replace(/\s/g, "").replace(",", ".")) || 0, meth = segVal("cmth", d), inI = ["Chèque", "Traite"].includes(meth);
      if ($("#cr").checked && (a <= 0 || a > cap + 0.0005)) { $("#caErr").textContent = a <= 0 ? "Indiquez un montant." : `Maximum ${D.tnd(cap)} TND pour ce dossier.`; $("#caErr").hidden = false; return; }
      const was = p.state; p.state = "voided"; p.note = $("#cm").value;
      if ($("#cr").checked) D.payments.push({ ...p, id: "pm" + Date.now() % 100000, amount: D.r3(a), method: meth, date: $("#cd").value, state: inI ? was : "collected", note: "Correction de " + p.id });
      D.events.unshift({ at: "2026-12-01T10:00", what: "Paiement corrigé", ref: p.invoice || p.quote, detail: $("#cm").value, icon: "rotate-ccw" });
      closeDrawer(); toast("Paiement corrigé"); render(); }; } }); };

route(/^\/paiements$/, () => {
  const f = current.q.get("f") || "all";
  const F = [["all", "Tous", () => true], ["collected", "Encaissés", (p) => p.state === "collected"], ["pending", "En attente", (p) => p.state === "pending"], ["rejected", "Rejetés", (p) => p.state === "rejected"], ["voided", "Corrigés", (p) => p.state === "voided"]];
  const list = D.payments.filter(F.find((x) => x[0] === f)[2]).sort((a, b) => b.date.localeCompare(a.date)), M = D.money();
  return {
    title: "Paiements",
    bar: crumb([["Paiements"]]) + barActions(`<button class="btn btn-dark" data-do="pay-any">${ic("plus")}Enregistrer un paiement</button>`),
    html: `<div class="head"><div><h1>Paiements</h1><p class="sub">Espèces, virements, chèques et traites. Seul l'argent encaissé compte comme payé.</p></div></div>
      <section class="kpis" aria-label="Résumé">${kpi("Encaissé en décembre", money(M.collected), "var(--in)")}${kpi("Chèques et traites en attente", money(M.pending), "var(--pend-mark)", `${M.pendingCount} instruments`)}${kpi("Encaissement prévu aujourd'hui", D.payments.filter((p) => p.state === "pending" && p.expected <= D.TODAY).length, "var(--ink)")}${kpi("Rejetés", D.payments.filter((p) => p.state === "rejected").length, "var(--late)")}</section>
      ${tabs(F.map(([k, l, fn]) => [k, l, D.payments.filter(fn).length]), f, "pf")}
      <div style="margin-top:6px">${paymentTable(list, { customer: true })}</div>`,
    after() { $$("[data-pf]").forEach((b) => (b.onclick = () => go(`#/paiements?f=${b.dataset.pf}`))); },
  };
}, "paiements");

// ---- Bons de livraison -------------------------------------------------------------
route(/^\/livraisons$/, () => ({
  title: "Bons de livraison",
  bar: crumb([["Bons de livraison"]]) + defaultActions,
  html: `<div class="head"><div><h1>Bons de livraison</h1><p class="sub">Livraisons et poses créées depuis un devis accepté ou une facture.</p></div></div>
    <table class="tbl" style="margin-top:22px"><thead><tr><th>Bon / client</th><th class="m-hide">Devis</th><th class="m-hide">Date</th><th>État</th></tr></thead><tbody>${D.notes.map((b) => { const c = D.cust(b.customer); return `<tr class="row" tabindex="0" data-href="#/livraisons/${b.id}"><td>${custCell(c, b.no)}</td><td class="m-hide doc">${D.quote(b.quote).no}${b.invoice ? " · " + D.invoice(b.invoice).no : ""}</td><td class="m-hide doc">${D.dfmt(b.date)}</td><td>${st(BLS[b.state])}</td></tr>`; }).join("")}</tbody></table>`,
}), "livraisons");
route(/^\/livraisons\/(bl\w+)$/, (id) => {
  const b = D.notes.find((x) => x.id === id), q = D.quote(b.quote), sc = D.scope(q), c = D.cust(b.customer);
  return {
    title: b.no,
    bar: crumb([["Bons de livraison", "#/livraisons"], [b.no]]) + barActions(`<button class="btn" data-do="print">${ic("printer")}Imprimer</button>`),
    html: `<div class="dhead"><div class="dtitle">${logo(c, true)}<div><h1>${b.no}</h1><div class="meta">${st(BLS[b.state])}<a class="link" href="#/devis/${q.id}">${q.no}</a><span>·</span>${esc(c.name)}</div></div></div>
        <div class="head-actions">${b.state === "draft" ? `<button class="btn" data-do="cancel-bl" data-id="${b.id}">Annuler le bon</button><button class="btn btn-dark" data-do="deliver" data-id="${b.id}">${ic("truck")}Marquer comme livré</button>` : ""}</div></div>
      <div class="grid-2"><div class="paper"><div class="paper-h"><div><b>${esc(D.company.name)}</b><div class="muted">${esc(D.company.address)}</div></div><div style="text-align:end"><b>Bon de livraison / pose ${b.no}</b><div class="muted">${D.dfmt(b.date)}</div></div></div>
        <div style="margin:18px 0"><div class="muted">Adresse de livraison</div><b>${esc(c.name)}</b><div>${esc(b.address)}</div></div>
        <table class="tbl lines"><thead><tr><th>Description</th><th class="m-hide">Dimensions</th><th class="r">Quantité livrée</th><th class="m-hide">Unité</th></tr></thead><tbody>${sc.lines.map((l) => `<tr><td class="desc"><b>${esc(l.d)}</b></td><td class="m-hide doc">${D.dims(l)}</td><td class="r num">${l.q}</td><td class="m-hide">${D.UNITS[l.unit]}</td></tr>`).join("")}</tbody></table>
        ${b.state === "delivered" ? `<p style="margin:18px 0 0">Reçu par : <b>${esc(b.by)}</b></p>` : ""}</div>
      <div class="mcard card-pad"><h2 style="margin-bottom:8px">Liens</h2><dl class="dl"><div><dt>Devis</dt><dd><a class="link" href="#/devis/${q.id}">${q.no}</a></dd></div><div><dt>Facture</dt><dd>${b.invoice ? `<a class="link" href="#/factures/${b.invoice}">${D.invoice(b.invoice).no}</a>` : "—"}</dd></div></dl></div></div>`,
  };
}, "livraisons");
ACT["deliver"] = (el) => { const b = D.notes.find((x) => x.id === el.dataset.id); drawer({ title: "Marquer comme livré", body: field("Reçu par", inp("rb", "", "autofocus")), foot: `<button class="btn" data-do="close">Annuler</button><button class="btn btn-dark" id="ok">Marquer comme livré</button>`, onOpen() { $("#ok").onclick = () => { b.state = "delivered"; b.by = $("#rb").value || "—"; closeDrawer(); toast("Bon marqué comme livré"); render(); }; } }); };
ACT["cancel-bl"] = (el) => { const b = D.notes.find((x) => x.id === el.dataset.id); drawer({ title: "Annuler le bon", body: field("Motif", inp("bm", "", "autofocus")), foot: `<button class="btn" data-do="close">Garder</button><button class="btn btn-dark" id="ok">Annuler le bon</button>`, onOpen() { $("#ok").onclick = () => { b.state = "cancelled"; closeDrawer(); toast("Bon annulé"); render(); }; } }); };
ACT["new-bl"] = (el) => { const q = D.quote(el.dataset.id), sc = D.scope(q);
  // Full-scope notes only (D11.3): the note lists the whole current contract; no partial quantities.
  drawer({ title: "Créer un bon de livraison / pose", wide: true, body: `<p class="muted" style="margin:0 0 12px">Le bon reprend toute la commande du contrat actuel${sc !== q ? ` (avenant ${sc.no})` : ""}.</p><table class="tbl"><thead><tr><th>Ligne</th><th class="m-hide">Dimensions</th><th class="r">Quantité</th></tr></thead><tbody>${sc.lines.map((l) => `<tr><td>${esc(l.d)}</td><td class="m-hide doc">${D.dims(l)}</td><td class="r num">${l.q}</td></tr>`).join("")}</tbody></table><div class="form" style="margin-top:16px">${field("Adresse de livraison", inp("ba", q.site))}${field("Notes", `<textarea class="inp"></textarea>`)}</div>`,
    foot: `<button class="btn" data-do="close">Annuler</button><button class="btn btn-dark" id="ok">Créer le bon</button>`,
    onOpen() { $("#ok").onclick = () => { const b = { id: "bl" + Date.now() % 100000, no: "BL-26-04" + (17 + D.notes.length), quote: q.id, invoice: D.invoiceOf(q)?.id || null, customer: q.customer, date: D.TODAY, state: "draft", address: $("#ba").value }; D.notes.push(b); closeDrawer(); toast(`Bon ${b.no} créé en brouillon`); render(); }; } }); };

// ---- Catalogue ---------------------------------------------------------------------
route(/^\/catalogue$/, () => {
  const f = current.q.get("f") || "all", F = [["all", "Tous", () => true], ["on", "Actifs", (p) => p.active], ["off", "Inactifs", (p) => !p.active]];
  return {
    title: "Catalogue",
    bar: crumb([["Paramètres", "#/parametres"], ["Catalogue"]]) + barActions(`<button class="btn btn-dark" data-do="new-product">${ic("plus")}Nouveau produit</button>`),
    html: `<div class="head"><div><h1>Catalogue</h1><p class="sub">Raccourcis pour les lignes de devis. Le prix reste modifiable dans chaque devis.</p></div></div>
      <section class="kpis" aria-label="Résumé">${kpi("Produits actifs", D.products.filter((p) => p.active).length, "var(--in)")}${kpi("Produits inactifs", D.products.filter((p) => !p.active).length, "var(--muted)")}${kpi("Type principal", "Fenêtre", "var(--ink)")}${kpi("Dernière mise à jour", "28 nov.", "var(--ink)")}</section>
      ${tabs(F.map(([k, l, fn]) => [k, l, D.products.filter(fn).length]), f, "cf")}
      <table class="tbl" style="margin-top:6px"><thead><tr><th>Produit</th><th class="m-hide">Type de produit</th><th class="m-hide">Unité</th><th class="r">Prix de base</th><th class="m-hide">Statut</th><th class="m-hide"><span class="sr">Actions</span></th></tr></thead><tbody>
      ${D.products.filter(F.find((x) => x[0] === f)[2]).map((p) => `<tr><td><div class="cust"><span class="logo" style="background:#F1F1F1;color:var(--ink-2)">${ic("package")}</span><div>${esc(p.name)}<span class="m-only m-sub">${p.type} · ${D.UNITS[p.unit]}</span></div></div></td><td class="m-hide">${p.type}</td><td class="m-hide">${D.UNITS[p.unit]}</td><td class="amt num">${D.tnd(p.price)}</td><td class="m-hide">${st(p.active ? ["Actif", "ok"] : ["Inactif", "neutral"])}</td>
        <td class="m-hide r"><button class="btn btn-ghost" data-do="edit-product" data-id="${p.id}">Modifier</button><button class="btn btn-ghost" data-do="toggle-product" data-id="${p.id}">${p.active ? "Désactiver" : "Activer"}</button></td></tr>`).join("")}</tbody></table>`,
    after() { $$("[data-cf]").forEach((b) => (b.onclick = () => go(`#/catalogue?f=${b.dataset.cf}`))); },
  };
}, "catalogue");
function productForm(p) {
  const isNew = !p; p = p || { name: "", type: "Fenêtre", unit: "m2", price: 0, active: true };
  drawer({ title: isNew ? "Nouveau produit" : "Modifier le produit", body: `<div class="form"><div class="field"><label for="pn">Désignation *</label>${inp("pn", p.name, "autofocus")}<span class="err" id="pnErr" hidden>La désignation est obligatoire.</span></div>
      ${field("Type de produit *", `<select class="inp" id="pt">${["Fenêtre", "Porte", "Porte-fenêtre", "Volet", "Moustiquaire", "Accessoire", "Pose", "Transport"].map((t) => `<option ${t === p.type ? "selected" : ""}>${t}</option>`).join("")}</select>`)}
      <div class="field"><span class="flabel">Unité de vente *</span>${seg("pu", Object.entries(D.UNITS).filter(([k]) => k !== "forfait" || p.unit === "forfait"), p.unit)}</div>${field("Prix de base", inp("pp", p.price, 'inputmode="decimal"'), "TND HT par unité")}
      <label class="check"><input type="checkbox" id="pa" ${p.active ? "checked" : ""}><span>Produit actif</span></label></div>`,
    foot: `<button class="btn" data-do="close">Annuler</button><button class="btn btn-dark" id="ok">Enregistrer le produit</button>`,
    onOpen(d) { $("#ok").onclick = () => { if (!$("#pn").value.trim()) { $("#pnErr").hidden = false; return; } Object.assign(p, { name: $("#pn").value.trim(), type: $("#pt").value, unit: segVal("pu", d), price: parseFloat($("#pp").value.replace(",", ".")) || 0, active: $("#pa").checked }); if (isNew) { p.id = "p" + Date.now() % 100000; D.products.push(p); } closeDrawer(); toast("Produit enregistré"); render(); }; } });
}
ACT["new-product"] = () => productForm();
ACT["edit-product"] = (el) => productForm(D.products.find((p) => p.id === el.dataset.id));
ACT["toggle-product"] = (el) => { const p = D.products.find((x) => x.id === el.dataset.id); p.active = !p.active; toast(p.active ? "Produit activé" : "Produit désactivé"); render(); };

// ---- Paramètres ---------------------------------------------------------------------
route(/^\/parametres$/, () => {
  const C = D.company;
  const missing = !C.legal || !C.mf;
  return {
    title: "Paramètres",
    bar: crumb([["Paramètres"]]),
    html: `<div class="head"><div><h1>Paramètres</h1><p class="sub">Entreprise, fiscalité et équipe.</p></div></div>
      ${missing ? `<div class="banner warn">${ic("info")}<div class="grow"><b>Profil incomplet pour la facturation</b>La raison sociale et le matricule fiscal sont nécessaires pour émettre une facture.</div></div>` : ""}
      <div class="grid-2"><div class="stack"><div class="mcard card-pad"><h2 style="margin-bottom:14px">Profil de l'entreprise</h2><div class="form">
        <div class="row-2">${field("Nom", inp("sn", C.name))}${field("Raison sociale (sur les factures)", inp("sl", C.legal, C.legal ? "" : 'style="border-color:var(--pend-mark)"'))}</div>
        <div class="row-2">${field("Téléphone", inp("sp", C.phone))}${field("E-mail", inp("se", C.email, 'type="email"'))}</div>
        ${field("Adresse", inp("sa", C.address))}
        <div class="row-2">${field("Matricule fiscal", inp("sm", C.mf, (C.mf ? "" : 'style="border-color:var(--pend-mark)" ') + 'placeholder="0000000/X/X/000"'))}${field("Devise", `<select class="inp" disabled><option>TND · dinar tunisien</option></select>`)}</div>
        <div class="row-2">${field("TVA par défaut (%)", inp("sv", C.vat, 'inputmode="decimal"'))}${field("Validité des devis (jours)", inp("sd", C.validity, 'inputmode="numeric"'))}</div>
        ${field("Conditions de paiement", `<textarea class="inp" id="st">${esc(C.terms)}</textarea>`)}
        <div><button class="btn btn-dark" id="sSave">Enregistrer le profil</button></div></div></div>
        <div class="mcard card-pad"><div class="card-h"><h2>Équipe</h2></div><table class="tbl"><tbody>${D.team.map((t) => `<tr><td><div class="cust"><span class="av">${t.name[0]}</span><div>${esc(t.name)}<small style="overflow-wrap:anywhere">${esc(t.email)}</small><span class="m-only m-sub">${t.role}</span></div></div></td><td class="m-hide">${st([t.role, "neutral"])}</td><td class="r">${t.role === "Propriétaire" ? "" : `<button class="btn btn-ghost btn-danger" data-do="remove-member" data-n="${esc(t.name)}">Retirer</button>`}</td></tr>`).join("")}</tbody></table>
          <div class="row-3 invite" style="margin-top:14px;align-items:end">${field("Inviter par e-mail", inp("ie", "", 'type="email" placeholder="nom@exemple.tn"'))}${field("Rôle de l'invité", `<select class="inp" id="ir"><option>Commercial</option><option>Administrateur</option></select>`)}<button class="btn" id="inv" style="height:38px">Inviter</button></div></div></div>
      <div class="stack"><div class="mcard card-pad"><h2 style="margin-bottom:6px">Devis et factures</h2><p class="muted" style="margin:0 0 14px">Logo, couleur, modèle et papier à en-tête de vos documents.</p><a class="btn" href="#/parametres/documents">${ic("file-text")}Mise en page des documents</a></div></div></div>`,
    after() {
      $("#sSave").onclick = () => { Object.assign(C, { name: $("#sn").value, legal: $("#sl").value.trim(), phone: $("#sp").value, email: $("#se").value, address: $("#sa").value, mf: $("#sm").value.trim(), vat: +$("#sv").value || 19, validity: +$("#sd").value || 30, terms: $("#st").value }); toast("Profil enregistré"); render(); };
      $("#inv").onclick = () => { const e = $("#ie").value.trim(); if (!e.includes("@")) { toast("Indiquez une adresse e-mail"); $("#ie").focus(); return; } D.team.push({ name: e.split("@")[0], email: e, role: $("#ir").value }); toast("Invitation envoyée"); render(); };
    },
  };
}, "parametres");
ACT["remove-member"] = (el) => { const t = D.team.find((x) => x.name === el.dataset.n);
  drawer({ title: `Retirer ${t.name} de l'équipe ?`, body: `<p style="margin:0">${esc(t.name)} (${esc(t.email)}, ${t.role}) ne pourra plus se connecter. Ses devis, paiements et actions restent dans l'historique.</p>`,
    foot: `<button class="btn" data-do="close">Garder</button><button class="btn btn-danger" id="ok">Retirer de l'équipe</button>`,
    onOpen() { $("#ok").onclick = () => { D.team.splice(D.team.indexOf(t), 1); closeDrawer(); toast(`${t.name} retiré de l'équipe`); render(); }; } }); };

// Mobile "Plus" sheet.
ACT["more"] = () => drawer({ title: "Plus", body: `<button class="btn btn-dark" data-do="pay-any" style="width:100%;height:48px;margin-bottom:8px">${ic("banknote")}Enregistrer un paiement</button>` + [["#/actions", "inbox", "Actions", "Relances et actions à traiter"], ["#/travaux", "hammer", "Travaux", "Du chantier à l'encaissement"], ["#/paiements", "wallet", "Paiements", "Encaissements, chèques et traites"], ["#/livraisons", "truck", "Bons de livraison", "Preuves de livraison et de retrait"], ["#/catalogue", "layout-grid", "Catalogue", "Raccourcis pour les lignes de devis"], ["#/parametres", "settings", "Paramètres", "Entreprise, équipe et documents"]].map(([h, i, l, s]) => `<a href="${h}" style="display:flex;gap:12px;align-items:center;padding:12px 6px;border-bottom:1px solid var(--line-2);min-height:56px">${ic(i)}<span><b style="font-weight:600">${l}</b><small class="muted" style="display:block">${s}</small></span></a>`).join("") });
