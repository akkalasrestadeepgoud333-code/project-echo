/* ECHO v11 motion: cursor, page glow, tap bloom, text reveals, card lights. No dependencies. */
(() => {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches, fine = matchMedia("(pointer: fine)").matches, B = document.body;

  // split [data-words] headings into words that sharpen into place
  document.querySelectorAll("[data-words]").forEach(el => {
    const step = +(el.dataset.words || 0.06) || 0.06; let i = 0;
    const walk = n => [...n.childNodes].forEach(c => {
      if (c.nodeType === 3) { const f = document.createDocumentFragment();
        c.textContent.split(/(\s+)/).forEach(w => { if (!w) return; if (/^\s+$/.test(w)) { f.append(w); return; }
          const s = document.createElement("span"); s.className = "ui-w"; s.style.setProperty("--d", (i++ * step).toFixed(2) + "s"); s.textContent = w; f.append(s); });
        c.replaceWith(f); }
      else if (c.nodeType === 1) walk(c); });
    walk(el);
  });
  // reveal on scroll
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add("ui-in"); io.unobserve(e.target); } }), { threshold: 0.15, rootMargin: "0px 0px -6% 0px" });
  document.querySelectorAll("[data-words],[data-rv]").forEach(el => io.observe(el));

  // tap bloom
  if (!reduce) addEventListener("pointerdown", e => { const t = document.createElement("i"); t.className = "ui-tap"; t.style.left = e.clientX + "px"; t.style.top = e.clientY + "px"; B.append(t); setTimeout(() => t.remove(), 750); }, { passive: true });

  // card light and button bloom follow the pointer
  addEventListener("pointermove", e => {
    const c = e.target.closest && e.target.closest(".card"); if (c) { const r = c.getBoundingClientRect(); c.style.setProperty("--mx", e.clientX - r.left + "px"); c.style.setProperty("--my", e.clientY - r.top + "px"); }
    const b = e.target.closest && e.target.closest(".btn"); if (b) { const r = b.getBoundingClientRect(); b.style.setProperty("--bx", e.clientX - r.left + "px"); b.style.setProperty("--by", e.clientY - r.top + "px"); }
  }, { passive: true });

  // mobile menu
  const menu = document.querySelector(".u-menu"); if (menu) menu.addEventListener("click", () => { const l = document.querySelector(".u-links"); menu.setAttribute("aria-expanded", l.classList.toggle("open")); });

  if (reduce || !fine) return;
  // page glow + cursor (dot follows exactly, ring eases behind)
  const glow = Object.assign(document.createElement("div"), { id: "ui-glow" }), dot = Object.assign(document.createElement("div"), { id: "ui-dot" }), ring = Object.assign(document.createElement("div"), { id: "ui-ring" });
  B.prepend(glow); B.append(dot, ring);
  if (!B.classList.contains("app")) B.classList.add("ui-nocursor"); // app pages keep the system cursor for precise work on charts and 3D
  let x = innerWidth / 2, y = innerHeight / 2, rx = x, ry = y, gx = x, gy = y;
  addEventListener("pointermove", e => { x = e.clientX; y = e.clientY; B.classList.add("ui-moved"); B.classList.remove("ui-out");
    const t = e.target; B.classList.toggle("ui-hov", !!(t.closest && t.closest("a,button,[role=tab],label,.card,summary,select")));
    B.classList.toggle("ui-text", !!(t.closest && t.closest("input:not([type=range]):not([type=checkbox]),textarea,canvas"))); }, { passive: true });
  document.addEventListener("pointerleave", () => B.classList.add("ui-out"));
  addEventListener("pointerdown", () => B.classList.add("ui-down")); addEventListener("pointerup", () => B.classList.remove("ui-down"));
  (function loop() { rx += (x - rx) * 0.18; ry += (y - ry) * 0.18; gx += (x - gx) * 0.06; gy += (y - gy) * 0.06;
    dot.style.transform = `translate3d(${x}px,${y}px,0)`; ring.style.transform = `translate3d(${rx}px,${ry}px,0)`;
    glow.style.setProperty("--gx", gx + "px"); glow.style.setProperty("--gy", gy + "px"); requestAnimationFrame(loop); })();
})();
