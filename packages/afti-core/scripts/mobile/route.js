/**
 * Mover el token con el dedo: se toca una casilla, se ve el camino y se confirma.
 * El camino rodea las paredes, pero solo por donde el jugador ve o ha explorado.
 */
import { L, isOn, el, buzz, esc } from "./shell.js";
import { myToken } from "./who.js";

const MAX_NODES = 3000;
let plan = null;          // { token, path, distance, ok }
let gfx = null;

const centerOf = (token, p) => token.document.getCenterPoint({ x: p.x, y: p.y });

function known(p) {
  if (game.user.isGM || !canvas.visibility?.tokenVision) return true;
  return canvas.visibility.testVisibility(p, { tolerance: 0 }) || canvas.fog.isPointExplored?.(p);
}

/** Montón binario por coste. */
class Heap {
  #a = [];
  get size() { return this.#a.length; }
  push(n) {
    const a = this.#a;
    let i = a.push(n) - 1;
    while (i) {
      const p = (i - 1) >> 1;
      if (a[p].f <= a[i].f) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop() {
    const a = this.#a, top = a[0], last = a.pop();
    if (a.length) {
      a[0] = last;
      for (let i = 0; ;) {
        let m = i;
        for (const c of [2 * i + 1, 2 * i + 2]) if (c < a.length && a[c].f < a[m].f) m = c;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
}

/** Posiciones (esquina del token) desde donde está hasta `to`, sin la primera. null si no hay camino. */
export function findPath(token, to) {
  const doc = token.document, from = { x: doc._source.x, y: doc._source.y };
  const blocked = (a, b) => token.checkCollision(centerOf(token, b), { origin: centerOf(token, a), type: "move", mode: "any" });
  if (!blocked(from, to)) return [to];
  const grid = canvas.grid;
  if (grid.isGridless) return null;
  const c0 = centerOf(token, from), o0 = grid.getOffset(c0), p0 = grid.getCenterPoint(o0);
  const at = o => { const p = grid.getCenterPoint(o); return { x: Math.round(from.x + p.x - p0.x), y: Math.round(from.y + p.y - p0.y) }; };
  const c1 = centerOf(token, to), goal = grid.getOffset({ x: c1.x - c0.x + p0.x, y: c1.y - c0.y + p0.y });
  const key = o => `${o.i},${o.j}`, dist = (a, b) => { const p = grid.getCenterPoint(a), q = grid.getCenterPoint(b); return Math.hypot(p.x - q.x, p.y - q.y); };
  const heap = new Heap(), best = new Map([[key(o0), 0]]), prev = new Map();
  heap.push({ o: o0, g: 0, f: dist(o0, goal) });
  let seen = 0;
  while (heap.size && seen++ < MAX_NODES) {
    const { o, g } = heap.pop();
    if (g > best.get(key(o))) continue;
    if (key(o) === key(goal)) {
      const out = [];
      for (let k = o; k; k = prev.get(key(k))) out.unshift(at(k));
      return straighten(out, blocked).slice(1);
    }
    const a = at(o);
    for (const n of grid.getAdjacentOffsets(o)) {
      const cost = g + dist(o, n), k = key(n);
      if (cost >= (best.get(k) ?? Infinity)) continue;
      const b = at(n);
      if (!canvas.dimensions.rect.contains(b.x, b.y) || !known(centerOf(token, b)) || blocked(a, b)) continue;
      best.set(k, cost);
      prev.set(k, o);
      heap.push({ o: n, g: cost, f: cost + dist(n, goal) });
    }
  }
  return null;
}

/** Junta los tramos que van en la misma dirección. */
function straighten(list) {
  return list.filter((p, i) => {
    const a = list[i - 1], b = list[i + 1];
    return !a || !b || Math.sign(p.x - a.x) !== Math.sign(b.x - p.x) || Math.sign(p.y - a.y) !== Math.sign(b.y - p.y)
      || Math.abs((p.x - a.x) * (b.y - p.y) - (p.y - a.y) * (b.x - p.x)) > 2;
  });
}

const points = (token, path) => path.map(p => ({ ...p, snapped: !canvas.grid.isGridless, explicit: false, checkpoint: false }));

/** Lo que mide el camino, y lo ya andado en este turno si hay combate. */
function measure(token, path) {
  const doc = token.document, start = { x: doc._source.x, y: doc._source.y };
  const d = canvas.grid.measurePath([start, ...path].map(p => centerOf(token, p))).distance;
  const speed = Number(token.actor?.system?.attributes?.movement?.walk) || 0;
  let used = 0;
  if (token.combatant?.combat?.started) {
    const h = doc.movementHistory ?? [];
    if (h.length > 1) used = canvas.grid.measurePath(h.map(p => centerOf(token, p))).distance;
  }
  return { d: Math.round(d * 10) / 10, over: !!(speed && token.combatant?.combat?.started && used + d > speed + 0.1), used: Math.round(used * 10) / 10, speed };
}

/** Prepara el camino hasta un punto del mapa. Devuelve false si ya está ahí. */
export function planTo(point, token = myToken()) {
  if (!token) { ui.notifications.info(L("NoToken")); return false; }
  const c = centerOf(token, { x: 0, y: 0 });
  const to = token.document.getSnappedPosition({ x: point.x - c.x, y: point.y - c.y });
  to.x = Math.round(to.x); to.y = Math.round(to.y);
  if (to.x === token.document._source.x && to.y === token.document._source.y) { cancelPlan(); return false; }
  const path = findPath(token, to);
  plan = { token, to, path, ...(path ? measure(token, path) : {}) };
  drawPlan();
  return true;
}

/** Prepara el camino hasta la casilla libre más cercana junto a algo: una criatura, un cofre, una palanca. */
export function planBeside({ x, y, width, height }, mine = myToken()) {
  if (!mine) return false;
  const s = canvas.grid.size, out = [];
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
    if (!dx && !dy) continue;
    const c = { x: x + width / 2 + dx * (width + mine.w) / 2, y: y + height / 2 + dy * (height + mine.h) / 2 };
    if (canvas.tokens.placeables.some(t => t !== mine && t.visible && Math.abs(t.center.x - c.x) < s * 0.6 && Math.abs(t.center.y - c.y) < s * 0.6)) continue;
    out.push({ c, d: Math.hypot(c.x - mine.center.x, c.y - mine.center.y) });
  }
  const at = out.sort((a, b) => a.d - b.d).map(o => o.c).find(c => findPath(mine, mine.document.getSnappedPosition({ x: c.x - mine.w / 2, y: c.y - mine.h / 2 })));
  return at ? planTo(at, mine) : false;
}

export const hasPlan = () => !!plan;
export const planHits = point => !!plan?.path && Math.hypot(...["x", "y"].map(k => centerOf(plan.token, plan.to)[k] - point[k])) < canvas.grid.size * 0.6;

export async function go() {
  const p = plan;
  cancelPlan();
  if (!p?.path || p.token.destroyed) return;
  if (game.paused && !game.user.isGM) return ui.notifications.warn("GAME.PausedWarning", { localize: true });
  buzz(15);
  if (!p.token.controlled) p.token.control({ releaseOthers: true });
  await p.token.document.move(points(p.token, p.path), { method: "dragging", showRuler: true, autoRotate: game.settings.get("core", "tokenAutoRotate") });
  follow(p.token);
}

export function cancelPlan() {
  plan = null;
  gfx?.destroy({ children: true });
  gfx = null;
  const ask = el(".am-ask");
  if (ask?.dataset.kind === "go") { ask.hidden = true; ask.innerHTML = ""; delete ask.dataset.kind; }
}

function drawPlan() {
  gfx?.destroy({ children: true });
  const { token, to, path, over } = plan, s = canvas.grid.size, color = !path || over ? 0xe5534b : 0xffd27a;
  gfx = canvas.interface.addChild(new PIXI.Graphics());
  gfx.eventMode = "none";
  const end = centerOf(token, to), w = Math.max(4, 5 / canvas.stage.scale.x);
  if (path) {
    const all = [{ x: token.document._source.x, y: token.document._source.y }, ...path].map(p => centerOf(token, p));
    for (const [width, c, a] of [[w * 2, 0x000000, 0.45], [w, color, 0.95]]) {
      gfx.lineStyle({ width, color: c, alpha: a, cap: "round", join: "round" }).moveTo(all[0].x, all[0].y);
      for (const p of all.slice(1)) gfx.lineTo(p.x, p.y);
    }
  }
  gfx.lineStyle(w, color, 1).beginFill(color, 0.25).drawCircle(end.x, end.y, s * 0.4).endFill();
  const ask = el(".am-ask");
  ask.dataset.kind = "go";
  ask.hidden = false;
  const unit = canvas.grid.units || "";
  ask.innerHTML = path
    ? `<button type="button" class="am-btn ghost" data-am="goCancel" aria-label="${L("Cancel")}"><i class="fa-solid fa-xmark"></i></button>
       <button type="button" class="am-btn primary grow" data-am="go"><i class="fa-solid fa-person-walking"></i> <span>${L("Go")} · ${esc(plan.d)} ${esc(unit)}${plan.speed && token.combatant?.combat?.started ? ` <small>(${esc(Math.round((plan.used + plan.d) * 10) / 10)}/${esc(plan.speed)})</small>` : ""}</span></button>`
    : `<button type="button" class="am-btn ghost grow" data-am="goCancel"><i class="fa-solid fa-ban"></i> ${L("NoPath")}</button>`;
}

/* ------------------------------------------------------------------ */
/*  Cruceta                                                            */
/* ------------------------------------------------------------------ */

/** Filas de la cruceta: giro de la flecha en grados, o null para el centro. */
const DIRS = [[-1, -1, 315], [0, -1, 0], [1, -1, 45], [-1, 0, 270], [0, 0, null], [1, 0, 90], [-1, 1, 225], [0, 1, 180], [1, 1, 135]];
let held = null, stepping = false;

export function padHTML() {
  return DIRS.map(([dx, dy, turn]) => turn === null
    ? `<button type="button" data-am="center" aria-label="${L("Center")}"><i class="fa-solid fa-location-crosshairs"></i></button>`
    : `<button type="button" data-dx="${dx}" data-dy="${dy}" class="${dx && dy ? "diag" : ""}" aria-label="${L("Walk")}"><i class="fa-solid fa-chevron-up" style="rotate:${turn}deg"></i></button>`).join("");
}

async function step(dx, dy) {
  const token = myToken();
  if (!token) { held = null; return ui.notifications.info(L("NoToken")); }
  if (!canvas.tokens.active) canvas.tokens.activate();
  if (!token.controlled || canvas.tokens.controlled.length > 1) token.control({ releaseOthers: true });
  if (game.paused && !game.user.isGM) { held = null; return ui.notifications.warn("GAME.PausedWarning", { localize: true }); }
  const from = `${token.document._source.x},${token.document._source.y}`;
  await canvas.tokens.moveMany({ dx, dy });
  const moved = from !== `${token.document._source.x},${token.document._source.y}`;
  buzz(moved ? 8 : [20, 40, 20]);               // dos toques: hay una pared
  follow(token);
}

async function walk() {
  if (stepping) return;
  stepping = true;
  try {
    while (held && isOn()) {
      const t = Date.now();
      await step(held.dx, held.dy);
      await AFTI.core.utils.sleep(Math.max(0, 230 - (Date.now() - t)));
    }
  } finally { stepping = false; }
}

/** Mantener pulsada una flecha para seguir andando. */
export function bindPad(pad) {
  pad.addEventListener("pointerdown", ev => {
    const b = ev.target.closest("[data-dx]");
    if (!b) return;
    ev.preventDefault();
    cancelPlan();
    held = { dx: Number(b.dataset.dx), dy: Number(b.dataset.dy) };
    b.classList.add("held");
    const end = () => {
      held = null;
      b.classList.remove("held");
      for (const t of ["pointerup", "pointercancel", "blur"]) window.removeEventListener(t, end, true);
    };
    for (const t of ["pointerup", "pointercancel", "blur"]) window.addEventListener(t, end, true);
    walk();
  });
  pad.addEventListener("contextmenu", ev => ev.preventDefault());
}

/* ------------------------------------------------------------------ */
/*  Cámara                                                             */
/* ------------------------------------------------------------------ */

const landscape = () => window.innerWidth > window.innerHeight;
/** Lo que hay que subir la vista para que el token quede en medio de lo que se ve, sin las barras. */
const lift = () => (landscape() ? 0 : 60);

export function centerOn(token = myToken(), { scale } = {}) {
  if (!token) return ui.notifications.info(L("NoToken"));
  const s = scale ?? canvas.stage.scale.x, p = centerOf(token, token.document._source);
  return canvas.animatePan({ x: p.x, y: p.y + lift() / s, scale: s, duration: 250 });
}

/** La cámara solo se mueve si el token se acerca al borde de lo que se ve. */
function follow(token) {
  const s = canvas.stage.scale.x, p = centerOf(token, token.document._source), v = canvas.stage.pivot;
  const x = (p.x - v.x) * s, y = (p.y - v.y) * s + lift();
  if (Math.abs(x) > window.innerWidth * 0.22 || Math.abs(y) > window.innerHeight * 0.16) centerOn(token);
}

Hooks.on("canvasTearDown", () => { plan = null; gfx = null; held = null; });
Hooks.on("afti.core.mobileCancel", () => cancelPlan());
