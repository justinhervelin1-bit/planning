/* Planning Bohème — code commun aux deux interfaces (index.html et enfant.html).
   Contient : les dates, le calcul de la garde, les charges de l'enfant et les photos de tickets. */
(function () {
  "use strict";

  /* ---------- Dates ---------- */
  const pad = n => String(n).padStart(2, "0");
  const key = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  const parse = k => { const p = k.split("-").map(Number); return new Date(p[0], p[1] - 1, p[2]); };
  const addDays = (k, n) => { const d = parse(k); d.setDate(d.getDate() + n); return key(d); };
  const diffDays = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);
  const mod = (a, n) => ((a % n) + n) % n;
  const span = (a, b) => a && b ? a + "–" + b : (a || b || "");
  const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  const SHORT = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
  const WEEK = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
  const WEEK3 = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];

  /* ---------- Récurrence ---------- */
  function occAll(it, fromK, toK) {
    const rep = it.repeat || "none";
    if (rep === "none") return it.date >= fromK && it.date <= toK ? [it.date] : [];
    const end = it.until && it.until < toK ? it.until : toK, out = [];
    if (end < it.date) return out;
    if (rep === "week" || rep === "2week") {
      const step = rep === "week" ? 7 : 14;
      const n = fromK > it.date ? Math.ceil(diffDays(it.date, fromK) / step) : 0;
      for (let k = addDays(it.date, n * step), i = 0; k <= end && i < 400; k = addDays(k, step), i++) out.push(k);
      return out;
    }
    const b = parse(it.date), day = b.getDate(), stepM = rep === "month" ? 1 : 12, f = parse(fromK > it.date ? fromK : it.date);
    let i = Math.max(0, Math.floor(((f.getFullYear() - b.getFullYear()) * 12 + f.getMonth() - b.getMonth()) / stepM) - 1);
    for (let g = 0; g < 400; g++, i++) {
      const m = b.getMonth() + i * stepM, d = new Date(b.getFullYear(), m, day);
      if (d.getMonth() !== mod(m, 12)) continue;
      const k = key(d); if (k > end) break; if (k >= fromK) out.push(k);
    }
    return out;
  }
  function occurrences(it, fromK, toK) {
    const o = occAll(it, fromK, toK);
    return it.skip && it.skip.length ? o.filter(k => !it.skip.includes(k)) : o;
  }

  /* ---------- Garde ----------
     On « peint » la ligne du temps minute par minute, dans cet ordre :
     1. défaut « maman » à partir de la première garde saisie ;
     2. périodes et séries (les longues d'abord, les courtes par-dessus) ;
     3. exceptions (vacances, jour modifié) : journées entières, toujours prioritaires. */
  const gLen = it => Math.max(0, diffDays(it.date, it.endDate || it.date));
  const isExc = it => !!(it.jour || it.exc);
  const tmin = (hm, def) => { if (!hm) return def; const p = hm.split(":").map(Number); return p[0] * 60 + p[1]; };
  const byLen = (x, y) => gLen(y) - gLen(x) || (x.createdAt || 0) - (y.createdAt || 0);
  const WHO = [null, "papa", "maman"];

  function gardeMap(items, fromK, toK) {
    const all = items.filter(it => it.type === "garde" && it.date), map = {};
    if (!all.length) return map;
    const first = all.reduce((a, it) => it.date < a ? it.date : a, all[0].date);
    const n = diffDays(fromK, toK) + 1, N = n * 1440, arr = new Uint8Array(N), own = new Uint16Array(N), occs = [null];
    const s0 = Math.max(0, diffDays(fromK, first) * 1440);
    if (s0 < N) arr.fill(2, s0);
    const paint = (a, b, code, occ) => {
      occ._a = a; occ._b = b; a = Math.max(0, a); b = Math.min(N, b); if (b <= a) return;
      occs.push(occ); arr.fill(code, a, b); own.fill(occs.length - 1, a, b);
    };
    all.filter(it => !isExc(it)).sort(byLen).forEach(it => {
      const len = gLen(it);
      occurrences(it, addDays(fromK, -len), toK).forEach(st => {
        const e = addDays(st, len);
        const occ = Object.assign({}, it, { date: st, oEnd: e, occ: (it.repeat || "none") !== "none", baseDate: it.date });
        paint(diffDays(fromK, st) * 1440 + tmin(it.t1, len ? 720 : 0), diffDays(fromK, e) * 1440 + tmin(it.r1, len ? 720 : 1440), it.who === "maman" ? 2 : 1, occ);
      });
    });
    all.filter(isExc).sort(byLen).forEach(it => {
      const end = it.jour ? it.date : (it.endDate || it.date);
      if (end < fromK || it.date > toK) return;
      paint(diffDays(fromK, it.date) * 1440, (diffDays(fromK, end) + 1) * 1440, it.who === "maman" ? 2 : 1, Object.assign({}, it, { oEnd: end, exc: true }));
      for (let k = it.date < fromK ? fromK : it.date; k <= end && k <= toK; k = addDays(k, 1)) (map[k] = map[k] || {}).over = it;
    });
    for (let d = 0; d < n; d++) {
      const k = addDays(fromK, d), base = d * 1440, m = map[k] || (map[k] = {}); m.trans = [];
      for (let i = (d === 0 ? 1 : 0); i < 1440; i++) {
        const p = base + i;
        if (arr[p] === arr[p - 1] || !arr[p] || !arr[p - 1]) continue;
        const oNew = occs[own[p]], oOld = occs[own[p - 1]]; let time = "", occ = oNew || oOld;
        if (oNew && oNew._a === p) { occ = oNew; time = isExc(oNew) ? "" : span(oNew.t1, oNew.t2); }
        else if (oOld && oOld._b === p) { occ = oOld; time = isExc(oOld) ? "" : span(oOld.r1, oOld.r2); }
        m.trans.push({ who: WHO[arr[p]], time, occ, min: i });
      }
      m.start = WHO[arr[base]];
      const tr = m.trans;
      if (tr.length === 1 && tr[0].min > 0) { m.am = WHO[arr[base + tr[0].min - 1]]; m.pm = WHO[arr[base + tr[0].min]]; }
      else m.am = m.pm = WHO[arr[base + 780]];
    }
    return map;
  }

  /** Chez qui est l'enfant maintenant, et quel est le prochain échange. */
  function etatGarde(items, now) {
    now = now || new Date();
    const today = key(now), nowMin = now.getHours() * 60 + now.getMinutes();
    const gm = gardeMap(items, addDays(today, -1), addDays(today, 62)), g = gm[today];
    if (!g) return { who: null, next: null };
    const before = g.trans.filter(t => t.min <= nowMin);
    const who = before.length ? before[before.length - 1].who : g.start;
    let next = null;
    for (let d = 0; d <= 62 && !next; d++) {
      const k = addDays(today, d), m = gm[k];
      if (!m) continue;
      const t = m.trans.find(x => d > 0 || x.min > nowMin);
      if (t) next = { date: k, who: t.who, time: t.time, min: t.min };
    }
    return { who, next };
  }

  /* ---------- Réglages communs et charges de l'enfant ---------- */
  const CATS = [["ecole", "École"], ["sante", "Santé"], ["vetements", "Vêtements"], ["loisirs", "Loisirs"], ["garde", "Mode de garde"], ["autre", "Autre"]];
  const catLabel = c => (CATS.find(x => x[0] === c) || CATS[CATS.length - 1])[1];
  function reglages(items) {
    const s = items.find(x => x.type === "reglages") || {};
    return {
      enfant: s.enfant || "", nomPapa: s.nomPapa || "Ju", nomMaman: s.nomMaman || "Vero",
      partMaman: typeof s.partMaman === "number" ? s.partMaman : 50, echange: s.echange || ""
    };
  }
  const euro = n => {
    n = Math.round((Number(n) || 0) * 100) / 100;
    return n.toLocaleString("fr-FR", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 }) + " €";
  };
  /** Totaux du mois et solde entre parents (sur les charges non remboursées). net > 0 : papa doit à maman. */
  function bilan(items, moisPrefix) {
    const r = reglages(items), ch = items.filter(x => x.type === "charge");
    const mois = ch.filter(x => (x.date || "").startsWith(moisPrefix));
    const sum = a => a.reduce((t, x) => t + (Number(x.montant) || 0), 0);
    const open = ch.filter(x => !x.rembourse);
    const net = sum(open.filter(x => x.payePar === "maman")) * (1 - r.partMaman / 100) - sum(open.filter(x => x.payePar !== "maman")) * (r.partMaman / 100);
    return {
      mois: sum(mois), papa: sum(mois.filter(x => x.payePar !== "maman")), maman: sum(mois.filter(x => x.payePar === "maman")),
      net: Math.round(net * 100) / 100
    };
  }

  /* ---------- Photo de ticket : réduction avant envoi ---------- */
  function compresser(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => {
        try {
          const max = 1600, k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
          const c = document.createElement("canvas");
          c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
          c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
          const data = c.toDataURL("image/jpeg", 0.72).split(",")[1];
          URL.revokeObjectURL(url); resolve({ data, mime: "image/jpeg" });
        } catch (e) { URL.revokeObjectURL(url); reject(e); }
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("image")); };
      img.src = url;
    });
  }

  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  /* ---------- Bloc « Charges de l'enfant » (même logique dans les deux interfaces, chacune avec son style) ----------
     ctx : { items(), canWrite(), me(), create(data) → id, patch(id, data), remove(id), api(action, payload), saveSettings(patch), reload() } */
  function monterCharges(root, ctx) {
    root.textContent = "";
    const form = el("form", "ch-form"); form.autocomplete = "off";
    const lib = el("input", "ch-in ch-lib"); lib.placeholder = "Libellé (cantine, dentiste…)"; lib.maxLength = 80; lib.required = true; lib.setAttribute("aria-label", "Libellé");
    const mt = el("input", "ch-in ch-mt"); mt.type = "number"; mt.step = "0.01"; mt.min = "0"; mt.inputMode = "decimal"; mt.placeholder = "Montant €"; mt.required = true; mt.setAttribute("aria-label", "Montant en euros");
    const cat = el("select", "ch-in ch-cat"); cat.setAttribute("aria-label", "Catégorie");
    CATS.forEach(c => { const o = el("option", null, c[1]); o.value = c[0]; cat.appendChild(o); });
    const pay = el("select", "ch-in ch-pay"); pay.setAttribute("aria-label", "Payé par");
    const oM = el("option"); oM.value = "maman"; const oP = el("option"); oP.value = "papa"; pay.append(oM, oP);
    const date = el("input", "ch-in ch-date"); date.type = "date"; date.value = key(new Date()); date.setAttribute("aria-label", "Date");
    const photo = el("label", "ch-photo"); const file = el("input"); file.type = "file"; file.accept = "image/*"; file.hidden = true;
    const photoTxt = el("span", null, "Photo du ticket"); photo.append(file, photoTxt);
    const add = el("button", "ch-add", "+"); add.type = "submit"; add.setAttribute("aria-label", "Ajouter la charge");
    form.append(lib, mt, cat, pay, date, photo, add);
    const msg = el("p", "ch-msg"); msg.setAttribute("role", "status");

    const rep = el("div", "ch-rep");
    const repA = el("span", "ch-rep-a"); const part = el("input", "ch-in ch-part"); part.type = "number"; part.min = "0"; part.max = "100"; part.setAttribute("aria-label", "Part en pourcentage");
    const repB = el("span", "ch-rep-b"); rep.append(repA, part, repB);

    const stats = el("div", "ch-stats");
    const stat = label => { const d = el("div", "ch-stat"); const l = el("span", null, label); const b = el("b", null, "0 €"); d.append(l, b); stats.appendChild(d); return { l, b }; };
    const sMois = stat("Ce mois-ci"), sDu = stat("À régler"), sM = stat(""), sP = stat("");
    const bil = el("div", "ch-bilan");
    const list = el("ul", "ch-list");
    const pick = el("input"); pick.type = "file"; pick.accept = "image/*"; pick.hidden = true;
    root.append(form, msg, rep, stats, bil, list, pick);

    let payerSet = false, pickFor = null, busy = false;
    const say = (t, bad) => { msg.textContent = t || ""; msg.classList.toggle("bad", !!bad); };
    file.addEventListener("change", () => { photoTxt.textContent = file.files[0] ? "Photo prête" : "Photo du ticket"; photo.classList.toggle("on", !!file.files[0]); });

    async function envoyerTicket(id, f) {
      say("Envoi de la photo…");
      try {
        const img = await compresser(f);
        await ctx.api("ticket", { id, data: img.data, mime: img.mime });
        say("Photo du ticket enregistrée."); await ctx.reload();
      } catch (e) {
        say(e && e.message === "lecture" ? "Ton accès est en lecture seule." : "La photo n'a pas pu être envoyée. Réessaie depuis la ligne de la charge.", true);
      }
    }
    form.addEventListener("submit", async e => {
      e.preventDefault(); if (busy || !ctx.canWrite()) return;
      const text = lib.value.trim(), montant = Math.round(parseFloat(String(mt.value).replace(",", ".")) * 100) / 100;
      if (!text) { say("Indique un libellé.", true); return; }
      if (!(montant > 0)) { say("Indique un montant supérieur à 0.", true); return; }
      busy = true; add.disabled = true; say("Enregistrement…");
      const f = file.files[0];
      const id = await ctx.create({ type: "charge", text, montant, cat: cat.value, payePar: pay.value, date: date.value || key(new Date()), rembourse: false });
      busy = false; add.disabled = false;
      if (!id) { say("La charge n'a pas pu être enregistrée.", true); return; }
      lib.value = ""; mt.value = ""; file.value = ""; photoTxt.textContent = "Photo du ticket"; photo.classList.remove("on");
      if (f) await envoyerTicket(id, f); else say("Charge ajoutée.");
    });
    pick.addEventListener("change", async () => { const f = pick.files[0], id = pickFor; pick.value = ""; pickFor = null; if (f && id) await envoyerTicket(id, f); });
    let pT = null;
    part.addEventListener("input", () => {
      clearTimeout(pT);
      pT = setTimeout(() => { const v = Math.min(100, Math.max(0, Math.round(Number(part.value) || 0))); ctx.saveSettings({ partMaman: v }); }, 600);
    });

    async function voir(it) {
      say("Ouverture du ticket…");
      try {
        const r = await ctx.api("voirTicket", { id: it.id }); say("");
        const ov = el("div", "pb-modal"); ov.setAttribute("role", "dialog"); ov.setAttribute("aria-label", "Photo du ticket");
        const box = el("div", "pb-modal-box"); const img = el("img"); img.alt = "Ticket : " + it.text; img.src = "data:" + r.mime + ";base64," + r.data;
        const acts = el("div", "pb-modal-acts");
        const close = el("button", "pb-btn", "Fermer"); close.type = "button";
        const fermer = () => { ov.remove(); document.removeEventListener("keydown", esc); };
        const esc = ev => { if (ev.key === "Escape") fermer(); };
        close.addEventListener("click", fermer); ov.addEventListener("click", ev => { if (ev.target === ov) fermer(); }); document.addEventListener("keydown", esc);
        if (ctx.canWrite()) { const chg = el("button", "pb-btn ghost", "Remplacer la photo"); chg.type = "button"; chg.addEventListener("click", () => { fermer(); pickFor = it.id; pick.click(); }); acts.appendChild(chg); }
        acts.appendChild(close); box.append(img, acts); ov.appendChild(box); document.body.appendChild(ov); close.focus();
      } catch (e) { say("Le ticket n'a pas pu être ouvert.", true); }
    }

    function render() {
      const items = ctx.items(), r = reglages(items), w = ctx.canWrite();
      oM.textContent = "Payé par " + r.nomMaman; oP.textContent = "Payé par " + r.nomPapa;
      if (!payerSet && ctx.me()) { pay.value = ctx.me(); payerSet = true; }
      form.hidden = !w;
      repA.textContent = "Répartition : " + r.nomMaman + " "; repB.textContent = " % · " + r.nomPapa + " " + (100 - r.partMaman) + " %";
      if (document.activeElement !== part) part.value = r.partMaman; part.disabled = !w;
      const now = new Date(), b = bilan(items, now.getFullYear() + "-" + pad(now.getMonth() + 1));
      sMois.b.textContent = euro(b.mois); sDu.b.textContent = euro(Math.abs(b.net));
      sM.l.textContent = "Payé par " + r.nomMaman; sM.b.textContent = euro(b.maman);
      sP.l.textContent = "Payé par " + r.nomPapa; sP.b.textContent = euro(b.papa);
      bil.className = "ch-bilan " + (b.net === 0 ? "ok" : "due");
      bil.textContent = b.net === 0 ? "Comptes équilibrés" : b.net > 0 ? r.nomPapa + " doit " + euro(b.net) + " à " + r.nomMaman : r.nomMaman + " doit " + euro(-b.net) + " à " + r.nomPapa;
      const ch = items.filter(x => x.type === "charge").sort((a, c) => (c.date || "").localeCompare(a.date || "") || (c.createdAt || 0) - (a.createdAt || 0));
      list.textContent = "";
      if (!ch.length) { list.appendChild(el("li", "ch-empty", "Aucune charge enregistrée. Cochez une ligne quand elle a été remboursée entre parents.")); return; }
      ch.forEach(it => {
        const li = el("li", "ch-it" + (it.rembourse ? " done" : ""));
        const chk = el("input", "ch-chk"); chk.type = "checkbox"; chk.checked = !!it.rembourse; chk.disabled = !w; chk.setAttribute("aria-label", "Remboursée : " + it.text);
        chk.addEventListener("change", () => ctx.patch(it.id, { rembourse: chk.checked }));
        const body = el("div", "ch-body"); body.appendChild(el("b", null, it.text));
        const d = it.date ? parse(it.date) : null;
        body.appendChild(el("small", null, [d ? d.getDate() + " " + SHORT[d.getMonth()] + (d.getFullYear() !== now.getFullYear() ? " " + d.getFullYear() : "") : "", catLabel(it.cat), "payé par " + (it.payePar === "maman" ? r.nomMaman : r.nomPapa), it.rembourse ? "remboursée" : ""].filter(Boolean).join(" · ")));
        const amt = el("span", "ch-amt", euro(it.montant));
        const acts = el("div", "ch-acts");
        if (it.ticket) { const v = el("button", "ch-tk has", "Voir le ticket"); v.type = "button"; v.addEventListener("click", () => voir(it)); acts.appendChild(v); }
        else if (w) { const a = el("button", "ch-tk", "Ajouter le ticket"); a.type = "button"; a.addEventListener("click", () => { pickFor = it.id; pick.click(); }); acts.appendChild(a); }
        if (w) {
          const del = el("button", "ch-del", "Supprimer"); del.type = "button";
          del.addEventListener("click", () => { if (del.dataset.sur) ctx.remove(it.id); else { del.dataset.sur = "1"; del.textContent = "Confirmer ?"; setTimeout(() => { delete del.dataset.sur; del.textContent = "Supprimer"; }, 3000); } });
          acts.appendChild(del);
        }
        li.append(chk, body, amt, acts); list.appendChild(li);
      });
    }
    return { render };
  }

  /** Export CSV des charges (ouvrable dans Excel). */
  function chargesCsv(items) {
    const r = reglages(items), q = s => '"' + String(s == null ? "" : s).replace(/"/g, '""') + '"';
    const rows = [["Date", "Libellé", "Catégorie", "Montant", "Payé par", "Remboursée", "Ticket"]];
    items.filter(x => x.type === "charge").sort((a, b) => (a.date || "").localeCompare(b.date || "")).forEach(x =>
      rows.push([x.date, x.text, catLabel(x.cat), String(x.montant || 0).replace(".", ","), x.payePar === "maman" ? r.nomMaman : r.nomPapa, x.rembourse ? "oui" : "non", x.ticket ? "oui" : "non"]));
    return "﻿" + rows.map(l => l.map(q).join(";")).join("\r\n");
  }

  window.PB = { pad, key, parse, addDays, diffDays, span, MONTHS, SHORT, WEEK, WEEK3, occurrences, gLen, isExc, gardeMap, etatGarde, CATS, catLabel, reglages, euro, bilan, compresser, monterCharges, chargesCsv, el };
})();
