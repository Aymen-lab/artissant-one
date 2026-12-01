// Full UI prototype: router, shell, drawer, shared bits, Home and Actions.
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const ic = (n, cls = "") => `<svg class="i ${cls}"><use href="#i-${n}"/></svg>`;
const COLORS = ["#3E6AE1", "#E07A2E", "#1A9AA0", "#1F9D61", "#D64545", "#5B6676"];
const initials = (n) => n.replace(/^(Société|Hôtel|Clinique)\s+/, "").split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
const color = (n) => COLORS[[...n].reduce((s, ch) => s + ch.charCodeAt(0), 0) % COLORS.length];
const logo = (c, lg) => `<span class="logo${lg ? " lg" : ""}" style="background:${color(c.name)}">${esc(initials(c.name))}</span>`;
const st = ([label, tone]) => `<span class="st ${tone}">${label}</span>`;
const amt = (v, cls = "") => `<span class="num ${cls}">${D.tnd(v)}</span>`;
const money = (v) => `${D.tnd(v)} <small>TND</small>`;
const custCell = (c, sub) => `<div class="cust">${logo(c)}<div>${esc(c.name)}${sub ? `<small>${sub}</small>` : ""}</div></div>`;

// ---- Router -------------------------------------------------------------
const routes = [];
const route = (re, fn, nav) => routes.push({ re, fn, nav });
let current = { nav: "home" };
function render() {
  const [path, qs] = (location.hash.replace(/^#/, "") || "/").split("?");
  for (const r of routes) {
    const m = path.match(r.re);
    if (m) {
      current = { nav: r.nav, path, q: new URLSearchParams(qs || "") };
      window.leaveGuard = null; $("#main").oninput = $("#main").onchange = null;
      const out = r.fn(...m.slice(1));
      $("#bar").innerHTML = out.bar || "";
      mobileBar();
      $("#main").innerHTML = out.html;
      out.after?.();
      window.fitSheets?.();
      shell();
      document.title = `${out.title} · Artissant-One`;
      return;
    }
  }
  location.hash = "#/";
}
const go = (h) => { if (location.hash === h) render(); else location.hash = h; };
// Mobile top bar: search icon, and the secondary bar buttons (hidden by CSS) gathered in one "Autres actions" menu.
function mobileBar() {
  let acts = $("#bar .bar-actions");
  if (!acts) { $("#bar").insertAdjacentHTML("beforeend", barActions("")); acts = $("#bar .bar-actions"); }
  const extra = $$(":scope > .btn:not(.btn-dark)", acts);
  const items = extra.map((b) => { const c = b.cloneNode(true); c.removeAttribute("id"); c.className = ""; c.setAttribute("role", "menuitem"); return c.outerHTML; }).join("");
  acts.insertAdjacentHTML("afterbegin", `<button class="btn btn-icon m-search" data-do="search" aria-label="Rechercher">${ic("search")}</button>` +
    (items ? `<div class="menu m-more"><button class="btn btn-icon" data-menu aria-haspopup="true" aria-expanded="false" aria-label="Autres actions">${ic("ellipsis")}</button><div class="menu-list" role="menu">${items}</div></div>` : ""));
}
// Unsaved-change guard (UXR-015): a screen sets window.leaveGuard; leaving asks first and restores the URL.
addEventListener("hashchange", (e) => {
  if (window.leaveGuard?.()) {
    const to = location.hash; history.replaceState(null, "", new URL(e.oldURL).hash || "#/");
    drawer({ title: "Quitter sans enregistrer ?", body: `<p style="margin:0">Vos modifications ne sont pas enregistrées. Elles seront perdues si vous quittez cette page.</p>`,
      foot: `<button class="btn" data-do="close">Rester sur la page</button><button class="btn btn-danger" id="lv">Quitter sans enregistrer</button>`,
      onOpen() { $("#lv").onclick = () => { window.leaveGuard = null; closeDrawer(); location.hash = to; }; } });
    return;
  }
  closeDrawer(); render(); scrollTo(0, 0);
});
addEventListener("beforeunload", (e) => { if (window.leaveGuard?.()) e.preventDefault(); });
const crumb = (items) => `<nav class="crumb" aria-label="Fil d'Ariane">${items.map((x, i) => (i < items.length - 1 ? `<a href="${x[1]}">${x[0]}</a><span class="sep">/</span>` : `<span class="cur">${x[0]}</span>`)).join("")}</nav>`;
const barActions = (html) => `<div class="bar-actions">${html}</div>`;
const defaultActions = barActions(`<button class="btn" data-do="pay-any">${ic("banknote")}Paiement</button><button class="btn" data-do="new-client">${ic("users")}Client</button><a class="btn btn-dark" href="#/devis/nouveau">${ic("plus")}Nouveau devis</a>`);

// ---- Shell ---------------------------------------------------------------
function shell() {
  const acts = D.actions().length;
  const late = D.invoices.filter((f) => D.invStatus(f)[0] === "En retard").length;
  const n = { home: null, actions: acts, clients: D.customers.length, devis: D.quotes.filter((q) => !q.parent && q.status !== "archived").length, travaux: D.quotes.filter((q) => q.status === "accepted" && !q.parent && q.stage !== "invoiced").length, factures: D.invoices.filter((f) => f.state !== "cancelled").length, paiements: D.payments.filter((p) => p.state === "pending").length || null, livraisons: D.notes.length };
  $$("[data-nav]").forEach((a) => {
    a.toggleAttribute("aria-current", a.dataset.nav === current.nav);
    if (a.getAttribute("aria-current") !== null) a.setAttribute("aria-current", "page");
    const c = a.querySelector(".n");
    if (c) { const v = n[a.dataset.nav]; c.textContent = v ?? ""; c.classList.toggle("late", a.dataset.nav === "factures" && late > 0); }
  });
  $$(".mbar a").forEach((a) => a.toggleAttribute("aria-current", a.dataset.m === current.nav || (a.dataset.m === "plus" && ["actions", "travaux", "paiements", "livraisons", "catalogue", "parametres"].includes(current.nav))));
}

// ---- Drawer and toast ----------------------------------------------------
let lastFocus = null;
function drawer({ title, body, foot, onOpen, wide }) {
  lastFocus = document.activeElement;
  const d = $("#drawer");
  d.style.width = wide ? "560px" : "";
  $("#dT").textContent = title;
  $("#dBody").innerHTML = body;
  $("#dFoot").innerHTML = foot || "";
  $("#dFoot").hidden = !foot;
  d.onchange = d.oninput = $("#dBody").onclick = null; // handlers are per dialog
  d.classList.add("show"); $("#scrim").classList.add("show");
  onOpen?.(d);
  setTimeout(() => (d.querySelector("[autofocus]") || d.querySelector(".d-body input, .d-body select, .d-body textarea, .d-foot .btn-dark, .d-body button") || $("#dClose")).focus(), 60);
}
function closeDrawer() {
  if (!$("#drawer").classList.contains("show")) return;
  $("#drawer").classList.remove("show"); $("#scrim").classList.remove("show");
  lastFocus?.focus?.();
}
// Toast; with an undo callback it shows "Annuler" and stays 6 s.
function toast(t, undo) {
  const el = $("#toast"); el.querySelector("span").textContent = t; el.querySelector(".t-undo")?.remove();
  if (undo) { const b = document.createElement("button"); b.className = "t-undo"; b.type = "button"; b.textContent = "Annuler"; b.onclick = () => { el.classList.remove("show"); undo(); }; el.append(b); }
  el.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove("show"), undo ? 6000 : 2400);
}
const seg = (name, opts, val) => `<div class="segc" role="group" data-seg="${name}">${opts.map((o) => { const [v, l] = Array.isArray(o) ? o : [o, o]; return `<button type="button" data-v="${esc(v)}" aria-pressed="${v === val}">${l}</button>`; }).join("")}</div>`;
const segVal = (name, root = document) => root.querySelector(`[data-seg="${name}"] [aria-pressed=true]`)?.dataset.v;
const field = (label, input, hint) => `<div class="field"><label>${label}</label>${input}${hint ? `<span class="hint">${hint}</span>` : ""}</div>`;
const inp = (id, val = "", attrs = "") => `<input class="inp" id="${id}" value="${esc(val)}" ${attrs}>`;
const tabs = (items, sel, attr = "tab") => `<div class="tabs" role="tablist">${items.map(([k, l, c]) => `<button role="tab" data-${attr}="${k}" aria-selected="${k === sel}">${l}${c != null ? `<span class="c num">${c}</span>` : ""}</button>`).join("")}</div>`;
document.addEventListener("click", (e) => {
  const s = e.target.closest("[data-seg] button");
  if (s) { $$("button", s.parentElement).forEach((b) => b.setAttribute("aria-pressed", b === s)); s.parentElement.dispatchEvent(new Event("change", { bubbles: true })); }
  const m = e.target.closest("[data-menu]");
  $$(".menu-list.show").forEach((l) => { if (!m || l !== m.nextElementSibling) l.classList.remove("show"); });
  if (m) { const l = m.nextElementSibling; l.classList.toggle("show"); m.setAttribute("aria-expanded", l.classList.contains("show")); }
});
const menu = (label, items) => `<div class="menu"><button class="btn" data-menu aria-haspopup="true" aria-expanded="false">${label}${ic("chevron-down")}</button><div class="menu-list" role="menu">${items.map(([l, act, icon, cls]) => `<button role="menuitem" data-do="${act}" class="${cls || ""}">${ic(icon)}${l}</button>`).join("")}</div></div>`;

// Global action dispatch: elements with data-do call ACT[name](el).
const ACT = {};
document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-do]");
  if (el && ACT[el.dataset.do]) { e.preventDefault(); ACT[el.dataset.do](el); }
  const row = e.target.closest("tr[data-href]");
  if (row && !e.target.closest("button,a")) go(row.dataset.href);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") { closeDrawer(); $$(".menu-list.show").forEach((l) => l.classList.remove("show")); }
  if (e.key === "Enter" && e.target.matches("tr[data-href]")) go(e.target.dataset.href);
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); ACT["search"](); }
});

// ---- Home ----------------------------------------------------------------
const AGROUPS = [["all", "Tout", () => true], ["relance", "Relances", (a) => a.kind === "relance"], ["cheque", "Encaissements", (a) => a.kind === "cheque" || a.kind === "rejet"], ["decision", "Décisions", (a) => a.kind === "decision"], ["invoice", "Facturation", (a) => a.kind === "invoice"]];
function actionRows(list) {
  return list.map((a) => { const c = D.cust(a.customer); return `
    <tr class="row" tabindex="0" data-act="${a.id}">
      <td>${custCell(c, `<span class="m-only">${a.title}</span>`)}</td>
      <td class="m-hide" style="color:var(--ink-2)">${a.title}</td>
      <td class="m-hide doc">${esc(a.doc)}</td>
      <td class="m-hide">${st([a.short, a.tone])}</td>
      <td class="amt num">${D.tnd(a.amount)}</td>
    </tr>`; }).join("") || `<tr><td colspan="5" class="empty">Tout est à jour. Aucune action dans cette catégorie.</td></tr>`;
}
function actionTable(list) {
  return `<table class="tbl"><thead><tr><th>Client</th><th class="m-hide">Action</th><th class="m-hide">Document</th><th class="m-hide">Situation</th><th class="r">Montant</th></tr></thead><tbody>${actionRows(list)}</tbody></table>`;
}
route(/^\/$/, () => {
  const M = D.money(), acts = D.actions(), p = D.tndParts(M.collected);
  const parts = [["En retard, non couvert", M.lateUncovered, "var(--late)"], ["Pas encore échu, non couvert", M.notDue, "var(--due)"], ["Chèques et traites en attente", M.pending, "var(--pend-mark)"]];
  const tot = parts.reduce((s, x) => s + x[1], 0), cmax = Math.max(...M.cash.map((x) => x.v));
  return {
    title: "Accueil",
    bar: `<div class="crumb"><span class="obj" style="background:var(--black)">${ic("house")}</span><span>Accueil</span></div>` + defaultActions,
    html: `
      <h1>Bonjour Karim</h1>
      <p class="sub">Mardi 1 décembre · ${esc(D.company.name)}</p>
      <section class="money" aria-labelledby="bal">
        <div class="mcard balance">
          <div class="balance-top">
            <div><div class="label" id="bal">Encaissé en décembre</div>
              <div class="big num"><span class="int">${p.int}</span><span class="dec">,${p.dec}</span><span class="cur">TND</span></div>
              <div class="delta"><span>Mois précédent : <b class="num" style="color:var(--ink-2);font-weight:550">${D.tnd(M.prev)} TND</b> sur le mois complet</span></div></div>
            <button class="btn" data-do="pay-any">${ic("banknote")}Enregistrer un paiement</button>
          </div>
          <div class="seg" aria-hidden="true">${parts.map((x) => `<i style="flex:${x[1] / tot};background:${x[2]}"></i>`).join("")}</div>
          <div class="legend num"><span>Reste à payer <b>${D.tnd(tot)} TND</b></span>${parts.map((x) => `<span><i style="background:${x[2]}"></i>${x[0]} <b>${D.tnd(x[1])}</b></span>`).join("")}</div>
          <div class="chart" aria-label="Encaissements des six derniers mois">${M.cash.map((x) => `<div class="cbar${x.current ? " cur" : ""}"><span class="tip num">${x.m} : ${D.tnd(x.v)} TND${x.current ? " (en cours)" : ""}</span><span class="area"><button aria-label="${x.m} : ${D.tnd(x.v)} TND" style="height:${Math.max(4, Math.round((x.v / cmax) * 100))}%"></button></span><span>${x.m}</span></div>`).join("")}</div>
        </div>
        <div class="stats">
          ${[["Chèques et traites en attente", "var(--pend-mark)", M.pending, `${M.pendingCount} instruments · non encaissés`, "Voir les encaissements", "#/paiements"],
             ["Factures en retard", "var(--late)", M.overdue, `${M.overdueCount} factures${M.overduePending ? ` · dont ${D.tnd(M.overduePending)} en attente` : ""}`, "Relancer", "#/actions?w=all&k=relance"],
             ["À facturer", "var(--ink)", M.toInvoice, `${M.toInvoiceCount} ${M.toInvoiceCount > 1 ? "travaux réalisés" : "travail réalisé"}`, "Préparer les factures", "#/travaux"]]
            .map((x) => `<div class="mcard stat"><div class="k"><i style="background:${x[1]}"></i>${x[0]}</div><div class="v num">${money(x[2])}</div><div class="s">${x[3]}</div><a href="${x[5]}">${x[4]}${ic("arrow-right")}</a></div>`).join("")}
        </div>
      </section>
      <section aria-labelledby="todo" style="margin-top:32px">
        <div class="section-t" style="margin-top:0"><h2 id="todo">À faire en priorité</h2><a class="link" href="#/actions">Voir toutes les actions (${acts.length})${ic("arrow-right")}</a></div>
        ${actionTable(acts.slice(0, 5))}
      </section>`,
    after() {},
  };
}, "home");

// Action drawer (Home and Actions page).
document.addEventListener("click", (e) => { const r = e.target.closest("tr[data-act]"); if (r) openAction(r.dataset.act); });
document.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.matches("tr[data-act]")) openAction(e.target.dataset.act); });
function openAction(id) {
  const a = D.actions().find((x) => x.id === id); if (!a) return;
  if (a.kind === "relance") return ACT["relance"]({ dataset: { id: a.ref } });
  const c = D.cust(a.customer), p = D.tndParts(a.amount);
  drawer({
    title: a.doc,
    body: `<div class="cust">${logo(c, true)}<div style="font-size:15px">${esc(c.name)}<small>${esc(c.address)}</small></div></div>
      <div style="font-size:28px;font-weight:700;letter-spacing:-.03em;margin:18px 0 4px" class="num">${p.int},${p.dec} <small style="font-size:14px;color:var(--muted);font-weight:500">TND</small></div>
      ${st([a.title, a.tone])}
      <dl class="dl" style="margin-top:16px;border-top:1px solid var(--line)"><div><dt>Situation</dt><dd>${a.detail}</dd></div><div><dt>Document</dt><dd>${esc(a.doc)}</dd></div></dl>`,
    foot: a.kind === "rejet"
      ? `<button class="btn" id="aDone">Marquer comme traité</button><button class="btn" id="aWa" ${c.wa ? "" : "disabled"}>${ic("message-circle")}WhatsApp</button><button class="btn btn-dark" id="aGo">${a.cta}</button>`
      : `<a class="btn" href="${a.href}">Ouvrir le dossier</a><button class="btn btn-dark" id="aGo">${a.cta}</button>`,
    onOpen() {
      if (a.kind === "rejet") {
        const p = D.payments.find((x) => x.id === a.ref);
        $("#aDone").onclick = () => { p.handled = true; closeDrawer(); toast("Action traitée"); render(); };
        $("#aWa").onclick = () => contactSheet(c, `Bonjour, le ${p.method.toLowerCase()} ${p.bank} n° ${p.ref} de ${D.tnd(p.amount)} TND nous est revenu impayé. Merci de nous indiquer comment vous souhaitez régler ce montant. ${D.company.name}`, () => D.events.unshift({ at: "2026-12-01T10:00", what: "Client contacté", ref: p.invoice || p.quote, detail: `WhatsApp · ${p.method} rejeté`, icon: "message-circle" }));
        $("#aGo").onclick = () => { p.handled = true; closeDrawer(); setTimeout(() => (p.invoice ? ACT["pay-invoice"]({ dataset: { id: p.invoice } }) : ACT["pay-advance"]({ dataset: { id: p.quote } })), 260); };
        return;
      }
      $("#aGo").onclick = () => {
        if (a.kind === "cheque") { ACT["collect"]({ dataset: { id: a.ref } }); closeDrawer(); }
        else if (a.kind === "decision") { closeDrawer(); const q = D.quote(a.ref); q.kind === "amendment" ? go(`#/devis/${q.parent}?t=apercu`) : setTimeout(() => ACT["accept"]({ dataset: { id: q.id } }), 260); }
        else if (a.kind === "invoice") { closeDrawer(); const f = D.invoice(a.ref); f ? go(`#/factures/${f.id}`) : setTimeout(() => ACT["prepare-invoice"]({ dataset: { id: a.ref } }), 260); }
      };
    },
  });
}

// ---- Actions (relances) -----------------------------------------------------
route(/^\/actions$/, () => {
  const acts = D.actions(), when = current.q.get("w") || "all", M = D.money();
  const actTab = AGROUPS.some((g) => g[0] === current.q.get("k")) ? current.q.get("k") : "all";
  const late = acts.filter((a) => a.kind === "relance"), noAnswer = acts.filter((a) => a.kind === "decision");
  const W = [["all", "Tout"], ["today", "Aujourd'hui"], ["week", "Cette semaine"], ["later", "Plus tard"]];
  const byWhen = (a) => when === "all" || a.bucket === when;
  const list = acts.filter(AGROUPS.find((g) => g[0] === actTab)[2]).filter(byWhen);
  const rows = list.map((a) => { const c = D.cust(a.customer); return `
    <tr class="row" tabindex="0" data-act="${a.id}">
      <td>${custCell(c, `${a.title}<span class="m-only">${a.prio[0]} · ${a.next <= D.TODAY ? "aujourd'hui" : D.dfmt(a.next)}</span>`)}</td>
      <td class="m-hide doc">${esc(a.doc)}<small style="display:block">${a.short}</small></td>
      <td class="m-hide">${st(a.prio)}</td>
      <td class="m-hide">${a.follow}${a.promise ? `<small class="muted" style="display:block">Promesse le ${D.dfmt(a.promise)}</small>` : ""}</td>
      <td class="m-hide doc" style="${a.next <= D.TODAY ? "color:var(--ink);font-weight:550" : ""}">${a.next <= D.TODAY ? "Aujourd'hui" : D.dfmt(a.next)}</td>
      <td class="amt num">${D.tnd(a.amount)}</td>
    </tr>`; }).join("") || `<tr><td colspan="6" class="empty">Rien à traiter pour cette période.</td></tr>`;
  return {
    title: "Actions",
    bar: crumb([["Actions"]]) + defaultActions,
    html: `<div class="head"><div><h1>Actions</h1><p class="sub">Toutes les relances et décisions en cours, avec leur suivi.</p></div></div>
      <section class="kpis" aria-label="Résumé">
        <div class="kpi"><div class="k"><i style="background:var(--ink)"></i>À faire aujourd'hui</div><div class="v num">${acts.filter((a) => a.bucket === "today").length}</div></div>
        <div class="kpi"><div class="k"><i style="background:var(--late)"></i>Factures en retard</div><div class="v num">${late.length}</div></div>
        <div class="kpi"><div class="k"><i style="background:var(--info)"></i>Devis sans réponse</div><div class="v num">${noAnswer.length}</div></div>
        <div class="kpi"><div class="k"><i style="background:var(--late)"></i>Montant en retard</div><div class="v num">${money(M.overdue)}</div>${M.overduePending ? `<div class="muted" style="font-size:12.5px">dont ${D.tnd(M.overduePending)} en attente</div>` : ""}</div>
      </section>
      ${tabs(AGROUPS.map(([k, l, f]) => [k, l, acts.filter(f).filter(byWhen).length]), actTab, "atab")}
      <div class="toolbar"><div class="segc" role="group" aria-label="Échéance">${W.map(([k, l]) => `<button type="button" data-w="${k}" aria-pressed="${k === when}">${l}<span class="muted num" style="margin-inline-start:6px">${k === "all" ? acts.length : acts.filter((a) => a.bucket === k).length}</span></button>`).join("")}</div></div>
      <table class="tbl"><thead><tr><th>Client / action</th><th class="m-hide">Document</th><th class="m-hide">Priorité</th><th class="m-hide">Suivi</th><th class="m-hide">Prochaine relance</th><th class="r">Montant</th></tr></thead><tbody>${rows}</tbody></table>`,
    after() {
      $$("[data-atab]").forEach((b) => (b.onclick = () => go(`#/actions?w=${when}&k=${b.dataset.atab}`)));
      $$("[data-w]").forEach((b) => (b.onclick = () => go(`#/actions?w=${b.dataset.w}&k=${actTab}`)));
    },
  };
}, "actions");

// WhatsApp relance composer.
ACT["relance"] = (el) => {
  const f = D.invoice(el.dataset.id), c = D.cust(f.customer), m = D.invMoney(f), late = D.days(f.due), fu = D.followups[f.id] || { status: "Nouveau" };
  const msg = (tone) => ({
    Amical: `Bonjour, nous espérons que tout va bien. Petit rappel : la facture ${f.no} de ${D.tnd(m.rest)} TND est arrivée à échéance le ${D.dfmt(f.due)}. Merci de nous indiquer la date de règlement prévue. Menuiserie Atlas Alu`,
    Ferme: `Bonjour, la facture ${f.no} (${D.tnd(m.rest)} TND) est en retard de ${late} jours. Merci de procéder au règlement cette semaine ou de nous appeler. Menuiserie Atlas Alu`,
    "Dernier rappel": `Bonjour, malgré nos relances, la facture ${f.no} (${D.tnd(m.rest)} TND) reste impayée après ${late} jours. Sans règlement sous 5 jours, nous serons contraints d'engager une procédure. Menuiserie Atlas Alu`,
  })[tone];
  drawer({
    title: "Relancer " + f.no, wide: true,
    body: `<div class="cust">${logo(c, true)}<div style="font-size:15px">${esc(c.name)}<small>${c.wa ? "WhatsApp enregistré" : "Pas de WhatsApp"}</small></div></div>
      <dl class="dl" style="margin:16px 0;border-block:1px solid var(--line)"><div><dt>Montant</dt><dd class="num">${D.tnd(m.rest)} TND</dd></div><div><dt>Retard</dt><dd><span class="st fault">${late} jours</span></dd></div><div><dt>Envoyé</dt><dd>Le ${D.dfmt(f.date)} par ${f.sentBy}</dd></div></dl>
      <div class="form">
        <div class="field"><span class="flabel">Ton</span>${seg("tone", ["Amical", "Ferme", "Dernier rappel"], late > 30 ? "Ferme" : "Amical")}</div>
        ${field("Message WhatsApp", `<textarea class="inp" id="waMsg" rows="5">${esc(msg(late > 30 ? "Ferme" : "Amical"))}</textarea>`, "Le message s'ouvre dans WhatsApp ; rien n'est envoyé ni enregistré sans votre confirmation.")}
        <div class="row-2">${field("Statut", `<select class="inp" id="fuSt">${["Nouveau", "En attente", "Promesse", "Partiel", "Escaladé", "Clôturé"].map((s) => `<option ${s === fu.status ? "selected" : ""}>${s}</option>`).join("")}</select>`)}${field("Promesse de paiement", inp("fuP", fu.promise || "", 'type="date"'))}</div>
        <div class="row-2">${field("Prochaine relance", inp("fuN", fu.next || "2026-12-04", 'type="date"'))}${field("Note interne", inp("fuNote", fu.note || ""))}</div>
      </div>`,
    foot: `<button class="btn" id="fuSave">Enregistrer le suivi</button><button class="btn btn-dark" id="waGo">${ic("message-circle")}Ouvrir WhatsApp</button>`,
    onOpen(d) {
      $("[data-seg=tone]", d).addEventListener("change", () => ($("#waMsg").value = msg(segVal("tone", d))));
      const save = () => { D.followups[f.id] = { status: $("#fuSt").value, promise: $("#fuP").value, next: $("#fuN").value, note: $("#fuNote").value }; };
      $("#fuSave").onclick = () => { save(); closeDrawer(); toast("Suivi enregistré"); render(); };
      $("#waGo").onclick = () => { const tone = segVal("tone", d), fu = { status: $("#fuSt").value, promise: $("#fuP").value, next: $("#fuN").value, note: $("#fuNote").value };
        contactSheet(c, $("#waMsg").value, () => { D.followups[f.id] = { ...fu, status: fu.status === "Nouveau" ? "En attente" : fu.status }; D.events.unshift({ at: "2026-12-01T10:00", what: "Relance envoyée", ref: f.id, detail: "WhatsApp · " + tone, icon: "message-circle" }); }); };
    },
  });
};

// External contact (UXR-008): WhatsApp opens with the message, then nothing is recorded until the user confirms the contact.
function contactSheet(c, text, onDone) {
  drawer({
    title: "Contact effectué ?",
    body: `<div class="cust">${logo(c, true)}<div style="font-size:15px">${esc(c.name)}<small>${esc(c.phone)}</small></div></div>
      <p style="margin:16px 0 10px">WhatsApp s'est ouvert avec ce message. Avez-vous envoyé le message au client ?</p>
      <blockquote style="margin:0;padding:12px 14px;background:var(--panel);border-radius:10px;color:var(--ink-2);white-space:pre-wrap">${esc(text)}</blockquote>`,
    foot: `<button class="btn" id="cNo">Pas encore</button><button class="btn btn-dark" id="cYes">Oui, message envoyé</button>`,
    onOpen() {
      $("#cNo").onclick = () => { closeDrawer(); toast("Rien n'a été enregistré"); };
      $("#cYes").onclick = () => { onDone(); closeDrawer(); toast("Contact enregistré"); render(); };
    },
  });
}

// Global search (Ctrl K).
ACT["search"] = () => drawer({
  title: "Rechercher",
  body: `<div class="search" style="height:42px">${ic("search")}<input id="q" placeholder="Client, devis, facture…" autofocus aria-label="Rechercher"></div><div id="qRes" style="margin-top:12px"></div>`,
  onOpen() {
    const run = () => {
      const t = $("#q").value.trim().toLowerCase();
      const hits = [
        ...D.customers.filter((c) => c.name.toLowerCase().includes(t)).map((c) => [c.name, "Client", `#/clients/${c.id}`]),
        ...D.quotes.filter((q) => (q.no + q.project).toLowerCase().includes(t)).map((q) => [`${q.no} · ${q.project}`, "Devis", `#/devis/${q.parent || q.id}`]),
        ...D.invoices.filter((f) => (f.no || "").toLowerCase().includes(t)).map((f) => [f.no, "Facture", `#/factures/${f.id}`]),
      ].slice(0, 8);
      $("#qRes").innerHTML = t ? hits.map((h) => `<a class="nav-hit" href="${h[2]}" style="display:flex;justify-content:space-between;padding:10px 8px;border-radius:8px;min-height:44px;align-items:center"><span>${esc(h[0])}</span><span class="muted">${h[1]}</span></a>`).join("") || `<p class="muted">Aucun résultat.</p>` : `<p class="muted">Tapez un nom, un numéro de devis ou de facture.</p>`;
    };
    $("#q").oninput = run; run();
  },
});

document.addEventListener("DOMContentLoaded", () => {
  $("#dClose").onclick = closeDrawer;
  $("#scrim").onclick = closeDrawer;
  render();
});
