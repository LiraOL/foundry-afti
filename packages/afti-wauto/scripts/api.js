export const MODULE_ID = "afti-wauto";
export const stamp = () => ({ afti: { source: MODULE_ID } });       // uno nuevo cada vez: Foundry escribe en el objeto que recibe
export const STEP_TYPES = ["show", "hide", "moveTo", "patrol", "action"];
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

function normSteps(list) {
  return (list ?? []).map((s, i) => ({ ...s, i, sec: atSec(s.at) }))
    .filter(s => s.sec !== null && STEP_TYPES.includes(s.do))
    .sort((a, b) => a.sec - b.sec || a.i - b.i);
}

export function routineOf(doc) {
  const r = doc?.flags?.[MODULE_ID]?.routine;
  if (!r) return null;
  return { enabled: r.enabled !== false, paused: !!r.paused, pausedReason: r.pausedReason ?? null, steps: normSteps(r.steps), raw: r };
}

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

/** Último paso que cumple el filtro antes de T (si hoy no hay, el último de ayer). */
function latest(steps, T, filter) {
  const list = steps.filter(filter);
  if (!list.length) return null;
  const sod = secOfDay(T);
  const ds = T - sod;
  let found = null;
  for (const s of list) if (s.sec <= sod) found = s;
  if (found) return { step: found, start: ds + found.sec };
  const last = list.at(-1);
  return { step: last, start: ds - dayCfg().spd + last.sec };
}

/**
 * Dónde y cómo debería estar un token en el instante T.
 * @returns {{hidden?:boolean, center?:{x,y}, posStep?, start?, elapsed?, route?, label:string}|null}
 */
export function stateAt(token, T = game.time.worldTime) {
  const doc = token?.document ?? token;
  const r = routineOf(doc);
  if (!r?.steps.length) return null;
  const st = { label: "" };
  const vis = latest(r.steps, T, s => s.do === "show" || s.do === "hide");
  if (vis) st.hidden = vis.step.do === "hide";
  const pos = latest(r.steps, T, s => s.do === "moveTo" || s.do === "patrol");
  if (pos) {
    st.posStep = pos.step;
    st.start = pos.start;
    if (pos.step.do === "moveTo" && pos.step.point) {
      st.center = { x: Number(pos.step.point.x), y: Number(pos.step.point.y) };
      st.label = L("AFTI.WAUTO.Label.moveTo", { at: pos.step.at });
    } else if (pos.step.do === "patrol") {
      const route = routeOf(doc.parent, pos.step.route);
      if (route?.points.length) {
        let e = T - pos.start;
        const until = atSec(pos.step.until);
        if (until !== null) {
          const win = mod(until - pos.step.sec, dayCfg().spd) || dayCfg().spd;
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
  return st;
}

/** Pasos (o eventos) cuya hora cae en (T0, T1]. Como mucho, un día. */
export function crossed(steps, T0, T1) {
  if (!(T1 > T0)) return [];
  const { spd } = dayCfg();
  const from = Math.max(T0, T1 - spd);
  const out = [];
  for (let ds = dayStart(from); ds <= T1; ds += spd) {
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
export function pathBetween(token, T0, T1) {
  const doc = token?.document ?? token;
  const b = stateAt(doc, T1);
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
    if (!r?.enabled) continue;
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
    case "moveTo": return `${L("AFTI.WAUTO.Do.moveTo")} (${Math.round(step.point?.x ?? 0)}, ${Math.round(step.point?.y ?? 0)})`;
    case "patrol": return `${L("AFTI.WAUTO.Do.patrol")}: ${esc(step.routeName ?? step.route ?? "?")}${step.until ? ` → ${step.until}` : ""}`;
    case "action": return `${L("AFTI.WAUTO.Do.action")}: ${actionsOf(step).map(a => esc(a.type)).join(", ") || "—"}`;
    default: return step.do;
  }
}
