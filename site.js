/* ==========================================================================
   Quintette Atout Vent — site.js (aucune dépendance)
   - spring()     : ressort amorti (réponse + amortissement, comme apple-design)
   - toast()      : notifications façon Sonner (ask-sonner), en JS natif
   - nav, reveal, carrousel, copie d'email, formulaire, lightbox
   ========================================================================== */
(() => {
  "use strict";

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const buzz = (ms = 10) => { try { navigator.vibrate && navigator.vibrate(ms); } catch (_) {} };

  document.documentElement.classList.add("js");

  /* ---------- Ressort amorti : démarre de la valeur courante, hérite de la vitesse ---------- */
  function spring({ from, to, velocity = 0, response = 0.4, damping = 1, onUpdate, onDone }) {
    const w = (2 * Math.PI) / response, k = w * w, c = 2 * damping * w;
    let x = from, v = velocity, last = performance.now(), raf = 0, stopped = false;
    const step = (now) => {
      if (stopped) return;
      const dt = Math.min((now - last) / 1000, 1 / 30); last = now;
      const n = Math.max(1, Math.ceil(dt / 0.004)), h = dt / n;
      for (let i = 0; i < n; i++) { v += (-k * (x - to) - c * v) * h; x += v * h; }
      if (Math.abs(x - to) < 0.2 && Math.abs(v) < 4) { onUpdate(to); onDone && onDone(); return; }
      onUpdate(x);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return { cancel() { stopped = true; cancelAnimationFrame(raf); }, get value() { return x; }, get velocity() { return v; } };
  }
  // Où va se poser un geste lancé ? (projection exponentielle d'Apple, v en px/s)
  const project = (v, d = 0.998) => (v / 1000) * d / (1 - d);
  // Résistance progressive au bord (rubber-band)
  const rubber = (over, dim, c = 0.55) => (over * dim * c) / (dim + c * Math.abs(over));

  /* ---------- Toasts façon Sonner ---------- */
  const ICONS = {
    success: '<svg viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.86-9.64a.75.75 0 10-1.22-.87l-3.2 4.48-1.9-1.9a.75.75 0 10-1.06 1.07l2.5 2.5a.75.75 0 001.14-.1l3.74-5.18z" clip-rule="evenodd"/></svg>',
    error: '<svg viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-8-4.25a.75.75 0 01.75.75v4a.75.75 0 01-1.5 0v-4A.75.75 0 0110 5.75zm0 8.5a1 1 0 100-2 1 1 0 000 2z" clip-rule="evenodd"/></svg>',
    info: '<svg viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a.75.75 0 000 1.5h.25v2.75a.75.75 0 001.5 0V10A1 1 0 009.75 9H9z" clip-rule="evenodd"/></svg>',
    loading: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M10 3a7 7 0 107 7" opacity=".9"/></svg>',
    close: '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M2 2l10 10M12 2L2 12"/></svg>'
  };
  const MAX_VISIBLE = 3, GAP = 14;
  let toaster, list = [], expanded = false, seq = 0;

  function ensureToaster() {
    if (toaster) return;                       // un seul <Toaster />, monté une seule fois
    toaster = document.createElement("ol");
    toaster.className = "toaster";
    toaster.setAttribute("aria-live", "polite");
    toaster.setAttribute("aria-label", "Notifications");
    document.body.appendChild(toaster);
    toaster.addEventListener("pointerenter", () => { expanded = true; layout(); pauseAll(true); });
    toaster.addEventListener("pointerleave", () => { expanded = false; layout(); pauseAll(false); });
    document.addEventListener("visibilitychange", () => pauseAll(document.hidden));
  }

  function layout() {
    const reduce = reduceMotion();
    let offset = 0;
    list.forEach((t, i) => {
      const el = t.el; if (t.leaving || t.dragging) return;
      const hidden = i >= MAX_VISIBLE;
      let ty, sc = 1;
      if (expanded) { ty = -offset; offset += el.offsetHeight + GAP; }
      else { ty = -i * GAP; sc = 1 - i * 0.05; }
      el.style.zIndex = String(100 - i);
      el.style.opacity = hidden ? "0" : "1";
      el.style.pointerEvents = hidden ? "none" : "auto";
      el.style.transform = reduce ? "none" : `translateY(${ty}px) scale(${sc})`;
    });
  }

  function mount(t) {
    const el = document.createElement("li");
    el.className = "toast"; el.setAttribute("role", "status");
    el.innerHTML = '<div class="toast__icon"></div><div><div class="toast__title"></div><div class="toast__desc" hidden></div></div><button class="toast__close" aria-label="Fermer la notification"></button>';
    $(".toast__close", el).innerHTML = ICONS.close;
    $(".toast__close", el).addEventListener("click", () => dismiss(t.id));
    t.el = el; fill(t);
    toaster.appendChild(el);
    list.unshift(t);
    requestAnimationFrame(() => requestAnimationFrame(layout));  // entre par le bas
    swipe(t);
  }

  function fill(t) {
    const el = t.el;
    el.dataset.type = t.type;
    $(".toast__icon", el).innerHTML = ICONS[t.type] || "";
    $(".toast__icon", el).style.display = ICONS[t.type] ? "" : "none";
    $(".toast__title", el).textContent = t.message;
    const d = $(".toast__desc", el);
    d.hidden = !t.description; d.textContent = t.description || "";
  }

  function arm(t) {
    clearTimeout(t.timer);
    if (!isFinite(t.duration) || t.type === "loading") return;
    t.remaining = t.remaining ?? t.duration; t.started = Date.now();
    t.timer = setTimeout(() => dismiss(t.id), t.remaining);
  }
  function pauseAll(on) {
    list.forEach((t) => {
      if (!isFinite(t.duration) || t.type === "loading") return;
      if (on && t.timer) { clearTimeout(t.timer); t.timer = 0; t.remaining -= Date.now() - t.started; }
      else if (!on && !t.timer) arm(t);
    });
  }

  function dismiss(id) {
    const targets = id == null ? [...list] : list.filter((t) => t.id === id);
    targets.forEach((t) => {
      if (t.leaving) return;
      t.leaving = true; clearTimeout(t.timer);
      list = list.filter((x) => x !== t);
      const el = t.el;
      el.style.transition = "";                                   // sort par où il est entré : le bas
      el.style.transform = reduceMotion() ? "none" : "translateY(120%)";
      el.style.opacity = "0"; el.style.pointerEvents = "none";
      setTimeout(() => el.remove(), 340);
    });
    layout();
  }

  function swipe(t) {
    const el = t.el; let y0 = 0, last = 0, lt = 0, vy = 0;
    el.addEventListener("pointerdown", (e) => {
      if (e.target.closest("button")) return;
      t.dragging = true; y0 = e.clientY; last = y0; lt = performance.now(); vy = 0;
      el.setPointerCapture(e.pointerId); el.classList.add("is-drag");
      el.style.transition = "none";
    });
    el.addEventListener("pointermove", (e) => {
      if (!t.dragging) return;
      const dy = e.clientY - y0, now = performance.now();
      vy = (e.clientY - last) / Math.max(1, now - lt); last = e.clientY; lt = now;
      el.style.transform = `translateY(${dy > 0 ? dy : rubber(dy, 60)}px)`;   // 1:1 vers le bas, résistance vers le haut
    });
    const end = (e) => {
      if (!t.dragging) return;
      t.dragging = false; el.classList.remove("is-drag"); el.style.transition = "";
      const dy = e.clientY - y0;
      if (dy > 45 || vy > 0.11) { buzz(8); dismiss(t.id); } else layout();    // vitesse OU distance : un coup de doigt suffit
    };
    el.addEventListener("pointerup", end); el.addEventListener("pointercancel", end);
  }

  function toast(message, o = {}) {
    ensureToaster();
    const existing = o.id != null && list.find((t) => t.id === o.id);
    if (existing) {                                              // même id → mise à jour (loading → success…)
      Object.assign(existing, { message, type: o.type || existing.type, description: o.description, duration: o.duration ?? 4000, remaining: undefined });
      fill(existing); arm(existing); layout(); return existing.id;
    }
    const t = { id: o.id ?? ++seq, message, type: o.type || "default", description: o.description, duration: o.duration ?? 4000 };
    mount(t); arm(t); return t.id;
  }
  ["success", "error", "info"].forEach((k) => (toast[k] = (m, o = {}) => toast(m, { ...o, type: k })));
  toast.loading = (m, o = {}) => toast(m, { ...o, type: "loading", duration: Infinity });
  toast.dismiss = dismiss;
  toast.promise = (p, { loading, success, error, id }) => {
    const tid = toast.loading(loading, { id: id ?? ++seq });
    Promise.resolve(typeof p === "function" ? p() : p).then(
      (r) => { const s = typeof success === "function" ? success(r) : success; toast.success(s.message || s, { id: tid, description: s.description }); },
      (e) => { const s = typeof error === "function" ? error(e) : error; toast.error(s.message || s, { id: tid, description: s.description }); }
    );
    return tid;
  };
  window.toast = toast;

  /* ---------- Navigation ---------- */
  const nav = $(".nav");
  if (nav) {
    const onScroll = () => nav.classList.toggle("is-scrolled", scrollY > 8);
    addEventListener("scroll", onScroll, { passive: true }); onScroll();
  }
  const burger = $(".burger"), drawer = $(".drawer");
  if (burger && drawer) {
    const set = (open) => {
      burger.setAttribute("aria-expanded", String(open));
      burger.setAttribute("aria-label", open ? "Fermer le menu" : "Ouvrir le menu");
      drawer.classList.toggle("is-open", open);
      drawer.toggleAttribute("inert", !open);
      document.body.style.overflow = open ? "hidden" : "";
    };
    set(false);
    burger.addEventListener("click", () => set(burger.getAttribute("aria-expanded") !== "true"));
    $$("a", drawer).forEach((a) => a.addEventListener("click", () => set(false)));
    addEventListener("keydown", (e) => { if (e.key === "Escape") set(false); });
    matchMedia("(min-width: 861px)").addEventListener("change", (m) => m.matches && set(false));
  }
  // iOS : :active ne s'applique qu'avec un écouteur tactile → retour immédiat au toucher
  document.addEventListener("touchstart", () => {}, { passive: true });

  /* ---------- Révélations au scroll ---------- */
  const rev = $$(".reveal");
  if ("IntersectionObserver" in window && rev.length) {
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: 0.12, rootMargin: "0px 0px -6% 0px" });
    rev.forEach((el) => io.observe(el));
  } else rev.forEach((el) => el.classList.add("in"));

  /* ---------- Copie de l'adresse e-mail ---------- */
  $$("[data-copy]").forEach((b) => b.addEventListener("click", async () => {
    const text = b.dataset.copy;
    try { await navigator.clipboard.writeText(text); }
    catch (_) { const t = document.createElement("textarea"); t.value = text; t.style.cssText = "position:fixed;opacity:0"; document.body.appendChild(t); t.select(); try { document.execCommand("copy"); } catch (e) {} t.remove(); }
    buzz(10); toast.success("Adresse copiée", { description: text });
  }));

  /* ---------- Formulaire : loading → succès / erreur (toast.promise) ---------- */
  const form = $("#contact-form");
  if (form) form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!form.reportValidity()) return;
    form.setAttribute("aria-busy", "true");
    const req = fetch(form.action, { method: "POST", body: new FormData(form), headers: { Accept: "application/json" } })
      .then((r) => { if (!r.ok) throw new Error("http " + r.status); return r; })
      .finally(() => form.removeAttribute("aria-busy"));
    toast.promise(req, {
      loading: "Envoi du message…",
      success: () => { form.reset(); buzz(12); return { message: "Message envoyé", description: "Merci ! Nous vous répondons dans les meilleurs délais." }; },
      error: { message: "L’envoi a échoué", description: "Vérifiez votre connexion ou écrivez-nous à atoutvent76@gmail.com." }
    });
  });

  /* ---------- Carrousel des musiciens ---------- */
  const car = $("[data-carousel]");
  if (car) {
    const track = $(".track", car), slides = $$(".slide", car), dots = $$(".dot", car);
    const n = slides.length, num = $("#cur-num");
    let idx = 0, x = 0, w = 0, anim = null, drag = null;
    const set = (v) => { x = v; track.style.transform = `translate3d(${v}px,0,0)`; };
    const measure = () => { w = track.parentElement.clientWidth; set(-idx * w); };
    const paint = () => {
      slides.forEach((s, i) => { s.classList.toggle("is-current", i === idx); s.setAttribute("aria-hidden", String(i !== idx)); s.toggleAttribute("inert", i !== idx); });
      dots.forEach((d, i) => d.setAttribute("aria-current", String(i === idx)));
      if (num) num.textContent = String(idx + 1).padStart(2, "0");
    };
    function go(i, velocity = 0, bouncy = false) {
      const next = Math.max(0, Math.min(n - 1, i)), changed = next !== idx;
      idx = next; paint(); if (changed) buzz(8);
      anim && anim.cancel();
      if (reduceMotion()) { set(-idx * w); return; }
      anim = spring({ from: x, to: -idx * w, velocity, response: 0.4, damping: bouncy ? 0.8 : 1, onUpdate: set });
    }
    track.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      anim && anim.cancel();                                   // on peut attraper la diapo en plein vol
      drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, start: x, locked: false, hist: [[performance.now(), e.clientX]] };
    });
    track.addEventListener("pointermove", (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
      if (!drag.locked) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;      // hystérésis avant de choisir la direction
        if (Math.abs(dy) > Math.abs(dx)) { drag = null; return; }
        drag.locked = true; track.setPointerCapture(e.pointerId); track.classList.add("is-drag");
      }
      drag.hist.push([performance.now(), e.clientX]); if (drag.hist.length > 6) drag.hist.shift();
      let pos = drag.start + dx; const min = -(n - 1) * w;
      if (pos > 0) pos = rubber(pos, w); else if (pos < min) pos = min - rubber(min - pos, w);
      set(pos);                                                 // suivi 1:1
    });
    const release = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const was = drag; drag = null; track.classList.remove("is-drag");
      if (!was.locked) return;
      const a = was.hist[0], b = was.hist[was.hist.length - 1];
      const v = b[0] > a[0] ? ((b[1] - a[1]) / (b[0] - a[0])) * 1000 : 0;   // px/s
      const projected = x + project(v);
      const target = Math.max(idx - 1, Math.min(idx + 1, Math.round(-projected / w)));
      go(target, v, Math.abs(v) > 300);                          // rebond seulement si le geste portait de l'élan
    };
    track.addEventListener("pointerup", release); track.addEventListener("pointercancel", release);
    $("[data-prev]", car).addEventListener("click", () => go(idx - 1));
    $("[data-next]", car).addEventListener("click", () => go(idx + 1));
    dots.forEach((d, i) => d.addEventListener("click", () => go(i)));
    car.addEventListener("keydown", (e) => { if (e.key === "ArrowRight") { go(idx + 1); e.preventDefault(); } if (e.key === "ArrowLeft") { go(idx - 1); e.preventDefault(); } });
    addEventListener("resize", () => { anim && anim.cancel(); measure(); }, { passive: true });
    measure(); paint();
  }

  /* ---------- Lightbox des archives ---------- */
  const lb = $("#lightbox");
  if (lb) {
    const img = $(".lb__img", lb), title = $(".lb__title", lb), segBtns = $$(".seg button", lb);
    const EASE = "cubic-bezier(0.32, 0.72, 0, 1)";
    let current = null, trigger = null, which = "affiche", busy = false, ax = null, ay = null;

    const show = (kind) => {
      which = kind;
      segBtns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.kind === kind)));
      const src = current.dataset[kind]; if (!src) return;
      img.alt = (kind === "affiche" ? "Affiche — " : "Programme — ") + current.dataset.title;
      img.style.opacity = "0"; img.src = src;
      const done = () => { img.style.transition = "opacity 180ms ease"; img.style.opacity = "1"; };
      img.decode ? img.decode().then(done, done) : (img.onload = done);
    };

    function open(card, btn) {
      current = card; trigger = btn;
      title.innerHTML = ""; const t = document.createElement("span"); t.textContent = card.dataset.title;
      const s = document.createElement("small"); s.textContent = card.dataset.date; title.append(t, s);
      segBtns.forEach((b) => (b.hidden = !card.dataset[b.dataset.kind]));
      $(".seg", lb).style.display = card.dataset.programme ? "" : "none";
      img.style.transition = "none"; img.src = card.dataset.affiche; img.alt = "Affiche — " + card.dataset.title;
      segBtns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.kind === "affiche"))); which = "affiche";
      lb.showModal(); document.body.style.overflow = "hidden";
      requestAnimationFrame(() => {
        lb.classList.add("is-open");
        if (reduceMotion()) return;
        const first = $("img", btn).getBoundingClientRect(), last = img.getBoundingClientRect();
        if (!last.width) return;
        const dx = first.left - last.left, dy = first.top - last.top, sx = first.width / last.width, sy = first.height / last.height;
        img.animate([{ transformOrigin: "top left", transform: `translate(${dx}px,${dy}px) scale(${sx},${sy})` }, { transformOrigin: "top left", transform: "none" }], { duration: 360, easing: EASE });
      });
    }

    function close(fly) {
      if (busy || !lb.open) return; busy = true; ax && ax.cancel(); ay && ay.cancel();
      lb.classList.remove("is-open");
      const finish = () => { lb.close(); document.body.style.overflow = ""; img.style.transform = ""; img.getAnimations().forEach((a) => a.cancel()); busy = false; trigger && trigger.focus({ preventScroll: true }); };
      if (reduceMotion()) return setTimeout(finish, 180);
      const from = img.getBoundingClientRect(), cur = getComputedStyle(img).transform;
      let target;
      if (fly) {                                                  // chemin du geste : il repart où on l'a lancé
        target = `translate(${fly.x}px,${fly.y}px) scale(.92)`;
        img.animate([{ transform: cur === "none" ? "none" : cur, opacity: 1 }, { transform: target, opacity: 0 }], { duration: 260, easing: "cubic-bezier(0.23,1,0.32,1)", fill: "forwards" });
      } else {                                                    // retour à la vignette (même chemin qu'à l'aller)
        const thumb = $("img", trigger).getBoundingClientRect();
        const visible = thumb.bottom > 0 && thumb.top < innerHeight;
        if (visible) {
          const dx = thumb.left - from.left, dy = thumb.top - from.top, sx = thumb.width / from.width, sy = thumb.height / from.height;
          img.style.transformOrigin = "top left";
          img.animate([{ transform: "none" }, { transform: `translate(${dx}px,${dy}px) scale(${sx},${sy})` }], { duration: 300, easing: EASE, fill: "forwards" });
        } else img.animate([{ opacity: 1 }, { opacity: 0, transform: "scale(.96)" }], { duration: 220, easing: "ease-out", fill: "forwards" });
      }
      setTimeout(finish, 300);
    }

    // glisser pour fermer : 1:1 avec le doigt, décision par la vitesse OU la distance
    let g = null;
    img.addEventListener("pointerdown", (e) => {
      if (busy) return;
      ax && ax.cancel(); ay && ay.cancel();                         // interruptible : on reprend depuis la position affichée
      const m = new DOMMatrix(getComputedStyle(img).transform);
      g = { id: e.pointerId, x0: e.clientX, y0: e.clientY, ox: m.e, oy: m.f, hist: [[performance.now(), e.clientX, e.clientY]] };
      img.setPointerCapture(e.pointerId); img.classList.add("is-drag");
    });
    const apply = (px, py) => {
      const p = Math.min(Math.abs(py) / 700, 0.2);
      img.style.transform = `translate(${px}px,${py}px) scale(${1 - p})`;
      $(".lb__scrim", lb).style.opacity = String(1 - Math.min(Math.abs(py) / 420, 0.65));
    };
    img.addEventListener("pointermove", (e) => {
      if (!g || e.pointerId !== g.id) return;
      g.hist.push([performance.now(), e.clientX, e.clientY]); if (g.hist.length > 6) g.hist.shift();
      apply(g.ox + (e.clientX - g.x0), g.oy + (e.clientY - g.y0));
    });
    const up = (e) => {
      if (!g || e.pointerId !== g.id) return;
      const s = g, a = s.hist[0], b = s.hist[s.hist.length - 1]; g = null; img.classList.remove("is-drag");
      const dt = Math.max(1, b[0] - a[0]), vx = ((b[1] - a[1]) / dt) * 1000, vy = ((b[2] - a[2]) / dt) * 1000;
      const m = new DOMMatrix(getComputedStyle(img).transform), px = m.e, py = m.f;
      const dist = Math.hypot(px, py), speed = Math.hypot(vx, vy);
      if (dist > 110 || speed > 600) {
        buzz(10); const k = 1 + Math.min(speed / 1500, 1);
        close({ x: px + vx * 0.2 * k, y: py + vy * 0.2 * k + Math.sign(py || 1) * 120 });
      } else if (!reduceMotion()) {                                // retour en ressort, X et Y indépendants
        const sc = $(".lb__scrim", lb);
        ax = spring({ from: px, to: 0, velocity: vx, response: 0.35, damping: 0.8, onUpdate: (v) => apply(v, ay ? ay.value : py) });
        ay = spring({ from: py, to: 0, velocity: vy, response: 0.35, damping: 0.8, onUpdate: (v) => { apply(ax ? ax.value : px, v); sc.style.opacity = String(1 - Math.min(Math.abs(v) / 420, 0.65)); }, onDone: () => { img.style.transform = ""; sc.style.opacity = ""; } });
      } else { img.style.transform = ""; $(".lb__scrim", lb).style.opacity = ""; }
    };
    img.addEventListener("pointerup", up); img.addEventListener("pointercancel", up);

    $$(".card__media").forEach((btn) => btn.addEventListener("click", () => open(btn.closest(".card"), btn)));
    $(".lb__close", lb).addEventListener("click", () => close());
    lb.addEventListener("click", (e) => { if (e.target === lb || e.target.classList.contains("lb__stage") || e.target.classList.contains("lb__scrim")) close(); });
    lb.addEventListener("cancel", (e) => { e.preventDefault(); close(); });          // Échap : on referme avec l'animation
    segBtns.forEach((b) => b.addEventListener("click", () => { if (b.dataset.kind !== which) show(b.dataset.kind); }));
    lb.addEventListener("keydown", (e) => {
      if (!current || !current.dataset.programme) return;
      if (e.key === "ArrowRight" && which === "affiche") show("programme");
      if (e.key === "ArrowLeft" && which === "programme") show("affiche");
    });
  }
})();
