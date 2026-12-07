/**
 * Rutinas que no dependen del reloj del mundo: avanzan en tiempo real mientras la escena está activa, o mientras la ve algún jugador.
 * También los recados: ir adonde ha pasado algo, quedarse un rato y volver. Todo lo lleva el GM activo.
 */
import * as A from "./api.js";
import { pauseReason, globallyPaused, sync } from "./runner.js";

const { MODULE_ID, stamp } = A;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const AHEAD = 3;            // cada tramo de una patrulla dura estos segundos: se encadenan y parece un paseo seguido
const SAVE = 15;            // cada cuánto se guarda por dónde va cada uno
const WALK = 3;             // casillas por segundo al ir a un sitio
const walking = new Map();  // token -> promesa
const taken = new Map();    // casillas reservadas por quienes van de camino
const held = new Map();     // puertas que han abierto al pasar: { n, ds }
const unsaved = new Map();  // escena -> segundos desde que se guardó
let last = 0, busy = false;

const watched = scene => game.users.some(u => u.active && !u.isGM && u.viewedScene === scene.id);
/** La activa, la que mira el GM y las que mira algún jugador. */
const scenes = () => [...new Set([game.scenes.active, canvas?.scene, ...game.users.filter(u => u.active && !u.isGM).map(u => game.scenes.get(u.viewedScene))].filter(Boolean))];

export function startTimers() { setInterval(tick, 1000); }

async function tick() {
  if (!game.ready || !game.user.isActiveGM) { last = 0; return; }
  const now = performance.now(), dt = last ? Math.min((now - last) / 1000, 5) : 0;
  if (busy) return;       // se contará en el siguiente
  last = now;
  if (!dt || game.paused) return;
  busy = true;
  try { for (const scene of scenes()) if (!globallyPaused(scene)) await advance(scene, dt); }
  catch (err) { console.error("AFTI | W.Auto", err); }
  finally { busy = false; }
}

async function advance(scene, dt) {
  let any = false;
  for (const doc of [...scene.tokens]) {
    const r = A.routineOf(doc), run = A.runOf(doc);
    if (run.errand) { any = true; errand(doc, run, dt); continue; }
    if (!r?.enabled || !A.isTimer(r.current) || !r.steps.length || pauseReason(doc)) continue;
    if (r.current.time === "scene" ? !scene.active : !watched(scene)) continue;
    any = true;
    const cur = r.current;
    if (run.id !== cur.id) Object.assign(run, { id: cur.id, t: -0.001, next: 0 });       // el paso 0:00 también cuenta
    const T0 = run.t, T1 = run.t = T0 + dt;
    for (const { step } of A.crossed(cur.steps, T0, T1, cur.period)) {
      Hooks.callAll("afti.wauto.step", doc, step);
      if (step.do === "action") AFTI.core.actions.run(A.actionsOf(step), { token: doc.uuid, actor: doc.actor?.uuid, scene: scene.uuid, point: A.centerOf(doc), source: MODULE_ID });      // sin esperar: pueden tardar
      run.next = 0;
    }
    if (cur.end === "go" && cur.length && T1 >= cur.length && await switchTo(doc, cur.next)) continue;
    if (T1 < (run.next ?? 0)) continue;
    run.next = T1 + AHEAD - 0.4;
    await place(doc, cur, T1);
  }
  if (!any) return;
  unsaved.set(scene.id, (unsaved.get(scene.id) ?? 0) + dt);
  if (unsaved.get(scene.id) >= SAVE) await save(scene);
}

/** Guarda por dónde va cada uno, por si el GM recarga. */
export async function save(scene) {
  unsaved.set(scene.id, 0);
  const now = A.runsIn(scene), gone = Object.keys(scene.flags?.[MODULE_ID]?.runs ?? {}).filter(id => !(id in now));
  const data = Object.fromEntries(Object.entries(now).map(([id, r]) => [id, { errand: null, ...foundry.utils.deepClone(r) }]));
  for (const id of gone) data[id] = new foundry.data.operators.ForcedDeletion();
  if (Object.keys(data).length) await scene.update({ [`flags.${MODULE_ID}.runs`]: data }, { ...stamp(), render: false });
}

/** Lo lleva adonde le toca: anda su patrulla sin pararse, o va hasta su sitio. */
async function place(doc, r, T) {
  const st = A.stateIn(doc, r, T + AHEAD);
  if (!st) return;
  if (st.hidden !== undefined && doc.hidden !== st.hidden) await doc.update({ hidden: st.hidden }, stamp());
  if (!st.center || walking.has(doc.uuid)) return;
  const here = A.centerOf(doc), far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) / doc.parent.grid.size;
  if (far(here, st.center) < 0.03) return;
  if (!A.setting("animate")) { const { x, y } = A.topLeft(doc, st.center); return void await doc.move({ x, y, action: "displace" }, { ...stamp(), animate: false }); }
  const now = A.stateIn(doc, r, T);
  if (st.posStep.do !== "patrol" || now?.posStep !== st.posStep || far(here, now.center) > 1.5) return void walk(doc, st.center);
  const path = A.pathBetween(doc, T, T + AHEAD, r).map(c => A.topLeft(doc, c));
  if (path.length) go(doc, path, { duration: AHEAD * 1000 });
}

// El recorrido lo ha dibujado el GM: las paredes y las puertas cerradas no lo cortan.
const go = (doc, path, animation) => doc.move(path, { ...stamp(), autoRotate: false, showRuler: false, animation, constrainOptions: { ignoreWalls: true, ignoreCost: true, ignoreTokens: true } })
  .catch(err => console.warn("AFTI | W.Auto movimiento", err));

/** Camino por las puertas, aunque estén cerradas. Si no hay otro, también por las que tienen llave o están escondidas; y si no, en línea recta. */
function pathTo(doc, to) {
  if (doc.parent !== canvas.scene || !doc.object) return [to];
  const { DOOR } = CONST.WALL_DOOR_TYPES, { LOCKED } = CONST.WALL_DOOR_STATES, find = pass => AFTI.core.mobile.findPath(doc.object, to, undefined, { pass });
  return find(w => w.door === DOOR && w.ds !== LOCKED) ?? find(() => true) ?? [to];
}

/** Abre una puerta al pasar y la deja como estaba. */
async function passDoor(wall, before, after) {
  const { OPEN } = CONST.WALL_DOOR_STATES, sleep = ms => new Promise(r => setTimeout(r, ms));
  await sleep(before);
  if (!held.has(wall.uuid) && wall.ds === OPEN) return;
  const h = held.get(wall.uuid) ?? { n: 0, ds: wall.ds };
  held.set(wall.uuid, h);
  if (!h.n++) await wall.update({ ds: OPEN }, stamp());
  await sleep(after);
  if (--h.n) return;
  held.delete(wall.uuid);
  if (wall.parent?.walls.has(wall.id) && wall.ds === OPEN) await wall.update({ ds: h.ds }, stamp());
}

/** Va andando hasta ese punto (centro), rodeando las paredes y abriendo las puertas. Se resuelve al llegar. */
export function walk(doc, center, speed = WALK) {
  if (walking.has(doc.uuid)) return walking.get(doc.uuid);
  const path = pathTo(doc, A.topLeft(doc, center)), size = doc.parent.grid.size, half = { x: doc.width * size / 2, y: doc.height * size / 2 };
  const points = [A.centerOf(doc), ...path.map(p => ({ x: p.x + half.x, y: p.y + half.y }))], doors = [];
  let squares = 0;
  points.slice(1).forEach((b, i) => {
    const a = points[i], leg = Math.hypot(b.x - a.x, b.y - a.y) / size;
    for (const w of doc.parent.walls) {
      if (!w.door || (w.ds === CONST.WALL_DOOR_STATES.OPEN && !held.has(w.uuid))) continue;
      const x = foundry.utils.lineSegmentIntersection(a, b, { x: w.c[0], y: w.c[1] }, { x: w.c[2], y: w.c[3] });
      if (x) doors.push({ w, at: (squares + leg * x.t0) / speed * 1000 });
    }
    squares += leg;
  });
  const promise = (async () => {
    const t0 = performance.now();
    for (const { w, at } of doors) passDoor(w, Math.max(0, at - 400), 1100).catch(err => console.warn("AFTI | W.Auto puerta", err));
    await go(doc, path, { movementSpeed: speed });
    const left = squares / speed * 1000 - (performance.now() - t0);
    if (left > 0) await new Promise(r => setTimeout(r, left));
  })().finally(() => walking.delete(doc.uuid));
  walking.set(doc.uuid, promise);
  return promise;
}

/* ------------------------------------------------------------------ */
/*  Acudir a un sitio y volver                                         */
/* ------------------------------------------------------------------ */

/** Casilla libre junto a un punto, la más cercana a quien va. Cada uno se queda con una distinta. */
export function freeSpot(doc, point) {
  const grid = doc.parent.grid, size = grid.size, now = Date.now();
  for (const [k, until] of taken) if (until < now) taken.delete(k);
  const c = grid.getCenterPoint(point), from = A.centerOf(doc), d = doc.parent.dimensions, half = { x: doc.width * size / 2, y: doc.height * size / 2 };
  const viewed = doc.parent === canvas.scene && doc.object;
  for (const ring of [1, 2, 3]) {
    const spots = [];
    for (let i = -ring; i <= ring; i++) for (let j = -ring; j <= ring; j++) if (Math.max(Math.abs(i), Math.abs(j)) === ring) spots.push(grid.getCenterPoint({ x: c.x + i * size, y: c.y + j * size }));
    spots.sort((a, b) => Math.hypot(a.x - from.x, a.y - from.y) - Math.hypot(b.x - from.x, b.y - from.y));
    for (const s of spots) {
      const p = { x: s.x + half.x - size / 2, y: s.y + half.y - size / 2 }, key = `${doc.parent.id}|${Math.round(s.x)}|${Math.round(s.y)}`;
      if (taken.has(key) || p.x - half.x < d.sceneX || p.y - half.y < d.sceneY || p.x + half.x > d.sceneX + d.sceneWidth || p.y + half.y > d.sceneY + d.sceneHeight) continue;
      if (doc.parent.tokens.some(t => t !== doc && Math.abs(A.centerOf(t).x - p.x) < half.x + t.width * size / 2 - 2 && Math.abs(A.centerOf(t).y - p.y) < half.y + t.height * size / 2 - 2)) continue;
      if (viewed && doc.object.checkCollision(p, { origin: c, type: "move", mode: "any" })) continue;
      taken.set(key, now + 20000);
      return p;
    }
  }
  return c;
}

/** Deja lo que esté haciendo y acude a ese punto. stay: segundos que se queda (0: hasta que se le diga que vuelva). */
export async function comeTo(doc, point, { stay = 30 } = {}) {
  if (!doc?.parent || !Number.isFinite(point?.x)) return false;
  const run = A.runOf(doc);
  run.errand = { spot: freeSpot(doc, point), home: run.errand?.home ?? A.centerOf(doc), stay: Math.max(0, Number(stay) || 0), t: 0, there: false };
  if (doc.hidden) await doc.update({ hidden: false }, stamp());
  Hooks.callAll("afti.wauto.state", doc);
  save(doc.parent);
  return true;
}

function errand(doc, run, dt) {
  const e = run.errand;
  if (!e.there) {
    const c = A.centerOf(doc);
    if (Math.hypot(c.x - e.spot.x, c.y - e.spot.y) < doc.parent.grid.size * 0.3) e.there = !walking.has(doc.uuid);
    else walk(doc, e.spot);
    return;
  }
  e.t += dt;
  if (e.stay && e.t >= e.stay) comeBack(doc);
}

/** Vuelve a su rutina o, si no tiene, a donde estaba. */
export async function comeBack(doc) {
  const run = A.runOf(doc), home = run.errand?.home;
  if (!run.errand) return;
  delete run.errand;
  run.next = 0;
  Hooks.callAll("afti.wauto.state", doc);
  save(doc.parent);
  const r = A.routineOf(doc), st = r?.enabled && !r.paused ? A.stateAt(doc) : null;
  if (!st?.center) return home ? walk(doc, home) : null;
  if (!A.isTimer(r.current)) return walk(doc, st.center);       // las que van por tiempo ya lo llevan ellas
}

/* ------------------------------------------------------------------ */
/*  Cambiar de rutina                                                  */
/* ------------------------------------------------------------------ */

/**
 * Pasa a otra de sus rutinas: por su id, por su nombre, "@next" o "@first". Empieza desde el principio.
 * @param {{x,y}} [point]   dónde ha pasado lo que la interrumpe (para el paso «Ir adonde ha pasado»)
 */
export async function switchTo(doc, which, { point = null } = {}) {
  const r = A.routineOf(doc);
  if (!r) return false;
  const i = r.list.indexOf(r.current), name = String(which ?? "").trim().toLowerCase();
  const to = which === "@first" ? r.list[0] : which === "@next" ? r.list[(i + 1) % r.list.length] : r.list.find(x => x.id === which) ?? r.list.find(x => x.name.toLowerCase() === name);
  if (!to) return false;
  const run = A.runOf(doc);
  delete run.errand;
  Object.assign(run, { id: to.id, t: -0.001, next: 0, spot: point && to.steps.some(s => s.do === "alert") ? freeSpot(doc, point) : null });
  await doc.update({ [`flags.${MODULE_ID}.routine.current`]: to.id }, stamp());
  Hooks.callAll("afti.wauto.routine", doc, to);
  save(doc.parent);
  if (!A.isTimer(to) && !pauseReason(doc)) {
    const st = A.stateAt(doc);
    if (st?.center) walk(doc, st.center);
    else sync(doc.parent);
  }
  return true;
}
