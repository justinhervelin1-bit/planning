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
  /** « 17:00 » → « 17h », « 07:30 » → « 7h30 » */
  const hh = hm => { if (!hm) return ""; const p = String(hm).split(":"); return Number(p[0]) + "h" + (p[1] && p[1] !== "00" ? p[1] : ""); };
  /** « entre 17h et 19h », « à 17h », ou « » */
  const quand = (a, b) => a && b && a !== b ? "entre " + hh(a) + " et " + hh(b) : (a || b) ? "à " + hh(a || b) : "";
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
     3. exceptions (vacances, jour modifié) : toujours prioritaires ; journées entières, sauf si des heures d'échange sont indiquées. */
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
      const code = it.who === "maman" ? 2 : 1, fin = diffDays(fromK, end) * 1440, dep = !it.jour && it.r1 ? tmin(it.r1, 1440) : 1440;
      paint(diffDays(fromK, it.date) * 1440 + (it.jour ? 0 : tmin(it.t1, 0)), fin + dep, code, Object.assign({}, it, { oEnd: end, exc: true }));
      /* Une heure de départ veut dire qu'elle repart chez l'autre parent : le reste de ce jour-là lui revient, puis le rythme habituel reprend. */
      if (dep < 1440) paint(fin + dep, fin + 1440, 3 - code, Object.assign({}, it, { oEnd: end, exc: true, who: it.who === "maman" ? "papa" : "maman", t1: it.r1, t2: it.r2 || "", r1: "", r2: "" }));
      for (let k = it.date < fromK ? fromK : it.date; k <= end && k <= toK; k = addDays(k, 1)) (map[k] = map[k] || {}).over = it;
    });
    for (let d = 0; d < n; d++) {
      const k = addDays(fromK, d), base = d * 1440, m = map[k] || (map[k] = {}); m.trans = [];
      for (let i = (d === 0 ? 1 : 0); i < 1440; i++) {
        const p = base + i;
        if (arr[p] === arr[p - 1] || !arr[p] || !arr[p - 1]) continue;
        const oNew = occs[own[p]], oOld = occs[own[p - 1]]; let t1 = "", t2 = "", occ = oNew || oOld;
        if (oNew && oNew._a === p) { occ = oNew; if (!oNew.jour) { t1 = oNew.t1 || ""; t2 = oNew.t2 || ""; } }
        else if (oOld && oOld._b === p) { occ = oOld; if (!oOld.jour) { t1 = oOld.r1 || ""; t2 = oOld.r2 || ""; } }
        m.trans.push({ who: WHO[arr[p]], time: span(t1, t2), t1, t2, occ, min: i });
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
      if (t) next = { date: k, who: t.who, time: t.time, t1: t.t1, t2: t.t2, min: t.min };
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

  /* ---------- Bloc « Charges » : gestion mois par mois (même logique dans les deux interfaces, chacune avec ses couleurs) ----------
     ctx : { items(), canWrite(), me(), create(data) → id, patch(id, data), remove(id), api(action, payload), saveSettings(patch), reload() } */
  const CH_CSS = ".ch-nav{display:flex;gap:8px;align-items:center}.ch-nav button{flex:none;width:46px;height:44px;border-radius:12px;border:1.5px solid var(--ch-line,rgba(128,128,128,.4));background:transparent;color:inherit;font-size:20px;line-height:1}" +
    ".ch-msel{flex:1;min-width:0;max-width:320px;font-weight:700}" +
    ".ch-h{margin:6px 0 0;font-size:1.05em;font-weight:700;display:flex;flex-wrap:wrap;gap:6px 14px;align-items:baseline}.ch-h span{flex:1 1 200px;min-width:0}" +
    ".ch-lnk{border:0;background:none;padding:2px 0;font-size:.85em;font-weight:400;color:var(--ch-soft,inherit);text-decoration:underline;cursor:pointer}" +
    ".ch-scroll{overflow-x:auto;min-width:0}" +
    ".ch-syn,.ch-table,.ch-year{width:100%;border-collapse:collapse;font-size:.92em;font-variant-numeric:tabular-nums}" +
    ".ch-syn th,.ch-syn td,.ch-table th,.ch-table td,.ch-year th,.ch-year td{padding:8px 10px;border-bottom:1px solid var(--ch-line,rgba(128,128,128,.4));text-align:left;vertical-align:middle}" +
    ".ch-syn thead th,.ch-table thead th,.ch-year thead th{font-size:.82em;letter-spacing:.05em;text-transform:uppercase;color:var(--ch-soft,inherit);font-weight:700;white-space:nowrap}" +
    ".ch-syn .n,.ch-table .n,.ch-year .n{text-align:right;white-space:nowrap}" +
    ".ch-syn tr.tot th,.ch-syn tr.tot td,.ch-table tfoot td,.ch-table tfoot th{font-weight:700;border-top:2px solid var(--ch-line,rgba(128,128,128,.4))}" +
    ".ch-syn tr.ch-sub th,.ch-syn tr.ch-sub td{color:var(--ch-soft,inherit)}" +
    ".ch-syn th[scope=row],.ch-year th[scope=row]{font-weight:500}" +
    ".ch-year tbody tr{cursor:pointer}.ch-year tr.on th,.ch-year tr.on td{background:var(--ch-on,rgba(128,128,128,.18));font-weight:700}" +
    ".ch-table .ch-it.done td{opacity:.6}.ch-table .c-lib b{font-weight:500;overflow-wrap:anywhere}.ch-meta{display:none}" +
    ".ch-table .c-acts{white-space:nowrap}.ch-table .c-acts button+button{margin-left:12px}" +
    ".ch-global{margin:0;font-size:.92em;color:var(--ch-soft,inherit)}" +
    "@media (max-width:700px){.ch-table,.ch-table tbody,.ch-table tfoot{display:block}.ch-table thead{display:none}" +
    ".ch-table tr{display:grid;grid-template-columns:28px minmax(0,1fr) auto;gap:2px 10px;align-items:center;padding:9px 0;border-bottom:1px solid var(--ch-line,rgba(128,128,128,.4))}" +
    ".ch-table td,.ch-table tfoot th{display:block;padding:0;border:0}.ch-table .c-date,.ch-table .c-cat,.ch-table .c-pay,.ch-table .c-pm,.ch-table .c-pp{display:none}" +
    ".ch-meta{display:block;font-size:.88em;color:var(--ch-soft,inherit)}.ch-table .c-acts{grid-column:2/4;white-space:normal}" +
    ".ch-table tfoot tr{grid-template-columns:minmax(0,1fr) auto}.ch-table tfoot th{grid-column:1}" +
    ".ch-syn,.ch-year{font-size:.84em}.ch-syn th,.ch-syn td,.ch-year th,.ch-year td{padding:7px 4px}.ch-syn thead th,.ch-year thead th{white-space:normal;letter-spacing:0}}";

  /** Synthèse d'un mois (« 2026-12 ») ou de tout (« »). net > 0 : papa doit à maman (calculé sur les lignes non réglées). */
  function synthese(items, prefix) {
    const r = reglages(items), pM = r.partMaman / 100, r2 = n => Math.round(n * 100) / 100;
    const ch = items.filter(x => x.type === "charge" && (x.date || "").startsWith(prefix || ""));
    const cats = {}; let m = 0, p = 0, om = 0, op = 0, reste = 0;
    ch.forEach(x => {
      const v = Number(x.montant) || 0, c = CATS.some(k => k[0] === x.cat) ? x.cat : "autre", o = cats[c] || (cats[c] = { maman: 0, papa: 0 });
      if (x.payePar === "maman") { o.maman += v; m += v; if (!x.rembourse) om += v; } else { o.papa += v; p += v; if (!x.rembourse) op += v; }
      if (!x.rembourse) reste++;
    });
    const total = r2(m + p), dueM = r2(total * pM);
    return { n: ch.length, reste, cats, maman: r2(m), papa: r2(p), total, dueM, dueP: r2(total - dueM), net: r2(om * (1 - pM) - op * pM) };
  }
  const euro2 = n => (Math.round((Number(n) || 0) * 100) / 100).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
  const signe = n => (n > 0 ? "+" : "") + euro2(n);
  const moisNom = p => { const a = p.split("-").map(Number); return MONTHS[a[1] - 1] + " " + a[0]; };
  const moisPlus = (p, n) => { const a = p.split("-").map(Number), d = new Date(a[0], a[1] - 1 + n, 1); return d.getFullYear() + "-" + pad(d.getMonth() + 1); };

  function monterCharges(root, ctx) {
    if (!document.getElementById("pb-ch-css")) { const st = el("style"); st.id = "pb-ch-css"; st.textContent = CH_CSS; document.head.appendChild(st); }
    root.textContent = "";
    const auj = () => key(new Date()).slice(0, 7);
    let sel = auj(), payerSet = false, pickFor = null, busy = false;

    /* Choix du mois */
    const nav = el("div", "ch-nav");
    const prev = el("button", "ch-prev", "‹"); prev.type = "button"; prev.setAttribute("aria-label", "Mois précédent");
    const msel = el("select", "ch-in ch-msel"); msel.setAttribute("aria-label", "Mois affiché");
    const next = el("button", "ch-next", "›"); next.type = "button"; next.setAttribute("aria-label", "Mois suivant");
    nav.append(prev, msel, next);

    /* Ajout d'une charge */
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

    /* Synthèse du mois */
    const hSyn = el("h3", "ch-h");
    const synBox = el("div", "ch-scroll"), syn = el("table", "ch-syn"); synBox.appendChild(syn);
    const bil = el("div", "ch-bilan"), glob = el("p", "ch-global");
    const rep = el("div", "ch-rep");
    const repA = el("span", "ch-rep-a"); const part = el("input", "ch-in ch-part"); part.type = "number"; part.min = "0"; part.max = "100"; part.setAttribute("aria-label", "Part en pourcentage");
    const repB = el("span", "ch-rep-b"); rep.append(repA, part, repB);

    /* Détail du mois */
    const hDet = el("h3", "ch-h"), hDetT = el("span"), bAll = el("button", "ch-lnk ch-all", "Tout marquer comme réglé"), bCsv = el("button", "ch-lnk ch-csv", "Exporter ce mois");
    bAll.type = "button"; bCsv.type = "button"; hDet.append(hDetT, bAll, bCsv);
    const detBox = el("div", "ch-scroll"), table = el("table", "ch-table"), thead = el("thead"), tbody = el("tbody", "ch-list"), tfoot = el("tfoot");
    table.append(thead, tbody, tfoot); detBox.appendChild(table);
    const empty = el("p", "ch-empty");

    /* Année, mois par mois */
    const hAn = el("h3", "ch-h");
    const anBox = el("div", "ch-scroll"), an = el("table", "ch-year"); anBox.appendChild(an);
    const pick = el("input"); pick.type = "file"; pick.accept = "image/*"; pick.hidden = true;
    root.append(nav, form, msg, hSyn, synBox, bil, glob, rep, hDet, detBox, empty, hAn, anBox, pick);

    const say = (t, bad) => { msg.textContent = t || ""; msg.classList.toggle("bad", !!bad); };
    function choisir(p) {
      sel = p;
      date.value = p === auj() ? key(new Date()) : key(new Date(Number(p.slice(0, 4)), Number(p.slice(5, 7)), 0));
      render();
    }
    prev.addEventListener("click", () => choisir(moisPlus(sel, -1)));
    next.addEventListener("click", () => choisir(moisPlus(sel, 1)));
    msel.addEventListener("change", () => choisir(msel.value));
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
      const f = file.files[0], d = date.value || key(new Date());
      sel = d.slice(0, 7);
      const id = await ctx.create({ type: "charge", text, montant, cat: cat.value, payePar: pay.value, date: d, rembourse: false });
      busy = false; add.disabled = false;
      if (!id) { say("La charge n'a pas pu être enregistrée.", true); return; }
      lib.value = ""; mt.value = ""; file.value = ""; photoTxt.textContent = "Photo du ticket"; photo.classList.remove("on");
      if (f) await envoyerTicket(id, f); else say("Charge ajoutée en " + moisNom(sel) + ".");
    });
    pick.addEventListener("change", async () => { const f = pick.files[0], id = pickFor; pick.value = ""; pickFor = null; if (f && id) await envoyerTicket(id, f); });
    let pT = null;
    part.addEventListener("input", () => {
      clearTimeout(pT);
      pT = setTimeout(() => { const v = Math.min(100, Math.max(0, Math.round(Number(part.value) || 0))); ctx.saveSettings({ partMaman: v }); }, 600);
    });
    bAll.addEventListener("click", async () => {
      if (!bAll.dataset.sur) { bAll.dataset.sur = "1"; bAll.textContent = "Confirmer : tout " + moisNom(sel) + " est réglé ?"; setTimeout(() => { delete bAll.dataset.sur; bAll.textContent = "Tout marquer comme réglé"; }, 4000); return; }
      delete bAll.dataset.sur; bAll.textContent = "Tout marquer comme réglé";
      const ids = ctx.items().filter(x => x.type === "charge" && (x.date || "").startsWith(sel) && !x.rembourse).map(x => x.id);
      for (const id of ids) await ctx.patch(id, { rembourse: true });
    });
    bCsv.addEventListener("click", () => {
      const blob = new Blob([chargesCsv(ctx.items(), sel)], { type: "text/csv;charset=utf-8" }), a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = "charges-" + sel + ".csv"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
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

    const cell = (tag, cls, text, scope) => { const c = el(tag, cls, text); if (scope) c.scope = scope; return c; };
    const ligne = (cls, cells) => { const tr = el("tr", cls); cells.forEach(c => tr.appendChild(c)); return tr; };
    const doit = (net, r) => net > 0 ? r.nomPapa + " doit " + euro(net) + " à " + r.nomMaman : r.nomMaman + " doit " + euro(-net) + " à " + r.nomPapa;

    function render() {
      const items = ctx.items(), r = reglages(items), w = ctx.canWrite(), now = auj();
      const tous = items.filter(x => x.type === "charge" && /^\d{4}-\d{2}/.test(x.date || ""));
      oM.textContent = "Payé par " + r.nomMaman; oP.textContent = "Payé par " + r.nomPapa;
      if (!payerSet && ctx.me()) { pay.value = ctx.me(); payerSet = true; }
      form.hidden = !w;

      /* liste des mois : du plus ancien utile au plus récent */
      let min = moisPlus(now, -11), max = now;
      tous.forEach(x => { const p = x.date.slice(0, 7); if (p < min) min = p; if (p > max) max = p; });
      if (sel < min) min = sel; if (sel > max) max = sel;
      msel.textContent = "";
      for (let p = max, i = 0; p >= min && i < 240; p = moisPlus(p, -1), i++) {
        const n = tous.filter(x => x.date.startsWith(p)).length, o = el("option", null, moisNom(p) + (n ? " · " + n + " charge" + (n > 1 ? "s" : "") : "")); o.value = p; msel.appendChild(o);
      }
      msel.value = sel;

      /* synthèse */
      const s = synthese(items, sel), nomMois = moisNom(sel);
      hSyn.textContent = "Synthèse de " + nomMois;
      syn.textContent = "";
      const th = el("thead"); th.appendChild(ligne(null, [cell("th", null, "Catégorie", "col"), cell("th", "n", r.nomMaman + " a payé", "col"), cell("th", "n", r.nomPapa + " a payé", "col"), cell("th", "n", "Total", "col")]));
      const tb = el("tbody");
      CATS.forEach(c => { const o = s.cats[c[0]]; if (!o) return; tb.appendChild(ligne(null, [cell("th", null, c[1], "row"), cell("td", "n", euro2(o.maman)), cell("td", "n", euro2(o.papa)), cell("td", "n", euro2(o.maman + o.papa))])); });
      if (!s.n) { const td = cell("td", null, "Aucune charge ce mois-là."); td.colSpan = 4; tb.appendChild(ligne(null, [td])); }
      tb.appendChild(ligne("tot", [cell("th", null, "Total du mois", "row"), cell("td", "n", euro2(s.maman)), cell("td", "n", euro2(s.papa)), cell("td", "n", euro2(s.total))]));
       tb.appendChild(ligne("ch-sub", [cell("th", null, "Part de chacun (" + r.partMaman + " % / " + (100 - r.partMaman) + " %)", "row"), cell("td", "n", euro2(s.dueM)), cell("td", "n", euro2(s.dueP)), cell("td", "n", euro2(s.total))]));
       tb.appendChild(ligne("ch-sub", [cell("th", null, "Payé en plus (+) ou en moins (−) que sa part", "row"), cell("td", "n", signe(s.maman - s.dueM)), cell("td", "n", signe(s.papa - s.dueP)), cell("td", "n", "")]));
      syn.append(th, tb);
      bil.className = "ch-bilan " + (s.net === 0 ? "ok" : "due");
      bil.textContent = !s.n ? "Aucune charge en " + nomMois + "." : s.net !== 0 ? "Pour " + nomMois + ", " + doit(s.net, r) + "." : s.reste ? nomMois.replace(/^./, c => c.toUpperCase()) + " : comptes équilibrés, personne ne doit rien." : nomMois.replace(/^./, c => c.toUpperCase()) + " : tout est réglé.";
      const g = synthese(items, "");
      glob.hidden = g.net === s.net;
      glob.textContent = g.net === 0 ? "Tous mois confondus : tout est réglé." : "Tous mois confondus : " + doit(g.net, r) + ".";
      repA.textContent = "Répartition : " + r.nomMaman + " "; repB.textContent = " % · " + r.nomPapa + " " + (100 - r.partMaman) + " %";
      if (document.activeElement !== part) part.value = r.partMaman; part.disabled = !w;

      /* détail */
      const ch = tous.filter(x => x.date.startsWith(sel)).sort((a, c) => a.date.localeCompare(c.date) || (a.createdAt || 0) - (c.createdAt || 0));
      hDetT.textContent = "Détail de " + nomMois; bAll.hidden = !w || !s.reste; bCsv.hidden = !ch.length;
      detBox.hidden = !ch.length; empty.hidden = !!ch.length;
      empty.textContent = "Aucune charge en " + nomMois + "." + (w ? " Ajoute-la avec le formulaire ci-dessus, puis coche la ligne quand elle a été réglée entre vous." : "");
      thead.textContent = ""; tbody.textContent = ""; tfoot.textContent = "";
      thead.appendChild(ligne(null, [cell("th", null, "Réglé", "col"), cell("th", null, "Date", "col"), cell("th", null, "Libellé", "col"), cell("th", null, "Catégorie", "col"), cell("th", null, "Payé par", "col"),
        cell("th", "n", "Montant", "col"), cell("th", "n", "Part " + r.nomMaman, "col"), cell("th", "n", "Part " + r.nomPapa, "col"), cell("th", null, "Ticket", "col")]));
      ch.forEach(it => {
        const v = Number(it.montant) || 0, pm = Math.round(v * r.partMaman) / 100, d = parse(it.date), jour = d.getDate() + " " + SHORT[d.getMonth()], qui = it.payePar === "maman" ? r.nomMaman : r.nomPapa;
        const chk = el("input", "ch-chk"); chk.type = "checkbox"; chk.checked = !!it.rembourse; chk.disabled = !w; chk.setAttribute("aria-label", "Réglé : " + it.text);
        chk.addEventListener("change", () => ctx.patch(it.id, { rembourse: chk.checked }));
        const c0 = el("td", "c-chk"); c0.appendChild(chk);
        const cl = el("td", "c-lib"); cl.append(el("b", null, it.text), el("small", "ch-meta", [jour, catLabel(it.cat), "payé par " + qui, it.rembourse ? "réglé" : ""].filter(Boolean).join(" · ")));
        const acts = el("td", "c-acts");
        if (it.ticket) { const b = el("button", "ch-tk has", "Voir le ticket"); b.type = "button"; b.addEventListener("click", () => voir(it)); acts.appendChild(b); }
        else if (w) { const b = el("button", "ch-tk", "Ajouter le ticket"); b.type = "button"; b.addEventListener("click", () => { pickFor = it.id; pick.click(); }); acts.appendChild(b); }
        if (w) {
          const del = el("button", "ch-del", "Supprimer"); del.type = "button";
          del.addEventListener("click", () => { if (del.dataset.sur) ctx.remove(it.id); else { del.dataset.sur = "1"; del.textContent = "Confirmer ?"; setTimeout(() => { delete del.dataset.sur; del.textContent = "Supprimer"; }, 3000); } });
          acts.appendChild(del);
        }
        tbody.appendChild(ligne("ch-it" + (it.rembourse ? " done" : ""), [c0, cell("td", "c-date", jour), cl, cell("td", "c-cat", catLabel(it.cat)), cell("td", "c-pay", qui),
          cell("td", "c-amt n", euro2(v)), cell("td", "c-pm n", euro2(pm)), cell("td", "c-pp n", euro2(v - pm)), acts]));
      });
      if (ch.length) {
        const lab = cell("th", null, "Total de " + nomMois, "row"); lab.colSpan = 5;
        tfoot.appendChild(ligne(null, [lab, cell("td", "c-amt n", euro2(s.total)), cell("td", "c-pm n", euro2(s.dueM)), cell("td", "c-pp n", euro2(s.dueP)), cell("td", "c-acts", "")]));
      }

      /* année */
      const y = sel.slice(0, 4);
      hAn.textContent = "Année " + y + ", mois par mois";
      an.textContent = "";
      const ah = el("thead"); ah.appendChild(ligne(null, [cell("th", null, "Mois", "col"), cell("th", "n", r.nomMaman + " a payé", "col"), cell("th", "n", r.nomPapa + " a payé", "col"), cell("th", "n", "Total", "col"), cell("th", null, "Reste à régler", "col")]));
      const ab = el("tbody"); let tm = 0, tp = 0, any = false;
      for (let m = 1; m <= 12; m++) {
        const p = y + "-" + pad(m), k = synthese(items, p);
        if (!k.n && p !== sel) continue;
        any = any || !!k.n; tm += k.maman; tp += k.papa;
        const tr = ligne(p === sel ? "on" : null, [cell("th", null, MONTHS[m - 1], "row"), cell("td", "n", euro2(k.maman)), cell("td", "n", euro2(k.papa)), cell("td", "n", euro2(k.total)),
          cell("td", null, !k.n ? "" : k.net === 0 ? (k.reste ? "équilibré" : "réglé") : (k.net > 0 ? r.nomPapa : r.nomMaman) + " doit " + euro(Math.abs(k.net)))]);
        tr.addEventListener("click", () => choisir(p)); ab.appendChild(tr);
      }
      const ay = synthese(items, y + "-");
      ab.appendChild(ligne("tot", [cell("th", null, "Total " + y, "row"), cell("td", "n", euro2(tm)), cell("td", "n", euro2(tp)), cell("td", "n", euro2(tm + tp)), cell("td", null, ay.net === 0 ? "" : (ay.net > 0 ? r.nomPapa : r.nomMaman) + " doit " + euro(Math.abs(ay.net)))]));
      an.append(ah, ab);
      hAn.hidden = anBox.hidden = !any;
    }
    return { render, mois: () => sel };
  }

  /** Export CSV des charges (ouvrable dans Excel). prefix « 2026-12 » : un seul mois. */
  function chargesCsv(items, prefix) {
    const r = reglages(items), q = s => '"' + String(s == null ? "" : s).replace(/"/g, '""') + '"', fr = n => (Math.round(n * 100) / 100).toFixed(2).replace(".", ",");
    const rows = [["Date", "Libellé", "Catégorie", "Montant", "Payé par", "Part " + r.nomMaman, "Part " + r.nomPapa, "Réglé", "Ticket"]];
    items.filter(x => x.type === "charge" && (x.date || "").startsWith(prefix || "")).sort((a, b) => (a.date || "").localeCompare(b.date || "")).forEach(x => {
      const v = Number(x.montant) || 0, pm = Math.round(v * r.partMaman) / 100;
      rows.push([x.date, x.text, catLabel(x.cat), fr(v), x.payePar === "maman" ? r.nomMaman : r.nomPapa, fr(pm), fr(v - pm), x.rembourse ? "oui" : "non", x.ticket ? "oui" : "non"]);
    });
    return "﻿" + rows.map(l => l.map(q).join(";")).join("\r\n");
  }

  window.PB = { pad, key, parse, addDays, diffDays, span, MONTHS, SHORT, WEEK, WEEK3, occurrences, gLen, isExc, gardeMap, etatGarde, CATS, catLabel, reglages, euro, euro2, bilan, synthese, hh, quand, moisNom, compresser, monterCharges, chargesCsv, el };
})();
