/**
 * Aviso animado de dinero: al cambiar las monedas de un personaje aparece la diferencia
 * (+5 po) durante un segundo y después el total cuenta hacia arriba o hacia abajo.
 * Sonido suave sintetizado (sin archivos), por el canal de interfaz de Foundry.
 */
import { MODULE_ID, COINS, toCopper, coinValues } from "./api.js";

const SHOW_DELTA = 1000;    // ms con la diferencia sola
const COUNT = 900;          // ms contando
const HOLD = 1600;          // ms con el total final
const snapshots = new Map();  // actorId -> monedas conocidas
const rows = new Map();       // actorId -> {el, timers, raf, shown}
let root = null;

const setting = k => game.settings.get(MODULE_ID, k);
const abbr = k => game.i18n.localize(CONFIG.DND5E?.currencies?.[k]?.abbreviation ?? k);
const gold = money => toCopper(money) / (coinValues().gp || 100);

function coinsOf(actor) {
  const c = actor?.system?.currency ?? {};
  return Object.fromEntries(COINS.map(k => [k, Number(c[k]) || 0]));
}

/** ¿Este cliente debe ver el aviso de ese actor? */
function wants(actor) {
  const mode = setting("hud");
  if (mode === "off" || !actor?.hasPlayerOwner || actor.isToken) return false;
  if (game.user.isGM) return mode === "all" || mode === "mine";   // el GM ve el del grupo
  return mode === "all" || actor.isOwner;
}

/* ------------------------------------------------------------------ */
/*  Sonido                                                             */
/* ------------------------------------------------------------------ */

/** Un tintineo corto: dos parciales con caída rápida. */
function ting({ freq = 1900, volume = 1, delay = 0 } = {}) {
  const v = setting("hudVolume") * volume;
  const ctx = game.audio?.interface;
  if (!ctx || v <= 0 || ctx.state !== "running") return;
  const t = ctx.currentTime + delay;
  const out = ctx.createGain();
  out.gain.setValueAtTime(0.0001, t);
  out.gain.exponentialRampToValueAtTime(0.18 * v, t + 0.006);
  out.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
  out.connect(ctx.gainNode ?? ctx.destination);
  for (const [mult, amp] of [[1, 1], [2.76, 0.35], [5.4, 0.12]]) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(freq * mult, t);
    g.gain.value = amp;
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.3);
  }
}

/** Sube: dos notas hacia arriba. Baja: una nota más grave. */
function chime(up) {
  if (up) { ting({ freq: 1760 }); ting({ freq: 2350, delay: 0.07, volume: 0.8 }); }
  else ting({ freq: 1180, volume: 0.8 });
}

/* ------------------------------------------------------------------ */
/*  Interfaz                                                           */
/* ------------------------------------------------------------------ */

function container() {
  if (root?.isConnected) return root;
  root = document.createElement("div");
  root.id = "afti-wallet-hud";
  root.setAttribute("aria-live", "polite");
  document.body.append(root);
  return root;
}

function fmt(n, decimals) {
  return n.toLocaleString(game.i18n.lang, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

const ease = t => 1 - Math.pow(1 - t, 3);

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

/** Muestra (o encadena) el aviso para ese actor. */
function show(actor, before, after) {
  const delta = COINS.map(k => [k, after[k] - before[k]]).filter(([, v]) => v);
  if (!delta.length) return;
  const from = gold(before), to = gold(after);
  const up = to >= from;
  const decimals = [from, to].some(n => !Number.isInteger(Math.round(n * 100) / 100)) ? 2 : 0;
  const esc = foundry.utils.escapeHTML ?? (s => s);

  let state = rows.get(actor.id);
  let start = from;
  if (state) {
    clearRow(state);
    start = state.shown ?? from;     // sigue desde lo que se veía
  } else {
    const el = document.createElement("div");
    el.className = "afti-wallet-hud-row";
    container().append(el);
    state = { el, timers: [], raf: 0, shown: from };
    rows.set(actor.id, state);
  }
  const el = state.el;
  el.classList.toggle("up", up);
  el.classList.toggle("down", !up);
  el.classList.remove("out", "counting", "done");
  el.innerHTML = `<img src="${esc(actor.img)}" alt="">
    <div class="afti-wallet-hud-body">
      <div class="afti-wallet-hud-name">${esc(actor.name)}</div>
      <div class="afti-wallet-hud-delta">${delta.map(([k, v]) => `<span class="coin-${k}">${v > 0 ? "+" : "−"}${Math.abs(v)} ${esc(abbr(k))}</span>`).join(" ")}</div>
      <div class="afti-wallet-hud-total"><i class="fa-solid fa-coins"></i> <span class="num">${fmt(start, decimals)}</span> <span class="unit">${esc(abbr("gp"))}</span></div>
    </div>`;
  void el.offsetWidth;            // reinicia la animación de entrada
  el.classList.add("pop");
  chime(up);

  const num = el.querySelector(".num");
  state.timers.push(setTimeout(() => {
    el.classList.add("counting");
    const t0 = performance.now();
    let lastTick = 0;
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      cancelAnimationFrame(state.raf);
      state.shown = to;
      num.textContent = fmt(to, decimals);
      el.classList.remove("counting");
      el.classList.add("done");
      state.timers.push(setTimeout(() => removeRow(actor.id), HOLD));
    };
    const step = now => {
      const p = Math.min(1, (now - t0) / COUNT);
      if (p >= 1) return finish();
      const value = start + (to - start) * ease(p);
      state.shown = value;
      num.textContent = fmt(value, decimals);
      // Tics muy suaves mientras cuenta (como mucho 6).
      if (now - lastTick > COUNT / 6) { lastTick = now; ting({ freq: up ? 2600 : 1500, volume: 0.25 }); }
      state.raf = requestAnimationFrame(step);
    };
    state.raf = requestAnimationFrame(step);
    // Por si la pestaña está en segundo plano (sin fotogramas): termina igualmente.
    state.timers.push(setTimeout(finish, COUNT + 120));
  }, SHOW_DELTA));
}

/* ------------------------------------------------------------------ */

export function initHud() {
  for (const a of game.actors) if (a.hasPlayerOwner) snapshots.set(a.id, coinsOf(a));

  Hooks.on("updateActor", (actor, changes) => {
    if (!foundry.utils.hasProperty(changes, "system.currency")) return;
    const after = coinsOf(actor);
    const before = snapshots.get(actor.id);
    snapshots.set(actor.id, after);
    if (!before || !wants(actor)) return;
    show(actor, before, after);
  });
  Hooks.on("createActor", actor => snapshots.set(actor.id, coinsOf(actor)));
}

/** Prueba visual: `AFTI.wallet.preview(actor, {gp: 5})`. */
export function preview(actor, delta = { gp: 5 }) {
  const before = coinsOf(actor);
  const after = { ...before };
  for (const k of COINS) after[k] = Math.max(0, before[k] + (Number(delta[k]) || 0));
  show(actor, before, after);
}
