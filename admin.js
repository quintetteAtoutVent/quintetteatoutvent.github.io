/* Quintette Atout Vent — mode édition (administrateur)
   Chargé uniquement sur demande (?admin, Ctrl+Alt+E ou session existante), jamais pour un visiteur ordinaire.
   La sécurité repose sur GitHub : sans jeton ayant le droit d'écrire dans le dépôt, rien ne peut être enregistré. */
(() => {
  "use strict";
  if (window.__qavAdmin) return;
  window.__qavAdmin = true;

  /* ---------- Outils ---------- */
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const es = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const ea = (s) => es(s).replace(/"/g, "&quot;");
  const h = (tag, a = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(a)) {
      if (k === "class") e.className = v;
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) e.setAttribute(k, v === true ? "" : v);
    }
    kids.flat().forEach((c) => c != null && c !== false && e.append(c));
    return e;
  };
  const slug = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

  const S = { token: "", repo: "", branch: "main", editing: false, dirty: false, busy: false, src: null, live: [], orig: [], ups: new Map(), urls: {}, dims: new Map(), ops: {}, models: {} };
  try { Object.assign(S, JSON.parse(sessionStorage.qav_admin || localStorage.qav_admin || "{}")); } catch (_) {}

  const pagePath = () => {
    const p = decodeURIComponent(location.pathname.split("/").pop() || "");
    return !p ? "index.html" : /\.[a-z0-9]+$/i.test(p) ? p : p + ".html";
  };
  const guessRepo = () => {
    const host = location.hostname;
    if (!host.endsWith(".github.io")) return "";
    const owner = host.split(".")[0], seg = location.pathname.split("/")[1];
    return seg && !seg.includes(".") ? `${owner}/${seg}` : `${owner}/${host}`;
  };

  /* ---------- API GitHub ---------- */
  async function gh(path, o = {}) {
    const headers = { Authorization: "Bearer " + S.token, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", ...(o.headers || {}) };
    if (o.body) headers["Content-Type"] = "application/json";
    let r;
    try { r = await fetch("https://api.github.com" + path, { method: o.method, body: o.body, headers, cache: "no-store" }); }
    catch (_) { throw new Error("Connexion à GitHub impossible."); }
    if (!r.ok) {
      const e = new Error(r.status === 401 ? "Jeton invalide ou expiré."
        : r.status === 403 || r.status === 404 ? "Accès refusé : le jeton doit avoir la permission « Contents : Read and write » sur ce dépôt."
        : r.status === 409 || r.status === 422 ? "Le dépôt a été modifié entre-temps : rechargez la page puis recommencez."
        : "Erreur GitHub (" + r.status + ").");
      e.status = r.status;
      throw e;
    }
    return o.raw ? r : r.json();
  }
  const rawFile = async (path) => (await gh(`/repos/${S.repo}/contents/${encodeURI(path)}?ref=${encodeURIComponent(S.branch)}`, { raw: true, headers: { Accept: "application/vnd.github.raw+json" } })).text();
  const b64 = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.onerror = rej; r.readAsDataURL(blob); });

  async function commit(files, message) {            // un seul commit pour le HTML et les images
    const R = `/repos/${S.repo}`, J = (o) => JSON.stringify(o);
    const head = (await gh(`${R}/git/ref/heads/${S.branch}`)).object.sha;
    const base = (await gh(`${R}/git/commits/${head}`)).tree.sha;
    const tree = [];
    for (const f of files) {
      const b = await gh(`${R}/git/blobs`, { method: "POST", body: J(f.b64 ? { content: f.b64, encoding: "base64" } : { content: f.text, encoding: "utf-8" }) });
      tree.push({ path: f.path, mode: "100644", type: "blob", sha: b.sha });
    }
    const t = await gh(`${R}/git/trees`, { method: "POST", body: J({ base_tree: base, tree }) });
    const c = await gh(`${R}/git/commits`, { method: "POST", body: J({ message, tree: t.sha, parents: [head] }) });
    await gh(`${R}/git/refs/heads/${S.branch}`, { method: "PATCH", body: J({ sha: c.sha }) });
  }

  /* ---------- Style ---------- */
  const GOLD = "#d8b660";
  document.head.append(h("style", {}, `
.qa-bar{position:fixed;left:50%;bottom:max(14px,env(safe-area-inset-bottom));transform:translateX(-50%);z-index:9998;display:flex;flex-wrap:wrap;gap:.45rem;align-items:center;justify-content:center;max-width:calc(100vw - 20px);padding:.45rem .5rem .45rem .9rem;border-radius:22px;background:rgba(9,14,25,.94);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);border:1px solid rgba(216,182,96,.5);box-shadow:0 12px 40px rgba(0,0,0,.55);font:500 13px/1.2 Poppins,system-ui,sans-serif;color:#eef2f9}
.qa-status{padding-right:.3rem;color:#a8b4c7}.qa-status.ok{color:#8fd19e}.qa-status.err{color:#ff9b8f}.qa-status.dirty{color:${GOLD}}
.qa-btn{font:inherit;cursor:pointer;padding:.55rem .9rem;border-radius:999px;border:1px solid rgba(238,242,249,.22);background:transparent;color:#eef2f9}
.qa-btn:hover:not(:disabled){border-color:${GOLD};color:${GOLD}}.qa-btn:disabled{opacity:.4;cursor:default}
.qa-btn--go{background:${GOLD};border-color:${GOLD};color:#1a1405;font-weight:600}.qa-btn--go:hover:not(:disabled){background:#e6c878;color:#1a1405}
.qa-on [data-qe]{outline:1px dashed rgba(216,182,96,.5);outline-offset:4px;cursor:text;-webkit-user-select:text!important;user-select:text!important;touch-action:auto!important}
.qa-on [data-qe]:hover{outline-color:${GOLD}}.qa-on [data-qe]:focus{outline:2px solid ${GOLD};background:rgba(216,182,96,.08)}
.qa-on img.qa-img{outline:2px dashed rgba(216,182,96,.6);outline-offset:-2px;cursor:pointer}.qa-on img.qa-img:hover{outline-color:${GOLD};filter:brightness(1.12)}
.qa-dlg{width:min(720px,calc(100vw - 24px));max-height:calc(100dvh - 24px);padding:0;border:1px solid rgba(216,182,96,.5);border-radius:18px;background:#0d1627;color:#eef2f9;font:400 14px/1.45 Poppins,system-ui,sans-serif;overflow:hidden}
.qa-dlg[open]{display:flex;flex-direction:column}.qa-dlg::backdrop{background:rgba(3,6,12,.72)}
.qa-dlg h2{margin:0;padding:1rem 1.2rem;font:500 1.5rem/1.1 "Cormorant Garamond",Georgia,serif;border-bottom:1px solid rgba(238,242,249,.13)}
.qa-body{padding:1rem 1.2rem;overflow:auto;display:grid;gap:.8rem}.qa-foot{display:flex;justify-content:flex-end;gap:.5rem;padding:.8rem 1.2rem;border-top:1px solid rgba(238,242,249,.13)}
.qa-hint{margin:0;color:#a8b4c7;font-size:13px}.qa-err{margin:0;color:#ff9b8f;font-size:13px;min-height:0}
.qa-dlg input,.qa-dlg textarea{width:100%;box-sizing:border-box;padding:.6rem .7rem;border-radius:10px;border:1px solid rgba(238,242,249,.2);background:rgba(255,255,255,.05);color:#eef2f9;font:inherit;color-scheme:dark}
.qa-dlg input:focus,.qa-dlg textarea:focus{outline:2px solid ${GOLD};outline-offset:1px}
.qa-dlg label{display:grid;gap:.3rem;font-size:12px;color:#a8b4c7}.qa-dlg label.chk{display:flex;gap:.5rem;align-items:center}.qa-dlg label.chk input{width:auto}
.qa-row{display:grid;gap:.5rem;padding:.7rem;border:1px solid rgba(238,242,249,.13);border-radius:12px;background:rgba(255,255,255,.03)}
.qa-row--ev{grid-template-columns:150px 1fr 40px}.qa-row--ev input:nth-child(3){grid-column:1 / 3}.qa-row--ev .qa-x{grid-row:1;grid-column:3}
.qa-row--ar{grid-template-columns:76px 1fr auto;align-items:start}.qa-f{display:grid;gap:.45rem}.qa-acts,.qa-mv{display:flex;gap:.35rem;flex-wrap:wrap}.qa-mv{flex-direction:column}
.qa-th{width:76px;aspect-ratio:1100/1556;object-fit:cover;border-radius:6px;background:#111b2e}.qa-th--none{display:grid;place-items:center;text-align:center;font-size:11px;color:#a8b4c7;border:1px dashed rgba(238,242,249,.3)}
.qa-x{width:40px;height:40px;padding:0;border-radius:10px;border:1px solid rgba(238,242,249,.22);background:transparent;color:#eef2f9;cursor:pointer;font-size:15px}.qa-x:hover{border-color:#ff9b8f;color:#ff9b8f}
.qa-small{padding:.4rem .7rem;font-size:12px}
@media (max-width:560px){.qa-row--ev{grid-template-columns:1fr 40px}.qa-row--ev input:nth-child(1){grid-column:1}.qa-row--ev input:nth-child(2),.qa-row--ev input:nth-child(3){grid-column:1 / 3}.qa-row--ev .qa-x{grid-column:2;grid-row:1}}
`));

  /* ---------- Connexion ---------- */
  function login() {
    return new Promise((resolve) => {
      const err = h("p", { class: "qa-err", role: "alert" });
      const repo = h("input", { type: "text", value: S.repo || guessRepo(), placeholder: "utilisateur/depot", required: true, autocomplete: "off", spellcheck: "false" });
      const tok = h("input", { type: "password", placeholder: "github_pat_…", required: true, autocomplete: "off", spellcheck: "false" });
      const keep = h("input", { type: "checkbox" });
      const go = h("button", { class: "qa-btn qa-btn--go", type: "submit" }, "Se connecter");
      const form = h("form", { class: "qa-body", method: "dialog" },
        h("p", { class: "qa-hint" }, "Accès réservé à l’administrateur. Collez un jeton GitHub limité à ce dépôt (permission « Contents : Read and write »). ",
          h("a", { href: "https://github.com/settings/personal-access-tokens/new", target: "_blank", rel: "noopener noreferrer", style: `color:${GOLD}` }, "Créer un jeton")),
        h("label", {}, "Dépôt GitHub", repo), h("label", {}, "Jeton d’accès", tok),
        h("label", { class: "chk" }, keep, "Rester connecté sur cet appareil"), err,
        h("div", { class: "qa-foot", style: "padding:0;border:0" }, h("button", { class: "qa-btn", type: "button", onclick: () => d.close() }, "Annuler"), go));
      const d = h("dialog", { class: "qa-dlg", "aria-label": "Connexion administrateur" }, h("h2", {}, "Mode édition"), form);
      let ok = false;
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        go.disabled = true; err.textContent = "";
        S.token = tok.value.trim();
        S.repo = repo.value.trim().replace(/^https?:\/\/github\.com\//, "").replace(/\.git$|\/$/g, "");
        try {
          const r = await gh("/repos/" + S.repo);
          if (!r.permissions || !r.permissions.push) throw new Error("Ce jeton n’a pas le droit d’écrire dans ce dépôt.");
          S.branch = r.default_branch;
          (keep.checked ? localStorage : sessionStorage).qav_admin = JSON.stringify({ token: S.token, repo: S.repo, branch: S.branch });
          ok = true; d.close();
        } catch (ex) { S.token = ""; err.textContent = ex.message; go.disabled = false; }
      });
      d.addEventListener("close", () => { d.remove(); resolve(ok); });
      document.body.append(d); d.showModal(); (S.repo ? tok : repo).focus();
    });
  }
  function logout() {
    sessionStorage.removeItem("qav_admin"); localStorage.removeItem("qav_admin");
    S.dirty = false; location.href = location.pathname;
  }

  /* ---------- Barre d'administration ---------- */
  const status = h("span", { class: "qa-status", role: "status", "aria-live": "polite" });
  const bar = h("div", { class: "qa-bar", role: "toolbar", "aria-label": "Administration" });
  const say = (msg, kind = "") => { status.textContent = msg; status.className = "qa-status " + kind; };
  const markDirty = () => { if (S.dirty) return; S.dirty = true; say("Modifications non enregistrées", "dirty"); render(); };
  function render() {
    bar.replaceChildren(status);
    const B = (label, fn, cls = "", dis = false) => h("button", { class: "qa-btn " + cls, type: "button", onclick: fn, disabled: dis }, label);
    if (!S.editing) bar.append(B("✎ Modifier cette page", enterEdit, "qa-btn--go"), B("Déconnexion", logout));
    else {
      if ($("#events")) bar.append(B("Agenda", agenda));
      if ($(".grid .card")) bar.append(B("Archives", archives));
      bar.append(B("Quitter", leave), B("Enregistrer", save, "qa-btn--go", !S.dirty || S.busy));
    }
  }
  function leave() { if (S.dirty && !confirm("Abandonner les modifications non enregistrées ?")) return; S.dirty = false; location.reload(); }

  /* ---------- Texte éditable ---------- */
  const SEL = "main h1,main h2,main h3,main p,main blockquote,main figcaption,main .fact b,main .fact span,main .info-box b,main .info-box span,main .kicker span,main .mast__meta span";
  const NO = "#events,.grid,form,.counter,.dots,.arrows,[data-noedit]";
  const pick = (root) => $$(SEL, root).filter((el) => !el.closest(NO) && !el.querySelector(SEL));
  const IMG = 'main img[src$=".webp"]';
  const imgs = () => $$(IMG).filter((i) => !i.closest(".grid"));

  function clean(el) {                                // HTML propre : on ne garde que gras, italique, liens, retours
    const walk = (node) => {
      let o = "";
      for (const n of node.childNodes) {
        if (n.nodeType === 3) { o += es(n.nodeValue); continue; }
        if (n.nodeType !== 1) continue;
        let t = n.tagName.toLowerCase(); t = { b: "strong", i: "em" }[t] || t;
        if (t === "br") { o += "<br>"; continue; }
        const inner = walk(n);
        // un <span> sans classe n'est conservé que dans un titre h1 (ex. « Atout Vent<span>Quintette</span> »)
        if (t === "span" && !n.className) { o += node.tagName === "H1" ? `<span>${inner}</span>` : inner; continue; }
        if (!/^(strong|em|span|a|small)$/.test(t)) { o += inner; continue; }
        let at = t === "span" ? ` class="${ea(n.className)}"` : "";
        if (t === "a") for (const k of ["href", "target", "rel"]) if (n.getAttribute(k) != null) at += ` ${k}="${ea(n.getAttribute(k))}"`;
        o += `<${t}${at}>${inner}</${t}>`;
      }
      return o;
    };
    return walk(el).replace(/(<br>)+$/, "");
  }

  async function enterEdit() {
    say("Chargement de la page depuis GitHub…");
    try { S.src = new DOMParser().parseFromString(await rawFile(pagePath()), "text/html"); }
    catch (e) { if (e.status === 401) { say("Session expirée.", "err"); return setTimeout(logout, 1200); } return say(e.message, "err"); }
    const live = pick(document);
    if (live.length !== pick(S.src).length) return say("La page en ligne n’est pas à jour : patientez une minute (publication en cours) puis rechargez.", "err");
    S.live = live; S.orig = live.map(clean);
    live.forEach((el, i) => { el.contentEditable = "true"; el.dataset.qe = i; el.spellcheck = true; });
    imgs().forEach((i) => { i.classList.add("qa-img"); i.title = "Cliquer pour remplacer l’image"; });
    document.body.classList.add("qa-on");
    S.editing = true; say(S.dirty ? "Modifications non enregistrées" : "Cliquez sur un texte ou une image pour le modifier"); render();
  }

  const inEdit = (e) => S.editing && e.target.closest && e.target.closest("[data-qe]");
  ["pointerdown", "mousedown", "touchstart", "keydown", "keyup", "keypress", "click", "dblclick"].forEach((t) =>
    document.addEventListener(t, (e) => { if (inEdit(e)) e.stopPropagation(); }, true));        // le carrousel ne vole pas les gestes
  document.addEventListener("keydown", (e) => {
    if (!S.editing) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); save(); }
    else if (e.key === "Enter" && inEdit(e)) e.preventDefault();                                  // structure du HTML préservée
  }, true);
  document.addEventListener("paste", (e) => {
    if (!inEdit(e)) return;
    e.preventDefault();
    document.execCommand("insertText", false, (e.clipboardData || window.clipboardData).getData("text/plain").replace(/\s*\n\s*/g, " "));
  }, true);
  document.addEventListener("input", (e) => { if (inEdit(e)) markDirty(); }, true);
  document.addEventListener("click", (e) => {
    if (!S.editing) return;
    const img = e.target.closest && e.target.closest(IMG);
    if (!img || img.closest(".grid")) return;
    e.preventDefault(); e.stopPropagation(); replaceImg(img);
  }, true);
  addEventListener("beforeunload", (e) => { if (S.dirty) { e.preventDefault(); e.returnValue = ""; } });

  /* ---------- Images (converties en WebP dans le navigateur) ---------- */
  const chooseFile = () => new Promise((res) => { const i = h("input", { type: "file", accept: "image/*" }); i.onchange = () => res(i.files[0] || null); i.click(); });
  const toWebp = (file, maxW) => new Promise((res, rej) => {
    const url = URL.createObjectURL(file), im = new Image();
    im.onload = () => {
      const k = Math.min(1, maxW / im.naturalWidth), w = Math.round(im.naturalWidth * k), hh = Math.round(im.naturalHeight * k);
      const c = h("canvas", { width: w, height: hh }); c.getContext("2d").drawImage(im, 0, 0, w, hh);
      c.toBlob((b) => { URL.revokeObjectURL(url); b && b.type === "image/webp" ? res({ blob: b, w, h: hh }) : rej(new Error("Ce navigateur ne sait pas produire du WebP : utilisez Chrome, Edge ou Firefox.")); }, "image/webp", 0.86);
    };
    im.onerror = () => { URL.revokeObjectURL(url); rej(new Error("Image illisible.")); };
    im.src = url;
  });
  async function replaceImg(img) {
    const f = await chooseFile(); if (!f) return;
    const path = img.getAttribute("src").replace(/^\.?\//, "").split("?")[0];
    try {
      say("Conversion de l’image…");
      const r = await toWebp(f, +img.getAttribute("width") || 1100);
      S.ups.set(path, r.blob); S.dims.set(path, r);
      img.src = S.urls[path] = URL.createObjectURL(r.blob); img.width = r.w; img.height = r.h;
      S.dirty = false; markDirty();
    } catch (e) { say(e.message, "err"); }
  }
  async function newImage(kind, title) {              // image destinée à une nouvelle entrée des archives
    const f = await chooseFile(); if (!f) return null;
    const r = await toWebp(f, 1100), path = `${kind}-${slug(title) || "concert"}-${Date.now().toString(36)}.webp`;
    S.ups.set(path, r.blob); S.urls[path] = URL.createObjectURL(r.blob);
    return { path, w: r.w, h: r.h };
  }

  /* ---------- Fenêtres Agenda / Archives ---------- */
  function modal(title, build, apply) {
    const body = h("div", { class: "qa-body" }), err = h("p", { class: "qa-err", role: "alert" });
    const d = h("dialog", { class: "qa-dlg" }, h("h2", {}, title), body,
      h("div", { class: "qa-foot" }, err, h("button", { class: "qa-btn", type: "button", onclick: () => d.close() }, "Annuler"),
        h("button", { class: "qa-btn qa-btn--go", type: "button", onclick: () => { const m = apply(); if (m) err.textContent = m; else { markDirty(); d.close(); } } }, "Appliquer")));
    const redraw = () => { body.replaceChildren(); build(body, redraw, (m) => (err.textContent = m || "")); };
    d.addEventListener("close", () => d.remove());
    document.body.append(d); redraw(); d.showModal();
  }
  const field = (obj, key, attrs) => h("input", { type: "text", value: obj[key], ...attrs, oninput: (e) => (obj[key] = e.target.value) });
  const xbtn = (label, fn, cls = "qa-btn qa-small") => h("button", { class: cls, type: "button", onclick: fn, "aria-label": label }, label);

  const evHTML = (e) => { const [, m, d] = e.date.split("-").map(Number); return `<li data-date="${e.date}"><time datetime="${e.date}"><b>${d}</b><span>${MOIS[m - 1]}</span></time><div><h3>${es(e.title)}</h3><p>${es(e.detail)}</p></div><a class="btn" href="#contact">Réserver</a></li>`; };
  function agenda() {
    const W = (S.models.agenda || $$("#events > li", S.src).map((li) => ({ date: li.dataset.date || "", title: ($("h3", li) || {}).textContent || "", detail: ($("p", li) || {}).textContent || "" }))).map((x) => ({ ...x }));
    const today = new Date().toISOString().slice(0, 10);
    modal("Agenda · prochains concerts", (b, redraw) => {
      b.append(h("p", { class: "qa-hint" }, "Un concert disparaît tout seul du site le lendemain de sa date."));
      W.forEach((e, i) => b.append(h("div", { class: "qa-row qa-row--ev" },
        h("input", { type: "date", value: e.date, "aria-label": "Date", oninput: (ev) => (e.date = ev.target.value) }),
        field(e, "title", { placeholder: "Lieu du concert", "aria-label": "Lieu" }),
        field(e, "detail", { placeholder: "Programme · 15 h 30 · participation libre", "aria-label": "Détails" }),
        xbtn("✕", () => { W.splice(i, 1); redraw(); }, "qa-x"),
        e.date && e.date < today ? h("span", { class: "qa-hint" }, "Passé — masqué sur le site") : null)));
      b.append(h("div", {}, h("button", { class: "qa-btn", type: "button", onclick: () => { W.push({ date: "", title: "", detail: "" }); redraw(); } }, "＋ Ajouter un concert")));
    }, () => {
      const L = W.filter((e) => e.date || e.title.trim() || e.detail.trim());
      if (L.some((e) => !/^\d{4}-\d{2}-\d{2}$/.test(e.date) || !e.title.trim())) return "Chaque concert doit avoir une date et un lieu.";
      L.sort((a, b) => a.date.localeCompare(b.date));
      S.models.agenda = L;
      S.ops.agenda = (doc) => { $("#events", doc).innerHTML = L.map(evHTML).join("\n"); };
    });
  }

  const HINT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>';
  const cardHTML = (c, i) => `<article class="card reveal" style="--i:${i % 3}" data-title="${ea(c.title)}" data-date="${ea(c.date)}" data-affiche="${ea(c.affiche)}"${c.programme ? ` data-programme="${ea(c.programme)}"` : ""}>
      <button class="card__media" type="button" aria-label="Agrandir l’affiche — ${ea(c.title)}">
        <img src="${ea(c.affiche)}" alt="Affiche du concert : ${ea(c.title)}" width="${c.aw}" height="${c.ah}" loading="${i < 3 ? "eager" : "lazy"}">
        <span class="card__hint" aria-hidden="true">${HINT}</span>
      </button>
      <div class="card__meta">
        <span class="card__date">${es(c.date)}</span>
        <h2>${es(c.title)}</h2>
        <p>${es(c.desc)}</p>
        <div class="card__tags"><span class="tag">Affiche</span>${c.programme ? '<span class="tag">Programme</span>' : ""}</div>
      </div>
    </article>`;
  function archives() {
    const W = (S.models.archives || $$(".grid > .card", S.src).map((c) => { const im = $("img", c); return { title: c.dataset.title || "", date: c.dataset.date || "", desc: ($(".card__meta p", c) || {}).textContent || "", affiche: c.dataset.affiche || im.getAttribute("src"), programme: c.dataset.programme || "", aw: +im.getAttribute("width") || 1100, ah: +im.getAttribute("height") || 1556 }; })).map((x) => ({ ...x }));
    modal("Archives · concerts passés", (b, redraw, err) => {
      const upload = async (c, kind) => {
        try { const r = await newImage(kind, c.title); if (!r) return; if (kind === "affiche") { c.affiche = r.path; c.aw = r.w; c.ah = r.h; } else c.programme = r.path; redraw(); }
        catch (e) { err(e.message); }
      };
      b.append(h("div", {}, h("button", { class: "qa-btn", type: "button", onclick: () => { W.unshift({ title: "", date: "", desc: "", affiche: "", programme: "", aw: 1100, ah: 1556 }); redraw(); } }, "＋ Ajouter un concert")));
      W.forEach((c, i) => b.append(h("div", { class: "qa-row qa-row--ar" },
        c.affiche ? h("img", { class: "qa-th", src: S.urls[c.affiche] || c.affiche, alt: "" }) : h("div", { class: "qa-th qa-th--none" }, "Affiche requise"),
        h("div", { class: "qa-f" },
          field(c, "title", { placeholder: "Titre / lieu", "aria-label": "Titre" }),
          field(c, "date", { placeholder: "Date (ex. 25 avril 2026)", "aria-label": "Date" }),
          h("textarea", { rows: 2, placeholder: "Description", "aria-label": "Description", oninput: (e) => (c.desc = e.target.value) }, c.desc),
          h("div", { class: "qa-acts" },
            xbtn(c.affiche ? "Changer l’affiche" : "Choisir l’affiche", () => upload(c, "affiche")),
            c.programme ? [xbtn("Changer le programme", () => upload(c, "programme")), xbtn("Retirer le programme", () => { c.programme = ""; redraw(); })] : xbtn("Ajouter un programme", () => upload(c, "programme")))),
        h("div", { class: "qa-mv" },
          xbtn("↑", () => { if (i) { [W[i - 1], W[i]] = [W[i], W[i - 1]]; redraw(); } }, "qa-x"),
          xbtn("↓", () => { if (i < W.length - 1) { [W[i + 1], W[i]] = [W[i], W[i + 1]]; redraw(); } }, "qa-x"),
          xbtn("✕", () => { if (confirm("Supprimer ce concert des archives ?")) { W.splice(i, 1); redraw(); } }, "qa-x")))));
    }, () => {
      if (W.some((c) => !c.title.trim() || !c.affiche)) return "Chaque concert doit avoir un titre et une affiche.";
      S.models.archives = W;
      S.ops.archives = (doc) => { $(".grid", doc).innerHTML = "\n" + W.map(cardHTML).join("\n") + "\n    "; };
    });
  }

  /* ---------- Enregistrement : un commit, publication automatique par GitHub Pages ---------- */
  async function save() {
    if (!S.dirty || S.busy) return;
    S.busy = true; say("Enregistrement…"); render();
    try {
      const doc = S.src, els = pick(doc);
      S.live.forEach((el, i) => { const html = clean(el); if (html !== S.orig[i]) { els[i].innerHTML = html; S.orig[i] = html; } });
      for (const [path, r] of S.dims) $$("img", doc).filter((im) => (im.getAttribute("src") || "").replace(/^\.?\//, "") === path).forEach((im) => { im.setAttribute("width", r.w); im.setAttribute("height", r.h); });
      Object.values(S.ops).forEach((f) => f(doc));
      const text = "<!DOCTYPE html>\n" + doc.documentElement.outerHTML + "\n";
      const files = [{ path: pagePath(), text }];
      for (const [path, blob] of S.ups) if (text.includes(path)) files.push({ path, b64: await b64(blob) });
      await commit(files, "Édition du site : " + pagePath());
      S.ups.clear(); S.dims.clear(); S.dirty = false;
      say("Enregistré ✓ En ligne d’ici ~1 minute.", "ok");
    } catch (e) { say(e.message, "err"); if (e.status === 401) setTimeout(logout, 1500); }
    finally { S.busy = false; render(); }
  }

  /* ---------- Démarrage ---------- */
  (async () => {
    if (!S.token && !(await login())) { window.__qavAdmin = false; return; }
    if (/[?&]admin(=|&|$)/.test(location.search)) history.replaceState(null, "", location.pathname + location.hash);
    document.body.append(bar); render();
  })();
})();
