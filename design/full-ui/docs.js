// Professional A4 documents (devis, facture): amount in words, model, templates, letterhead settings, print.
D.company.doc = {
  template: "classique", accent: "#0F1F3D", logo: null, stamp: null,
  rc: "B01234562019", bank: "BIAT · Agence Sfax", rib: "08 ••• •••• •••• •••• 45",
  preprinted: false, mt: 40, mb: 25, words: true,
};

// Issued invoices keep the letterhead and company details frozen at issue time.
const freeze = () => ({ doc: { ...D.company.doc }, company: { ...D.company } });
D.invoices.forEach((f) => { if (f.state === "issued" && !f.snap) f.snap = freeze(); });
ACT["open-file"] = () => toast("Justificatif ouvert dans un nouvel onglet");

// ---- Amount in French words (TND: dinars and millimes) ----------------------------
const W0 = ["zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix", "onze", "douze", "treize", "quatorze", "quinze", "seize"];
const WT = { 2: "vingt", 3: "trente", 4: "quarante", 5: "cinquante", 6: "soixante" };
function below100(n) {
  if (n < 17) return W0[n];
  if (n < 20) return "dix-" + W0[n - 10];
  const t = Math.floor(n / 10), u = n % 10;
  if (t === 7 || t === 9) { const rest = n - (t === 7 ? 60 : 80); return (t === 7 ? "soixante" : "quatre-vingt") + (t === 7 && rest === 11 ? " et " : "-") + below100(rest); }
  if (t === 8) return u === 0 ? "quatre-vingts" : "quatre-vingt-" + W0[u];
  return WT[t] + (u === 0 ? "" : u === 1 ? " et un" : "-" + W0[u]);
}
// final=false when followed by "mille": "quatre-vingt mille", "deux cent mille".
function below1000(n, final) {
  const h = Math.floor(n / 100), r = n % 100;
  let s = h === 0 ? "" : h === 1 ? "cent" : W0[h] + " cent" + (r === 0 && final ? "s" : "");
  if (r) { let w = below100(r); if (!final && r === 80) w = "quatre-vingt"; s += (s ? " " : "") + w; }
  return s;
}
function frWords(n) {
  if (n === 0) return "zéro";
  const m = Math.floor(n / 1e6), k = Math.floor(n / 1000) % 1000, r = n % 1000, out = [];
  if (m) out.push(below1000(m, true) + " million" + (m > 1 ? "s" : ""));
  if (k) out.push(k === 1 ? "mille" : below1000(k, false) + " mille");
  if (r) out.push(below1000(r, true));
  return out.join(" ");
}
function amountWords(v) {
  const d = Math.floor(v + 1e-9), mil = Math.round((v - d) * 1000);
  const de = d >= 1e6 && d % 1e6 === 0 ? " de" : ""; // "un million de dinars"
  const s = `${frWords(d)}${de} dinar${d > 1 ? "s" : ""}${mil ? ` et ${frWords(mil)} millime${mil > 1 ? "s" : ""}` : ""}`;
  return s[0].toUpperCase() + s.slice(1);
}

// ---- Document model ------------------------------------------------------------------
function docModel(kind, id) {
  if (kind === "f") {
    const f = D.invoice(id), q = D.quote(f.quote), sc = D.scope(q), m = D.invMoney(f), t = D.totals(sc);
    return { title: "Facture", no: f.no, draft: f.state === "draft", snap: f.snap, date: f.date, label2: "Échéance", date2: f.due, ref: `Devis ${q.no}`, c: D.cust(f.customer), src: sc, t, adv: m.advances, net: D.r3(t.ttc - m.advances), lead: "Arrêtée la présente facture à la somme de" };
  }
  const q = D.quote(id), t = D.totals(q);
  return { title: q.kind === "amendment" ? "Avenant" : "Devis", no: q.no + (q.revision ? ` · R${q.revision}` : ""), draft: q.status === "draft", date: q.date, label2: "Valable jusqu'au", date2: q.valid, ref: q.parent ? `Avenant au devis ${D.quote(q.parent).no}` : "", c: D.cust(q.customer), src: q, t, advReq: D.advanceRequested(q), lead: "Arrêté le présent devis à la somme de", quote: true };
}

// ---- Template -------------------------------------------------------------------------
const ddate = (d) => (d ? d.split("-").reverse().join("/") : "—"); // documents carry the full date
function docHTML(m) {
  const s = m.snap?.doc || D.company.doc, C = m.snap?.company || D.company, q = m.src, t = m.t, n = D.tnd;
  const contact = `${esc(C.address)}<br>Tél. ${esc(C.phone)} · ${esc(C.email)}${C.mf ? `<br>MF ${esc(C.mf)}` : ""}`;
  // With a logo the trade name is already in the mark: print only the legal name (if different) and contact lines.
  const brand = s.logo
    ? `<div class="d-brand"><img src="${s.logo}" alt="Logo ${esc(C.name)}"><p>${C.legal && C.legal !== C.name ? esc(C.legal) + "<br>" : ""}${contact}</p></div>`
    : `<div class="d-brand"><b>${esc(C.legal || C.name)}</b><p>${contact}</p></div>`;
  const unit = (l) => D.UNITS[l.unit] + (l.q > 1 && (l.unit === "piece" || l.unit === "forfait") ? "s" : "");
  const rows = q.lines.map((l, i) => `<tr><td class="d-n">${i + 1}</td><td><b>${esc(l.d)}</b></td><td>${D.dims(l)}</td><td class="r">${l.q} ${unit(l)}</td><td class="r">${n(l.pu)}</td><td class="r">${n(D.lineTotal(l))}</td></tr>`).join("");
  const minor = [["Total brut HT", t.sub], q.discount ? ["Remise", -q.discount] : null, q.transport ? ["Transport", q.transport] : null, q.pose ? ["Pose", q.pose] : null, ["Total HT", t.ht], [`TVA ${q.vat} %`, t.vat]].filter(Boolean)
    .map(([k, v], i) => `<tr${k === "Total HT" ? ' class="d-strong"' : ""}><td>${k}</td><td class="r">${v < 0 ? "− " + n(-v) : n(v)}</td></tr>`).join("");
  const tot = minor
    + (m.adv
      ? `<tr class="d-strong"><td>Total TTC</td><td class="r">${n(t.ttc)}</td></tr><tr><td>Acomptes déduits</td><td class="r">− ${n(m.adv)}</td></tr><tr class="d-final"><td>Net à payer après acomptes</td><td class="r">${n(m.net)} TND</td></tr>`
      : `<tr class="d-final"><td>Total TTC</td><td class="r">${n(t.ttc)} TND</td></tr>`)
    + (m.advReq ? `<tr><td>Acompte demandé${q.advance.mode === "pct" ? ` (${q.advance.val} %)` : ""}</td><td class="r">${n(m.advReq)}</td></tr>` : "");
  const pre = s.preprinted ? ` pre" style="--acc:${s.accent};--mt:${s.mt}mm;--mb:${s.mb}mm` : `" style="--acc:${s.accent}`;
  const company = `<div><span class="d-lab">Cachet et signature de l'entreprise</span>${s.stamp ? `<img src="${s.stamp}" alt="Cachet">` : ""}</div>`;
  return `<article class="a4 t-${s.template}${pre}">
    ${m.draft ? `<div class="d-wm" aria-hidden="true">BROUILLON</div>` : ""}
    <header class="d-hd">${brand}<div class="d-title"><h1>${m.title}</h1>
      <dl class="d-meta"><dt>N°</dt><dd><b>${m.no || "Non émise"}</b></dd><dt>Date</dt><dd>${ddate(m.date)}</dd><dt>${m.label2}</dt><dd>${ddate(m.date2)}</dd>${m.ref ? `<dt>Référence</dt><dd>${m.ref}</dd>` : ""}</dl></div></header>
    <section class="d-parties"><div><span class="d-lab">${m.quote ? "Client" : "Facturé à"}</span><b>${esc(m.c.legal || m.c.name)}</b><br>${esc(m.c.address)}${m.c.mf ? `<br>MF ${esc(m.c.mf)}` : ""}<br>Tél. ${esc(m.c.phone)}</div>
      <div><span class="d-lab">Chantier</span><b>${esc(q.project)}</b><br>${esc(q.site || "")}</div></section>
    <table class="d-tbl"><thead><tr><th class="d-n">N°</th><th>Désignation</th><th>Dimensions</th><th class="r">Quantité</th><th class="r">P.U. HT</th><th class="r">Total HT</th></tr></thead><tbody>${rows}</tbody></table>
    <div class="d-sum"><div class="d-words">${s.words ? `<span class="d-lab">${m.lead}</span>${amountWords(t.ttc)} toutes taxes comprises.` : ""}</div>
      <div><table class="d-tot"><tbody>${tot}</tbody></table><p class="d-due">${m.quote ? `Offre valable jusqu'au ${ddate(m.date2)}` : `À régler avant le ${ddate(m.date2)}`}</p></div></div>
    ${C.terms || q.notes ? `<div class="d-terms"><span class="d-lab">Conditions</span>${esc(q.notes ? q.notes + " " : "")}${esc(C.terms)}</div>` : ""}
    <div class="d-sign">${m.quote ? `${company}<div><span class="d-lab">Bon pour accord · date et signature du client</span></div>` : `<span></span>${company}`}</div>
    <footer class="d-ft"><span>${esc(C.legal || C.name)} · ${esc(C.address)}${C.mf ? ` · MF ${esc(C.mf)}` : ""}${s.rc ? ` · RC ${esc(s.rc)}` : ""}<br>${s.bank ? `Banque ${esc(s.bank)}` : ""}${s.rib ? ` · RIB ${esc(s.rib)}` : ""}</span><span class="d-pg">Page 1 / 1</span></footer>
  </article>`;
}
const docSheet = (m) => `<div class="sheet-wrap">${docHTML(m)}</div>`;
window.fitSheets = () => $$(".sheet-wrap").forEach((w) => { const a = w.firstElementChild; a.style.transform = ""; const k = Math.min(1, w.clientWidth / a.offsetWidth); a.style.transform = `scale(${k})`; w.style.height = a.offsetHeight * k + "px"; });
addEventListener("resize", () => window.fitSheets());

// ---- Print / PDF ----------------------------------------------------------------------
function printDoc(kind, id) { $("#printArea").innerHTML = docHTML(docModel(kind, id)); setTimeout(() => window.print(), 50); }
ACT["print"] = (el) => {
  const p = current.path, f = p.match(/^\/factures\/(f\w+)/), q = p.match(/^\/devis\/(q\w+)/);
  if (el.dataset?.doc) { const [k, id] = el.dataset.doc.split(":"); return printDoc(k, id); }
  if (f) return printDoc("f", f[1]);
  if (q) return printDoc("q", D.scope(D.quote(q[1])).id);
  toast("Aperçu d'impression ouvert");
};

// ---- Settings: Mise en page des documents -------------------------------------------------
const ACCENTS = [["#0F1F3D", "Bleu nuit"], ["#1A1A1A", "Noir"], ["#0E6E6E", "Pétrole"], ["#7A1F2B", "Bordeaux"], ["#4B5D2A", "Olive"], ["#2F5FD0", "Bleu"]];
const SAMPLE_LOGO = "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="240" height="80" viewBox="0 0 240 80"><rect x="2" y="6" width="68" height="68" rx="14" fill="#0F1F3D"/><path d="M18 60 36 20l18 40M25 46h22" stroke="#fff" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"/><text x="84" y="40" font-family="Inter,Arial" font-weight="800" font-size="24" fill="#0F1F3D">ATLAS ALU</text><text x="84" y="62" font-family="Inter,Arial" font-size="13" letter-spacing="2" fill="#5B6676">MENUISERIE</text></svg>`);
let pvKind = "f";
route(/^\/parametres\/documents$/, () => {
  const s = D.company.doc;
  return {
    title: "Mise en page des documents",
    bar: crumb([["Paramètres", "#/parametres"], ["Mise en page des documents"]]) + barActions(`<button class="btn btn-dark" id="pvPrint">${ic("printer")}Aperçu PDF</button>`),
    html: `<div class="head"><div><h1>Mise en page des documents</h1><p class="sub">Logo, couleur et en-tête de vos devis et factures. Les factures déjà émises gardent leur mise en page d'origine.</p></div></div>
      <div class="doc-set">
        <div class="stack">
          <div class="mcard card-pad"><h2 style="margin-bottom:14px">Modèle</h2><div class="form">
            ${seg("tpl", [["classique", "Classique"], ["moderne", "Moderne"], ["compact", "Compact"]], s.template)}
            <div class="field"><span class="flabel">Couleur</span><div class="acc-row" role="group" aria-label="Couleur des documents">${ACCENTS.map(([c, l]) => `<button type="button" class="acc" data-acc="${c}" aria-label="${l}" aria-pressed="${c === s.accent}" style="background:${c}"></button>`).join("")}<label class="acc acc-custom" title="Autre couleur"><input type="color" id="accC" value="${s.accent}" aria-label="Autre couleur"></label></div></div></div></div>
          <div class="mcard card-pad"><h2 style="margin-bottom:14px">Logo et cachet</h2><div class="form">
            <div class="field"><span class="flabel">Logo</span><div class="up-row"><span class="thumb">${s.logo ? `<img src="${s.logo}" alt="">` : ic("image")}</span><label class="btn">${ic("upload")}Importer<input type="file" accept="image/png,image/jpeg,image/svg+xml" hidden id="upLogo"></label>${s.logo ? `<button class="btn btn-ghost btn-danger" id="rmLogo">Retirer</button>` : `<button class="btn btn-ghost" id="sampleLogo">Logo d'exemple</button>`}</div><span class="hint">PNG, JPG ou SVG, 1 Mo maximum. Fond transparent conseillé.</span><span class="err" id="logoErr" hidden></span></div>
            <div class="field"><span class="flabel">Cachet et signature</span><div class="up-row"><span class="thumb">${s.stamp ? `<img src="${s.stamp}" alt="">` : ic("pencil")}</span><label class="btn">${ic("upload")}Importer<input type="file" accept="image/png,image/jpeg" hidden id="upStamp"></label>${s.stamp ? `<button class="btn btn-ghost btn-danger" id="rmStamp">Retirer</button>` : ""}</div><span class="hint">Photo du cachet, imprimée dans la case « Cachet et signature ».</span><span class="err" id="stampErr" hidden></span></div></div></div>
          <div class="mcard card-pad"><h2 style="margin-bottom:14px">Papier à en-tête</h2><div class="form">
            <label class="check"><input type="checkbox" id="pre" ${s.preprinted ? "checked" : ""}><span>J'imprime sur du papier à en-tête pré-imprimé<small class="muted" style="display:block">Le logo, l'adresse et le pied de page ne sont pas imprimés ; seules les marges sont réservées.</small></span></label>
            <div class="row-2" id="preM" ${s.preprinted ? "" : "hidden"}>${field("Marge du haut (mm)", inp("mt", s.mt, 'inputmode="numeric"'))}${field("Marge du bas (mm)", inp("mb", s.mb, 'inputmode="numeric"'))}</div></div></div>
          <div class="mcard card-pad"><h2 style="margin-bottom:4px">Mentions</h2><p class="muted" style="margin:0 0 14px;font-size:13px">Raison sociale, adresse et matricule fiscal viennent du <a class="link" href="#/parametres">profil de l'entreprise</a>.</p><div class="form">
            ${field("Registre du commerce (RC)", inp("rc", s.rc))}<div class="row-2">${field("Banque", inp("bank", s.bank))}${field("RIB", inp("rib", s.rib))}</div>
            <label class="check"><input type="checkbox" id="words" ${s.words ? "checked" : ""}><span>Écrire le montant total en lettres</span></label></div></div>
        </div>
        <div class="doc-pv"><div class="pv-bar">${seg("pvk", [["f", "Facture"], ["q", "Devis"]], pvKind)}<span class="muted" style="font-size:12.5px">Aperçu avec des données réelles</span></div><div id="pv"></div></div>
      </div>`,
    after() {
      const draw = () => { $("#pv").innerHTML = docSheet({ ...(pvKind === "f" ? docModel("f", "f1") : docModel("q", "q8")), snap: null }); fitSheets(); };
      const upd = (patch, full) => { Object.assign(s, patch); full ? (render(), 0) : draw(); };
      $("[data-seg=tpl]").addEventListener("change", () => upd({ template: segVal("tpl") }));
      $("[data-seg=pvk]").addEventListener("change", () => { pvKind = segVal("pvk"); draw(); });
      $$("[data-acc]").forEach((b) => (b.onclick = () => { $$("[data-acc]").forEach((x) => x.setAttribute("aria-pressed", x === b)); $("#accC").value = b.dataset.acc; upd({ accent: b.dataset.acc }); }));
      $("#accC").oninput = (e) => { $$("[data-acc]").forEach((x) => x.setAttribute("aria-pressed", "false")); upd({ accent: e.target.value }); };
      const file = (inputId, errId, key) => ($(inputId).onchange = (e) => {
        const f = e.target.files[0], err = $(errId); err.hidden = true; if (!f) return;
        if (!/^image\/(png|jpeg|svg\+xml)$/.test(f.type)) { err.textContent = "Format non accepté : utilisez PNG, JPG ou SVG."; err.hidden = false; return; }
        if (f.size > 1024 * 1024) { err.textContent = "Fichier trop lourd : 1 Mo maximum."; err.hidden = false; return; }
        const r = new FileReader(); r.onload = () => { upd({ [key]: r.result }, true); toast(key === "logo" ? "Logo importé" : "Cachet importé"); }; r.readAsDataURL(f);
      });
      file("#upLogo", "#logoErr", "logo"); file("#upStamp", "#stampErr", "stamp");
      $("#sampleLogo") && ($("#sampleLogo").onclick = () => upd({ logo: SAMPLE_LOGO }, true));
      $("#rmLogo") && ($("#rmLogo").onclick = () => upd({ logo: null }, true));
      $("#rmStamp") && ($("#rmStamp").onclick = () => upd({ stamp: null }, true));
      $("#pre").onchange = (e) => { $("#preM").hidden = !e.target.checked; upd({ preprinted: e.target.checked }); };
      const mm = (v, d) => Math.min(120, Math.max(0, parseInt(v, 10) || d));
      $("#mt").oninput = (e) => upd({ mt: mm(e.target.value, 40) }); $("#mb").oninput = (e) => upd({ mb: mm(e.target.value, 25) });
      ["rc", "bank", "rib"].forEach((k) => ($("#" + k).oninput = (e) => upd({ [k]: e.target.value })));
      $("#words").onchange = (e) => upd({ words: e.target.checked });
      $("#pvPrint").onclick = () => { $("#printArea").innerHTML = docHTML({ ...(pvKind === "f" ? docModel("f", "f1") : docModel("q", "q8")), snap: null }); setTimeout(() => window.print(), 50); };
      draw();
    },
  };
}, "parametres");
