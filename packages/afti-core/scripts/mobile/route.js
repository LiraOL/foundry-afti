/**
 * Mover el token con el dedo: se toca una casilla, se ve el camino y se confirma.
 * El camino rodea las paredes, pero solo por donde el jugador ve o ha explorado.
 * Con «Punto» se fija la casilla marcada y se toca la siguiente: así se prepara un recorrido entero antes de empezarlo.
 */
import { L, isOn, el, buzz, esc, closeSheet } from "./shell.js";
import { myToken } from "./who.js";
import { budget, tint, COLORS } from "../movement.js";

const MAX_NODES = 3000, PLAIN = 0xffd27a;
/**
 * { token, stops, to, path, …budget }
 * stops: puntos ya fijados, [{ to, path }] · to: la casilla marcada ahora · path: cómo se llega a ella desde el último punto (null si no se puede)
 */
let plan = null;
let gfx = null;

const centerOf = (token, p) => token.document.getCenterPoint({ x: p.x, y: p.y });

/** ¿Este jugador ve ese punto del mapa o lo ha explorado? */
export function known(p) {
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

/** Casillas que otra criatura no deja cruzar (reglas de D&D 5e). Un jugador solo cuenta con las que ve. */
function crowd(token) {
  if (game.system.id !== "dnd5e" || !canvas.tokens.isOccupiedGridSpaceBlocking || game.settings.get("dnd5e", "movementAutomation") !== "full") return null;
  const known = new Map(), k = Math.floor(token.document._source.elevation / canvas.grid.distance + 1e-8);
  return p => {
    const id = `${Math.round(p.x)},${Math.round(p.y)}`;
    if (!known.has(id)) known.set(id, token.document.getOccupiedGridSpaceOffsets({ x: p.x, y: p.y }).some(s => canvas.tokens.isOccupiedGridSpaceBlocking({ ...s, k }, token, { preview: !game.user.isGM })));
    return known.get(id);
  };
}

/**
 * Posiciones (esquina del token) desde donde está hasta `to`, sin la primera. Rodea las paredes y, si se puede, a los enemigos. null si no hay camino.
 * @param {(wall: WallDocument) => boolean} [pass]   puertas cerradas por las que puede pasar
 */
export function findPath(token, to, from = token.document._source, { pass = null } = {}) {
  from = { x: from.x, y: from.y };
  const hits = (a, b, mode) => token.checkCollision(centerOf(token, b), { origin: centerOf(token, a), type: "move", mode });
  const blocked = (a, b) => hits(a, b, "any") && !(pass && hits(a, b, "all").every(v => [...v.edges].every(e => { const w = e.object?.document ?? e.object; return w?.door && pass(w); })));
  const busy = crowd(token), free = !blocked(from, to);
  if (free && !(busy && token.document.getCompleteMovementPath([from, to]).slice(1).some(busy))) return [to];
  if (canvas.grid.isGridless) return null;
  return (busy && search(token, from, to, (a, b) => blocked(a, b) || busy(b))) ?? (free ? [to] : search(token, from, to, blocked));
}

function search(token, from, to, blocked) {
  const grid = canvas.grid;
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
      return [...straighten(out).slice(1, -1), { x: to.x, y: to.y }];       // acaba justo en su sitio, aunque saliera de una casilla a medias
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

const same = (a, b) => a.x === b.x && a.y === b.y;
const stopsOf = token => (plan?.token === token ? plan.stops : []);
const origin = token => stopsOf(token).at(-1)?.to ?? { x: token.document._source.x, y: token.document._source.y };

/** El recorrido entero: los puntos fijados y, si se llega, la casilla marcada ahora. */
const legs = () => [...plan.stops.map(s => s.path), ...(plan.path ? [plan.path] : [])];

/** Mide el recorrido y lo dibuja. */
function update() {
  const start = { x: plan.token.document._source.x, y: plan.token.document._source.y };
  plan.all = [start, ...legs().flat()];
  Object.assign(plan, budget(plan.token, plan.all));
  drawPlan();
}

/** Prepara el camino hasta un punto del mapa. Devuelve false si ya está ahí. */
export function planTo(point, token = myToken()) {
  if (!token) { ui.notifications.info(L("NoToken")); return false; }
  const c = centerOf(token, { x: 0, y: 0 });
  const to = token.document.getSnappedPosition({ x: point.x - c.x, y: point.y - c.y });
  to.x = Math.round(to.x); to.y = Math.round(to.y);
  const stops = stopsOf(token), from = origin(token);
  if (same(to, from)) {
    if (!stops.length) { cancelPlan(); return false; }
    plan = { token, stops, to: null, path: null };       // se ha tocado el último punto fijado
  } else plan = { token, stops, to, path: findPath(token, to, from) };
  closeSheet();            // si no, la barra de confirmar queda debajo de la hoja
  update();
  return true;
}

/** Fija la casilla marcada: lo siguiente que se toque sale desde ella. */
export function addStop() {
  if (!plan?.path) return;
  plan.stops = [...plan.stops, { to: plan.to, path: plan.path }];
  plan.to = plan.path = null;
  update();
}

/** Quita lo último: la casilla marcada o, si no hay, el último punto fijado. */
export function undoStop() {
  if (!plan) return;
  if (plan.to) plan.to = plan.path = null;
  else plan.stops = plan.stops.slice(0, -1);
  if (!plan.stops.length && !plan.to) return cancelPlan();
  update();
}

/** Con puntos fijados, todo lo que se toca en el mapa es el siguiente punto. */
export const routing = () => !!plan?.stops.length;

/** Prepara el camino hasta la casilla libre más cercana junto a algo: una criatura, un cofre, una palanca. */
export function planBeside({ x, y, width, height }, mine = myToken()) {
  if (!mine) return false;
  const s = canvas.grid.size, out = [], start = centerOf(mine, origin(mine));
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
    if (!dx && !dy) continue;
    const c = { x: x + width / 2 + dx * (width + mine.w) / 2, y: y + height / 2 + dy * (height + mine.h) / 2 };
    if (canvas.tokens.placeables.some(t => t !== mine && t.visible && Math.abs(t.center.x - c.x) < s * 0.6 && Math.abs(t.center.y - c.y) < s * 0.6)) continue;
    out.push({ c, d: Math.hypot(c.x - start.x, c.y - start.y) });
  }
  const from = origin(mine);
  const at = out.sort((a, b) => a.d - b.d).map(o => o.c).find(c => findPath(mine, mine.document.getSnappedPosition({ x: c.x - mine.w / 2, y: c.y - mine.h / 2 }), from));
  return at ? planTo(at, mine) : false;
}

export const hasPlan = () => !!plan;
/** ¿Se ha tocado el final del recorrido? */
export const planHits = point => {
  const end = plan?.path ? plan.to : plan && !plan.to ? plan.stops.at(-1)?.to : null;
  return !!end && Math.hypot(...["x", "y"].map(k => centerOf(plan.token, end)[k] - point[k])) < canvas.grid.size * 0.6;
};

export async function go() {
  const p = plan, list = p ? legs() : [];
  cancelPlan();
  if (!list.length || p.token.destroyed) return;
  if (game.paused && !game.user.isGM) return ui.notifications.warn("GAME.PausedWarning", { localize: true });
  buzz(15);
  if (!p.token.controlled) p.token.control({ releaseOthers: true });
  const snapped = !canvas.grid.isGridless;
  // Cada punto fijado queda marcado en el recorrido; las esquinas que rodean paredes, no.
  const way = list.flatMap(path => path.map((q, i) => ({ ...q, snapped, explicit: i === path.length - 1, checkpoint: i === path.length - 1 })));
  await p.token.document.move(way, { method: "dragging", showRuler: true, autoRotate: game.settings.get("core", "tokenAutoRotate") });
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
  const { token, to, path, stops, all, costs, grade } = plan, s = canvas.grid.size;
  const bad = !!to && !path, color = bad ? COLORS.no : plan.color ?? PLAIN, w = Math.max(4, 5 / canvas.stage.scale.x);
  gfx = canvas.interface.addChild(new PIXI.Graphics());
  gfx.eventMode = "none";
  const centers = all.map(p => centerOf(token, p));
  if (centers.length > 1) {
    gfx.lineStyle({ width: w * 2, color: 0x000000, alpha: 0.45, cap: "round", join: "round" }).moveTo(centers[0].x, centers[0].y);
    for (const p of centers.slice(1)) gfx.lineTo(p.x, p.y);
    for (const t of tint(centers, costs, plan, PLAIN)) gfx.lineStyle({ width: w, color: t.color, alpha: 0.95, cap: "round", join: "round" }).moveTo(t.a.x, t.a.y).lineTo(t.b.x, t.b.y);
  }
  stops.forEach((stop, i) => {
    const c = centerOf(token, stop.to), n = new PIXI.Text(String(i + 1), { fontFamily: "Signika", fontSize: s * 0.3, fontWeight: "bold", fill: 0x15101f });
    gfx.lineStyle(w * 0.7, 0x15101f, 0.9).beginFill(0xffffff, 0.95).drawCircle(c.x, c.y, s * 0.24).endFill();
    n.anchor.set(0.5);
    n.position.set(c.x, c.y);
    gfx.addChild(n);
  });
  if (to) {
    const end = centerOf(token, to);
    gfx.lineStyle(w, color, 1).beginFill(color, 0.25).drawCircle(end.x, end.y, s * 0.4).endFill();
  }
  const ask = el(".am-ask"), unit = canvas.grid.units ?? "", far = `${esc(plan.cost)} ${esc(unit)}`;
  const turn = plan.speed && plan.used ? `${esc(plan.total)} / ${esc(plan.speed)}` : plan.speed ? `${L("Of")} ${esc(plan.speed)}` : "";
  const note = [turn, grade && grade !== "ok" ? esc(plan.label) : ""].filter(Boolean).join(" · ");
  const key = (act, icon, label, cls = "ghost") => `<button type="button" class="am-btn ${cls}" data-am="${act}" aria-label="${label}" title="${label}"><i class="fa-solid ${icon}"></i></button>`;
  ask.dataset.kind = "go";
  ask.hidden = false;
  ask.innerHTML = `${key("goCancel", "fa-xmark", L("Cancel"))}
    <button type="button" class="am-btn am-stop" data-am="stop" ${path ? "" : "disabled"}><i class="fa-solid fa-map-pin"></i><small>${L("Stop")}</small></button>
    ${stops.length ? key("stopUndo", "fa-rotate-left", L("Undo")) : ""}
    ${bad ? `<span class="am-say grow"><i class="fa-solid fa-ban"></i> ${L("NoPath")}</span>`
    : `<button type="button" class="am-btn am-go grow ${grade}" data-am="go"><i class="fa-solid ${grade === "dash" ? "fa-person-running" : "fa-person-walking"}"></i> <span>${L("Go")} · ${far}${note ? `<small>${note}</small>` : ""}</span></button>`}`;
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
      await (held.dz ? rise(held.dz) : step(held.dx, held.dy));
      await AFTI.core.utils.sleep(Math.max(0, 230 - (Date.now() - t)));
    }
  } finally { stepping = false; }
}

/** Mantener pulsada una flecha para seguir andando (o subiendo). Sirve para la cruceta y para la columna de altura. */
export function bindPad(pad) {
  pad.addEventListener("pointerdown", ev => {
    const b = ev.target.closest("[data-dx], [data-dz]:not(:disabled)");
    if (!b) return;
    ev.preventDefault();
    cancelPlan();
    held = { dx: Number(b.dataset.dx ?? 0), dy: Number(b.dataset.dy ?? 0), dz: Number(b.dataset.dz ?? 0) };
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
/*  Altura: quien vuela o trepa sube y baja                            */
/* ------------------------------------------------------------------ */

const ALOFT = ["fly", "climb"];

/** Cómo sube el token: volando si puede y, si no, trepando. null si no tiene ninguna de las dos velocidades. */
export function riseAction(token) {
  const mv = token?.actor?.system?.attributes?.movement;
  return mv ? ALOFT.find(k => Number(mv[k]) > 0 && CONFIG.Token.movement.actions[k]) ?? null : null;
}

/** Suelo del nivel donde está el token: de ahí no se baja. En una escena sin niveles, 0. */
const floorOf = doc => doc.parent?.levels?.get(doc._source.level)?.elevation.base ?? 0;

/**
 * ¿Puede subir (1) o bajar (-1) una casilla? Lo paran los techos y los suelos (las superficies de Foundry), y al bajar,
 * el suelo del nivel. La altura del nivel no cuenta: en un exterior no hay techo.
 */
function canRise(token, dz) {
  const doc = token.document, src = doc._source, { x, y, elevation, width, height, depth, shape } = src;
  if (dz < 0 && elevation <= floorOf(doc) + 1e-6) return false;
  try {
    const to = doc.getMovementOrigin({ x, y, width, height, depth, shape, elevation: elevation + dz * canvas.grid.distance });
    return !doc.parent.testSurfaceCollision(doc.getMovementOrigin(src), to, { type: "move", level: src.level });
  } catch (err) { console.warn("AFTI | altura", err); return true; }
}

/** Sube (1) o baja (-1) una casilla de altura. Al llegar al suelo vuelve a andar. */
async function rise(dz) {
  const token = myToken(), act = riseAction(token);
  if (!token || !act) { held = null; return; }
  if (!canvas.tokens.active) canvas.tokens.activate();
  if (!token.controlled || canvas.tokens.controlled.length > 1) token.control({ releaseOthers: true });
  if (game.paused && !game.user.isGM) { held = null; return ui.notifications.warn("GAME.PausedWarning", { localize: true }); }
  const doc = token.document, floor = floorOf(doc);
  if (!canRise(token, dz)) { held = null; return buzz([20, 40, 20]); }
  if (dz > 0 && !ALOFT.includes(doc.movementAction)) await doc.update({ movementAction: act });
  await canvas.tokens.moveMany({ dz, ids: [token.id] });
  if (doc._source.elevation <= floor + 1e-6 && ALOFT.includes(doc.movementAction)) await doc.update({ movementAction: "walk" });
  buzz(8);
}

/** La columna de altura junto a la cruceta: solo para quien vuela o trepa. */
export function drawAlt() {
  const box = el(".am-alt");
  if (!box) return;
  const token = myToken(), act = riseAction(token);
  if (!act) { box.hidden = true; box.innerHTML = ""; delete box.dataset.key; return; }
  const doc = token.document, h = Math.max(0, Math.round((doc._source.elevation - floorOf(doc)) * 10) / 10);
  const now = ALOFT.includes(doc.movementAction) && h > 0 ? doc.movementAction : act, up = canRise(token, 1), down = canRise(token, -1);
  const key = `${h}|${now}|${up}|${down}`;
  box.hidden = false;
  if (box.dataset.key === key) return;            // si no, se pierde el botón que se está pulsando
  box.dataset.key = key;
  const units = esc(canvas.grid.units ?? ""), where = h > 0 ? L(`Aloft.${now}`, { h: `${h} ${units}`.trim() }) : L("Ground");
  box.innerHTML = `<button type="button" data-dz="1" aria-label="${L("Up")}" ${up ? "" : "disabled"}><i class="fa-solid fa-angles-up"></i></button>
    <span class="am-alt-h ${h > 0 ? "up" : ""}" title="${where}" aria-label="${where}"><i class="${CONFIG.Token.movement.actions[now]?.icon ?? "fa-solid fa-arrows-up-down"}"></i><b>${h.toLocaleString(game.i18n.lang)}${h ? ` ${units}` : ""}</b></span>
    <button type="button" data-dz="-1" aria-label="${L("Down")}" ${down ? "" : "disabled"}><i class="fa-solid fa-angles-down"></i></button>`;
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
