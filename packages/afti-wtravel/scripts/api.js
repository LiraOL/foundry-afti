export const MODULE_ID = "afti-wtravel";
export const PACES = ["slow", "normal", "fast"];
/** Millas por jornada (8 horas) según el Manual del Jugador. */
export const PACE_MI_PER_DAY = { slow: 18, normal: 24, fast: 30 };
export const TERRAINS = ["road", "forest", "hills", "mountain", "swamp", "desert"];
export const DEFAULT_TERRAIN = { road: 1, forest: 0.75, hills: 0.75, mountain: 0.5, swamp: 0.5, desert: 0.75 };
/** Cuánto frena cada clima (con intensidad máxima). */
export const WEATHER_MULT = { clear: 1, fog: 0.85, rain: 0.9, storm: 0.7, snow: 0.7 };
export const KM_PER_MI = 1.609344;
const stamp = () => ({ afti: { source: MODULE_ID } });       // uno nuevo cada vez: Foundry escribe en el objeto que recibe
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));

export const setting = key => game.settings.get(MODULE_ID, key);

export function journey() {
  const j = setting("journey");
  return j?.status ? foundry.utils.deepClone(j) : null;
}

export async function save(j) {
  await game.settings.set(MODULE_ID, "journey", j ?? {});
  return j;
}

/** Edición de reglas: la de dnd5e (legacy = 2014). */
export function rules() {
  try { return game.settings.get("dnd5e", "rulesVersion") === "legacy" ? "2014" : "2024"; } catch { return "2024"; }
}

export function terrainMult(terrain) {
  const t = { ...DEFAULT_TERRAIN, ...(setting("terrain") ?? {}) };
  const v = Number(t[terrain]);
  return Number.isFinite(v) && v > 0 ? v : 1;
}

/** Clima exterior (global) de W.Weather y su efecto en la velocidad. */
export function weather() {
  if (!AFTI.core.has("afti-wweather")) return { type: "clear", intensity: 0, mult: 1 };
  const w = AFTI.wweather.state().global ?? { type: "clear", intensity: 0 };
  const base = WEATHER_MULT[w.type] ?? 1;
  const intensity = Math.clamp(Number(w.intensity ?? 0.5), 0, 1);
  return { type: w.type, intensity, mult: 1 - (1 - base) * (0.5 + 0.5 * intensity) };
}

/** Distancia por hora en la unidad del viaje (sin modificadores). */
export function basePerHour(pace, unit) {
  const mi = (PACE_MI_PER_DAY[pace] ?? 24) / 8;
  return unit === "km" ? mi * KM_PER_MI : mi;
}

export function perHour(j) {
  return basePerHour(j.pace, j.unit) * terrainMult(j.terrain) * weather().mult;
}

export const fmt = (n, digits = 1) => {
  const v = Math.round(n * 10 ** digits) / 10 ** digits;
  return v.toLocaleString(game.i18n.lang, { maximumFractionDigits: digits });
};

/** Estimación: horas de marcha, días y hora de llegada aproximada. */
export function eta(j = journey()) {
  if (!j) return null;
  const speed = perHour(j);
  const remaining = Math.max(0, j.distance - (j.progress ?? 0));
  const hours = speed > 0 ? remaining / speed : Infinity;
  const hpd = Math.max(1, Number(j.hoursPerDay) || 8);
  const leftToday = Math.max(0, hpd - (j.hoursToday ?? 0));
  const extraDays = hours <= leftToday ? 0 : Math.ceil((hours - leftToday) / hpd);
  return { speed, perDay: speed * hpd, remaining, hours, days: extraDays + (j.status === "planned" ? 1 : 0), totalDays: Math.ceil((j.distance / speed) / hpd) };
}

/* ------------------------------------------------------------------ */
/*  Provisiones                                                        */
/* ------------------------------------------------------------------ */

function matches(item, ids) {
  const names = ids.map(s => String(s).trim().toLowerCase()).filter(Boolean);
  const n = item.name.toLowerCase();
  const ident = String(item.system?.identifier ?? "").toLowerCase();
  return names.some(s => n === s || n.startsWith(`${s} `) || n.startsWith(`${s} (`) || ident === s);
}

/** Cuántas raciones o agua le quedan a un actor. */
export function supply(actor, kind) {
  const ids = setting(kind === "water" ? "waterIds" : "rationIds") ?? [];
  let total = 0;
  for (const item of actor.items) {
    if (!matches(item, ids)) continue;
    const uses = item.system?.uses;
    total += uses?.max ? Math.max(0, (Number(uses.max) || 0) - (Number(uses.spent) || 0)) * Math.max(1, item.system.quantity ?? 1)
      : Math.max(0, Number(item.system?.quantity ?? 1));
  }
  return total;
}

/** Gasta una unidad (usos si los tiene; si no, cantidad). Devuelve false si no hay. */
async function consumeOne(actor, kind) {
  const ids = setting(kind === "water" ? "waterIds" : "rationIds") ?? [];
  const items = actor.items.filter(i => matches(i, ids));
  for (const item of items) {
    const uses = item.system?.uses;
    if (uses?.max && (Number(uses.max) - (Number(uses.spent) || 0)) > 0) {
      await item.update({ "system.uses.spent": (Number(uses.spent) || 0) + 1 }, stamp());
      return true;
    }
    const q = Number(item.system?.quantity ?? 0);
    if (!uses?.max && q > 0) {
      await item.update({ "system.quantity": q - 1 }, stamp());
      return true;
    }
  }
  return false;
}

/** Gasto diario: 1 ración (y 1 de agua si está activado) por viajero. */
export async function consumeDay(j) {
  const lines = [];
  const missing = [];
  for (const uuid of j.travellers ?? []) {
    const actor = await fromUuid(uuid);
    if (!actor) continue;
    const food = await consumeOne(actor, "food");
    const water = setting("consumeWater") ? await consumeOne(actor, "water") : null;
    lines.push({ name: actor.name, food, water, left: supply(actor, "food") });
    if (!food || water === false) missing.push(actor);
  }
  return { lines, missing };
}

/* ------------------------------------------------------------------ */
/*  Avance (solo GM)                                                   */
/* ------------------------------------------------------------------ */

let busy = false;
let autoRun = false;
let stopRequested = false;

export const isBusy = () => busy;
export const isAuto = () => autoRun;

function whisperGM(content) {
  return ChatMessage.create({ content, whisper: AFTI.core.utils.gmIds(), speaker: { alias: L("AFTI.WTRAVEL.Title") } });
}

function publicMsg(content) {
  return ChatMessage.create({ content, speaker: { alias: L("AFTI.WTRAVEL.Title") } });
}

/** Empieza un día de viaje: gasto de provisiones y aviso. */
async function startDay(j) {
  j.day = (j.day ?? 0) + 1;
  j.hoursToday = 0;
  const { lines, missing } = await consumeDay(j);
  const esc = AFTI.core.utils.escape;
  const rows = lines.map(l => `<li><strong>${esc(l.name)}</strong>: ${l.food ? L("AFTI.WTRAVEL.Ate") : `<span class="afti-wtravel-bad">${L("AFTI.WTRAVEL.NoFood")}</span>`}${l.water === null ? "" : ` · ${l.water ? L("AFTI.WTRAVEL.Drank") : `<span class="afti-wtravel-bad">${L("AFTI.WTRAVEL.NoWater")}</span>`}`} <span class="afti-muted">(${L("AFTI.WTRAVEL.RationsLeft", { n: l.left })})</span></li>`).join("");
  await publicMsg(`<div class="afti-wtravel-msg"><i class="fa-solid fa-sun"></i> <strong>${L("AFTI.WTRAVEL.DayN", { n: j.day })}</strong> — ${esc(j.from)} → ${esc(j.to)}
    <br>${fmt(j.progress)} / ${fmt(j.distance)} ${j.unit}<ul>${rows}</ul></div>`);
  if (missing.length) ui.notifications.warn(L("AFTI.WTRAVEL.MissingWarn", { names: missing.map(a => a.name).join(", ") }));
  j.log = [...(j.log ?? []), { day: j.day, time: game.time.worldTime, text: L("AFTI.WTRAVEL.LogDay", { n: j.day }) }].slice(-60);
  Hooks.callAll("afti.wtravel.day", j, j.day, { lines, missing });
}

/** Acampa: el reloj salta a la hora de salida del día siguiente. */
async function camp(j) {
  const depart = setting("departHour") || "08:00";
  await save(j);
  await AFTI.wclock.setTime(depart);
  j.log = [...(j.log ?? []), { day: j.day, time: game.time.worldTime, text: L("AFTI.WTRAVEL.LogCamp") }].slice(-60);
}

async function checkEncounter(j) {
  const chance = Math.clamp(Number(setting("encounterChance")) || 0, 0, 100);
  const roll = await new Roll("1d100").evaluate();
  const hit = roll.total <= chance;
  const table = j.encounterTable ? await fromUuid(j.encounterTable).catch(() => null) : null;
  if (!hit) {
    await whisperGM(`<i class="fa-solid fa-dice-d20"></i> ${L("AFTI.WTRAVEL.CheckNothing", { roll: roll.total, chance })}`);
    return null;
  }
  let draw = null;
  if (table) draw = await table.draw({ messageMode: "gm" });
  await whisperGM(`<i class="fa-solid fa-skull-crossbones"></i> <strong>${L("AFTI.WTRAVEL.Encounter")}</strong> (${roll.total} ≤ ${chance})${table ? "" : `<br>${L("AFTI.WTRAVEL.NoTable")}`}`);
  j.status = "paused";
  j.log = [...(j.log ?? []), { day: j.day, time: game.time.worldTime, text: L("AFTI.WTRAVEL.LogEncounter") }].slice(-60);
  Hooks.callAll("afti.wtravel.encounter", j, { roll: roll.total, results: draw?.results ?? [], table });
  return draw ?? { roll };
}

async function arrive(j) {
  j.status = "done";
  j.progress = j.distance;
  j.arrivedAt = game.time.worldTime;
  j.log = [...(j.log ?? []), { day: j.day, time: game.time.worldTime, text: L("AFTI.WTRAVEL.LogArrived") }].slice(-60);
  await save(j);
  await publicMsg(`<div class="afti-wtravel-msg"><i class="fa-solid fa-flag-checkered"></i> ${L("AFTI.WTRAVEL.Arrived", { to: AFTI.core.utils.escape(j.to), days: j.day })}</div>`);
  Hooks.callAll("afti.wtravel.arrived", j);
}

/**
 * Avanza el viaje h horas de marcha (acampa y empieza días cuando toca).
 * Se para al llegar, con un encuentro o si alguien pausa el viaje.
 */
export async function stepHours(h = 1) {
  if (!game.user.isGM) throw new Error(L("AFTI.CORE.OnlyGM"));
  if (busy) return journey();
  busy = true;
  stopRequested = false;
  try {
    let j = journey();
    if (!j || j.status === "done") return j;
    if (j.status === "planned" || j.status === "paused") j.status = "travelling";
    const hpd = Math.max(1, Number(j.hoursPerDay) || 8);
    const every = Math.max(0, Number(j.encounterEveryHours) || 0);
    if (!j.day) await startDay(j);
    for (let i = 0; i < h; i++) {
      if (stopRequested) { j.status = "paused"; break; }
      if (j.status !== "travelling") break;
      if (j.hoursToday >= hpd) {
        await camp(j);
        await startDay(j);
      }
      const speed = perHour(j);
      const remaining = j.distance - j.progress;
      const frac = speed > 0 ? Math.min(1, remaining / speed) : 1;
      await save(j);
      await AFTI.wclock.advance(Math.round(AFTI.wclock.hours(frac)));
      j.progress = Math.min(j.distance, j.progress + speed * frac);
      j.hoursToday += frac;
      j.hoursTotal = (j.hoursTotal ?? 0) + frac;
      if (j.progress >= j.distance - 1e-6) { await arrive(j); return j; }
      if (every && Math.floor(j.hoursTotal / every) > Math.floor((j.hoursTotal - frac) / every)) {
        const enc = await checkEncounter(j);
        if (enc) break;
      }
    }
    await save(j);
    return j;
  } finally {
    busy = false;
  }
}

/** Avanza hasta el final de la jornada de hoy. */
export async function stepDay() {
  const j = journey();
  if (!j) return null;
  const hpd = Math.max(1, Number(j.hoursPerDay) || 8);
  const left = j.day ? Math.max(0, hpd - (j.hoursToday ?? 0)) : hpd;
  return stepHours(Math.max(1, Math.ceil(left)));
}

/** Viaje automático: una hora cada poco, hasta llegar, un encuentro o «parar». */
export async function auto(onStep) {
  if (autoRun) return;
  autoRun = true;
  try {
    while (autoRun) {
      const j = await stepHours(1);
      onStep?.(j);
      if (!j || j.status !== "travelling") break;
      await AFTI.core.utils.sleep(350);
    }
  } finally {
    autoRun = false;
    onStep?.(journey());
  }
}

export function stopAuto() { autoRun = false; }

export async function pause() {
  stopAuto();
  if (busy) stopRequested = true;
  const j = journey();
  if (j && j.status === "travelling") { j.status = "paused"; await save(j); }
  return j;
}

/** Crea (o sustituye) el viaje planificado. */
export async function plan(data = {}) {
  if (!game.user.isGM) throw new Error(L("AFTI.CORE.OnlyGM"));
  const unit = data.unit === "mi" || data.unit === "km" ? data.unit : setting("unit");
  const j = {
    status: "planned",
    from: String(data.from ?? "").trim() || "?",
    to: String(data.to ?? "").trim() || "?",
    distance: Math.max(0.1, Number(data.distance) || 1),
    unit,
    pace: PACES.includes(data.pace) ? data.pace : "normal",
    terrain: TERRAINS.includes(data.terrain) ? data.terrain : "road",
    travellers: (data.travellers ?? AFTI.core.utils.party().map(a => a.uuid)).map(a => a.uuid ?? a),
    progress: 0,
    hoursPerDay: Math.clamp(Number(data.hoursPerDay) || 8, 1, 24),
    encounterTable: data.encounterTable || (setting("tables") ?? {})[data.terrain] || null,
    encounterEveryHours: Math.max(0, Number(data.encounterEveryHours ?? 4)),
    day: 0, hoursToday: 0, hoursTotal: 0, log: [], plannedAt: game.time.worldTime
  };
  if (j.encounterTable) {
    const tables = { ...(setting("tables") ?? {}), [j.terrain]: j.encounterTable };
    await game.settings.set(MODULE_ID, "tables", tables);
  }
  return save(j);
}

export async function start() {
  const j = journey();
  if (!j) return null;
  if (j.status === "planned" || j.status === "paused") {
    j.status = "travelling";
    await save(j);
  }
  return j;
}

export async function clear() {
  stopAuto();
  return save({});
}

/** Cambia el ritmo o el terreno a mitad de viaje. */
export async function setOption(key, value) {
  const j = journey();
  if (!j) return null;
  if (key === "pace" && PACES.includes(value)) j.pace = value;
  if (key === "terrain" && TERRAINS.includes(value)) j.terrain = value;
  return save(j);
}
