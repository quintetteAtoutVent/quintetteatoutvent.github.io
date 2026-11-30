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
  // Suiveur à ressort 2D : interruptible, ne tourne que tant qu'il n'est pas posé (souris, inclinaisons)
  function follow(apply, k = 170, c = 18) {
    const s = { x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0 }; let raf = 0, last = 0;
    const tick = (now) => {
      const dt = Math.min((now - last) / 1000, 1 / 30); last = now;
      s.vx += (k * (s.tx - s.x) - c * s.vx) * dt; s.x += s.vx * dt;
      s.vy += (k * (s.ty - s.y) - c * s.vy) * dt; s.y += s.vy * dt;
      if (Math.abs(s.tx - s.x) < 0.01 && Math.abs(s.ty - s.y) < 0.01 && Math.abs(s.vx) < 0.05 && Math.abs(s.vy) < 0.05) {
        s.x = s.tx; s.y = s.ty; s.vx = s.vy = 0; raf = 0; apply(s.x, s.y, true); return;
      }
      apply(s.x, s.y, false); raf = requestAnimationFrame(tick);
    };
    return { set(tx, ty) { s.tx = tx; s.ty = ty; if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); } } };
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
    el.innerHTML = '<div class="toast__icon"></div><div><div class="toast__title"></div><div class="toast__desc" hidden></div></div><button class="toast__action" type="button" hidden></button><button class="toast__close" aria-label="Fermer la notification"></button>';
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
    // bouton d'action façon Sonner : ferme le toast sauf si onClick appelle e.preventDefault()
    const act = $(".toast__action", el);
    act.hidden = !t.action; el.classList.toggle("has-action", !!t.action);
    act.onclick = t.action ? (e) => { t.action.onClick && t.action.onClick(e); if (!e.defaultPrevented) dismiss(t.id); } : null;
    if (t.action) act.textContent = t.action.label;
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
      Object.assign(existing, { message, type: o.type || existing.type, description: o.description, action: o.action, duration: o.duration ?? 4000, remaining: undefined });
      fill(existing); arm(existing); layout(); return existing.id;
    }
    const t = { id: o.id ?? ++seq, message, type: o.type || "default", description: o.description, action: o.action, duration: o.duration ?? (o.action ? 6000 : 4000) };
    mount(t); arm(t); return t.id;
  }
  ["success", "error", "info"].forEach((k) => (toast[k] = (m, o = {}) => toast(m, { ...o, type: k })));
  toast.loading = (m, o = {}) => toast(m, { ...o, type: "loading", duration: Infinity });
  toast.dismiss = dismiss;
  toast.promise = (p, { loading, success, error, id }) => {
    const tid = toast.loading(loading, { id: id ?? ++seq });
    Promise.resolve(typeof p === "function" ? p() : p).then(
      (r) => { const s = typeof success === "function" ? success(r) : success; toast.success(s.message || s, { id: tid, description: s.description }); },
      (e) => { const s = typeof error === "function" ? error(e) : error; toast.error(s.message || s, { id: tid, description: s.description, action: s.action, duration: s.action ? 8000 : 4000 }); }
    );
    return tid;
  };
  window.toast = toast;

  /* ---------- Navigation ---------- */
  const nav = $(".nav");
  if (nav) {
    // la barre se cache quand on descend (on lit), revient dès qu'on remonte
    let lastY = scrollY;
    const onScroll = () => {
      const y = scrollY;
      nav.classList.toggle("is-scrolled", y > 8);
      if (y > innerHeight * 0.6 && y > lastY + 6 && !nav.contains(document.activeElement)) nav.classList.add("is-hidden");
      else if (y < lastY - 6 || y <= innerHeight * 0.6) nav.classList.remove("is-hidden");
      if (Math.abs(y - lastY) > 6) lastY = y;
    };
    addEventListener("scroll", onScroll, { passive: true }); onScroll();
    nav.addEventListener("focusin", () => nav.classList.remove("is-hidden"));
  }
  const burger = $(".burger"), drawer = $(".drawer");
  if (burger && drawer) {
    const set = (open) => {
      burger.setAttribute("aria-expanded", String(open));
      burger.setAttribute("aria-label", open ? "Fermer le menu" : "Ouvrir le menu");
      drawer.classList.toggle("is-open", open);
      if (open && nav) nav.classList.remove("is-hidden");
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

  /* ---------- Lien actif dans la navigation (section visible) ---------- */
  const spyLinks = $$('.nav__links a[href*="#"]');
  if (spyLinks.length && "IntersectionObserver" in window) {
    const owner = new Map();
    spyLinks.forEach((a) => { const s = document.getElementById(a.hash.slice(1)); if (s) owner.set(s, a); });
    const top = $(".hero"); if (top && owner.size) owner.set(top, null);   // en haut de page : aucun lien actif
    const spy = new IntersectionObserver((es) => es.forEach((e) => {
      if (!e.isIntersecting) return;
      const a = owner.get(e.target);
      spyLinks.forEach((l) => l.classList.toggle("is-active", l === a));
    }), { rootMargin: "-45% 0px -50% 0px" });                   // la section qui traverse le milieu de l'écran
    owner.forEach((_, s) => spy.observe(s));
  }

  /* ---------- Chiffres clés qui défilent (2000 → 2024, 0 → 5) ---------- */
  const facts = $(".facts");
  if (facts && !reduceMotion() && "IntersectionObserver" in window) {
    const nums = $$(".fact b", facts).filter((b) => /^\d+$/.test(b.textContent.trim()));
    const ioF = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return; ioF.disconnect();
      nums.forEach((b, i) => {
        const to = +b.textContent.trim(), from = to >= 100 ? to - 24 : 0, start = performance.now() + 180 + i * 80, D = 1400;
        b.textContent = String(from);
        const tick = (now) => {
          const p = Math.min(1, Math.max(0, (now - start) / D));
          b.textContent = String(Math.round(from + (to - from) * (1 - Math.pow(1 - p, 4))));
          if (p < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -6% 0px" });
    ioF.observe(facts);
  }

  /* ---------- Citation lue mot à mot au fil du scroll (scroll-driven, hors thread principal) ---------- */
  const quote = $(".about__quote");
  if (quote && !reduceMotion() && window.CSS && CSS.supports("animation-timeline: view()")) {
    const walk = (node) => [...node.childNodes].forEach((n) => {
      if (n.nodeType === 1) return walk(n);
      if (n.nodeType !== 3 || !n.textContent.trim()) return;
      const frag = document.createDocumentFragment();
      n.textContent.split(/(\s+)/).forEach((part) => {
        if (!part) return;
        if (/^\s+$/.test(part)) frag.append(part);
        else { const w = document.createElement("span"); w.className = "w"; w.textContent = part; frag.append(w); }
      });
      n.replaceWith(frag);
    });
    walk(quote);
    const words = $$(".w", quote);
    words.forEach((w, i) => w.style.setProperty("--p", (i / Math.max(1, words.length - 1)).toFixed(3)));
    quote.classList.add("is-split");
  }

  /* ---------- Bandeau du répertoire : défilement continu, vitesse constante ---------- */
  $$(".marquee").forEach((m) => {
    if (reduceMotion()) return;
    const list = $("ul", m), items = [...list.children];
    let guard = 0;
    while (list.scrollWidth < innerWidth * 1.1 && guard++ < 8) items.forEach((li) => { const c = li.cloneNode(true); c.setAttribute("aria-hidden", "true"); list.appendChild(c); });
    const copy = list.cloneNode(true); copy.setAttribute("aria-hidden", "true"); m.appendChild(copy);
    m.style.setProperty("--dur", (list.scrollWidth / (+m.dataset.speed || 40)).toFixed(1) + "s");
    m.classList.add("is-ready");
    if ("IntersectionObserver" in window) new IntersectionObserver(([e]) => m.classList.toggle("is-off", !e.isIntersecting)).observe(m);
  });

  /* ---------- « Souffle » : la portée qui respire (hero) ----------
     Cinq lignes de portée, une par instrument (de l'aigu au grave : flûte, hautbois,
     clarinette, cor, basson). Une même onde les porte — un seul souffle — et chaque
     voix y ajoute son harmonique, accordée sur un accord parfait (5/2, 2, 3/2, 5/4, 1).
     Le tout est modulé par une respiration de 6,4 s, la même que les pastilles en CSS. */
  const cvs = $(".souffle");
  if (cvs && cvs.getContext) {
    const ctx = cvs.getContext("2d"), hero = cvs.parentElement;
    const TAU = Math.PI * 2, BREATH = 6.4;
    const rand = ((a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; })(2024);
    const voices = [["--sky", 2.5], ["--gold", 2], ["--red", 1.5], ["--copper", 1.25], ["--blue", 1]]
      .map(([v, r]) => ({ v, r, ph: rand() * TAU, ph2: rand() * TAU, color: "#888", w: 0 }));
    const chips = $$(".instruments li");
    let W = 0, H = 0, dpr = 1, gap = 14, base = 0, amp = 30, raf = 0, last = 0, t0 = performance.now();
    let visible = true, focus = -1, motes = [];
    const reduce = reduceMotion();

    // petit ressort (légèrement sous-amorti) pour suivre la souris avec de l'inertie
    const sp = (x) => ({ x, v: 0, to: x });
    const ptr = { x: sp(0), y: sp(0), on: sp(0) };
    const stepSpring = (s, dt, k = 90, c = 14) => { s.v += (k * (s.to - s.x) - c * s.v) * dt; s.x += s.v * dt; };

    const readColors = () => { const cs = getComputedStyle(document.documentElement); voices.forEach((o) => (o.color = cs.getPropertyValue(o.v).trim() || "#888")); };
    const dark = matchMedia("(prefers-color-scheme: dark)");

    function size() {
      const r = hero.getBoundingClientRect();
      W = r.width; H = r.height; dpr = Math.min(devicePixelRatio || 1, 2);
      cvs.width = Math.round(W * dpr); cvs.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      gap = Math.max(10, Math.min(16, W * 0.011));
      const inner = $(".hero__in", hero), cb = inner ? inner.getBoundingClientRect().bottom - r.top : H * 0.75;
      const room = Math.max(60, H - cb);                         // l'espace libre sous le contenu
      base = cb + room * 0.52;                                   // la portée ondule dessous, pas derrière le texte
      amp = Math.max(12, Math.min(44, room * 0.5 - gap * 2 - 10));
      const n = Math.round(Math.max(14, Math.min(42, W / 36)));
      motes = Array.from({ length: n }, () => ({ x: rand() * W, o: (rand() - 0.5) * 2, s: 10 + rand() * 22, r: 0.7 + rand() * 1.3, gold: rand() < 0.6, tw: rand() * TAU }));
      if (reduce) draw(1.3, 1);
    }

    // hauteur de la ligne i à l'abscisse x, au temps t
    function lineY(i, x, t, breath) {
      const u = x / W, o = voices[i];
      const env = 0.55 + 0.45 * Math.sin(Math.PI * u);                       // les bords bougent moins
      const common = Math.sin(TAU * (u * 1.05) - t * 0.55) * 0.7 + Math.sin(TAU * u * 0.42 + t * 0.21 + 1.7) * 0.3;
      const voice = Math.sin(TAU * u * o.r * 1.15 - t * 0.85 * o.r + o.ph) * 0.2 + Math.sin(TAU * u * o.r * 0.5 + t * 0.3 + o.ph2) * 0.08;
      let y = base + (i - 2) * gap + amp * breath * env * (common + voice);
      if (ptr.on.x > 0.001) {                                                // la portée s'écarte autour du curseur, comme l'air
        const dx = (x - ptr.x.x) / (W * 0.13), near = Math.exp(-dx * dx);
        const dy = (ptr.y.x - base) / (H * 0.3), prox = Math.exp(-dy * dy);
        y += (i - 2 || (ptr.y.x < base ? 0.5 : -0.5)) * 7 * near * prox * ptr.on.x;
      }
      return y;
    }

    function draw(t, intro) {
      ctx.clearRect(0, 0, W, H);
      const breath = 0.45 + 0.55 * (0.5 - 0.5 * Math.cos((TAU * t) / BREATH));   // inspire / expire
      const step = W > 900 ? 6 : 5, alphaBase = dark.matches ? 0.75 : 0.62;
      voices.forEach((o, i) => {
        const p = Math.max(0, Math.min(1, intro * 1.25 - i * 0.06));          // la portée se trace de gauche à droite, voix par voix
        if (p <= 0) return;
        const end = W * (1 - Math.pow(1 - p, 3));
        const dim = focus >= 0 && focus !== i ? 0.45 : 1;
        // écho fantôme, en léger retard : la trace du souffle
        ctx.beginPath();
        for (let x = 0; x <= end; x += step) { const y = lineY(i, x, t - 0.45, breath); x ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
        ctx.strokeStyle = o.color; ctx.globalAlpha = 0.22 * dim; ctx.lineWidth = 1; ctx.stroke();
        // ligne principale
        ctx.beginPath();
        for (let x = 0; x <= end; x += step) { const y = lineY(i, x, t, breath); x ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
        ctx.globalAlpha = Math.min(1, (alphaBase + o.w * 0.35) * dim); ctx.lineWidth = 1.3 + o.w * 1.4; ctx.stroke();
      });
      // particules d'air portées par la portée
      if (intro >= 1) motes.forEach((m) => {
        const y = lineY(2, m.x, t, breath) + m.o * (gap * 3.2 + 18);
        ctx.globalAlpha = (0.25 + 0.35 * (0.5 + 0.5 * Math.sin(t * 1.3 + m.tw))) * breath;
        ctx.fillStyle = m.gold ? voices[1].color : voices[0].color;
        ctx.beginPath(); ctx.arc(m.x, y, m.r, 0, TAU); ctx.fill();
      });
      ctx.globalAlpha = 1;
    }

    function frame(now) {
      const dt = Math.min((now - last) / 1000, 1 / 20); last = now;
      const t = (now - t0) / 1000, intro = Math.min(1, Math.max(0, (t - 0.35) / 1.8));
      stepSpring(ptr.x, dt); stepSpring(ptr.y, dt); stepSpring(ptr.on, dt, 40, 12);
      voices.forEach((o, i) => (o.w += ((focus === i ? 1 : 0) - o.w) * (1 - Math.exp(-dt * 10))));
      motes.forEach((m) => { m.x += m.s * dt; if (m.x > W + 4) { m.x = -4; m.o = (rand() - 0.5) * 2; } });
      draw(t, intro);
      raf = requestAnimationFrame(frame);
    }
    const play = () => { if (reduce || raf || !visible || document.hidden) return; last = performance.now(); raf = requestAnimationFrame(frame); };
    const stop = () => { cancelAnimationFrame(raf); raf = 0; };

    readColors(); size();
    dark.addEventListener("change", () => { readColors(); if (reduce) draw(1.3, 1); });
    if ("ResizeObserver" in window) new ResizeObserver(() => size()).observe(hero); else addEventListener("resize", size, { passive: true });
    if ("IntersectionObserver" in window) new IntersectionObserver(([e]) => { visible = e.isIntersecting; visible ? play() : stop(); }).observe(hero);
    document.addEventListener("visibilitychange", () => (document.hidden ? stop() : play()));

    if (!reduce) {
      hero.addEventListener("pointermove", (e) => {
        if (e.pointerType !== "mouse") return;
        const r = hero.getBoundingClientRect();
        ptr.x.to = e.clientX - r.left; ptr.y.to = e.clientY - r.top; ptr.on.to = 1;
        if (ptr.on.x < 0.01) { ptr.x.x = ptr.x.to; ptr.y.x = ptr.y.to; }        // pas de glissade depuis le coin
      });
      hero.addEventListener("pointerleave", () => (ptr.on.to = 0));
      // survoler un instrument fait chanter sa ligne
      chips.forEach((li, i) => {
        li.addEventListener("pointerenter", () => { focus = i; li.classList.add("is-voice"); });
        li.addEventListener("pointerleave", () => { if (focus === i) focus = -1; li.classList.remove("is-voice"); });
      });
    }
    play();
  }

  /* ---------- Copie de l'adresse e-mail ---------- */
  $$("[data-copy]").forEach((b) => b.addEventListener("click", async () => {
    const text = b.dataset.copy;
    try { await navigator.clipboard.writeText(text); }
    catch (_) { const t = document.createElement("textarea"); t.value = text; t.style.cssText = "position:fixed;opacity:0"; document.body.appendChild(t); t.select(); try { document.execCommand("copy"); } catch (e) {} t.remove(); }
    buzz(10); toast.success("Adresse copiée", { description: text, action: { label: "Écrire", onClick: () => (location.href = "mailto:" + text) } });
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
      error: { message: "L’envoi a échoué", description: "Vérifiez votre connexion ou écrivez-nous à atoutvent76@gmail.com.", action: { label: "Réessayer", onClick: () => form.requestSubmit() } }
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
