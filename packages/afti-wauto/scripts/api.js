export const MODULE_ID = "afti-wauto";
export const stamp = () => ({ afti: { source: MODULE_ID } });       // uno nuevo cada vez: Foundry escribe en el objeto que recibe
export const STEP_TYPES = ["show", "hide", "moveTo", "patrol", "alert", "action"];
/** Qué mueve la rutina: el reloj del mundo, el tiempo real con la escena activa o el tiempo real con un jugador en la escena. */
export const TIMES = ["clock", "scene", "players"];
export const ENDS = ["loop", "stay", "go"];
export const ROUTE_MODES = ["loop", "pingpong", "once"];
export const DEFAULT_SPEED = 20;          // casillas por minuto de juego (paseo tranquilo)
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));

export const setting = key => game.settings.get(MODULE_ID, key);
const mod = (a, n) => ((a % n) + n) % n;

/* ------------------------------------------------------------------ */
/*  Tiempo                                                             */
/* ------------------------------------------------------------------ */

export function dayCfg() {
  const d = game.time.calendar?.days ?? {};
  const spm = Number(d.secondsPerMinute) || 60;
  const mph = Number(d.minutesPerHour) || 60;
  const hpd = Number(d.hoursPerDay) || 24;
  return { spm, mph, hpd, spd: spm * mph * hpd };
}

export const secOfDay = t => mod(t, dayCfg().spd);
export const dayStart = t => t - secOfDay(t);

/** "19:30" -> segundos desde medianoche (o null). */
export function atSec(at) {
  const m = AFTI.core.time.parse(at);
  if (m === null || m === undefined) return null;
  const { spm, mph } = dayCfg();
  return (Math.floor(m / 60) * mph + (m % 60)) * spm;
}

/** Rutinas por tiempo: "1:30" -> 90 segundos desde que empiezan; "2" -> 2 minutos (o null). */
export function offSec(at) {
  const m = /^\s*(\d{1,3})(?::(\d{1,2}))?\s*$/.exec(String(at ?? ""));
  return m && Number(m[2] ?? 0) < 60 ? Number(m[1]) * 60 + Number(m[2] ?? 0) : null;
}
export const mmss = sec => `${Math.floor(Math.max(0, sec) / 60)}:${String(Math.floor(Math.max(0, sec) % 60)).padStart(2, "0")}`;
export const isTimer = r => !!r && r.time !== "clock";
/** Lee la hora de un paso según la rutina en la que está. */
export const secIn = (r, at) => (isTimer(r) ? offSec(at) : atSec(at));

/** segundos del día -> "HH:MM" */
export function hhmm(sec) {
  const { spm, mph } = dayCfg();
  const min = Math.floor(mod(sec, dayCfg().spd) / spm);
  return `${String(Math.floor(min / mph)).padStart(2, "0")}:${String(min % mph).padStart(2, "0")}`;
}

/** Salto: hacia atrás o más de 5 minutos. */
export function isJump(dt) {
  return dt < 0 || dt > 5 * dayCfg().spm;
}

/* ------------------------------------------------------------------ */
/*  Datos                                                              */
/* ------------------------------------------------------------------ */

export function normRoute(r, id) {
  if (!r) return null;
  return {
    id, name: r.name || id, mode: ROUTE_MODES.includes(r.mode) ? r.mode : "loop",
    speed: Math.max(1, Number(r.speed) || DEFAULT_SPEED),
    points: (r.points ?? []).map(p => ({ x: Number(p.x) || 0, y: Number(p.y) || 0, wait: Math.max(0, Number(p.wait) || 0) }))
  };
}

export function routesOf(scene) {
  const raw = scene?.flags?.[MODULE_ID]?.routes ?? {};
  return Object.fromEntries(Object.entries(raw).filter(([, r]) => r).map(([id, r]) => [id, normRoute(r, id)]));
}

export function routeOf(scene, id) {
  const r = scene?.flags?.[MODULE_ID]?.routes?.[id];
  return r ? normRoute(r, id) : null;
}

/** Acciones de un paso o evento ({action} o {actions: []}). */
export function actionsOf(x) {
  if (Array.isArray(x?.actions)) return x.actions.filter(a => a?.type);
  return x?.action?.type ? [x.action] : [];
}

function normSteps(list, r = { time: "clock" }) {
  return (list ?? []).map((s, i) => ({ ...s, i, sec: secIn(r, s.at) }))
    .filter(s => s.sec !== null && STEP_TYPES.includes(s.do))
    .sort((a, b) => a.sec - b.sec || a.i - b.i);
}

/** Una rutina de la lista de un token. period: cada cuánto se repite (segundos; Infinity: no se repite). */
function normRoutine(r, i) {
  const out = { id: r.id || `r${i}`, name: r.name || L("AFTI.WAUTO.RoutineN", { n: i + 1 }), time: TIMES.includes(r.time) ? r.time : "clock", end: ENDS.includes(r.end) ? r.end : "loop", next: r.next ?? "" };
  out.length = isTimer(out) ? offSec(r.length) || null : null;
  out.period = !isTimer(out) ? dayCfg().spd : out.end === "loop" && out.length ? out.length : Infinity;
  out.steps = normSteps(r.steps, out);
  return out;
}

/** Las rutinas de un token (puede tener varias), la que sigue ahora y sus interrupciones. */
export function routineOf(doc) {
  const r = doc?.flags?.[MODULE_ID]?.routine;
  if (!r) return null;
  const list = (r.list?.length ? r.list : [{ id: "main", steps: r.steps }]).map(normRoutine);
  const current = list.find(x => x.id === r.current) ?? list[0];
  return { enabled: r.enabled !== false, paused: !!r.paused, pausedReason: r.pausedReason ?? null, list, current, steps: current.steps, alerts: (r.alerts ?? []).filter(a => a?.id), done: r.done ?? [], raw: r };
}

/* En marcha: por dónde va cada token en su rutina por tiempo ({id, t}), adónde lo ha llevado una alarma (spot) y si está haciendo un recado
   (errand). Lo lleva el GM activo en memoria y lo guarda cada poco en la escena: flags.afti-wauto.runs. */
const runs = new Map();
const savedRun = doc => doc?.parent?.flags?.[MODULE_ID]?.runs?.[doc.id];
export function runOf(doc) {
  if (!game.user.isActiveGM) { runs.delete(doc.uuid); return savedRun(doc) ?? { t: 0 }; }
  if (!runs.has(doc.uuid)) runs.set(doc.uuid, foundry.utils.deepClone(savedRun(doc) ?? { t: 0 }));
  return runs.get(doc.uuid);
}
export const runsIn = scene => Object.fromEntries([...scene.tokens].filter(t => runs.has(t.uuid)).map(t => [t.id, runs.get(t.uuid)]).filter(([, r]) => r.id || r.errand));
export const dropRun = doc => runs.delete(doc.uuid);
/** Segundos que lleva en la rutina por tiempo que sigue. */
export const elapsedOf = (doc, r) => { const run = runOf(doc); return run.id === r.id ? Math.max(0, run.t) : 0; };

export function hasRoutine(doc) {
  const r = routineOf(doc);
  return !!r?.enabled && r.steps.length > 0;
}

export function eventsOf(scene) {
  return (scene?.flags?.[MODULE_ID]?.events ?? []).map((e, i) => ({ ...e, i, sec: atSec(e.at) }))
    .filter(e => e.sec !== null).sort((a, b) => a.sec - b.sec || a.i - b.i);
}

/* ------------------------------------------------------------------ */
/*  Rutas                                                              */
/* ------------------------------------------------------------------ */

/** Tramos de la ruta: espera en «a» y viaje hasta «b». */
export function legsOf(route, gridSize = canvas?.grid?.size ?? 100) {
  const P = route?.points ?? [];
  if (P.length < 2) return [];
  const idx = [...P.keys()];
  let seq;
  if (route.mode === "pingpong") seq = [...idx, ...idx.slice(1, -1).reverse(), 0];
  else if (route.mode === "loop") seq = [...idx, 0];
  else seq = idx;
  const pxPerSec = route.speed * gridSize / dayCfg().spm;
  const legs = [];
  for (let i = 0; i < seq.length - 1; i++) {
    const a = P[seq[i]], b = P[seq[i + 1]];
    legs.push({ a, b, wait: a.wait, travel: Math.hypot(b.x - a.x, b.y - a.y) / pxPerSec });
  }
  return legs;
}

const cycleOf = legs => legs.reduce((s, l) => s + l.wait + l.travel, 0);

/** Punto (centro del token) en la ruta tras e segundos desde que empezó. */
export function positionOnRoute(route, e) {
  const P = route?.points ?? [];
  if (!P.length) return null;
  const legs = legsOf(route);
  const C = cycleOf(legs);
  if (!legs.length || C <= 0) return { x: P[0].x, y: P[0].y };
  let t = route.mode === "once" ? Math.max(0, e) : mod(e, C);
  if (route.mode === "once" && t >= C) return { x: P.at(-1).x, y: P.at(-1).y };
  for (const l of legs) {
    if (t < l.wait) return { x: l.a.x, y: l.a.y };
    t -= l.wait;
    if (t < l.travel) {
      const f = t / l.travel;
      return { x: l.a.x + (l.b.x - l.a.x) * f, y: l.a.y + (l.b.y - l.a.y) * f };
    }
    t -= l.travel;
  }
  const last = legs.at(-1).b;
  return { x: last.x, y: last.y };
}

/** Esquinas de la ruta alcanzadas entre e0 (excluido) y e1 (incluido). */
export function cornersBetween(route, e0, e1) {
  const legs = legsOf(route);
  const C = cycleOf(legs);
  if (!legs.length || C <= 0 || e1 <= e0) return [];
  const out = [];
  const k0 = route.mode === "once" ? 0 : Math.floor(e0 / C);
  const k1 = route.mode === "once" ? 0 : Math.min(Math.floor(e1 / C), k0 + 3);
  for (let k = k0; k <= k1; k++) {
    let t = k * C;
    for (const l of legs) {
      t += l.wait + l.travel;
      if (t > e0 && t <= e1) out.push({ x: l.b.x, y: l.b.y });
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/*  Estado en un instante                                              */
/* ------------------------------------------------------------------ */

/** Último paso que cumple el filtro antes de T (si hoy, o en esta vuelta, no hay, el último de la anterior). */
function latest(r, T, filter) {
  const list = r.steps.filter(filter);
  if (!list.length) return null;
  const sod = Number.isFinite(r.period) ? mod(T, r.period) : T;
  const ds = T - sod;
  let found = null;
  for (const s of list) if (s.sec <= sod) found = s;
  if (found) return { step: found, start: ds + found.sec };
  if (isTimer(r) && T < r.period) return null;       // aún no ha llegado el primero
  const last = list.at(-1);
  return { step: last, start: ds - r.period + last.sec };
}

/**
 * Dónde y cómo debería estar un token en el instante T.
 * @returns {{hidden?:boolean, center?:{x,y}, posStep?, start?, elapsed?, route?, label:string}|null}
 */
export function stateAt(token, T = game.time.worldTime) {
  const doc = token?.document ?? token;
  const r = routineOf(doc)?.current;
  if (!r) return null;
  return isTimer(r) ? stateIn(doc, r, elapsedOf(doc, r)) : stateIn(doc, r, T);
}

/** Lo mismo con una rutina concreta. En las que van por tiempo, T son los segundos que lleva. */
export function stateIn(doc, r, T) {
  if (!r.steps.length) return null;
  const st = { label: "" };
  const vis = latest(r, T, s => s.do === "show" || s.do === "hide");
  if (vis) st.hidden = vis.step.do === "hide";
  const pos = latest(r, T, s => ["moveTo", "patrol", "alert"].includes(s.do));
  if (pos) {
    st.posStep = pos.step;
    st.start = pos.start;
    if (pos.step.do === "moveTo" && pos.step.point) {
      st.center = { x: Number(pos.step.point.x), y: Number(pos.step.point.y) };
      st.label = L("AFTI.WAUTO.Label.moveTo", { at: pos.step.at });
    } else if (pos.step.do === "alert") {
      const { spot } = runOf(doc);
      if (spot) st.center = { x: spot.x, y: spot.y };
      st.label = L("AFTI.WAUTO.Label.alert");
    } else if (pos.step.do === "patrol") {
      const route = routeOf(doc.parent, pos.step.route);
      if (route?.points.length) {
        let e = T - pos.start;
        const until = pos.step.until ? secIn(r, pos.step.until) : null;
        if (until !== null) {
          const win = isTimer(r) ? Math.max(0, until - pos.step.sec) : mod(until - pos.step.sec, r.period) || r.period;
          if (e >= win) st.ended = true;
          e = Math.min(e, win);
        }
        st.route = route;
        st.elapsed = e;
        st.center = positionOnRoute(route, e);
        st.label = L(st.ended ? "AFTI.WAUTO.Label.patrolEnded" : "AFTI.WAUTO.Label.patrol", { route: route.name, until: pos.step.until || "—" });
      }
    }
  }
  if (st.hidden) st.label = `${L("AFTI.WAUTO.Label.hidden")}${st.label ? ` · ${st.label}` : ""}`;
  if (isTimer(r)) st.label = `${r.name} ${mmss(Number.isFinite(r.period) ? mod(T, r.period) : T)}${st.label ? ` · ${st.label}` : ""}`;
  return st;
}

/** Pasos (o eventos) cuya hora cae en (T0, T1]. Como mucho, un día (o una vuelta). */
export function crossed(steps, T0, T1, period = dayCfg().spd) {
  if (!(T1 > T0)) return [];
  if (!Number.isFinite(period)) return steps.filter(s => s.sec > T0 && s.sec <= T1).map(s => ({ step: s, time: s.sec }));
  const from = Math.max(T0, T1 - period);
  const out = [];
  for (let ds = from - mod(from, period); ds <= T1; ds += period) {
    for (const s of steps) {
      const t = ds + s.sec;
      if (t > from && t <= T1) out.push({ step: s, time: t });
    }
  }
  return out.sort((a, b) => a.time - b.time);
}

/**
 * Camino (centros) para pasar de T0 a T1 animando: esquinas de la ruta y destino.
 * Si el paso de posición cambió entre medias, se empieza por el inicio de la nueva ruta.
 */
export function pathBetween(token, T0, T1, r = null) {
  const doc = token?.document ?? token;
  const b = r ? stateIn(doc, r, T1) : stateAt(doc, T1);
  if (!b?.center) return [];
  if (b.posStep?.do !== "patrol" || !b.route) return [b.center];
  if (b.start > T0) {
    const first = b.route.points[0];
    return [{ x: first.x, y: first.y }, ...cornersBetween(b.route, 0, b.elapsed), b.center];
  }
  const e0 = Math.max(0, b.elapsed - (T1 - T0));
  return [...cornersBetween(b.route, e0, b.elapsed), b.center];
}

/** Centro -> esquina superior izquierda del token. */
export function topLeft(doc, center) {
  const gs = doc.parent?.grid?.size ?? canvas.grid.size;
  return { x: Math.round(center.x - (doc.width * gs) / 2), y: Math.round(center.y - (doc.height * gs) / 2) };
}

export function centerOf(doc) {
  const gs = doc.parent?.grid?.size ?? canvas.grid.size;
  return { x: doc.x + (doc.width * gs) / 2, y: doc.y + (doc.height * gs) / 2 };
}

/** Línea temporal de la escena: [{time, token?, step?, event?}] entre from y to. */
export function preview(scene = canvas.scene, from = null, to = null) {
  from ??= dayStart(game.time.worldTime);
  to ??= from + dayCfg().spd;
  const out = [];
  for (const t of scene?.tokens ?? []) {
    const r = routineOf(t);
    if (!r?.enabled || isTimer(r.current)) continue;       // las que van por tiempo no tienen hora
    for (const c of crossedRange(r.steps, from, to)) out.push({ time: c.time, token: t, step: c.step });
  }
  for (const c of crossedRange(eventsOf(scene), from, to)) out.push({ time: c.time, event: c.step });
  return out.sort((a, b) => a.time - b.time);
}

/** Como crossed, pero para rangos de varios días e incluyendo «from». */
function crossedRange(steps, from, to) {
  const { spd } = dayCfg();
  const out = [];
  for (let ds = dayStart(from); ds <= to; ds += spd) {
    for (const s of steps) {
      const t = ds + s.sec;
      if (t >= from && t < to) out.push({ step: s, time: t });
    }
  }
  return out;
}

export function stepText(step) {
  const esc = AFTI.core.utils.escape;
  switch (step.do) {
    case "show": return L("AFTI.WAUTO.Do.show");
    case "hide": return L("AFTI.WAUTO.Do.hide");
    case "alert": return L("AFTI.WAUTO.Do.alert");
    case "moveTo": return `${L("AFTI.WAUTO.Do.moveTo")} (${Math.round(step.point?.x ?? 0)}, ${Math.round(step.point?.y ?? 0)})`;
    case "patrol": return `${L("AFTI.WAUTO.Do.patrol")}: ${esc(step.routeName ?? step.route ?? "?")}${step.until ? ` → ${step.until}` : ""}`;
    case "action": return `${L("AFTI.WAUTO.Do.action")}: ${actionsOf(step).map(a => esc(a.type)).join(", ") || "—"}`;
    default: return step.do;
  }
}
