/* ==========================================================================
   Quintette Atout Vent — contenu éditable
   Lit content.json (modifié depuis editeur.html), remplit l'agenda, les archives,
   l'aperçu des archives et la Gazette, PUIS charge site.js (animations, carrousel, lightbox).
   Si content.json est introuvable, le HTML statique de chaque page reste affiché.
   ========================================================================== */
(function () {
  "use strict";
  var root = document.documentElement;
  root.classList.add("cms");

  var esc = function (s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };
  // balisage minimal des textes : **gras**, *italique* (après échappement)
  var inline = function (s) {
    return esc(s).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/\*(.+?)\*/g, "<em>$1</em>");
  };
  // liens autorisés : http(s), mailto, ancre ou page du site — jamais javascript:
  var safeHref = function (u) {
    u = String(u || "").trim();
    return /^(https?:\/\/|mailto:|#|[\w./-]+\.html)/i.test(u) ? u : "#contact";
  };
  // chemins d'images autorisés : fichier du site, sans protocole ni remontée de dossier
  var safeSrc = function (u) {
    u = String(u || "").trim();
    return /^[\w][\w./-]*$/.test(u) && u.indexOf("..") < 0 ? u : "";
  };
  var ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV", "XV", "XVI", "XVII", "XVIII", "XIX", "XX"];
  var HINT = '<span class="card__hint" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg></span>';

  function renderEvents(list) {
    var ol = document.getElementById("events");
    if (!ol) return;
    var items = (list || []).filter(function (e) { return e && /^\d{4}-\d{2}-\d{2}$/.test(e.date || ""); })
      .sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    ol.innerHTML = items.map(function (e) {
      var d = new Date(e.date + "T12:00:00");
      var day = d.getDate(), month = d.toLocaleDateString("fr-FR", { month: "long" });
      var meta = [e.details, e.time].filter(Boolean).join(" · ");
      var btn = !e.noButton ? '<a class="btn" href="' + esc(safeHref(e.link)) + '"' + (/^https?:/i.test(e.link || "") ? ' target="_blank" rel="noopener noreferrer"' : "") + ">" + esc(e.buttonLabel || "Réserver") + "</a>" : "";
      var img = safeSrc(e.image);
      var pic = img ? '<a class="ev__img" href="' + esc(img) + '" target="_blank" rel="noopener noreferrer" aria-label="Agrandir l’affiche — ' + esc(e.title) + '"><img src="' + esc(img) + '" alt="Affiche du concert : ' + esc(e.title) + '" width="' + (e.imageW || 1100) + '" height="' + (e.imageH || 1556) + '" loading="lazy"></a>' : "";
      return '<li data-date="' + esc(e.date) + '"' + (img ? ' class="has-img"' : "") + ">" + pic + '<time datetime="' + esc(e.date) + '"><b>' + day + "</b><span>" + esc(month) + "</span></time><div><h3>" + esc(e.title) + "</h3>" + (meta ? "<p>" + inline(meta) + "</p>" : "") + "</div>" + btn + "</li>";
    }).join("");
    ol.classList.add("is-ready");
  }

  function renderArchives(list) {
    var grid = document.querySelector(".grid[data-cms]");
    list = (list || []).filter(function (a) { return a && safeSrc(a.poster); });
    if (grid) {
      grid.innerHTML = list.map(function (a, i) {
        var prog = safeSrc(a.programme);
        var title = esc(a.title);
        return '<article class="card reveal" style="--i:' + (i % 3) + '" data-title="' + title + '" data-date="' + esc(a.date) + '" data-affiche="' + esc(safeSrc(a.poster)) + '"' + (prog ? ' data-programme="' + esc(prog) + '"' : "") + ">" +
          '<button class="card__media" type="button" aria-label="Agrandir l’affiche — ' + title + '">' +
          '<img src="' + esc(safeSrc(a.poster)) + '" alt="Affiche du concert : ' + title + '" width="' + (a.posterW || 1100) + '" height="' + (a.posterH || 1556) + '" loading="' + (i < 3 ? "eager" : "lazy") + '">' + HINT + "</button>" +
          '<div class="card__meta"><span class="card__date">' + esc(a.date) + "</span><h2>" + title + "</h2>" + (a.text ? "<p>" + inline(a.text) + "</p>" : "") +
          '<div class="card__tags"><span class="tag">Affiche</span>' + (prog ? '<span class="tag">Programme</span>' : "") + "</div></div></article>";
      }).join("");
      grid.classList.add("is-ready");
    }
    var teaser = document.querySelector(".teaser__posters[data-cms]");
    if (teaser) {
      var three = list.slice(0, 3);
      if (three.length) teaser.innerHTML = three.map(function (a) {
        return '<img src="' + esc(safeSrc(a.poster)) + '" alt="" width="' + (a.posterW || 1100) + '" height="' + (a.posterH || 1556) + '" loading="lazy">';
      }).join("");
      teaser.classList.add("is-ready");
    }
  }

  function renderGazette(g) {
    var mast = document.querySelector(".mast[data-cms]"), press = document.querySelector(".press[data-cms]");
    if (!g) return;
    if (mast && g.masthead) {
      var m = g.masthead;
      mast.innerHTML = '<div class="mast__meta rise" style="--d:0"><span>' + esc(m.left) + "</span><span>" + esc(m.right) + "</span></div>" +
        '<h1 class="rise" style="--d:1">' + esc(m.title).replace(/\n/g, "<br>") + "</h1>" + (m.tagline ? '<p class="rise" style="--d:2">' + inline(m.tagline) + "</p>" : "");
      mast.classList.add("is-ready");
    }
    if (press) {
      press.innerHTML = (g.articles || []).map(function (a, i) {
        var img = safeSrc(a.image);
        var paras = (a.paragraphs || []).map(function (p) { return "<p>" + inline(p) + "</p>"; }).join("");
        var info = a.infoTitle || a.infoText ? '<div class="info-box">' + (a.infoTitle ? "<b>" + esc(a.infoTitle) + "</b>" : "") + (a.infoText ? "<span>" + esc(a.infoText) + "</span>" : "") + "</div>" : "";
        var fig = img ? '<figure class="fig reveal" style="--i:1"><img src="' + esc(img) + '" alt="' + esc(a.imageAlt || a.title) + '" width="' + (a.imageW || 1100) + '" height="' + (a.imageH || 1400) + '" loading="lazy">' + (a.caption ? "<figcaption>" + esc(a.caption) + "</figcaption>" : "") + "</figure>" : "";
        return '<article class="article' + (i % 2 ? " article--flip" : "") + (img ? "" : " article--solo") + ' reveal"><div class="article__text">' +
          '<p class="kicker"><span>' + esc(a.source) + "</span><span>Article " + (ROMAN[i] || i + 1) + "</span></p><h2>" + esc(a.title) + "</h2>" +
          '<div class="article__body">' + (a.loc ? '<p class="loc">' + esc(a.loc) + "</p>" : "") + paras + "</div>" + info + "</div>" + fig + "</article>";
      }).join("");
      press.classList.add("is-ready");
    }
  }

  var loaded = false;
  function loadSite() {
    if (loaded) return; loaded = true;
    var s = document.createElement("script");
    s.src = (document.currentScript && document.currentScript.src ? document.currentScript.src.replace(/content\.js(\?.*)?$/, "") : "") + "site.js";
    document.body.appendChild(s);
  }
  // quoi qu'il arrive, on révèle les blocs (HTML statique si le JSON a échoué) et on lance site.js
  function reveal() { document.querySelectorAll("[data-cms]").forEach(function (n) { n.classList.add("is-ready"); }); loadSite(); }

  fetch("content.json", { cache: "no-cache" })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (d) { renderEvents(d.events); renderArchives(d.archives); renderGazette(d.gazette); })
    .catch(function () { /* le HTML statique fait foi */ })
    .then(reveal);
})();
