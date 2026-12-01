/* ==========================================================================
   Mode éditeur — modifie content.json (et envoie les images) directement dans le dépôt GitHub.
   Le site public lit ce fichier : une publication = un « commit », visible en ligne en 1 à 2 minutes.
   ========================================================================== */
(function () {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const API = "https://api.github.com";
  const KEY = "qav-editor";

  /* ---------- Outils ---------- */
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === "class") el.className = v;
      else if (k === "text") el.textContent = v;
      else if (k === "value") el.value = v;
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat()) { if (kid == null || kid === false) continue; el.append(kid.nodeType ? kid : document.createTextNode(kid)); }
    return el;
  }
  const uid = () => Math.random().toString(36).slice(2, 9);
  const slug = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32);
  const b64enc = (s) => { const b = new TextEncoder().encode(s); let bin = ""; for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(bin); };
  const b64dec = (b) => new TextDecoder().decode(Uint8Array.from(atob(b.replace(/\s/g, "")), (c) => c.charCodeAt(0)));
  const today = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  const frDate = (iso) => new Date(iso + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

  /* ---------- Toasts (avec « Annuler » pour les suppressions) ---------- */
  function toast(msg, o = {}) {
    const t = h("div", { class: "ed-toast" + (o.kind ? " is-" + o.kind : ""), role: o.kind === "error" ? "alert" : "status" },
      h("span", {}, msg, o.sub ? h("small", { text: o.sub }) : null));
    const close = () => { t.classList.add("out"); setTimeout(() => t.remove(), 240); };
    if (o.action) t.append(h("button", { type: "button", text: o.action.label, onclick: () => { o.action.fn(); close(); } }));
    $("#toasts").append(t);
    if (o.duration !== 0) setTimeout(close, o.duration || (o.action ? 6500 : 4200));
    return close;
  }

  /* ---------- État ---------- */
  let cfg = null;            // { owner, repo, token, branch }
  let sha = null;            // version de content.json côté GitHub
  let data = null;           // contenu en cours d'édition
  let saved = "";            // copie sérialisée du contenu publié (pour détecter les changements)
  const pending = new Map(); // chemin → { b64, url } (images choisies, envoyées à la publication)
  let tab = "events";

  const emptyData = () => ({ version: 1, events: [], archives: [], gazette: { masthead: { left: "Édition spéciale", right: "", title: "La Chronique\ndes Vents", tagline: "" }, articles: [] } });
  const isDirty = () => JSON.stringify(data) !== saved || pending.size > 0;
  function refreshStatus() {
    const d = isDirty(), s = $("#status");
    s.textContent = d ? "Modifications non publiées" : "À jour"; s.classList.toggle("is-dirty", d);
    $("#publish").disabled = !d; $("#discard").disabled = !d;
    $("#n-events").textContent = data.events.length; $("#n-archives").textContent = data.archives.length; $("#n-gazette").textContent = data.gazette.articles.length;
  }
  window.addEventListener("beforeunload", (e) => { if (data && isDirty()) { e.preventDefault(); e.returnValue = ""; } });

  /* ---------- GitHub ---------- */
  async function gh(path, opts = {}) {
    const r = await fetch(API + "/repos/" + cfg.owner + "/" + cfg.repo + path, {
      ...opts,
      headers: { Accept: "application/vnd.github+json", Authorization: "Bearer " + cfg.token, "X-GitHub-Api-Version": "2022-11-28", ...(opts.headers || {}) },
    });
    if (!r.ok) {
      let m = ""; try { m = (await r.json()).message || ""; } catch (_) {}
      const err = new Error(m || "Erreur " + r.status); err.status = r.status; throw err;
    }
    return r.json();
  }
  const explain = (e) => e.status === 401 ? "Jeton refusé ou expiré. Reconnecte-toi avec un nouveau jeton."
    : e.status === 403 ? "Ce jeton n’a pas le droit d’écrire dans le dépôt (permission « Contents : Read and write »)."
    : e.status === 404 ? "Dépôt introuvable, ou jeton sans accès à ce dépôt."
    : e.status === 409 || e.status === 422 ? "Le contenu a été modifié ailleurs entre-temps. Recharge la page pour récupérer la dernière version."
    : (e.message || "Connexion impossible.");

  async function loadContent() {
    try {
      const f = await gh("/contents/content.json?ref=" + encodeURIComponent(cfg.branch));
      sha = f.sha; data = JSON.parse(b64dec(f.content));
    } catch (e) { if (e.status !== 404) throw e; sha = null; data = emptyData(); }
    data.events = data.events || []; data.archives = data.archives || [];
    data.gazette = data.gazette || emptyData().gazette; data.gazette.articles = data.gazette.articles || [];
    data.gazette.masthead = data.gazette.masthead || emptyData().gazette.masthead;
    saved = JSON.stringify(data); pending.clear();
  }

  /* ---------- Connexion ---------- */
  const store = () => (localStorage.getItem(KEY) ? localStorage : sessionStorage);
  function defaultRepo() {
    const m = location.hostname.match(/^([^.]+)\.github\.io$/i);
    return m ? m[1] + "/" + m[1] + ".github.io" : "quintetteAtoutVent/quintetteatoutvent.github.io";
  }
  async function connect(token, repoStr, remember) {
    const [owner, repo] = repoStr.trim().replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/, "").split("/");
    if (!owner || !repo) throw new Error("Indique le dépôt sous la forme proprietaire/depot.");
    cfg = { owner, repo, token: token.trim(), branch: "main" };
    const info = await gh("");
    if (info.permissions && info.permissions.push === false) { const e = new Error(); e.status = 403; throw e; }
    cfg.branch = info.default_branch || "main";
    await loadContent();
    localStorage.removeItem(KEY); sessionStorage.removeItem(KEY);
    (remember ? localStorage : sessionStorage).setItem(KEY, JSON.stringify({ token: cfg.token, repo: owner + "/" + repo }));
    $("#login").hidden = true; $("#app").hidden = false; render();
  }
  $("#repo").value = defaultRepo();
  $("#login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = $("#login-btn"), err = $("#login-error"); err.hidden = true; btn.disabled = true; btn.textContent = "Connexion…";
    try { await connect($("#token").value, $("#repo").value, $("#remember").checked); }
    catch (ex) { err.textContent = explain(ex); err.hidden = false; }
    finally { btn.disabled = false; btn.textContent = "Se connecter"; }
  });
  $("#logout").addEventListener("click", () => {
    if (data && isDirty() && !confirm("Des modifications ne sont pas publiées. Se déconnecter quand même ?")) return;
    localStorage.removeItem(KEY); sessionStorage.removeItem(KEY); data = null; location.reload();
  });
  (async function auto() {
    const raw = localStorage.getItem(KEY) || sessionStorage.getItem(KEY);
    if (!raw) return;
    try { const s = JSON.parse(raw); await connect(s.token, s.repo, !!localStorage.getItem(KEY)); }
    catch (ex) { $("#login-error").textContent = explain(ex); $("#login-error").hidden = false; }
  })();

  /* ---------- Composants de formulaire ---------- */
  function field(obj, key, o = {}) {
    const el = h(o.area ? "textarea" : "input", { type: o.area ? null : o.type || "text", placeholder: o.placeholder, rows: o.rows, value: obj[key] == null ? "" : obj[key], maxlength: o.max, inputmode: o.inputmode });
    el.addEventListener("input", () => { obj[key] = el.value; refreshStatus(); });
    return h("label", { class: "ed-f" + (o.wide ? " wide" : "") }, h("span", { text: o.label }), el, o.hint ? h("small", { class: "hint", text: o.hint }) : null);
  }
  function paragraphsField(a) {
    const el = h("textarea", { rows: 9, value: (a.paragraphs || []).join("\n\n") });
    el.addEventListener("input", () => { a.paragraphs = el.value.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean); refreshStatus(); });
    return h("label", { class: "ed-f wide" }, h("span", { text: "Texte de l’article" }), el, h("small", { class: "hint", text: "Sépare les paragraphes par une ligne vide. **gras** et *italique* fonctionnent." }));
  }
  async function processImage(file, maxW) {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, maxW / bmp.width), w = Math.round(bmp.width * k), hh = Math.round(bmp.height * k);
    const c = document.createElement("canvas"); c.width = w; c.height = hh; c.getContext("2d").drawImage(bmp, 0, 0, w, hh);
    let ext = "webp", blob = await new Promise((r) => c.toBlob(r, "image/webp", 0.86));
    if (!blob || blob.type !== "image/webp") { ext = "jpg"; blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.88)); }
    const b64 = await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(",")[1]); fr.readAsDataURL(blob); });
    return { b64, w, h: hh, ext, url: URL.createObjectURL(blob) };
  }
  // sélecteur d'image : obj[key] = chemin dans le dépôt ; dims facultatives (wKey/hKey)
  function picker(obj, key, o) {
    const box = h("div", { class: "ed-img" + (o.wide ? " wide" : "") });
    const input = h("input", { type: "file", accept: "image/*", hidden: true });
    const draw = () => {
      const path = obj[key], p = pending.get(path);
      const thumb = path ? h("img", { src: p ? p.url : path, alt: "", onerror: (e) => e.target.replaceWith(h("div", { class: "ed-img__none", text: "?" })) }) : h("div", { class: "ed-img__none", text: "＋" });
      box.replaceChildren(h("span", { text: o.label }),
        h("div", { class: "ed-img__box" }, thumb, h("div", {},
          h("div", { class: "ed-img__btns" },
            h("button", { class: "ico", type: "button", text: path ? "Remplacer" : "Choisir une image", onclick: () => input.click() }),
            path && o.removable ? h("button", { class: "ico danger", type: "button", text: "Retirer", onclick: () => { obj[key] = ""; if (o.wKey) { obj[o.wKey] = 0; obj[o.hKey] = 0; } draw(); refreshStatus(); } }) : null),
          path ? h("div", { class: "ed-img__name", text: p ? "Nouvelle image · " + path.split("/").pop() : path }) : null)), input);
    };
    input.addEventListener("change", async () => {
      const f = input.files[0]; if (!f) return;
      try {
        const r = await processImage(f, 1100);
        const path = "uploads/" + o.kind + "-" + (slug(o.name && o.name()) || "img") + "-" + Date.now().toString(36) + "." + r.ext;
        pending.set(path, r); obj[key] = path;
        if (o.wKey) { obj[o.wKey] = r.w; obj[o.hKey] = r.h; }
        draw(); refreshStatus();
      } catch (_) { toast("Impossible de lire cette image.", { kind: "error", sub: "Essaie un fichier JPG, PNG ou WebP." }); }
      input.value = "";
    });
    draw(); return box;
  }
  const tools = (arr, i, onChange) => h("div", { class: "ed-card__tools" },
    h("button", { class: "ico", type: "button", "aria-label": "Monter", disabled: i === 0, text: "↑", onclick: () => { arr.splice(i - 1, 0, arr.splice(i, 1)[0]); onChange(); } }),
    h("button", { class: "ico", type: "button", "aria-label": "Descendre", disabled: i === arr.length - 1, text: "↓", onclick: () => { arr.splice(i + 1, 0, arr.splice(i, 1)[0]); onChange(); } }));
  function removeBtn(arr, item, label) {
    return h("button", { class: "ico danger", type: "button", text: "Supprimer", onclick: () => {
      const i = arr.indexOf(item); arr.splice(i, 1); render();
      toast(label + " supprimé.", { action: { label: "Annuler", fn: () => { arr.splice(i, 0, item); render(); } } });
    } });
  }

  /* ---------- Panneaux ---------- */
  function head(title, text, addLabel, onAdd) {
    return h("div", { class: "ed-head" }, h("div", {}, h("h2", { text: title }), h("p", { text })), h("button", { class: "btn btn--accent", type: "button", text: addLabel, onclick: onAdd }));
  }

  function eventCard(e) {
    const past = e.date && e.date < today();
    const card = h("article", { class: "ed-card" + (past ? " is-past" : ""), "data-id": e.id },
      h("div", { class: "ed-card__top" },
        h("div", {}, h("b", { text: e.title || "Nouveau concert" }), h("small", { text: e.date ? frDate(e.date) + (past ? " · passé" : "") : "Date à choisir" })),
        h("div", { class: "ed-card__tools" },
          past ? h("button", { class: "ico", type: "button", text: "Mettre aux archives", onclick: () => archiveEvent(e) }) : null,
          removeBtn(data.events, e, "Concert"))),
      h("div", { class: "ed-grid" },
        field(e, "date", { label: "Date", type: "date" }),
        field(e, "time", { label: "Heure", placeholder: "15 h 30" }),
        field(e, "title", { label: "Lieu", placeholder: "Abbaye de Graville, Le Havre", wide: true }),
        field(e, "details", { label: "Programme / détails", placeholder: "Mozart · Fauré · Debussy — entrée libre", wide: true, hint: "Facultatif. **gras** et *italique* fonctionnent." }),
        h("label", { class: "ed-check wide" }, h("input", { type: "checkbox", checked: !e.noButton, onchange: (ev) => { e.noButton = !ev.target.checked; refreshStatus(); render(false); } }), "Afficher un bouton sur la carte"),
        !e.noButton ? field(e, "buttonLabel", { label: "Texte du bouton", placeholder: "Réserver" }) : null,
        !e.noButton ? field(e, "link", { label: "Lien du bouton", placeholder: "#contact (par défaut) ou https://…" }) : null,
        picker(e, "image", { label: "Affiche / image à côté du concert (facultatif)", kind: "agenda", name: () => e.title, wKey: "imageW", hKey: "imageH", removable: true, wide: true })));
    return card;
  }
  function panelEvents(root) {
    root.append(head("Agenda", "Les concerts à venir s’affichent sur l’accueil. Les dates passées disparaissent toutes seules du site.", "+ Ajouter un concert", () => {
      data.events.unshift({ id: uid(), date: "", time: "", title: "", details: "", buttonLabel: "", link: "", noButton: false, image: "", imageW: 0, imageH: 0 }); render(); const f = $(".ed-card input"); if (f) f.focus();
    }));
    const t = today(), up = data.events.filter((e) => !e.date || e.date >= t).sort((a, b) => (a.date || "0") < (b.date || "0") ? -1 : 1), past = data.events.filter((e) => e.date && e.date < t).sort((a, b) => a.date < b.date ? 1 : -1);
    if (!data.events.length) root.append(h("div", { class: "ed-empty", text: "Aucun concert pour l’instant. Ajoute le prochain !" }));
    up.forEach((e) => root.append(eventCard(e)));
    if (past.length) { root.append(h("p", { class: "ed-group", text: "Concerts passés (non affichés sur le site)" })); past.forEach((e) => root.append(eventCard(e))); }
  }
  function archiveEvent(e) {
    data.archives.unshift({ id: uid(), title: e.title || "Concert", date: e.date ? frDate(e.date) : "", text: e.details || "", poster: e.image || "", posterW: e.imageW || 1100, posterH: e.imageH || 1556, programme: "" });
    data.events.splice(data.events.indexOf(e), 1); tab = "archives"; render();
    toast("Concert déplacé dans les archives.", { sub: (e.image ? "L’affiche a été reprise." : "Ajoute son affiche pour qu’il apparaisse sur le site.") });
  }

  function panelArchives(root) {
    root.append(head("Archives", "Les concerts passés, avec leur affiche (et leur programme). L’ordre de la liste est celui du site ; les trois premières affiches illustrent l’accueil.", "+ Ajouter une archive", () => {
      data.archives.unshift({ id: uid(), title: "", date: "", text: "", poster: "", posterW: 1100, posterH: 1556, programme: "" }); render();
    }));
    if (!data.archives.length) root.append(h("div", { class: "ed-empty", text: "Aucune archive pour l’instant." }));
    data.archives.forEach((a, i) => root.append(h("article", { class: "ed-card" },
      h("div", { class: "ed-card__top" }, h("div", {}, h("b", { text: a.title || "Nouvelle archive" }), h("small", { text: a.date || "Date à renseigner" })),
        h("div", { class: "ed-card__tools" }, tools(data.archives, i, render), removeBtn(data.archives, a, "Archive"))),
      h("div", { class: "ed-grid" },
        field(a, "title", { label: "Titre", placeholder: "Église de Sandouville", wide: true }),
        field(a, "date", { label: "Date (texte libre)", placeholder: "29 mars 2026" }),
        h("span"),
        field(a, "text", { label: "Description", area: true, rows: 3, wide: true, placeholder: "Concert à l’église de…" }),
        picker(a, "poster", { label: "Affiche *", kind: "affiche", name: () => a.title, wKey: "posterW", hKey: "posterH" }),
        picker(a, "programme", { label: "Programme (facultatif)", kind: "programme", name: () => a.title, removable: true })))));
  }

  function panelGazette(root) {
    const m = data.gazette.masthead;
    root.append(h("div", { class: "ed-head" }, h("div", {}, h("h2", { text: "Gazette" }), h("p", { text: "Les articles de presse et les nouvelles du quintette, dans la page « La Gazette »." })),
      h("button", { class: "btn btn--accent", type: "button", text: "+ Ajouter un article", onclick: () => { data.gazette.articles.unshift({ id: uid(), source: "", title: "", loc: "", paragraphs: [], infoTitle: "", infoText: "", image: "", imageW: 0, imageH: 0, imageAlt: "", caption: "" }); render(); } })));
    root.append(h("article", { class: "ed-card" }, h("div", { class: "ed-card__top" }, h("div", {}, h("b", { text: "Bandeau du journal" }), h("small", { text: "En-tête de la page" }))),
      h("div", { class: "ed-grid" }, field(m, "left", { label: "Mention de gauche" }), field(m, "right", { label: "Mention de droite" }),
        field(m, "title", { label: "Titre du journal", area: true, rows: 2, wide: true, hint: "Une ligne par retour à la ligne." }), field(m, "tagline", { label: "Devise", wide: true }))));
    if (!data.gazette.articles.length) root.append(h("div", { class: "ed-empty", text: "Aucun article pour l’instant." }));
    data.gazette.articles.forEach((a, i) => root.append(h("article", { class: "ed-card" },
      h("div", { class: "ed-card__top" }, h("div", {}, h("b", { text: a.title || "Nouvel article" }), h("small", { text: a.source || "Source à renseigner" })),
        h("div", { class: "ed-card__tools" }, tools(data.gazette.articles, i, render), removeBtn(data.gazette.articles, a, "Article"))),
      h("div", { class: "ed-grid" },
        field(a, "source", { label: "Journal / source", placeholder: "Courrier Cauchois" }), field(a, "loc", { label: "Lieu (facultatif)", placeholder: "Sandouville" }),
        field(a, "title", { label: "Titre de l’article", wide: true }), paragraphsField(a),
        field(a, "infoTitle", { label: "Encadré : titre (facultatif)", placeholder: "Samedi 25 avril 2026 · 15 h 30" }), field(a, "infoText", { label: "Encadré : détail", placeholder: "Abbaye de Graville · Entrée libre" }),
        picker(a, "image", { label: "Image / coupure de presse (facultatif)", kind: "presse", name: () => a.title, wKey: "imageW", hKey: "imageH", removable: true }),
        h("div", { class: "ed-grid", style: "grid-template-columns:1fr" }, field(a, "caption", { label: "Légende" }), field(a, "imageAlt", { label: "Description de l’image (accessibilité)" }))))));
  }

  function render(keepScroll = true) {
    const y = window.scrollY, root = $("#panel"); root.replaceChildren();
    document.querySelectorAll(".ed-tabs button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === tab)));
    ({ events: panelEvents, archives: panelArchives, gazette: panelGazette })[tab](root);
    refreshStatus(); if (keepScroll) window.scrollTo(0, y);
  }
  document.querySelectorAll(".ed-tabs button").forEach((b) => b.addEventListener("click", () => { tab = b.dataset.tab; render(false); window.scrollTo(0, 0); }));

  /* ---------- Publication ---------- */
  function validate() {
    for (const e of data.events) if (!e.date || !e.title.trim()) return ["Agenda", "Chaque concert a besoin d’une date et d’un lieu.", "events"];
    for (const a of data.archives) if (!a.title.trim() || !a.poster) return ["Archives", "Chaque archive a besoin d’un titre et d’une affiche.", "archives"];
    for (const a of data.gazette.articles) if (!a.title.trim()) return ["Gazette", "Chaque article a besoin d’un titre.", "gazette"];
    return null;
  }
  $("#publish").addEventListener("click", async () => {
    const bad = validate(); if (bad) { tab = bad[2]; render(false); toast(bad[1], { kind: "error", sub: "Section : " + bad[0] }); return; }
    const btn = $("#publish"); btn.disabled = true;
    const used = new Set(); data.archives.forEach((a) => { used.add(a.poster); used.add(a.programme); }); data.gazette.articles.forEach((a) => used.add(a.image)); data.events.forEach((e) => used.add(e.image));
    const imgs = [...pending].filter(([p]) => used.has(p)); let n = 0;
    try {
      for (const [path, im] of imgs) {
        btn.textContent = "Envoi " + (++n) + "/" + imgs.length + "…";
        await gh("/contents/" + path, { method: "PUT", body: JSON.stringify({ message: "Éditeur : ajout de " + path, content: im.b64, branch: cfg.branch }) });
      }
      btn.textContent = "Publication…";
      data.updated = new Date().toISOString();
      const body = { message: "Éditeur : mise à jour du contenu", content: b64enc(JSON.stringify(data, null, 2) + "\n"), branch: cfg.branch };
      if (sha) body.sha = sha;
      const res = await gh("/contents/content.json", { method: "PUT", body: JSON.stringify(body) });
      sha = res.content.sha; saved = JSON.stringify(data); pending.clear();
      toast("Publié !", { kind: "ok", sub: "Le site est à jour d’ici 1 à 2 minutes.", duration: 7000 });
    } catch (ex) { toast("La publication a échoué.", { kind: "error", sub: explain(ex), duration: 9000 }); }
    finally { btn.textContent = "Publier"; refreshStatus(); }
  });
  $("#discard").addEventListener("click", async () => {
    if (!confirm("Abandonner toutes les modifications non publiées ?")) return;
    try { await loadContent(); render(false); toast("Modifications abandonnées."); } catch (ex) { toast(explain(ex), { kind: "error" }); }
  });
})();
