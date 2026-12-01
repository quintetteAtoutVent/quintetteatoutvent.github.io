/* ==========================================================================
   Quintette Atout Vent — admin.js  (mode édition, réservé à l'administrateur)

   Le site est statique (GitHub Pages) : il n'y a pas de serveur pour garder un mot de passe.
   Le verrou, c'est donc GitHub : on ne peut rien publier sans un jeton d'accès personnel ayant
   le droit d'écriture sur le dépôt. Ce fichier est public, mais il ne contient aucun secret et
   ne sert à rien sans ce jeton. Il n'est chargé que pour l'administrateur (voir site.js).

   Fonctions : textes modifiables sur place · remplacement des photos et affiches (converties en
   WebP) · gestion de l'agenda · ajout / suppression de concerts dans les archives.
   « Publier » envoie tout en un seul commit sur le dépôt.
   ========================================================================== */
(() => {
  "use strict";
  if (window.__qavAdmin) return;
  window.__qavAdmin = true;

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  /* ---------- Configuration (déduite de l'adresse du site ; à ajuster si le dépôt est ailleurs) ---------- */
  const onPages = location.hostname.endsWith(".github.io");
  const OWNER = onPages ? location.hostname.split(".")[0] : "quintetteatoutvent";
  const REPO = onPages ? location.hostname : "quintetteatoutvent.github.io";
  const PAGES = ["index.html", "archives.html", "presse.html"];
  let FILE = location.pathname.split("/").pop() || "index.html";
  if (!FILE.includes(".")) FILE += ".html";
  if (!PAGES.includes(FILE)) return;

  // Textes modifiables sur place (les titres principaux de chaque page restent figés : ils portent la mise en page)
  const SEL_TEXT = [
    ".hero .eyebrow", ".hero .lead", ".about__quote", ".about__text > p", ".fact b", ".fact span",
    ".section-head > *", ".slide__role", ".slide__name", ".slide__bio", ".agenda__card h3", ".agenda__card p",
    ".teaser__text > :not(a)", ".contact__grid > div > .eyebrow", ".contact__grid > div > h2", ".contact__grid > div > .lead",
    ".page-hero .eyebrow", ".page-hero .lead", ".card__date", ".card h2", ".card__meta p",
    ".mast__meta span", ".mast > p", ".kicker span", ".article h2", ".article__body p", ".info-box b", ".info-box span", "figcaption"
  ].join(",");
  const SEL_IMG = ".slide__img img, .card__media img, .fig img";

  const T = (m, o) => (window.toast ? window.toast(m, o) : alert(m));
  ["success", "error", "info", "loading"].forEach((k) => (T[k] = (m, o) => (window.toast ? window.toast[k](m, o) : alert(m))));

  /* ---------- Jeton : session par défaut, appareil si « rester connecté » ---------- */
  const KEY = "qav-admin-token";
  const store = {
    get() { try { return localStorage.getItem(KEY) || sessionStorage.getItem(KEY); } catch (_) { return null; } },
    set(t, keep) { try { (keep ? localStorage : sessionStorage).setItem(KEY, t); } catch (_) {} },
    clear() { try { localStorage.removeItem(KEY); sessionStorage.removeItem(KEY); } catch (_) {} }
  };

  let token = "", branch = "main";
  async function gh(path, { method = "GET", body, raw = false } = {}) {
    const r = await fetch("https://api.github.com" + path, {
      method, cache: "no-store",
      headers: {
        Accept: raw ? "application/vnd.github.raw+json" : "application/vnd.github+json",
        Authorization: "Bearer " + token, "X-GitHub-Api-Version": "2022-11-28",
        ...(body ? { "Content-Type": "application/json" } : {})
      },
      body: body ? JSON.stringify(body) : undefined
    });
    if (!r.ok) { const e = new Error("GitHub " + r.status); e.status = r.status; throw e; }
    return raw ? r.text() : r.json();
  }
  async function verify(t) {
    token = t;
    const repo = await gh(`/repos/${OWNER}/${REPO}`);
    if (!repo.permissions || !repo.permissions.push) { const e = new Error("no-push"); e.status = 403; throw e; }
    branch = repo.default_branch || "main";
  }
  const why = (e) =>
    e.status === 401 ? "Jeton refusé ou expiré : reconnectez-vous." :
    e.message === "no-push" || e.status === 403 || e.status === 404 ? "Ce jeton n’a pas le droit d’écrire sur le dépôt (Contents : Read and write)." :
    e.status === 409 || e.status === 422 ? "Le dépôt a changé pendant l’envoi : réessayez." : e.message;

  const b64 = (u8) => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };

  /* ---------- Petites briques d'interface ---------- */
  function modal(html) {
    const d = document.createElement("dialog");
    d.className = "adm-dialog"; d.innerHTML = html;
    d.addEventListener("close", () => d.remove());
    $$("[data-close]", d).forEach((b) => b.addEventListener("click", () => d.close()));
    document.body.append(d); d.showModal(); return d;
  }
  const button = (label, cls, fn) => { const b = document.createElement("button"); b.type = "button"; b.className = "adm-btn " + (cls || ""); b.textContent = label; b.addEventListener("click", fn); return b; };

  /* ---------- Connexion ---------- */
  function login() {
    const d = modal(`<h2>Espace administrateur</h2>
      <p>Collez votre jeton d’accès GitHub (jeton « fine-grained », limité à ce dépôt, droit <b>Contents : Read and write</b>). Il reste dans ce navigateur et n’est envoyé qu’à GitHub. <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener noreferrer">Créer un jeton</a></p>
      <form><label class="adm-field">Jeton d’accès<input name="token" type="password" autocomplete="off" spellcheck="false" required></label>
      <label class="adm-check"><input name="keep" type="checkbox"> Rester connecté sur cet appareil (à éviter sur un ordinateur partagé)</label>
      <p class="adm-err" role="alert"></p>
      <div class="adm-row"><button type="button" class="adm-btn" data-close>Annuler</button><button class="adm-btn adm-btn--solid">Se connecter</button></div></form>`);
    const f = $("form", d), err = $(".adm-err", d);
    f.addEventListener("submit", async (e) => {
      e.preventDefault(); err.textContent = ""; $("button.adm-btn--solid", d).disabled = true;
      const t = f.token.value.trim();
      try { await verify(t); store.set(t, f.keep.checked); history.replaceState(null, "", location.pathname); d.close(); mount(); }
      catch (x) { err.textContent = why(x); $("button.adm-btn--solid", d).disabled = false; }
    });
  }

  /* ---------- Nettoyage du texte édité : on ne garde que gras, italique, liens et sauts de ligne ---------- */
  function clean(el) {
    const out = document.createElement("div");
    const keepSpan = /^H[1-3]$/.test(el.tagName);
    (function walk(src, dst) {
      src.childNodes.forEach((n) => {
        if (n.nodeType === 3) return dst.append(n.nodeValue);
        if (n.nodeType !== 1) return;
        const t = n.tagName, map = { B: "strong", STRONG: "strong", I: "em", EM: "em", A: "a" };
        if (t === "BR") return dst.append(document.createElement("br"));
        if (map[t]) {
          const e = document.createElement(map[t]);
          if (t === "A") ["href", "target", "rel"].forEach((a) => n.hasAttribute(a) && e.setAttribute(a, n.getAttribute(a)));
          dst.append(e); return walk(n, e);
        }
        if (t === "SPAN" && keepSpan && !n.attributes.length && n.parentNode === el) {   // le <span> décoratif des titres
          const e = document.createElement("span"); dst.append(e); return walk(n, e);
        }
        walk(n, dst);                                                                       // tout le reste : on garde le texte seulement
      });
    })(el, out);
    while (out.lastChild && out.lastChild.nodeName === "BR") out.lastChild.remove();
    return out.innerHTML;
  }

  /* ---------- État ---------- */
  let editing = false, busy = false, bar, status, pubBtn;
  let texts = [], newCards = [], events = null, eventsDirty = false;
  const orig = new Map(), images = new Map();

  const liveTexts = () => $$(SEL_TEXT).filter((el) => !el.closest("#events, [data-new]"));
  const isDirty = (el) => clean(el) !== orig.get(el);
  const dirtyCount = () =>
    liveTexts().filter(isDirty).length + images.size + newCards.length + $$("[data-adm-deleted]").length + (eventsDirty ? 1 : 0);

  /* ---------- Barre flottante ---------- */
  function mount() {
    bar = document.createElement("div"); bar.className = "adm-bar"; bar.setAttribute("role", "toolbar"); bar.setAttribute("aria-label", "Espace administrateur");
    document.body.append(bar); renderBar();
  }
  function renderBar() {
    bar.replaceChildren();
    status = document.createElement("span"); status.className = "adm-bar__status";
    bar.append(status);
    if (!editing) {
      status.innerHTML = "Connecté · <b>administrateur</b>";
      bar.append(button("Modifier cette page", "adm-btn--solid", startEdit), button("Se déconnecter", "", () => { store.clear(); location.reload(); }));
      return;
    }
    if (FILE === "index.html") bar.append(button("Agenda", "", openAgenda));
    if (FILE === "archives.html") bar.append(button("+ Concert archivé", "", openAddCard));
    bar.append(button("Annuler", "", () => { if (!dirtyCount() || confirm("Abandonner les modifications non publiées ?")) location.reload(); }));
    pubBtn = button("Publier", "adm-btn--solid", publish); bar.append(pubBtn);
    updateStatus();
  }
  function updateStatus() {
    if (!editing || !status) return;
    const n = dirtyCount();
    status.innerHTML = n ? `<b>${n}</b> modification${n > 1 ? "s" : ""} en attente` : "Mode édition · cliquez sur un texte ou une image";
    pubBtn.disabled = busy || !n;
  }

  /* ---------- Mode édition ---------- */
  function startEdit() {
    editing = true;
    document.documentElement.classList.add("is-editing");
    $$(".reveal").forEach((e) => e.classList.add("in"));          // tout est visible, rien à attendre du scroll
    $$(SEL_TEXT).filter((el) => !el.closest("#events")).forEach(bindText);
    $$(SEL_IMG).forEach((i) => { i.dataset.admSrc = i.getAttribute("src"); i.setAttribute("data-adm-img", ""); i.title = "Cliquer pour remplacer l’image"; });
    $$("article.card").forEach(addCardTools);
    renderBar();
  }

  function bindText(el) {
    if (texts.includes(el)) return;
    texts.push(el); orig.set(el, clean(el));
    el.setAttribute("data-adm-text", ""); el.contentEditable = "true"; el.spellcheck = true;
    el.addEventListener("pointerdown", (e) => e.stopPropagation());           // ne déclenche pas le glissé du carrousel
    el.addEventListener("keydown", (e) => {
      e.stopPropagation();                                                      // les flèches déplacent le curseur, pas le carrousel
      if (e.key !== "Enter") return;
      e.preventDefault();
      if (/^(P|BLOCKQUOTE)$/.test(el.tagName)) document.execCommand("insertLineBreak");
    });
    el.addEventListener("paste", (e) => { e.preventDefault(); document.execCommand("insertText", false, (e.clipboardData || window.clipboardData).getData("text/plain")); });
    el.addEventListener("input", () => { el.classList.toggle("is-dirty", isDirty(el)); updateStatus(); });
  }

  // Clic sur une image en mode édition : on remplace l'image au lieu d'ouvrir l'affiche
  document.addEventListener("click", (e) => {
    if (!editing || e.target.closest("[data-adm-text], .adm-bar, .adm-dialog, .adm-card-tools")) return;
    const host = e.target.closest(".card__media, .slide__img, .fig"), img = host && $("img", host);
    if (!img) return;
    e.preventDefault(); e.stopPropagation(); pickImage(img);
  }, true);

  /* ---------- Images : lecture, redimensionnement, conversion WebP ---------- */
  async function toWebp(file, maxW) {
    let bmp;
    try { bmp = await createImageBitmap(file); } catch (_) { throw new Error("Fichier image illisible."); }
    const s = Math.min(1, maxW / bmp.width), w = Math.round(bmp.width * s), h = Math.round(bmp.height * s);
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    c.getContext("2d").drawImage(bmp, 0, 0, w, h);
    const blob = await new Promise((r) => c.toBlob(r, "image/webp", 0.86));
    if (!blob || blob.type !== "image/webp") throw new Error("Ce navigateur ne sait pas produire du WebP : utilisez Chrome, Edge ou Firefox.");
    return { blob, w, h };
  }

  function pickImage(img) {
    const inp = document.createElement("input"); inp.type = "file"; inp.accept = "image/*";
    inp.onchange = async () => {
      const f = inp.files[0]; if (!f) return;
      try {
        const r = await toWebp(f, Number(img.getAttribute("width")) || 1100);
        const nc = newCards.find((c) => c.el.contains(img));
        if (nc) Object.assign(nc.affiche, r); else images.set(img.dataset.admSrc, { ...r, img });
        img.src = URL.createObjectURL(r.blob); img.setAttribute("width", r.w); img.setAttribute("height", r.h);
        updateStatus(); T.success("Image remplacée", { description: "Elle sera publiée avec le reste des modifications." });
      } catch (x) { T.error("Image non utilisable", { description: x.message }); }
    };
    inp.click();
  }

  /* ---------- Agenda ---------- */
  function eventLI(e, doc) {
    const mk = (tag, txt, attrs = {}) => { const n = doc.createElement(tag); if (txt != null) n.textContent = txt; Object.entries(attrs).forEach(([k, v]) => n.setAttribute(k, v)); return n; };
    const d = new Date(e.date + "T12:00:00");
    const li = mk("li", null, { "data-date": e.date }), time = mk("time", null, { datetime: e.date }), div = mk("div");
    time.append(mk("b", String(d.getDate())), mk("span", d.toLocaleDateString("fr-FR", { month: "short" })));
    div.append(mk("h3", e.title)); if (e.details) div.append(mk("p", e.details));
    li.append(time, div);
    if (e.btnText) li.append(mk("a", e.btnText, { class: "btn", href: e.btnHref || "#contact", ...(/^https?:/.test(e.btnHref) ? { target: "_blank", rel: "noopener noreferrer" } : {}) }));
    return li;
  }
  function renderLiveEvents() {
    const ev = $("#events"); if (!ev) return;
    const today = new Date().toISOString().slice(0, 10);
    ev.replaceChildren(...events.filter((e) => e.date >= today).map((e) => eventLI(e, document)));
    ev.hidden = !ev.children.length;
    const em = $("#agenda-empty"); if (em) em.hidden = !ev.hidden;
  }
  const readSource = (file) => gh(`/repos/${OWNER}/${REPO}/contents/${file}?ref=${branch}`, { raw: true });

  async function openAgenda() {
    if (!events) {
      try {
        const doc = new DOMParser().parseFromString(await readSource("index.html"), "text/html");
        events = $$("#events li", doc).map((li) => {
          const a = $("a", li);
          return { date: li.dataset.date || "", title: ($("h3", li) || {}).textContent || "", details: ($("p", li) || {}).textContent || "", btnText: a ? a.textContent : "", btnHref: a ? a.getAttribute("href") : "" };
        });
      } catch (x) { return T.error("Agenda introuvable", { description: why(x) }); }
    }
    const d = modal(`<h2>Agenda</h2><p>Les concerts disparaissent seuls du site le lendemain de leur date. Rien n’est publié avant « Publier ».</p>
      <ul class="adm-list"></ul>
      <form><label class="adm-field">Date<input name="date" type="date" required></label>
      <label class="adm-field">Lieu<input name="title" required placeholder="Abbaye de Graville, Le Havre"></label>
      <label class="adm-field">Détails<textarea name="details" placeholder="Programme · 15 h 30 · participation libre"></textarea></label>
      <label class="adm-field">Texte du bouton (vide = pas de bouton)<input name="btnText" value="Réserver"></label>
      <label class="adm-field">Lien du bouton<input name="btnHref" value="#contact"></label>
      <div class="adm-row"><button type="button" class="adm-btn" data-close>Fermer</button><button class="adm-btn adm-btn--solid">Enregistrer le concert</button></div></form>`);
    const list = $(".adm-list", d), f = $("form", d);
    let editIdx = -1;
    const today = new Date().toISOString().slice(0, 10);
    const draw = () => {
      events.sort((a, b) => a.date.localeCompare(b.date));
      list.replaceChildren();
      if (!events.length) { const p = document.createElement("li"); p.className = "adm-empty"; p.textContent = "Aucun concert pour le moment."; list.append(p); }
      events.forEach((e, i) => {
        const li = document.createElement("li"); if (e.date < today) li.className = "is-past";
        const t = document.createElement("div"); t.textContent = e.title; const s = document.createElement("small"); s.textContent = new Date(e.date + "T12:00:00").toLocaleDateString("fr-FR", { dateStyle: "long" }) + (e.date < today ? " · passé" : ""); t.append(s);
        const acts = document.createElement("div"); acts.style.cssText = "display:flex;gap:.4rem";
        acts.append(button("Modifier", "", () => { editIdx = i; Object.entries(e).forEach(([k, v]) => f[k] && (f[k].value = v)); }),
                    button("Supprimer", "adm-btn--danger", () => { events.splice(i, 1); eventsDirty = true; draw(); renderLiveEvents(); updateStatus(); }));
        li.append(t, acts); list.append(li);
      });
    };
    f.addEventListener("submit", (ev) => {
      ev.preventDefault();
      const o = { date: f.date.value, title: f.title.value.trim(), details: f.details.value.trim(), btnText: f.btnText.value.trim(), btnHref: f.btnHref.value.trim() };
      if (editIdx >= 0) events[editIdx] = o; else events.push(o);
      editIdx = -1; eventsDirty = true; f.reset(); f.btnText.value = "Réserver"; f.btnHref.value = "#contact";
      draw(); renderLiveEvents(); updateStatus();
    });
    draw();
  }

  /* ---------- Archives : suppression et ajout de cartes ---------- */
  function addCardTools(card) {
    if ($(".adm-card-tools", card)) return;
    const t = document.createElement("div"); t.className = "adm-card-tools";
    const b = button("Supprimer", "adm-btn--danger", (e) => {
      e.stopPropagation();
      if (card.hasAttribute("data-new")) { newCards = newCards.filter((c) => c.el !== card); card.remove(); }
      else { const del = card.toggleAttribute("data-adm-deleted"); b.textContent = del ? "Restaurer" : "Supprimer"; b.className = "adm-btn " + (del ? "adm-btn--solid" : "adm-btn--danger"); }
      updateStatus();
    });
    t.append(b); card.append(t);
  }

  function cardEl(doc, c, i = 0) {
    const a = doc.createElement("article");
    a.className = "card reveal"; a.setAttribute("style", "--i:" + i);
    a.setAttribute("data-title", c.title); a.setAttribute("data-date", c.date); a.setAttribute("data-affiche", c.affiche);
    if (c.programme) a.setAttribute("data-programme", c.programme);
    a.innerHTML = '<button class="card__media" type="button"><img loading="lazy"><span class="card__hint" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg></span></button><div class="card__meta"><span class="card__date"></span><h2></h2><p></p><div class="card__tags"><span class="tag">Affiche</span></div></div>';
    const img = $("img", a);
    $("button", a).setAttribute("aria-label", "Agrandir l’affiche — " + c.title);
    img.setAttribute("src", c.src || c.affiche); img.setAttribute("alt", "Affiche du concert : " + c.title); img.setAttribute("width", c.w); img.setAttribute("height", c.h);
    $(".card__date", a).textContent = c.date; $("h2", a).textContent = c.title; $("p", a).textContent = c.desc || "";
    if (c.programme) { const s = doc.createElement("span"); s.className = "tag"; s.textContent = "Programme"; $(".card__tags", a).append(s); }
    return a;
  }

  function openAddCard() {
    const d = modal(`<h2>Ajouter aux archives</h2><p>Les images sont converties en WebP automatiquement. Vous pourrez retoucher les textes sur la carte avant de publier.</p>
      <form><label class="adm-field">Titre<input name="title" required placeholder="Église de Sandouville"></label>
      <label class="adm-field">Date affichée<input name="date" required placeholder="12 juin 2027"></label>
      <label class="adm-field">Description<textarea name="desc"></textarea></label>
      <label class="adm-field">Affiche (image)<input name="affiche" type="file" accept="image/*" required></label>
      <label class="adm-field">Programme (image, facultatif)<input name="programme" type="file" accept="image/*"></label>
      <p class="adm-err" role="alert"></p>
      <div class="adm-row"><button type="button" class="adm-btn" data-close>Annuler</button><button class="adm-btn adm-btn--solid">Ajouter</button></div></form>`);
    const f = $("form", d), err = $(".adm-err", d);
    f.addEventListener("submit", async (e) => {
      e.preventDefault(); err.textContent = "";
      const title = f.title.value.trim();
      const base = title.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "concert";
      const taken = new Set($$("article.card").flatMap((c) => [c.dataset.affiche, c.dataset.programme]));
      let suf = "", n = 1;
      while (taken.has(`affiche-${base}${suf}.webp`) || taken.has(`programme-${base}${suf}.webp`)) suf = "-" + ++n;
      try {
        const a = await toWebp(f.affiche.files[0], 1100), p = f.programme.files[0] ? await toWebp(f.programme.files[0], 1100) : null;
        const rec = { affiche: { name: `affiche-${base}${suf}.webp`, ...a }, programme: p && { name: `programme-${base}${suf}.webp`, ...p } };
        const el = cardEl(document, { title, date: f.date.value.trim(), desc: f.desc.value.trim(), affiche: rec.affiche.name, programme: rec.programme && rec.programme.name, src: URL.createObjectURL(a.blob), w: a.w, h: a.h });
        el.classList.add("in"); el.setAttribute("data-new", ""); $("img", el).setAttribute("data-adm-img", "");
        $(".grid").prepend(el); rec.el = el; newCards.push(rec);
        $$(".card__date, h2, .card__meta p", el).forEach(bindText); addCardTools(el);
        d.close(); updateStatus(); el.scrollIntoView({ behavior: "smooth", block: "center" });
      } catch (x) { err.textContent = x.message; }
    });
  }

  /* ---------- Publication : un seul commit ---------- */
  function applyAll(doc) {
    // 1) correspondances par position (la page vivante et le source ont les mêmes éléments, dans le même ordre)
    const lt = liveTexts(), st = $$(SEL_TEXT, doc).filter((el) => !el.closest("#events"));
    const li = $$(SEL_IMG).filter((i) => !i.closest("[data-new]")), si = $$(SEL_IMG, doc);
    const lc = $$("article.card").filter((c) => !c.hasAttribute("data-new")), sc = $$("article.card", doc);
    if (lt.length !== st.length || li.length !== si.length || lc.length !== sc.length) throw new Error("La page a changé sur GitHub depuis son chargement : rechargez-la puis recommencez.");
    lt.forEach((el, i) => { if (isDirty(el)) st[i].innerHTML = clean(el); });
    li.forEach((el, i) => { const r = images.get(el.dataset.admSrc); if (r) { si[i].setAttribute("width", r.w); si[i].setAttribute("height", r.h); } });
    // 2) changements de structure
    lc.forEach((c, i) => {
      if (c.hasAttribute("data-adm-deleted")) return sc[i].remove();
      const title = $("h2", c).textContent.trim(), date = $(".card__date", c).textContent.trim(), s = sc[i];   // le lightbox lit ces attributs
      s.setAttribute("data-title", title); s.setAttribute("data-date", date);
      $("button", s).setAttribute("aria-label", "Agrandir l’affiche — " + title);
      $("img", s).setAttribute("alt", "Affiche du concert : " + title);
    });
    const grid = $(".grid", doc);
    newCards.forEach((n) => {
      const el = n.el;
      grid.prepend(cardEl(doc, { title: $("h2", el).textContent.trim(), date: $(".card__date", el).textContent.trim(), desc: $(".card__meta p", el).textContent.trim(), affiche: n.affiche.name, programme: n.programme && n.programme.name, w: n.affiche.w, h: n.affiche.h }));
    });
    if (eventsDirty) $("#events", doc).replaceChildren(...events.map((e) => eventLI(e, doc)));
  }

  async function publish() {
    if (busy || !dirtyCount()) return;
    busy = true; updateStatus();
    const id = T.loading("Publication en cours…");
    try {
      const doc = new DOMParser().parseFromString(await readSource(FILE), "text/html");
      applyAll(doc);
      const files = [{ path: FILE, b64: b64(new TextEncoder().encode("<!DOCTYPE html>\n" + doc.documentElement.outerHTML + "\n")) }];
      const add = async (path, blob) => files.push({ path, b64: b64(new Uint8Array(await blob.arrayBuffer())) });
      for (const [path, r] of images) if (!r.img.closest("[data-adm-deleted]")) await add(path, r.blob);
      for (const n of newCards) { await add(n.affiche.name, n.affiche.blob); if (n.programme) await add(n.programme.name, n.programme.blob); }

      const base = `/repos/${OWNER}/${REPO}/git`;
      const head = (await gh(`${base}/ref/heads/${branch}`)).object.sha;
      const parent = await gh(`${base}/commits/${head}`);
      const blobs = await Promise.all(files.map((f) => gh(`${base}/blobs`, { method: "POST", body: { content: f.b64, encoding: "base64" } })));
      const tree = await gh(`${base}/trees`, { method: "POST", body: { base_tree: parent.tree.sha, tree: files.map((f, i) => ({ path: f.path, mode: "100644", type: "blob", sha: blobs[i].sha })) } });
      const commit = await gh(`${base}/commits`, { method: "POST", body: { message: `Mode édition : mise à jour de ${FILE}`, tree: tree.sha, parents: [head] } });
      await gh(`${base}/refs/heads/${branch}`, { method: "PATCH", body: { sha: commit.sha } });

      // La page vivante devient la nouvelle référence
      $$("[data-adm-deleted]").forEach((c) => c.remove());
      newCards.forEach((n) => n.el.removeAttribute("data-new"));
      newCards = []; images.clear(); eventsDirty = false;
      texts.forEach((el) => { orig.set(el, clean(el)); el.classList.remove("is-dirty"); });
      T.success("Modifications publiées", { id, description: "Le site se met à jour dans environ une minute." });
    } catch (x) {
      T.error("La publication a échoué", { id, description: why(x) });
    } finally { busy = false; updateStatus(); }
  }

  addEventListener("beforeunload", (e) => { if (editing && dirtyCount()) { e.preventDefault(); e.returnValue = ""; } });

  /* ---------- Démarrage ---------- */
  (async () => {
    const t = store.get();
    if (t) {
      try { await verify(t); return mount(); }
      catch (x) { if (x.status === 401 || x.status === 403) store.clear(); else return; }
    }
    if (/admin/.test(location.hash + location.search)) login();
  })();
})();
