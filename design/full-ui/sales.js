// Clients, Devis (list, detail, editor), Travaux, and their dialogs.
const roots = () => D.quotes.filter((q) => !q.parent);
const custQuotes = (c) => D.quotes.filter((q) => q.customer === c.id && !q.parent);
const custInvoices = (c) => D.invoices.filter((f) => f.customer === c.id && f.state !== "cancelled");
const custMoney = (c) => {
  const iv = custInvoices(c).filter((f) => f.state === "issued");
  const quoted = D.sum(custQuotes(c).filter((q) => q.status !== "refused"), (q) => D.contract(q));
  const invoiced = D.sum(iv, (f) => D.invMoney(f).total);
  const collected = D.sum(D.payments.filter((p) => p.state === "collected" && D.quote(p.quote).customer === c.id));
  const rest = D.sum(iv, (f) => D.invMoney(f).rest);
  const late = D.sum(iv.filter((f) => f.due < D.TODAY), (f) => D.invMoney(f).rest);
  return { quoted, invoiced, collected, rest, late };
};
const kpi = (k, v, color, sub) => `<div class="kpi"><div class="k"><i style="background:${color}"></i>${k}</div><div class="v num">${v}</div>${sub ? `<div class="muted" style="font-size:12.5px">${sub}</div>` : ""}</div>`;

// ---- Clients ---------------------------------------------------------------
route(/^\/clients$/, () => {
  const t = (current.q.get("s") || "").toLowerCase();
  const list = D.customers.filter((c) => (c.name + c.phone + c.address).toLowerCase().includes(t));
  return {
    title: "Clients",
    bar: crumb([["Clients"]]) + barActions(`<button class="btn btn-dark" data-do="new-client">${ic("plus")}Nouveau client</button>`),
    html: `<div class="head"><div><h1>Clients</h1><p class="sub">${D.customers.length} clients · ${D.customers.filter((c) => custMoney(c).rest > 0).length} avec un reste à payer</p></div></div>
      <div class="toolbar"><label class="search">${ic("search")}<input id="cs" placeholder="Rechercher par nom ou téléphone" value="${esc(t)}" aria-label="Rechercher un client"></label></div>
      <table class="tbl"><thead><tr><th>Client</th><th class="m-hide">Téléphone</th><th class="m-hide">Type</th><th class="r m-hide">Devis</th><th class="r">Reste à payer</th><th class="m-hide"><span class="sr">Actions</span></th></tr></thead>
      <tbody>${list.map((c) => { const m = custMoney(c); return `<tr class="row" tabindex="0" data-href="#/clients/${c.id}">
        <td>${custCell(c, esc(c.address))}</td><td class="m-hide doc">${c.phone}</td><td class="m-hide">${c.type ? (c.type === "entreprise" ? "Entreprise" : "Particulier") : st(["À confirmer", "pending"])}</td>
        <td class="r m-hide num">${custQuotes(c).length}</td><td class="amt num">${m.rest ? `<span style="color:${m.late ? "var(--late)" : "inherit"}">${D.tnd(m.rest)}</span>` : `<span class="muted">—</span>`}</td>
        <td class="m-hide r"><button class="btn btn-ghost btn-icon" aria-label="Appeler ${esc(c.name)}" data-do="call">${ic("phone")}</button><button class="btn btn-ghost btn-icon" aria-label="WhatsApp ${esc(c.name)}" data-do="wa" ${c.wa ? "" : "disabled"}>${ic("message-circle")}</button><button class="btn btn-ghost btn-icon" aria-label="Modifier ${esc(c.name)}" data-do="edit-client" data-id="${c.id}">${ic("pencil")}</button></td></tr>`; }).join("") || `<tr><td colspan="6" class="empty">Aucun client ne correspond à cette recherche. <button class="btn" data-do="new-client" style="margin-inline-start:8px">${ic("plus")}Nouveau client</button></td></tr>`}</tbody></table>`,
    after() { const i = $("#cs"); i.oninput = () => { history.replaceState(null, "", `#/clients?s=${encodeURIComponent(i.value)}`); render(); const n = $("#cs"); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }; },
  };
}, "clients");
ACT["call"] = () => toast("Appel lancé depuis le téléphone");
ACT["wa"] = () => toast("WhatsApp ouvert");

route(/^\/clients\/(\w+)$/, (id) => {
  const c = D.cust(id); if (!c) return { title: "Client introuvable", html: `<h1>Client introuvable</h1><p class="sub"><a class="link" href="#/clients">Retour aux clients</a></p>` };
  const m = custMoney(c), qs = custQuotes(c), iv = custInvoices(c), tab = current.q.get("t") || "devis";
  const ps = D.payments.filter((p) => D.quote(p.quote).customer === c.id);
  const lateInv = iv.find((f) => D.invStatus(f)[0] === "En retard");
  const reco = lateInv ? [`Relancer pour ${D.tnd(D.invMoney(lateInv).rest)} TND en retard`, `<button class="btn btn-dark" data-do="relance" data-id="${lateInv.id}">${ic("message-circle")}Relancer sur WhatsApp</button>`, "fault"]
    : m.rest > 0 ? [`Encaisser le solde de ${D.tnd(m.rest)} TND`, `<button class="btn btn-dark" data-do="pay-any">${ic("banknote")}Encaisser</button>`, "info"]
    : !c.type ? ["Confirmer le type de client avant la facture finale", `<button class="btn" data-do="edit-client" data-id="${c.id}">Compléter la fiche</button>`, "warn"] : null;
  return {
    title: c.name,
    bar: crumb([["Clients", "#/clients"], [esc(c.name)]]) + barActions(`<button class="btn" data-do="edit-client" data-id="${c.id}">${ic("pencil")}Modifier</button><a class="btn btn-dark" href="#/devis/nouveau?c=${c.id}">${ic("plus")}Nouveau devis</a>`),
    html: `<div class="dhead"><div class="dtitle">${logo(c, true)}<div><h1>${esc(c.name)}</h1><div class="meta">${c.type ? (c.type === "entreprise" ? "Entreprise" : "Particulier") : `<span class="st pending">Type à confirmer</span>`}<span>·</span>${c.phone}<span>·</span>${esc(c.address)}</div></div></div>
        <div class="head-actions"><button class="btn" data-do="call">${ic("phone")}Appeler</button><button class="btn" data-do="wa" ${c.wa ? "" : "disabled"}>${ic("message-circle")}WhatsApp</button></div></div>
      <section class="kpis k5" aria-label="Chiffres du client">
        ${kpi("Total devisé", money(m.quoted), "var(--ink)")}${kpi("Total facturé", money(m.invoiced), "var(--info)")}${kpi("Total encaissé", money(m.collected), "var(--in)")}${kpi("Reste à payer", money(m.rest), "var(--pend-mark)")}${kpi("En retard", money(m.late), "var(--late)")}</section>
      ${reco ? `<div class="banner ${reco[2]}">${ic(reco[2] === "fault" ? "circle-alert" : "info")}<div class="grow"><b>Action recommandée :</b>${reco[0]}</div>${reco[1]}</div>` : ""}
      ${tabs([["devis", "Devis", qs.length], ["factures", "Factures", iv.length], ["paiements", "Paiements", ps.length], ["infos", "Informations"]], tab, "ctab")}
      <div style="margin-top:6px">${
        tab === "devis" ? quoteTable(qs, "Aucun devis pour ce client.")
        : tab === "factures" ? invoiceTable(iv, "Aucune facture pour ce client.")
        : tab === "paiements" ? paymentTable(ps)
        : `<div class="grid-2" style="margin-top:16px"><div class="mcard card-pad"><dl class="dl">
            <div><dt>Type de client</dt><dd>${c.type ? (c.type === "entreprise" ? "Entreprise" : "Particulier") : "À confirmer"}</dd></div><div><dt>Raison sociale</dt><dd>${esc(c.legal) || "—"}</dd></div><div><dt>Matricule fiscal</dt><dd>${esc(c.mf) || "—"}</dd></div>
            <div><dt>Téléphone</dt><dd>${c.phone}</dd></div><div><dt>WhatsApp</dt><dd>${c.wa ? "Oui" : "Non"}</dd></div><div><dt>Adresse</dt><dd>${esc(c.address)}</dd></div></dl></div>
            <div class="mcard card-pad"><h2>Notes</h2><p class="${c.notes ? "" : "muted"}" style="margin:10px 0 0">${esc(c.notes) || "Aucune note."}</p></div></div>`}</div>`,
    after() { $$("[data-ctab]").forEach((b) => (b.onclick = () => go(`#/clients/${c.id}?t=${b.dataset.ctab}`))); },
  };
}, "clients");

function clientForm(c, onSaved) {
  const isNew = !c; c = c || { type: "particulier", wa: true };
  drawer({
    title: isNew ? "Nouveau client" : "Modifier le client",
    body: `<div class="form">
      <div class="field"><span class="flabel">Type de client</span>${seg("ctype", [["particulier", "Particulier"], ["entreprise", "Entreprise"]], c.type || "")}${!c.type ? `<span class="hint" style="color:var(--pend)">À confirmer avant la facture finale.</span>` : ""}</div>
      <div class="field"><label for="cn">Nom usuel *</label>${inp("cn", c.name, "autofocus")}<span class="err" id="cnErr" hidden>Le nom est obligatoire.</span></div>
      <div id="dup" hidden class="banner warn" style="margin:0">${ic("info")}<div class="grow"><b>Ce client existe peut-être déjà :</b><span id="dupName"></span></div><button class="btn" id="dupOpen">Ouvrir</button></div>
      <div class="row-2" id="entF">${field("Raison sociale", inp("cl", c.legal))}${field("Matricule fiscal", inp("cm", c.mf))}</div>
      <div class="row-2">${field("Téléphone", inp("cp", c.phone === undefined ? "" : c.phone, 'inputmode="tel"'))}<div class="field"><span class="flabel">WhatsApp</span>${seg("cwa", [["1", "Même numéro"], ["0", "Pas de WhatsApp"]], c.wa ? "1" : "0")}</div></div>
      ${field("Adresse", inp("ca", c.address))}
      ${field("Notes", `<textarea class="inp" id="cno">${esc(c.notes)}</textarea>`)}</div>`,
    foot: `<button class="btn" data-do="close">Annuler</button><button class="btn btn-dark" id="cSave">${isNew ? "Ajouter le client" : "Enregistrer"}</button>`,
    onOpen(d) {
      const ent = () => ($("#entF").style.display = segVal("ctype", d) === "entreprise" ? "" : "none"); ent();
      $("[data-seg=ctype]", d).addEventListener("change", ent);
      let dupOk = !isNew;
      $("#cn").oninput = () => { const v = $("#cn").value.trim().toLowerCase(); const hit = isNew && v.length > 3 && D.customers.find((x) => x.name.toLowerCase().includes(v)); $("#dup").hidden = !hit; if (hit) { $("#dupName").textContent = hit.name; $("#dupOpen").onclick = () => go(`#/clients/${hit.id}`); } $("#cnErr").hidden = true; };
      $("#cSave").onclick = () => {
        const name = $("#cn").value.trim();
        if (!name) { $("#cnErr").hidden = false; $("#cn").focus(); return; }
        if (!$("#dup").hidden && !dupOk) { dupOk = true; $("#cSave").textContent = "C'est un autre client, enregistrer"; return; }
        Object.assign(c, { name, type: segVal("ctype", d) || null, legal: $("#cl").value, mf: $("#cm").value, phone: $("#cp").value || "—", wa: segVal("cwa", d) === "1", address: $("#ca").value || "—", notes: $("#cno").value });
        if (isNew) { c.id = "c" + (D.customers.length + 1) + Date.now() % 1000; D.customers.push(c); }
        closeDrawer(); toast(isNew ? "Client ajouté" : "Client enregistré");
        if (onSaved) return onSaved(c);
        isNew ? go(`#/clients/${c.id}`) : render();
      };
    },
  });
}
ACT["new-client"] = () => clientForm();
ACT["edit-client"] = (el) => clientForm(D.cust(el.dataset.id));
ACT["close"] = () => closeDrawer();

// ---- Devis list --------------------------------------------------------------
const quoteStatus = (q) => { const s = D.QS[q.status]; const am = D.openAmendment(q); return st(am ? ["Avenant envoyé", "info"] : s); };
function quoteTable(list, empty) {
  return `<table class="tbl"><thead><tr><th>Devis / client</th><th class="m-hide">Date</th><th class="m-hide">État</th><th class="r">Montant TTC</th><th class="m-hide r">Action</th></tr></thead><tbody>${list.map((q) => { const c = D.cust(q.customer), n = D.nextStep(q); return `
    <tr class="row" tabindex="0" data-href="#/devis/${q.id}"><td><div class="cust">${logo(c)}<div>${esc(q.project)}<small>${q.no}${q.revision ? ` · R${q.revision}` : ""} · ${esc(c.name)}</small><span class="m-only m-sub">${D.QS[q.status][0]} · ${D.dfmt(q.date)}</span></div></div></td>
    <td class="m-hide doc">${D.dfmt(q.date)}</td><td class="m-hide">${quoteStatus(q)}</td><td class="amt num">${D.tnd(D.contract(q))}</td>
    <td class="m-hide r"><a class="btn" href="#/devis/${q.id}" style="height:30px">${n.label}</a></td></tr>`; }).join("") || `<tr><td colspan="5" class="empty">${empty}</td></tr>`}</tbody></table>`;
}
route(/^\/devis$/, () => {
  const f = current.q.get("f") || "all", t = (current.q.get("s") || "").toLowerCase();
  const F = [["all", "Tous", (q) => q.status !== "archived"], ["draft", "Brouillons", (q) => q.status === "draft"], ["sent", "Envoyés", (q) => q.status === "sent"], ["accepted", "Acceptés", (q) => q.status === "accepted"], ["refused", "Refusés", (q) => q.status === "refused"], ["archived", "Archivés", (q) => q.status === "archived"]];
  const all = roots().filter((q) => (q.no + q.project + D.cust(q.customer).name).toLowerCase().includes(t));
  const list = all.filter(F.find((x) => x[0] === f)[2]).sort((a, b) => b.date.localeCompare(a.date));
  const sent = roots().filter((q) => q.status === "sent"), acc = roots().filter((q) => q.status === "accepted");
  return {
    title: "Devis",
    bar: crumb([["Devis"]]) + barActions(`<a class="btn btn-dark" href="#/devis/nouveau">${ic("plus")}Nouveau devis</a>`),
    html: `<div class="head"><div><h1>Devis</h1><p class="sub">Tous les devis, du brouillon à la facture.</p></div></div>
      <section class="kpis" aria-label="Résumé">${kpi("Devis ce mois", roots().filter((q) => q.date >= "2026-11-01").length, "var(--ink)")}${kpi("En attente de réponse", money(D.sum(sent, (q) => D.totals(q).ttc)), "var(--info)", `${sent.length} devis`)}${kpi("Acceptés", money(D.sum(acc, (q) => D.contract(q))), "var(--in)", `${acc.length} devis`)}${kpi("Taux d'acceptation", (() => { const dec = acc.length + roots().filter((q) => q.status === "refused").length; return dec ? Math.round((acc.length / dec) * 100) + " %" : "—"; })(), "var(--muted)", "acceptés sur devis tranchés")}</section>
      ${tabs(F.map(([k, l, fn]) => [k, l, all.filter(fn).length]), f, "qf")}
      <div class="toolbar"><label class="search">${ic("search")}<input id="qs" placeholder="Rechercher un client, un devis ou un projet" value="${esc(t)}" aria-label="Rechercher un devis"></label></div>
      ${quoteTable(list, "Aucun devis dans cette catégorie.")}`,
    after() {
      $$("[data-qf]").forEach((b) => (b.onclick = () => go(`#/devis?f=${b.dataset.qf}${t ? "&s=" + encodeURIComponent(t) : ""}`)));
      const i = $("#qs"); i.oninput = () => { history.replaceState(null, "", `#/devis?f=${f}&s=${encodeURIComponent(i.value)}`); render(); const n = $("#qs"); n.focus(); n.setSelectionRange(n.value.length, n.value.length); };
    },
  };
}, "devis");

// ---- Devis detail --------------------------------------------------------------
function stepper(q) {
  const f = D.invoiceOf(q), fm = f && f.state === "issued" ? D.invMoney(f) : null;
  const adv = D.sum(D.quotePayments(q).filter((p) => p.kind === "acompte" && p.state === "collected"));
  const S = ["start", "prod", "ready", "planned", "done", "invoiced"], si = S.indexOf(q.stage);
  const steps = [["Brouillon", true], ["Envoyé", q.status !== "draft"], [q.status === "refused" ? "Refusé" : "Accepté", ["accepted", "refused"].includes(q.status)], ["Acompte", adv > 0 || (q.status === "accepted" && !D.advanceRequested(q))], ["Production", si >= 2], ["Livraison/Pose", si >= 4], ["Facture", !!fm], ["Payé", fm && fm.rest <= 0]];
  const now = steps.findIndex((s) => !s[1]);
  return `<div class="steps" aria-label="Étapes du devis">${steps.map(([l, done], i) => `<div class="${done ? "done" : i === now ? "now" : ""}">${done ? ic("circle-check") : `<span class="dot" style="background:${i === now ? "var(--ink)" : "#D4D4D4"}"></span>`}${l}</div>`).join("")}</div>`;
}
function quoteDoc(q) {
  const t = D.totals(q), c = D.cust(q.customer), adv = D.advanceRequested(q);
  return `<div class="paper">
    <div class="paper-h"><div><b>${esc(D.company.name)}</b><div class="muted">${esc(D.company.address)}<br>${D.company.phone}</div></div>
      <div style="text-align:end"><b>Devis ${q.no}${q.revision ? ` · R${q.revision}` : ""}</b><div class="muted">Date : ${D.dfmt(q.date)}<br>Valable jusqu'au ${D.dfmt(q.valid)}</div></div></div>
    <div style="display:flex;justify-content:space-between;gap:20px;margin:20px 0;flex-wrap:wrap"><div><div class="muted">Client</div><b>${esc(c.name)}</b><div>${esc(c.address)}</div></div><div><div class="muted">Chantier</div><b>${esc(q.project)}</b><div>${esc(q.site)}</div></div></div>
    <table class="tbl lines"><thead><tr><th>Désignation</th><th class="m-hide">Dimensions</th><th class="r">Quantité</th><th class="r m-hide">P.U. HT</th><th class="r">Total</th></tr></thead><tbody>
      ${q.lines.map((l) => `<tr><td class="desc"><b>${esc(l.d)}</b><span>${l.cat} · ${D.UNITS[l.unit]}</span></td><td class="m-hide doc">${D.dims(l)}</td><td class="r num">${l.q}</td><td class="r num m-hide">${D.tnd(l.pu)}</td><td class="amt num">${D.tnd(D.lineTotal(l))}</td></tr>`).join("")}</tbody></table>
    <div class="totals num"><div><span>Sous-total HT</span><span>${D.tnd(t.sub)}</span></div>${q.discount ? `<div><span>Remise</span><span>− ${D.tnd(q.discount)}</span></div>` : ""}${q.transport ? `<div><span>Transport</span><span>${D.tnd(q.transport)}</span></div>` : ""}${q.pose ? `<div><span>Pose</span><span>${D.tnd(q.pose)}</span></div>` : ""}<div><span>TVA ${q.vat} %</span><span>${D.tnd(t.vat)}</span></div><div class="t"><span>Total TTC</span><span>${D.tnd(t.ttc)} TND</span></div>
      ${adv ? `<div style="color:var(--ink-2)"><span>Acompte demandé${q.advance.mode === "pct" ? ` (${q.advance.val} %)` : ""}</span><span>${D.tnd(adv)} TND</span></div>` : ""}</div>
  </div>`;
}
const kebab = (items, id) => `<div class="menu" style="display:inline-block"><button class="btn btn-ghost btn-icon" data-menu aria-haspopup="true" aria-expanded="false" aria-label="Plus d'actions">${ic("ellipsis")}</button><div class="menu-list" role="menu">${items.map(([l, act, icon, cls]) => `<button role="menuitem" data-do="${act}" data-id="${id}" class="${cls || ""}">${ic(icon)}${l}</button>`).join("")}</div></div>`;
const PICON = { Espèces: "banknote", Chèque: "receipt", Traite: "file-text", Virement: "landmark", Carte: "credit-card", Autre: "wallet" };
function paymentTable(ps, opts = {}) {
  return `<table class="tbl"><thead><tr><th>Paiement</th><th class="m-hide">Date</th><th class="m-hide">Référence</th><th class="m-hide">État</th><th class="r">Montant</th>${opts.actions === false ? "" : `<th class="m-hide"><span class="sr">Actions</span></th>`}</tr></thead><tbody>${ps.map((p) => { const q = D.quote(p.quote), c = D.cust(q.customer);
    const acts = opts.actions === false ? "" : p.state === "pending" ? `<button class="btn" style="height:30px" data-do="collect" data-id="${p.id}">Confirmer l'encaissement</button> ${kebab([["Marquer rejeté", "reject", "circle-x", "danger"], ["Corriger", "correct", "rotate-ccw"]], p.id)}` : p.state === "collected" ? kebab([["Corriger", "correct", "rotate-ccw"], ["Imprimer le reçu", "print", "printer"]], p.id) : "";
    return `
    <tr><td><div class="cust"><span class="logo" style="background:#F1F1F1;color:var(--ink-2)">${ic(PICON[p.method])}</span><div>${p.method} · ${p.kind === "acompte" ? "Acompte" : "Paiement"}<small>${opts.customer ? esc(c.name) + " · " : ""}${p.invoice ? D.invoice(p.invoice).no || "Brouillon" : q.no}</small><span class="m-only m-sub">${st(D.PS[p.state])}${p.state === "pending" ? ` · prévu le ${D.dfmt(p.expected)}` : ""}</span></div></div>${p.state === "pending" ? `<div class="m-acts">${acts}</div>` : ""}</td>
    <td class="m-hide doc">${D.dfmt(p.date)}${p.state === "pending" ? `<small class="muted" style="display:block">prévu le ${D.dfmt(p.expected)}</small>` : ""}</td><td class="m-hide doc">${p.ref ? `${p.bank} n° ${p.ref}` : "—"}${p.note ? `<small style="display:block;color:var(--late)">${esc(p.note)}</small>` : ""}</td>
    <td class="m-hide">${st(D.PS[p.state])}</td><td class="amt num" style="${p.state === "rejected" || p.state === "voided" ? "text-decoration:line-through;color:var(--muted)" : ""}">${D.tnd(p.amount)}${p.state === "collected" && acts ? `<span class="m-only m-kebab">${acts}</span>` : ""}</td>
    ${opts.actions === false ? "" : `<td class="m-hide r">${acts}</td>`}</tr>`; }).join("") || `<tr><td colspan="6" class="empty">Aucun paiement enregistré.</td></tr>`}</tbody></table>`;
}
route(/^\/devis\/(q\w+)$/, (id) => {
  let q = D.quote(id); if (!q) return { title: "Devis introuvable", html: `<h1>Devis introuvable</h1>` };
  if (q.parent) q = D.quote(q.parent);
  const c = D.cust(q.customer), n = D.nextStep(q), tab = current.q.get("t") || "apercu", am = D.openAmendment(q), sc = D.scope(q), f = D.invoiceOf(q);
  const ps = D.quotePayments(q), coll = D.sum(ps.filter((p) => p.state === "collected")), pend = D.sum(ps.filter((p) => p.state === "pending")), ct = D.contract(q), unc = Math.max(0, D.r3(ct - coll - pend));
  const advReq = D.advanceRequested(sc), advGot = D.sum(ps.filter((p) => p.kind === "acompte" && p.state === "collected"));
  const ev = D.events.filter((e) => e.ref === q.id || e.ref === f?.id || (am && e.ref === am.id));
  const primary = `<button class="btn btn-dark" data-do="next" data-id="${q.id}">${n.label}</button>`;
  const moneyCard = `<div class="mcard card-pad"><div class="card-h"><h2>Argent du chantier</h2><span class="muted">Contrat TTC</span></div>
      <div style="font-size:24px;font-weight:700;letter-spacing:-.02em" class="num">${money(ct)}</div>
      <div class="moneybar" aria-hidden="true"><i style="flex:${coll || 0.0001};background:var(--in)"></i><i style="flex:${pend || 0.0001};background:var(--pend-mark)"></i><i style="flex:${unc || 0.0001};background:#E5E5E5"></i></div>
      <div class="mrow"><span><i class="dot" style="background:var(--in)"></i>Encaissé</span><b class="num">${D.tnd(coll)}</b></div>
      <div class="mrow"><span><i class="dot" style="background:var(--pend-mark)"></i>En attente</span><b class="num">${D.tnd(pend)}</b></div>
      <div class="mrow"><span><i class="dot" style="background:#D4D4D4"></i>Non couvert</span><b class="num">${D.tnd(unc)}</b></div>
      ${advReq ? `<div class="mrow" style="border-top:1px solid var(--line-2);margin-top:6px;padding-top:10px"><span>Acompte demandé</span><b class="num">${D.tnd(advReq)}${advGot >= advReq ? ` ${ic("circle-check")}` : ""}</b></div>` : ""}</div>`;
  const amBanner = am ? `<div class="banner info">${ic("git-branch")}<div class="grow"><b>Avenant ${am.no} ${am.status === "draft" ? "en brouillon" : "envoyé · en attente de réponse"}</b>Écart ${D.tnd(D.totals(am).ttc - ct)} TND · la facture finale attend la décision.</div><button class="btn" data-do="review-amendment" data-id="${am.id}">Vérifier l'avenant</button></div>` : "";
  const body = {
    apercu: `<div class="grid-2"><div class="stack">
        ${q.status === "refused" ? `<div class="banner">${ic("circle-x")}<div class="grow"><b>Devis refusé</b>Motif : ${esc(q.refusal || "—")}</div></div>` : `<div class="mcard card-pad"><div class="card-h"><h2>Prochaine étape</h2>${st([D.STAGES[q.stage] && q.status === "accepted" ? D.STAGES[q.stage] : D.QS[q.status][0], "neutral"])}</div><p style="margin:0;color:var(--ink-2)">${nextHint(q, n)}</p></div>`}
        <div class="mcard card-pad"><h2 style="margin-bottom:10px">Activité récente</h2><ul class="tl">${ev.map((e) => `<li><span class="ic">${ic(e.icon)}</span><div>${e.what} · <span class="muted">${esc(e.detail)}</span><time>${D.dfmt(e.at.slice(0, 10))} · ${e.at.slice(11)}</time></div></li>`).join("")}<li><span class="ic">${ic("file-plus")}</span><div>Devis créé<time>${D.dfmt(q.date)} · Karim</time></div></li></ul></div></div>
      <div class="stack"><div class="mcard card-pad"><div class="card-h"><h2>Client</h2><a class="link" href="#/clients/${c.id}">Ouvrir</a></div><div class="cust">${logo(c, true)}<div>${esc(c.name)}<small>${c.phone}</small></div></div><dl class="dl" style="margin-top:12px"><div><dt>Chantier</dt><dd>${esc(q.site)}</dd></div>${q.pose ? `<div><dt>Pose prévue</dt><dd>${q.poseDate ? D.dfmt(q.poseDate) : "—"}</dd></div>` : ""}${q.accepted ? `<div><dt>Accepté par</dt><dd>${esc(q.accepted.by)} · ${q.accepted.how}</dd></div>` : ""}</dl></div>${moneyCard}</div></div>`,
    devis: `<div class="section-t" style="margin-top:20px"><span class="muted">Aperçu du document envoyé au client</span><div class="head-actions"><a class="btn" href="#/parametres/documents">${ic("settings")}Mise en page</a><button class="btn" data-do="print" data-doc="q:${sc.id}">${ic("printer")}Imprimer / PDF</button></div></div>${docSheet(docModel("q", sc.id))}
      <div class="section-t"><h2>Avenants</h2>${q.status === "accepted" && !am && !(f && f.state === "issued") ? `<button class="btn" data-do="amend" data-id="${q.id}">${ic("git-branch")}Créer un avenant</button>` : ""}</div>
      <table class="tbl"><tbody><tr><td>Version initiale · ${q.no}</td><td class="m-hide doc">${D.dfmt(q.date)}</td><td>${st(sc === q ? ["Contrat actuel", "ok"] : ["Remplacée", "neutral"])}</td><td class="amt num">${D.tnd(D.totals(q).ttc)}</td></tr>
      ${D.amendments(q).map((a) => `<tr><td>Avenant · ${a.no}</td><td class="m-hide doc">${D.dfmt(a.date)}</td><td>${st(a === sc ? ["Contrat actuel", "ok"] : D.QS[a.status])}</td><td class="amt num">${D.tnd(D.totals(a).ttc)}</td></tr>`).join("")}</tbody></table>
      ${q.accepted?.file ? `<div class="section-t"><h2>Justificatif d'acceptation</h2></div><a class="btn" href="#" data-do="open-file">${ic("paperclip")}${q.accepted.file}</a>` : ""}`,
    suivi: `<div class="grid-2"><div class="stack"><div class="mcard card-pad"><div class="card-h"><h2>Actions opérationnelles</h2>${st([D.STAGES[q.stage] || "—", "neutral"])}</div>
        ${q.status !== "accepted" ? `<p class="muted" style="margin:0">Le suivi des travaux commence quand le devis est accepté.</p>` : `<dl class="dl"><div><dt>Avancement</dt><dd>${D.STAGES[q.stage]}</dd></div><div><dt>Pose prévue</dt><dd>${q.poseDate ? D.dfmt(q.poseDate) : "Non planifiée"}</dd></div>${q.fulfil ? `<div><dt>Réalisation</dt><dd>${q.fulfil.how} le ${D.dfmt(q.fulfil.date)}</dd></div>` : ""}</dl>
          <div class="head-actions" style="margin-top:14px">${["start", "prod", "ready", "planned"].includes(q.stage) ? `<button class="btn" data-do="track" data-id="${q.id}">Mettre à jour le suivi</button><button class="btn ${q.stage === "planned" ? "btn-dark" : ""}" data-do="fulfil" data-id="${q.id}">${ic("hammer")}Enregistrer la réalisation</button>` : ""}</div>`}</div></div>
      <div class="mcard card-pad"><div class="card-h"><h2>Bons de livraison / pose</h2>${q.status === "accepted" ? `<button class="btn" data-do="new-bl" data-id="${q.id}">${ic("plus")}Créer</button>` : ""}</div>
        ${D.notes.filter((b) => b.quote === q.id).map((b) => `<a href="#/livraisons/${b.id}" style="display:flex;justify-content:space-between;padding:10px 0;border-bottom:1px solid var(--line-2)"><span>${b.no}<small class="muted" style="display:block">${D.dfmt(b.date)}</small></span>${st(BLS[b.state])}</a>`).join("") || `<p class="muted" style="margin:0">Aucun bon pour ce devis.</p>`}</div></div>`,
    finance: `<div class="grid-2"><div class="stack"><div class="mcard card-pad"><div class="card-h"><h2>Acomptes et paiements</h2>${q.status === "accepted" && !f ? `<button class="btn" data-do="pay-advance" data-id="${q.id}">${ic("plus")}Enregistrer un acompte</button>` : ""}</div>${paymentTable(ps)}</div></div>
      <div class="stack">${moneyCard}<div class="mcard card-pad"><div class="card-h"><h2>Facture et encaissement</h2></div>${f ? `<div class="mrow"><span>${f.no || "Brouillon"}</span>${st(D.invStatus(f))}</div><div class="mrow"><span>Reste à payer</span><b class="num">${D.tnd(D.invMoney(f).rest)}</b></div><a class="btn" style="margin-top:12px;width:100%" href="#/factures/${f.id}">Ouvrir la facture</a>` : `<p class="muted" style="margin:0 0 12px">Pas encore de facture.</p>${q.stage === "done" ? `<button class="btn btn-dark" style="width:100%" data-do="prepare-invoice" data-id="${q.id}">Préparer la facture finale</button>` : ""}`}</div></div></div>`,
  }[tab];
  return {
    title: q.no,
    bar: crumb([["Devis", "#/devis"], [q.no]]) + barActions(menu("Plus", [["Modifier", "edit-quote", "pencil"], ["Dupliquer", "duplicate", "copy"], ...(q.status === "accepted" && !am && !(f && f.state === "issued") ? [["Avenant", "amend", "git-branch"]] : []), ["Imprimer / PDF", "print", "printer"], ...(["draft", "sent", "refused"].includes(q.status) ? [["Archiver", "archive", "archive", "danger"]] : [])]).replace(/data-do="(\w[\w-]*)"/g, `data-do="$1" data-id="${q.id}"`)),
    html: `<div class="dhead"><div class="dtitle">${logo(c, true)}<div><h1>${esc(q.project)}</h1><div class="meta"><span>${q.no}${q.revision ? ` · R${q.revision}` : ""}</span>${quoteStatus(q)}<a class="link" href="#/clients/${c.id}">${esc(c.name)}</a></div></div></div>
        <div class="head-actions">${q.status === "sent" ? `<button class="btn" data-do="refuse" data-id="${q.id}">Enregistrer le refus</button>` : ""}${q.status === "draft" ? `<button class="btn" data-do="send" data-id="${q.id}">${ic("send")}Envoyer</button>` : ""}${primary}</div></div>
      ${stepper(q)}${amBanner}
      ${tabs([["apercu", "Aperçu"], ["devis", "Devis"], ["suivi", "Suivi"], ["finance", "Finance", ps.length || null]], tab, "dtab")}
      ${body}`,
    after() { $$("[data-dtab]").forEach((b) => (b.onclick = () => go(`#/devis/${q.id}?t=${b.dataset.dtab}`))); },
  };
}, "devis");
function nextHint(q, n) {
  return ({ edit: () => "Le brouillon n'est pas encore envoyé au client.", accept: () => `Envoyé par ${q.sentBy} il y a ${D.days(q.sentOn)} jours. Enregistrez la réponse du client.`, "pay-advance": () => `Acompte demandé : ${D.tnd(D.advanceRequested(D.scope(q)))} TND avant de lancer la production.`,
    stage: () => "Faites avancer le chantier quand l'étape est terminée.", plan: () => "Le travail est prêt : fixez la date de pose avec le client.", fulfil: () => "Une fois livré ou posé, enregistrez la réalisation pour préparer la facture.",
    "prepare-invoice": () => `${q.fulfil?.how || "Réalisé"} le ${D.dfmt(q.fulfil?.date)}. La facture finale peut être préparée.`, "open-invoice": () => "La facture est prête à être vérifiée.", "pay-invoice": () => `Reste ${D.tnd(D.invMoney(D.invoiceOf(q)).rest)} TND à encaisser sur la facture.`, "open-amendment": () => "Un avenant attend la réponse du client." })[n.act]?.() || "Aucune action requise.";
}

// Next-step dispatcher.
ACT["next"] = (el) => {
  const q = D.quote(el.dataset.id), n = D.nextStep(q);
  const map = { edit: () => go(`#/devis/${q.id}/modifier`), accept: () => ACT["accept"]({ dataset: { id: q.id } }), duplicate: () => ACT["duplicate"]({ dataset: { id: q.id } }), "open-amendment": () => ACT["review-amendment"]({ dataset: { id: n.id } }),
    "open-invoice": () => go(`#/factures/${n.id}`), "pay-invoice": () => ACT["pay-invoice"]({ dataset: { id: n.id } }), "pay-advance": () => ACT["pay-advance"]({ dataset: { id: q.id } }),
    stage: () => { q.stage = n.to; D.events.unshift({ at: "2026-12-01T10:00", what: "Suivi mis à jour", ref: q.id, detail: D.STAGES[n.to], icon: "hammer" }); toast(D.STAGES[n.to]); render(); },
    plan: () => ACT["track"]({ dataset: { id: q.id } }), fulfil: () => ACT["fulfil"]({ dataset: { id: q.id } }), "prepare-invoice": () => ACT["prepare-invoice"]({ dataset: { id: q.id } }) };
  map[n.act]?.();
};
// Sending (UXR-008): choose how, the app opens (WhatsApp, e-mail or print), then the user confirms before the status changes.
ACT["send"] = (el) => {
  const q = D.quote(el.dataset.id), c = D.cust(q.customer), am = q.kind === "amendment";
  const confirm = (by) => drawer({ title: `Avez-vous envoyé ${am ? "l'avenant" : "le devis"} ?`, body: `<p style="margin:0 0 14px">${by === "En main propre" ? `Remis en main propre à ${esc(c.name)}.` : `${by} s'est ouvert avec le PDF de ${q.no}.`} Le statut ne change qu'après votre confirmation.</p>${field("Date d'envoi", inp("sd", D.TODAY, 'type="date"'))}`,
    foot: `<button class="btn" id="no">Pas encore</button><button class="btn btn-dark" id="ok">Oui, ${am ? "avenant" : "devis"} envoyé</button>`,
    onOpen() { $("#no").onclick = () => { closeDrawer(); toast("Rien n'a été enregistré"); };
      $("#ok").onclick = () => { Object.assign(q, { status: "sent", sentBy: by, sentOn: $("#sd").value }); D.events.unshift({ at: "2026-12-01T10:00", what: am ? "Avenant envoyé" : "Devis envoyé", ref: q.parent || q.id, detail: by, icon: "send" }); closeDrawer(); toast(am ? "Avenant envoyé" : "Devis envoyé"); render(); }; } });
  const ways = [["WhatsApp", "message-circle", c.wa ? `PDF et message vers ${esc(c.phone)}` : "Pas de WhatsApp enregistré", !c.wa], ["E-mail", "mail", "PDF en pièce jointe", false], ["Imprimer", "printer", "Imprimer ou enregistrer en PDF", false], ["En main propre", "hand", "Remis au client sur place", false]];
  drawer({ title: am ? "Envoyer l'avenant" : "Envoyer le devis", body: `<p class="muted" style="margin:0 0 12px">${q.no} · <b class="num" style="color:var(--ink)">${D.tnd(D.totals(q).ttc)} TND</b> · ${esc(c.name)}</p>${ways.map(([k, i, s, off]) => `<button class="btn" style="width:100%;justify-content:flex-start;height:auto;min-height:56px;margin-bottom:6px;text-align:start;gap:12px" data-way="${k}" ${off ? "disabled" : ""}>${ic(i)}<span><b style="font-weight:600">${k}</b><small class="muted" style="display:block">${s}</small></span></button>`).join("")}`,
    onOpen() { $("#dBody").onclick = (e) => { const b = e.target.closest("[data-way]"); if (!b) return; const by = b.dataset.way;
      if (by === "Imprimer") printDoc("q", q.id); confirm(by); }; } });
};
ACT["accept"] = (el) => {
  const q = D.quote(el.dataset.id), c = D.cust(q.customer), t = D.totals(q), adv = D.advanceRequested(q);
  // Summary of what the customer accepts, then who, how and when. This records the agreement; it is not a signature.
  drawer({ title: q.kind === "amendment" ? "Enregistrer l'acceptation de l'avenant" : "Enregistrer l'acceptation du client", body: `
      <div class="mcard" style="padding:12px 14px;margin-bottom:16px"><div style="display:flex;justify-content:space-between;gap:10px"><span>${q.no} · ${esc(q.project)}</span><b class="num">${D.tnd(t.ttc)} TND</b></div>
        <ul style="margin:8px 0 0;padding-inline-start:18px;color:var(--ink-2);font-size:13px">${q.lines.slice(0, 4).map((l) => `<li>${l.q} × ${esc(l.d)}${l.unit === "m2" || l.unit === "ml" ? ` · ${D.dims(l)}` : ""}</li>`).join("")}${q.lines.length > 4 ? `<li>et ${q.lines.length - 4} autre${q.lines.length - 4 > 1 ? "s" : ""} ligne${q.lines.length - 4 > 1 ? "s" : ""}</li>` : ""}</ul>
        ${adv ? `<div class="muted" style="font-size:13px;margin-top:6px">Acompte demandé : <span class="num">${D.tnd(adv)} TND</span></div>` : ""}</div>
      <div class="form">
      <div class="field"><label for="ab">Accepté par *</label>${inp("ab", c.type === "particulier" ? c.name : "", 'placeholder="Nom de la personne"')}<span class="err" id="abErr" hidden>Indiquez qui a accepté.</span></div>
      <div class="field"><span class="flabel">Comment ?</span>${seg("how", ["Devis signé", "En personne", "WhatsApp", "Téléphone", "E-mail"], "Devis signé")}</div>
      ${field("Date d'acceptation", inp("ad", D.TODAY, 'type="date"'))}
      <div class="field"><span class="flabel">Justificatif</span><label class="btn" style="width:fit-content">${ic("upload")}Joindre une photo ou un PDF<input type="file" hidden id="af"></label><span class="hint" id="afN">Optionnel. Photo du devis signé ou capture WhatsApp.</span></div>
      <p class="hint muted" style="margin:0">Vous enregistrez l'accord du client. Ce n'est pas une signature électronique.</p></div>`,
    foot: `<button class="btn" data-do="close">Annuler</button><button class="btn btn-dark" id="ok">Enregistrer l'acceptation</button>`,
    onOpen(d) {
      $("#af").onchange = () => ($("#afN").textContent = $("#af").files[0]?.name || "");
      $("#ok").onclick = () => {
        if (!$("#ab").value.trim()) { $("#abErr").hidden = false; $("#ab").focus(); return; }
        if (q.kind === "amendment") return acceptAmendment(q, { by: $("#ab").value, how: segVal("how", d), date: $("#ad").value });
        Object.assign(q, { status: "accepted", stage: "start", accepted: { by: $("#ab").value, how: segVal("how", d), date: $("#ad").value, file: $("#af").files[0]?.name } });
        D.events.unshift({ at: "2026-12-01T10:00", what: "Devis accepté", ref: q.id, detail: segVal("how", d) + " · " + $("#ab").value, icon: "circle-check" });
        closeDrawer(); toast("Acceptation enregistrée"); go(`#/devis/${q.id}`);
      };
    } });
};
function acceptAmendment(a, acc) {
  const root = D.quote(a.parent);
  D.amendments(root).filter((x) => x.status === "accepted").forEach((x) => (x.status = "replaced"));
  Object.assign(a, { status: "accepted", accepted: acc });
  D.events.unshift({ at: "2026-12-01T10:00", what: "Avenant accepté", ref: root.id, detail: `Nouveau contrat ${D.tnd(D.totals(a).ttc)} TND`, icon: "git-branch" });
  closeDrawer(); toast("Avenant accepté · contrat mis à jour"); render();
}
ACT["refuse"] = (el) => {
  const q = D.quote(el.dataset.id);
  drawer({ title: q.kind === "amendment" ? "Refus de l'avenant" : "Refus du devis", body: `<div class="form">${field("Motif du refus", `<textarea class="inp" id="rm" autofocus placeholder="Budget, délai, concurrent…"></textarea>`)}</div>`,
    foot: `<button class="btn" data-do="close">Annuler</button><button class="btn btn-dark" id="ok">Enregistrer le refus</button>`,
    onOpen() { $("#ok").onclick = () => { Object.assign(q, { status: "refused", refusal: $("#rm").value }); D.events.unshift({ at: "2026-12-01T10:00", what: q.kind === "amendment" ? "Avenant refusé" : "Devis refusé", ref: q.parent || q.id, detail: $("#rm").value, icon: "circle-x" }); closeDrawer(); toast("Refus enregistré"); render(); }; } });
};
ACT["duplicate"] = (el) => {
  const q = D.quote(el.dataset.id), n = JSON.parse(JSON.stringify(q));
  Object.assign(n, { id: "q" + Date.now() % 100000, no: "DEV-26-74" + (16 + D.quotes.length), status: "draft", date: D.TODAY, revision: 0, parent: undefined, kind: undefined, accepted: undefined, fulfil: undefined, stage: undefined, sentBy: undefined });
  D.quotes.push(n); toast("Copie créée en brouillon"); go(`#/devis/${n.id}`);
};
ACT["archive"] = (el) => { const q = D.quote(el.dataset.id); drawer({ title: "Archiver le devis", body: `<p style="margin:0">Le devis ${q.no} disparaît des listes. Il reste consultable dans « Archivés ».</p>`, foot: `<button class="btn" data-do="close">Annuler</button><button class="btn btn-dark" id="ok">Archiver</button>`, onOpen() { $("#ok").onclick = () => { q.status = "archived"; closeDrawer(); toast("Devis archivé"); go("#/devis"); }; } }); };
ACT["print"] = () => { toast("Aperçu d'impression ouvert"); };
ACT["edit-quote"] = (el) => go(`#/devis/${el.dataset.id}/modifier`);
ACT["amend"] = (el) => {
  const q = D.quote(el.dataset.id);
  drawer({ title: "Créer un avenant ?", body: `<p style="margin:0 0 12px">L'avenant reprend tout le contenu du contrat actuel. Vous modifiez ensuite les lignes, puis l'envoyez au client.</p><div class="banner info" style="margin:0">${ic("info")}<div class="grow">Le contrat actuel (${D.tnd(D.contract(q))} TND) reste valable jusqu'à l'acceptation de l'avenant.</div></div>`,
    foot: `<button class="btn" data-do="close">Annuler</button><button class="btn btn-dark" id="ok">Créer l'avenant</button>`,
    onOpen() { $("#ok").onclick = () => { const s = JSON.parse(JSON.stringify(D.scope(q))); Object.assign(s, { id: "q" + Date.now() % 100000, no: "DEV-26-74" + (16 + D.quotes.length), parent: q.id, kind: "amendment", status: "draft", date: D.TODAY, accepted: undefined, fulfil: undefined }); D.quotes.push(s); closeDrawer(); toast("Avenant créé en brouillon"); go(`#/devis/${s.id}/modifier`); }; } });
};
ACT["review-amendment"] = (el) => {
  const a = D.quote(el.dataset.id), root = D.quote(a.parent), cur = D.scope(root), ct = D.totals(cur).ttc, nt = D.totals(a).ttc;
  // Full diff: every line field (quantity, dimensions, unit price) and the totals block, so the rows explain the whole gap.
  const key = (l) => l.d, before = new Map(cur.lines.map((l) => [key(l), l])), after = new Map(a.lines.map((l) => [key(l), l]));
  const what = (b, l) => [b.q !== l.q && `Qté ${b.q} → ${l.q}`, (b.w !== l.w || b.h !== l.h) && `${D.dims(b)} → ${D.dims(l)}`, b.pu !== l.pu && `P.U. ${D.tnd(b.pu)} → ${D.tnd(l.pu)}`, b.unit !== l.unit && `Unité ${D.UNITS[b.unit]} → ${D.UNITS[l.unit]}`].filter(Boolean);
  const rows = [...a.lines.map((l) => { const b = before.get(key(l)); return !b ? ["Ajout", "ok", l.d, `${l.q} × ${D.dims(l)}`, D.lineTotal(l)] : what(b, l).length ? ["Modifié", "pending", l.d, what(b, l).join(" · "), D.r3(D.lineTotal(l) - D.lineTotal(b))] : null; }),
    ...cur.lines.filter((l) => !after.has(key(l))).map((l) => ["Retrait", "fault", l.d, `${l.q} × ${D.dims(l)}`, -D.lineTotal(l)]),
    ...[["discount", "Remise", -1], ["transport", "Transport", 1], ["pose", "Pose", 1]].filter(([k]) => (cur[k] || 0) !== (a[k] || 0)).map(([k, l, s]) => ["Modifié", "pending", l, `${D.tnd(cur[k] || 0)} → ${D.tnd(a[k] || 0)}`, D.r3(s * ((a[k] || 0) - (cur[k] || 0)))]),
    ...(cur.vat !== a.vat ? [["Modifié", "pending", "TVA", `${cur.vat} % → ${a.vat} %`, null]] : [])].filter(Boolean);
  const sgn = (v) => (v == null ? "" : `${v >= 0 ? "+" : "−"} ${D.tnd(Math.abs(v))}`);
  drawer({ title: "Vérifier l'avenant", wide: true, body: `<p class="muted" style="margin:0 0 14px">${a.no} · ${a.status === "sent" ? `envoyé par ${a.sentBy} le ${D.dfmt(a.sentOn)}` : "brouillon"}</p>
      <table class="tbl"><thead><tr><th>Changement</th><th>Élément</th><th class="r">Effet HT</th></tr></thead><tbody>${rows.map(([k, t, label, det, v]) => `<tr><td>${st([k, t])}</td><td>${esc(label)}<small class="muted" style="display:block">${esc(det)}</small></td><td class="amt num">${sgn(v)}</td></tr>`).join("") || `<tr><td colspan="3" class="empty">Aucun changement par rapport au contrat actuel.</td></tr>`}</tbody></table>
      <dl class="dl" style="margin-top:16px"><div><dt>Contrat actuel TTC</dt><dd class="num">${D.tnd(ct)} TND</dd></div><div><dt>Écart TTC</dt><dd class="num" style="color:${nt >= ct ? "var(--in)" : "var(--late)"}">${nt >= ct ? "+" : "−"} ${D.tnd(Math.abs(nt - ct))} TND</dd></div><div><dt><b style="color:var(--ink)">Contrat après avenant</b></dt><dd class="num"><b>${D.tnd(nt)} TND</b></dd></div></dl>`,
    foot: a.status === "draft" ? `<button class="btn btn-danger" id="wd">Retirer l'avenant</button><a class="btn" href="#/devis/${a.id}/modifier">Modifier</a><button class="btn btn-dark" data-do="send" data-id="${a.id}">Envoyer</button>`
      : `<button class="btn btn-danger" id="wd">Retirer</button><button class="btn" data-do="refuse" data-id="${a.id}">Enregistrer le refus</button><button class="btn btn-dark" data-do="accept" data-id="${a.id}">Enregistrer l'acceptation</button>`,
    onOpen() { $("#wd").onclick = () => drawer({ title: "Retirer l'avenant ?", body: `<p style="margin:0">L'avenant ${a.no} est retiré${a.status === "sent" ? " ; prévenez le client qu'il n'est plus valable" : ""}. Le contrat actuel (${D.tnd(ct)} TND) reste inchangé. L'avenant reste visible dans l'historique.</p>`,
      foot: `<button class="btn" data-do="close">Garder l'avenant</button><button class="btn btn-danger" id="ok">Retirer l'avenant</button>`,
      onOpen() { $("#ok").onclick = () => { a.status = "withdrawn"; D.events.unshift({ at: "2026-12-01T10:00", what: "Avenant retiré", ref: root.id, detail: a.no, icon: "git-branch" }); closeDrawer(); toast("Avenant retiré"); render(); }; } }); } });
};
ACT["track"] = (el) => {
  const q = D.quote(el.dataset.id);
  drawer({ title: "Mettre à jour le suivi", body: `<div class="form"><div class="field"><span class="flabel">Avancement</span>${seg("stg", [["start", "À démarrer"], ["prod", "En production"], ["ready", "Prêt"], ["planned", "Pose prévue"]], q.stage)}</div>
      <div class="field" id="pdF"><label for="pd">Date de pose prévue *</label>${inp("pd", q.poseDate || "", 'type="date"')}<span class="err" id="pdErr" hidden>Indiquez la date de pose.</span></div></div>`,
    foot: `<button class="btn" data-do="close">Annuler</button><button class="btn btn-dark" id="ok">Enregistrer</button>`,
    onOpen(d) {
      const sync = () => ($("#pdF").hidden = segVal("stg", d) !== "planned"); $("[data-seg=stg]", d).addEventListener("change", sync); sync();
      $("#ok").onclick = () => { const s = segVal("stg", d);
        if (s === "planned" && !$("#pd").value) { $("#pdErr").hidden = false; return; }
        q.stage = s; if (s === "planned") q.poseDate = $("#pd").value;
        D.events.unshift({ at: "2026-12-01T10:00", what: "Suivi mis à jour", ref: q.id, detail: D.STAGES[s] + (s === "planned" ? " le " + D.dfmt(q.poseDate) : ""), icon: "hammer" });
        closeDrawer(); toast(`Suivi : ${D.STAGES[s]}`); render(); }; } });
};
ACT["fulfil"] = (el) => {
  const q = D.quote(el.dataset.id);
  drawer({ title: "Enregistrer la réalisation", body: `<div class="form"><div class="field"><span class="flabel">Le travail a été</span>${seg("how", ["Retiré par le client", "Livré", "Posé"], "Posé")}</div>${field("Date", inp("fd", D.TODAY, 'type="date"'))}
      <div class="field"><span class="flabel">Photo de fin de chantier</span><label class="btn" style="width:fit-content">${ic("image")}Ajouter une photo<input type="file" accept="image/*" hidden></label></div>${field("Notes (optionnel)", `<textarea class="inp" id="fn"></textarea>`)}</div>`,
    foot: `<button class="btn" data-do="close">Annuler</button><button class="btn btn-dark" id="ok">Enregistrer la réalisation</button>`,
    onOpen(d) { $("#ok").onclick = () => { Object.assign(q, { stage: "done", fulfil: { how: segVal("how", d), date: $("#fd").value } }); D.events.unshift({ at: "2026-12-01T10:00", what: "Réalisation enregistrée", ref: q.id, detail: segVal("how", d), icon: "hammer" }); closeDrawer(); toast("Réalisation enregistrée · facture à préparer"); render(); }; } });
};
ACT["prepare-invoice"] = (el) => {
  const q = D.quote(el.dataset.id), am = D.openAmendment(q);
  // An open amendment blocks the final invoice: explain why and lead to the amendment, not a passing toast.
  if (am) return drawer({ title: "Facture finale bloquée", body: `<div class="banner warn" style="margin:0">${ic("lock")}<div class="grow"><b>Un avenant attend une réponse</b>L'avenant ${am.no} (${D.tnd(D.totals(am).ttc)} TND) n'est ni accepté ni refusé. La facture finale reprend le contrat définitif : enregistrez la réponse du client ou retirez l'avenant.</div></div>`,
    foot: `<button class="btn" data-do="close">Plus tard</button><button class="btn btn-dark" id="ok">Ouvrir l'avenant</button>`, onOpen() { $("#ok").onclick = () => ACT["review-amendment"]({ dataset: { id: am.id } }); } });
  drawer({ title: "Préparer la facture finale", body: `<p style="margin:0 0 14px">Un brouillon non numéroté est créé depuis le contrat actuel. Vous le vérifiez puis l'émettez.</p><dl class="dl" style="margin-bottom:14px"><div><dt>Contrat TTC</dt><dd class="num">${D.tnd(D.contract(q))} TND</dd></div><div><dt>Acomptes encaissés</dt><dd class="num">${D.tnd(D.sum(D.quotePayments(q).filter((p) => p.state === "collected")))} TND</dd></div></dl>${field("Date d'échéance", inp("dd", "2026-12-16", 'type="date"'))}`,
    foot: `<button class="btn" data-do="close">Annuler</button><button class="btn btn-dark" id="ok">Préparer le brouillon</button>`,
    onOpen() { $("#ok").onclick = () => { const f = { id: "f" + Date.now() % 100000, no: null, quote: q.id, customer: q.customer, date: D.TODAY, due: $("#dd").value, state: "draft" }; D.invoices.push(f); closeDrawer(); toast("Brouillon de facture créé"); go(`#/factures/${f.id}`); }; } });
};

// ---- Devis editor ------------------------------------------------------------
route(/^\/devis\/(nouveau|q\w+\/modifier)$/, (arg) => {
  const isNew = arg === "nouveau", src = isNew ? null : D.quote(arg.split("/")[0]);
  const locked = src && src.status !== "draft";
  const q = src ? JSON.parse(JSON.stringify(src)) : { customer: current.q.get("c") || "", project: "", site: "", contact: "", sitePhone: "", lines: [], discount: 0, transport: 0, pose: 0, vat: D.company.vat, advance: { mode: "none" }, valid: "2026-12-31", notes: "", terms: D.company.terms };
  window.__draft = q;
  return {
    title: isNew ? "Nouveau devis" : "Modifier " + src.no,
    bar: crumb(isNew ? [["Devis", "#/devis"], ["Nouveau devis"]] : [["Devis", "#/devis"], [src.no, `#/devis/${src.parent || src.id}`], ["Modifier"]]) + barActions(`<a class="btn" href="${isNew ? "#/devis" : `#/devis/${src.parent || src.id}`}">Annuler</a><button class="btn btn-dark" id="qSave" ${locked ? "disabled" : ""}>${isNew ? "Créer le devis" : "Enregistrer les modifications"}</button>`),
    html: `<h1>${isNew ? "Nouveau devis" : src.kind === "amendment" ? "Avenant " + src.no : "Modifier " + src.no}</h1>
      ${locked ? `<div class="banner warn">${ic("lock")}<div class="grow"><b>${src.status === "sent" ? "Ce devis a déjà été envoyé" : "Ce devis est accepté"}</b>${src.status === "sent" ? "Créez une nouvelle version pour le modifier ; le client garde l'ancienne jusqu'à votre envoi." : "Pour changer le contrat, créez un avenant."}</div>${src.status === "sent" ? `<button class="btn" id="newRev">Créer une nouvelle version</button>` : `<button class="btn" data-do="amend" data-id="${src.id}">Créer un avenant</button>`}</div>` : ""}
      <div class="grid-2" style="grid-template-columns:minmax(0,1fr) 320px"><div class="stack" ${locked ? 'inert style="opacity:.6"' : ""}>
        <div class="mcard card-pad"><h2 style="margin-bottom:14px">Informations</h2><div class="form">
          <div class="field"><label for="fc">Client *</label><div style="display:flex;gap:8px"><select class="inp" id="fc"><option value="">Choisir un client</option>${D.customers.map((c) => `<option value="${c.id}" ${c.id === q.customer ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select><button type="button" class="btn fc-new" id="fcNew" style="flex:none" aria-label="Nouveau client">${ic("plus")}<span>Nouveau client</span></button></div><span class="err" id="fcErr" hidden>Choisissez un client.</span></div>
          <div class="row-2">${field("Nom du projet", inp("fp", q.project, 'placeholder="Ex. Villa, 4 fenêtres"'))}${field("Adresse du chantier", inp("fs", q.site))}</div>
          <div class="row-2">${field("Contact sur place", inp("fct", q.contact))}${field("Téléphone sur place", inp("fph", q.sitePhone, 'inputmode="tel"'))}</div></div></div>
        <div class="mcard card-pad"><div class="card-h"><h2>Lignes du devis</h2><div class="head-actions"><button class="btn" id="addCat">${ic("package")}Ajouter depuis le catalogue</button><button class="btn" id="addFree">${ic("plus")}Ajouter une ligne libre</button></div></div>
          <table class="tbl editor"><tbody id="lines"></tbody></table>
          <p class="muted" id="noLines" style="margin:14px 0 0">Ajoutez une première ligne depuis le catalogue ou une ligne libre.</p><span class="err" id="lnErr" hidden style="color:var(--late);font-size:12.5px">Ajoutez au moins une ligne.</span></div>
        <div class="mcard card-pad"><h2 style="margin-bottom:14px">Notes et conditions</h2><div class="form">${field("Note imprimée sur le devis", `<textarea class="inp" id="fnote">${esc(q.notes || "")}</textarea>`)}${field("Conditions générales", `<textarea class="inp" id="fterms">${esc(q.terms || "")}</textarea>`)}${field("Notes internes", `<textarea class="inp" placeholder="Visible seulement par l'équipe"></textarea>`)}</div></div>
      </div>
      <div class="stack side-sticky" ${locked ? "inert" : ""}><div class="mcard card-pad"><h2 style="margin-bottom:12px">Totaux &amp; conditions</h2>
        <div class="form"><div class="row-2">${field("Remise", inp("fdisc", q.discount, 'inputmode="decimal" class="inp num"'))}${field("TVA %", inp("fvat", q.vat, 'inputmode="decimal"'))}</div><div class="row-2">${field("Transport", inp("ftr", q.transport, 'inputmode="decimal"'))}${field("Pose", inp("fpo", q.pose || 0, 'inputmode="decimal"'))}</div></div>
        <div class="totals num" id="tot" style="width:100%"></div>
        <div class="field" style="margin-top:14px"><span class="flabel">Acompte demandé (optionnel)</span>${seg("adv", [["none", "Aucun"], ["pct", "En %"], ["amount", "Montant"]], q.advance.mode)}<div id="advIn" style="margin-top:8px"></div></div>
        ${field("Valable jusqu'au", inp("fval", q.valid, 'type="date"'))}</div></div></div>`,
    after() { quoteEditor(q, src, isNew); },
  };
}, "devis");
function quoteEditor(q, src, isNew) {
  const num = (v) => parseFloat(String(v).replace(",", ".")) || 0;
  let dirty = false; window.leaveGuard = () => dirty;
  $("#main").oninput = $("#main").onchange = () => (dirty = true);
  // Line card order (UXR-006): unit, dimensions, quantity, price, description. Units are buttons; forfait only on old lines (D11.4).
  const units = (l) => Object.entries(D.UNITS).filter(([k]) => k !== "forfait" || l.unit === "forfait");
  const needW = (l) => l.unit === "m2" || l.unit === "ml", needH = (l) => l.unit === "m2";
  const lbl = (t) => `<span class="lbl">${t}</span>`;
  const drawLines = () => {
    $("#lines").innerHTML = q.lines.map((l, i) => `<tr data-i="${i}">
      <td class="unit-td">${lbl("Unité")}<div class="segc unit" role="group" aria-label="Unité">${units(l).map(([k, v]) => `<button type="button" data-unit="${k}" aria-pressed="${k === l.unit}">${v}</button>`).join("")}</div></td>
      <td>${lbl("Largeur (mm)")}<input class="inp num" data-k="w" value="${l.w || ""}" ${needW(l) ? "" : "disabled"} inputmode="numeric" aria-label="Largeur en mm" placeholder="${needW(l) ? "mm" : "—"}"></td>
      <td>${lbl("Hauteur (mm)")}<input class="inp num" data-k="h" value="${l.h || ""}" ${needH(l) ? "" : "disabled"} inputmode="numeric" aria-label="Hauteur en mm" placeholder="${needH(l) ? "mm" : "—"}"></td>
      <td>${lbl("Quantité")}<input class="inp num" data-k="q" value="${l.q}" inputmode="decimal" aria-label="Quantité"></td>
      <td>${lbl("Prix unitaire HT")}<input class="inp num" data-k="pu" value="${l.pu || ""}" inputmode="decimal" aria-label="Prix unitaire HT"></td>
      <td class="amt num" data-tot>${D.tnd(D.lineTotal(l))}</td><td style="align-self:end"><button class="btn btn-ghost btn-icon" data-del aria-label="Supprimer la ligne">${ic("trash-2")}</button></td>
      <td class="desc">${lbl("Description / référence")}<input class="inp" data-k="d" value="${esc(l.d)}" aria-label="Description" placeholder="Ex. Fenêtre coulissante 2 vantaux, alu blanc"><span class="err" data-err hidden></span></td></tr>`).join("");
    $("#noLines").hidden = q.lines.length > 0; totals();
  };
  const totals = () => {
    Object.assign(q, { discount: num($("#fdisc").value), vat: num($("#fvat").value), transport: num($("#ftr").value), pose: num($("#fpo").value) });
    const t = D.totals(q), adv = D.advanceRequested(q);
    $("#tot").innerHTML = `<div><span>Sous-total HT</span><span>${D.tnd(t.sub)}</span></div><div><span>Remise</span><span>− ${D.tnd(q.discount)}</span></div><div><span>Transport + Pose</span><span>${D.tnd(q.transport + q.pose)}</span></div><div><span>TVA (${q.vat} %)</span><span>${D.tnd(t.vat)}</span></div><div class="t"><span>Total TTC</span><span>${D.tnd(t.ttc)}</span></div>${adv ? `<div><span>Acompte demandé</span><span>${D.tnd(adv)}</span></div>` : ""}`;
  };
  const advIn = () => {
    const m = segVal("adv"); q.advance = { mode: m, val: q.advance.val || (m === "pct" ? 30 : 0) };
    $("#advIn").innerHTML = m === "none" ? "" : `<input class="inp num" id="advV" value="${q.advance.val}" inputmode="decimal" aria-label="${m === "pct" ? "Pourcentage d'acompte" : "Montant d'acompte (TND)"}"><span class="hint">${m === "pct" ? "% du TTC" : "Montant d'acompte (TND)"}</span><span class="err" id="advErr" hidden>L'acompte doit être inférieur au total TTC.</span>`;
    $("#advV")?.addEventListener("input", (e) => { q.advance.val = num(e.target.value); totals(); });
    totals();
  };
  $("#lines").addEventListener("input", (e) => {
    const tr = e.target.closest("tr"), k = e.target.dataset.k; if (!k) return;
    const l = q.lines[tr.dataset.i];
    l[k] = k === "d" ? e.target.value : num(e.target.value);
    tr.querySelector("[data-tot]").textContent = D.tnd(D.lineTotal(l)); totals();
  });
  $("#lines").addEventListener("click", (e) => {
    const u = e.target.closest("[data-unit]");
    if (u) { const l = q.lines[u.closest("tr").dataset.i]; l.unit = u.dataset.unit; if (!needW(l)) l.w = 0; if (!needH(l)) l.h = 0; dirty = true; drawLines(); return; }
    if (e.target.closest("[data-del]")) {
      const i = +e.target.closest("tr").dataset.i, gone = q.lines.splice(i, 1)[0]; dirty = true; drawLines();
      toast("Ligne supprimée", () => { q.lines.splice(i, 0, gone); drawLines(); });
    }
  });
  ["fdisc", "fvat", "ftr", "fpo"].forEach((id) => $("#" + id).addEventListener("input", totals));
  $("[data-seg=adv]").addEventListener("change", advIn);
  const focusFirst = () => { const tr = $$("#lines tr").pop(); (tr.querySelector("input:not([disabled])")).focus(); };
  $("#addFree").onclick = () => { const prev = q.lines[q.lines.length - 1]; q.lines.push({ d: "", unit: prev && prev.unit !== "forfait" ? prev.unit : "m2", q: 1, pu: 0, w: 0, h: 0, cat: "Autre" }); dirty = true; drawLines(); focusFirst(); };
  $("#addCat").onclick = () => drawer({ title: "Ajouter depuis le catalogue", body: `<div class="search" style="height:44px;margin-bottom:10px">${ic("search")}<input id="ps" placeholder="Rechercher un produit" autofocus aria-label="Rechercher un produit"></div><div id="pl"></div>`,
    onOpen() { const draw = () => { const t = $("#ps").value.toLowerCase(); $("#pl").innerHTML = D.products.filter((p) => p.active && p.name.toLowerCase().includes(t)).map((p) => `<button class="btn" style="width:100%;justify-content:space-between;height:auto;min-height:48px;margin-bottom:6px;text-align:start" data-p="${p.id}"><span>${esc(p.name)}<small class="muted" style="display:block">${p.type} · ${D.UNITS[p.unit]}</small></span><span class="num">${D.tnd(p.price)}</span></button>`).join(""); }; $("#ps").oninput = draw; draw();
      // Dimensions start empty: the user measures, the catalogue never guesses 1000 × 1000.
      $("#pl").onclick = (e) => { const b = e.target.closest("[data-p]"); if (!b) return; const p = D.products.find((x) => x.id === b.dataset.p); q.lines.push({ d: p.name, unit: p.unit === "forfait" ? "piece" : p.unit, q: 1, pu: p.price, w: 0, h: 0, cat: p.type }); dirty = true; closeDrawer(); drawLines(); setTimeout(focusFirst, 80); }; } });
  $("#fcNew").onclick = () => clientForm(null, (c) => { const s = $("#fc"); s.insertAdjacentHTML("beforeend", `<option value="${c.id}">${esc(c.name)}</option>`); s.value = c.id; $("#fcErr").hidden = true; dirty = true; });
  $("#newRev") && ($("#newRev").onclick = () => { src.status = "draft"; src.revision = (src.revision || 0) + 1; toast(`Version R${src.revision} créée en brouillon`); render(); });
  $("#qSave").onclick = () => {
    const c = $("#fc").value; let bad = false;
    $("#fcErr").hidden = !!c; if (!c) bad = true;
    $("#lnErr").hidden = q.lines.length > 0; if (!q.lines.length) bad = true;
    // Required measures per unit, shown on the line itself.
    $$("#lines tr").forEach((tr) => { const l = q.lines[tr.dataset.i], e = tr.querySelector("[data-err]");
      const msg = needW(l) && !l.w ? "Indiquez la largeur en mm." : needH(l) && !l.h ? "Indiquez la hauteur en mm." : !l.pu ? "Indiquez le prix unitaire." : !l.d.trim() ? "Indiquez une description." : "";
      e.textContent = msg; e.hidden = !msg; if (msg) bad = true; });
    const adv = D.advanceRequested(q); if ($("#advErr")) { $("#advErr").hidden = adv < D.totals(q).ttc || !adv; if (adv >= D.totals(q).ttc && adv) bad = true; }
    if (bad) { toast("Vérifiez les champs signalés"); ($("#main .err:not([hidden])")?.closest(".field, td")?.querySelector("input, select") || $("#fc")).focus(); return; }
    Object.assign(q, { customer: c, project: $("#fp").value || "Sans titre", site: $("#fs").value, contact: $("#fct").value, sitePhone: $("#fph").value, valid: $("#fval").value, notes: $("#fnote").value, terms: $("#fterms").value });
    if (isNew) { Object.assign(q, { id: "q" + Date.now() % 100000, no: "DEV-26-74" + (16 + D.quotes.length), status: "draft", date: D.TODAY, revision: 0 }); D.quotes.push(q); }
    else Object.assign(src, q);
    dirty = false;
    toast(isNew ? "Devis créé en brouillon" : "Modifications enregistrées");
    go(`#/devis/${q.parent || q.id}`);
  };
  drawLines(); advIn();
}

// ---- Travaux -------------------------------------------------------------------
route(/^\/travaux$/, () => {
  const jobs = roots().filter((q) => q.status === "accepted");
  const cols = [["À démarrer", ["start"]], ["En production", ["prod"]], ["Prêt / pose prévue", ["ready", "planned"]], ["Réalisé · à facturer", ["done"]], ["Facturé · à encaisser", ["invoiced"]]];
  const card = (q) => { const c = D.cust(q.customer), ct = D.contract(q), ps = D.quotePayments(q), coll = D.sum(ps.filter((p) => p.state === "collected")), pend = D.sum(ps.filter((p) => p.state === "pending")), n = D.nextStep(q), f = D.invoiceOf(q);
    if (q.stage === "invoiced" && f && D.invMoney(f).rest <= 0) return "";
    return `<a class="job" href="#/devis/${q.id}?t=${q.stage === "invoiced" || q.stage === "done" ? "finance" : "suivi"}"><b>${esc(c.name)}</b><span class="w">${esc(q.project)}</span>
      <div class="moneybar" style="margin:4px 0 0;height:6px" aria-hidden="true"><i style="flex:${coll || 0.0001};background:var(--in)"></i><i style="flex:${pend || 0.0001};background:var(--pend-mark)"></i><i style="flex:${Math.max(0.0001, ct - coll - pend)};background:#E5E5E5"></i></div>
      <span class="f"><span class="muted">${q.poseDate && q.stage !== "invoiced" && q.stage !== "done" ? "Pose " + D.dfmt(q.poseDate) : q.fulfil ? q.fulfil.how + " " + D.dfmt(q.fulfil.date) : q.no}</span><b class="num">${D.tnd(ct)}</b></span>
      ${D.openAmendment(q) ? `<span class="st info" style="width:fit-content">Avenant en attente</span>` : `<span class="job-next">${ic("arrow-right")}${n.label}</span>`}</a>`; };
  return {
    title: "Travaux",
    bar: crumb([["Travaux"]]) + defaultActions,
    html: `<div class="head"><div><h1>Travaux</h1><p class="sub">Les devis acceptés, de la production à l'encaissement.</p></div></div>
      <div class="board">${cols.map(([l, s]) => { const list = jobs.filter((q) => s.includes(q.stage)).map(card).filter(Boolean); return `<section class="col" aria-label="${l}"><div class="col-h">${l}<span class="num">${list.length}</span></div>${list.join("") || `<p class="muted" style="margin:6px 4px;font-size:13px">Rien ici.</p>`}</section>`; }).join("")}</div>
      <div class="legend" style="margin-top:14px"><span><i style="background:var(--in)"></i>Encaissé</span><span><i style="background:var(--pend-mark)"></i>En attente</span><span><i style="background:#E5E5E5"></i>Non couvert</span></div>`,
  };
}, "travaux");
