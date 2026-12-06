/**
 * Avisos animados con contador (Wallet, Rep…): aparece la diferencia durante un segundo
 * y después el valor cuenta hacia arriba o hacia abajo. Un aviso por id; si llega otro
 * cambio mientras se ve, sigue contando desde lo que se veía.
 */
const SHOW_DELTA = 1000;    // ms con la diferencia sola
const COUNT = 900;          // ms contando
const HOLD = 1600;          // ms con el valor final
const rows = new Map();     // id -> {el, timers, raf, shown}
let root = null;

const ease = t => 1 - Math.pow(1 - t, 3);

function container() {
  if (root?.isConnected) return root;
  root = document.createElement("div");
  root.id = "afti-counter-hud";
  root.setAttribute("aria-live", "polite");
  document.body.append(root);
  return root;
}

/** Nota corta sintetizada (sin archivos), por el canal de interfaz de Foundry. */
export function ting({ freq = 1900, volume = 1, delay = 0, length = 0.28, partials = [[1, 1], [2.76, 0.35], [5.4, 0.12]] } = {}) {
  const ctx = game.audio?.interface;
  if (!ctx || volume <= 0 || ctx.state !== "running") return;
  const t = ctx.currentTime + delay;
  const out = ctx.createGain();
  out.gain.setValueAtTime(0.0001, t);
  out.gain.exponentialRampToValueAtTime(0.18 * volume, t + 0.006);
  out.gain.exponentialRampToValueAtTime(0.0001, t + length);
  out.connect(ctx.gainNode ?? ctx.destination);
  for (const [mult, amp] of partials) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(freq * mult, t);
    g.gain.value = amp;
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + length + 0.02);
  }
}

function clearRow(state) {
  state.timers.forEach(clearTimeout);
  state.timers = [];
  cancelAnimationFrame(state.raf);
}

function removeRow(id) {
  const state = rows.get(id);
  if (!state) return;
  clearRow(state);
  state.el.classList.add("out");
  setTimeout(() => state.el.remove(), 400);
  rows.delete(id);
}

/**
 * @param {object} o
 * @param {string} o.id            un aviso por id
 * @param {string} o.img           imagen redonda
 * @param {string} o.name          título pequeño (texto)
 * @param {string} o.delta         diferencia (HTML ya escapado)
 * @param {number} o.from          valor anterior
 * @param {number} o.to            valor nuevo
 * @param {string} [o.icon]        icono junto al valor
 * @param {string} [o.unit]        unidad tras el valor (texto)
 * @param {(v:number)=>string} [o.format]
 * @param {{min:number,max:number}} [o.bar]   barra con el cero marcado
 * @param {(v:number)=>{text:string,cls?:string}} [o.badge]  etiqueta que cambia con el valor
 * @param {(up:boolean)=>void} [o.sound]      al aparecer
 * @param {(up:boolean)=>void} [o.tick]       mientras cuenta (como mucho 6 veces)
 */
export function counter({ id, img, name, delta, from, to, icon, unit = "", format = v => String(Math.round(v)), bar, badge, sound, tick }) {
  const esc = AFTI.core.utils.escape;
  const up = to >= from;
  let state = rows.get(id);
  let start = from;
  if (state) {
    clearRow(state);
    start = state.shown ?? from;
  } else {
    const el = document.createElement("div");
    el.className = "afti-counter";
    container().append(el);
    state = { el, timers: [], raf: 0, shown: from };
    rows.set(id, state);
  }
  const el = state.el;
  el.classList.toggle("up", up);
  el.classList.toggle("down", !up);
  el.classList.remove("out", "counting", "done");
  el.innerHTML = `<img src="${esc(img || "icons/svg/mystery-man.svg")}" alt="">
    <div class="afti-counter-body">
      <div class="afti-counter-name">${esc(name)}</div>
      <div class="afti-counter-delta">${delta}</div>
      <div class="afti-counter-total">${icon ? `<i class="${icon}"></i> ` : ""}<span class="num"></span>${unit ? ` <span class="unit">${esc(unit)}</span>` : ""}${badge ? ` <span class="afti-counter-badge"></span>` : ""}</div>
      ${bar ? `<div class="afti-counter-bar"><span class="ghost"></span><span class="fill"></span><span class="zero"></span></div>` : ""}
    </div>`;

  const num = el.querySelector(".num");
  const tag = el.querySelector(".afti-counter-badge");
  const fill = el.querySelector(".afti-counter-bar .fill");
  const pct = v => Math.max(0, Math.min(100, (v - bar.min) / (bar.max - bar.min) * 100));
  const span = (node, a, b) => { node.style.left = `${Math.min(a, b)}%`; node.style.width = `${Math.abs(b - a)}%`; };
  let badgeText = null;
  const paint = v => {
    state.shown = v;
    num.textContent = format(v);
    if (bar) { span(fill, pct(0), pct(v)); fill.classList.toggle("neg", v < 0); }
    if (badge) {
      const b = badge(v);
      if (b.text !== badgeText) {
        const changed = badgeText !== null;
        badgeText = b.text;
        tag.textContent = b.text;
        tag.className = `afti-counter-badge ${b.cls ?? ""}`;
        if (changed) { void tag.offsetWidth; tag.classList.add("bump"); }
      }
    }
  };
  if (bar) {
    el.querySelector(".zero").style.left = `${pct(0)}%`;
    span(el.querySelector(".ghost"), pct(start), pct(to));   // el tramo que se va a ganar o perder
  }
  paint(start);
  void el.offsetWidth;            // reinicia la animación de entrada
  el.classList.add("pop");
  sound?.(up);

  state.timers.push(setTimeout(() => {
    el.classList.add("counting");
    const t0 = performance.now();
    let lastTick = 0;
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      cancelAnimationFrame(state.raf);
      paint(to);
      el.classList.remove("counting");
      el.classList.add("done");
      state.timers.push(setTimeout(() => removeRow(id), HOLD));
    };
    const step = now => {
      const p = Math.min(1, (now - t0) / COUNT);
      if (p >= 1) return finish();
      paint(start + (to - start) * ease(p));
      if (tick && now - lastTick > COUNT / 6) { lastTick = now; tick(up); }
      state.raf = requestAnimationFrame(step);
    };
    state.raf = requestAnimationFrame(step);
    // Por si la pestaña está en segundo plano (sin fotogramas): termina igualmente.
    state.timers.push(setTimeout(finish, COUNT + 120));
  }, SHOW_DELTA));
}
