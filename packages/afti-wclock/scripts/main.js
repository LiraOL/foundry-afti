import { ClockWidget, widgetMode } from "./apps/widget.js";
import { rest, restDialog, restMinutes, registerRestEffects } from "./apps/rest.js";
import { dateDialog, dateToTime } from "./apps/date.js";

const MODULE_ID = "afti-wclock";
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const get = k => game.settings.get(MODULE_ID, k);
const PHASES = ["dawn", "day", "dusk", "night"];
export const PHASE_ICONS = { dawn: "fa-solid fa-cloud-sun", day: "fa-solid fa-sun", dusk: "fa-solid fa-cloud-moon", night: "fa-solid fa-moon" };
/** Lo que puede ver cada jugador: todo · hora y fecha con interrogantes · también la fase · solo la fase · nada. */
export const VIEWS = ["full", "unknown", "lost", "phase", "none"];
let widget = null;
let timer = null;

function registerSettings() {
  const reg = (key, data) => game.settings.register(MODULE_ID, key, {
    name: `AFTI.WCLOCK.Settings.${key}.name`, hint: `AFTI.WCLOCK.Settings.${key}.hint`, ...data
  });
  reg("mode", {
    scope: "world", config: true, type: String, default: "manual",
    choices: { manual: "AFTI.WCLOCK.Mode.manual", turn: "AFTI.WCLOCK.Mode.turn", realtime: "AFTI.WCLOCK.Mode.realtime" },
    onChange: () => { syncRealtime(); widget?.render(); }
  });
  reg("rate", { scope: "world", config: true, type: Number, default: 1, range: { min: 0.1, max: 120, step: 0.1 }, onChange: () => refreshAll() });
  reg("pauseWithGame", { scope: "world", config: true, type: Boolean, default: true, onChange: () => refreshAll() });
  reg("pauseInCombat", { scope: "world", config: true, type: Boolean, default: true, onChange: () => refreshAll() });
  reg("tickSeconds", { scope: "world", config: true, type: Number, default: 10, range: { min: 1, max: 60, step: 1 }, onChange: () => syncRealtime(true) });
  reg("phases", { scope: "world", config: false, type: Object, default: { dawn: 6, day: 8, dusk: 19, night: 21 } });
  reg("playerView", {
    scope: "world", config: true, type: String, default: "full",
    choices: Object.fromEntries(VIEWS.map(v => [v, `AFTI.WCLOCK.View.${v}`])),
    onChange: () => showWidget()
  });
  reg("playerViews", { scope: "world", config: false, type: Object, default: {}, onChange: () => { showWidget(); refreshAll(); } });   // { id de usuario: vista }
  reg("widget", {
    scope: "client", player: true, config: true, type: String, default: "always",
    choices: { always: "AFTI.WCLOCK.Widget.always", change: "AFTI.WCLOCK.Widget.change", never: "AFTI.WCLOCK.Widget.never" },
    onChange: () => showWidget()
  });
  reg("showWidget", { scope: "client", config: false, type: Boolean, default: true });   // antiguo
  reg("widgetCollapsed", { scope: "client", config: false, type: Boolean, default: false });
  reg("widgetPosition", { scope: "client", config: false, type: Object, default: { top: 8, right: 330 } });
  reg("restEffects", { scope: "world", config: true, type: Boolean, default: true });
  game.settings.register(MODULE_ID, "restPrefs", { scope: "client", config: false, type: Object, default: { hitDice: true, advance: true } });
  game.settings.register(MODULE_ID, "running", { scope: "world", config: false, type: Boolean, default: false, onChange: () => { syncRealtime(); refreshAll(); } });
}

/** Vuelve a dibujar el widget y la sección de W.Control. */
function refreshAll() {
  widget?.refresh();
  Hooks.callAll("afti.wclock.state");
}

/* ------------------------------------------------------------------ */
/*  Cálculo                                                            */
/* ------------------------------------------------------------------ */

function dayConfig() {
  const d = game.time.calendar?.days ?? {};
  const spm = d.secondsPerMinute ?? 60, mph = d.minutesPerHour ?? 60, hpd = d.hoursPerDay ?? 24;
  return { spm, mph, hpd, sph: spm * mph, spd: spm * mph * hpd };
}

/** Hora decimal del día (0..hoursPerDay). */
function hourOf(worldTime) {
  const { sph, spd } = dayConfig();
  const s = ((worldTime % spd) + spd) % spd;
  return s / sph;
}

function phaseAt(worldTime = game.time.worldTime) {
  const p = get("phases");
  const h = hourOf(worldTime);
  if (h >= p.night || h < p.dawn) return "night";
  if (h >= p.dusk) return "dusk";
  if (h >= p.day) return "day";
  return "dawn";
}

/** 0 = noche cerrada … 1 = mediodía. */
function daylight(worldTime = game.time.worldTime) {
  const p = get("phases");
  const h = hourOf(worldTime);
  if (h <= p.dawn || h >= p.night) return 0;
  return Math.clamp(Math.sin(Math.PI * (h - p.dawn) / (p.night - p.dawn)), 0, 1);
}

/** Dirección en la que viaja la luz del sol sobre el mapa (grados, 0 = este, 90 = sur). */
function sunAngle(worldTime = game.time.worldTime) {
  const p = get("phases");
  const h = hourOf(worldTime);
  const t = Math.clamp((h - p.dawn) / (p.night - p.dawn), 0, 1);
  return (180 + 180 * t) % 360;
}

function now(worldTime = game.time.worldTime) {
  const cal = game.time.calendar;
  const c = cal.timeToComponents(worldTime);
  const month = cal.months?.values?.[c.month];
  const weekday = cal.days?.values?.[c.dayOfWeek];
  return {
    worldTime, year: c.year, displayYear: c.year + (cal.years?.yearZero ?? 0), month: c.month, day: c.dayOfMonth + 1, dayOfYear: c.day,
    hour: c.hour, minute: c.minute, second: c.second,
    monthName: month ? game.i18n.localize(month.name) : "", weekday: weekday ? game.i18n.localize(weekday.name) : "",
    phase: phaseAt(worldTime), daylight: daylight(worldTime)
  };
}

function timeText(n = now()) {
  return `${String(n.hour).padStart(2, "0")}:${String(n.minute).padStart(2, "0")}`;
}
function dateText(n = now()) {
  return L("AFTI.WCLOCK.DateFormat", { weekday: n.weekday, day: n.day, month: n.monthName, year: n.displayYear });
}

/** Lo que ve del reloj una persona: lo que el GM le haya puesto o, si no, lo de todos. Los GM lo ven todo. */
function viewOf(user = game.user) {
  if (user.isGM) return "full";
  const own = get("playerViews")?.[user.id];
  return VIEWS.includes(own) ? own : get("playerView");
}
/** Hora y fecha tal como las ve esta persona. */
const shownTime = (n = now()) => (viewOf() === "full" ? timeText(n) : "??:??");
const shownDate = (n = now()) => (viewOf() === "full" ? dateText(n) : L("AFTI.WCLOCK.DateUnknown"));

/** Ventana del GM: qué ve del reloj cada jugador. */
async function viewsDialog() {
  if (!game.user.isGM) return;
  const esc = AFTI.core.utils.escape, mine = get("playerViews") ?? {}, all = get("playerView");
  const options = (sel, first = "") => first + VIEWS.map(v => `<option value="${v}" ${v === sel ? "selected" : ""}>${L(`AFTI.WCLOCK.View.${v}`)}</option>`).join("");
  const rows = game.users.filter(u => !u.isGM).map(u => `<div class="form-group"><label><i class="fa-solid fa-circle" style="color:${u.color}"></i> ${esc(u.name)}${u.character ? ` <span class="afti-muted">${esc(u.character.name)}</span>` : ""}</label>
    <div class="form-fields"><select name="${u.id}">${options(mine[u.id], `<option value="">${L("AFTI.WCLOCK.View.default")}</option>`)}</select></div></div>`).join("");
  const data = await foundry.applications.api.DialogV2.prompt({
    window: { title: L("AFTI.WCLOCK.Views"), icon: "fa-solid fa-eye" }, classes: ["afti-app"], position: { width: 480 }, rejectClose: false,
    content: `<div class="form-group"><label><strong>${L("AFTI.WCLOCK.ViewAll")}</strong></label><div class="form-fields"><select name="all">${options(all)}</select></div></div><hr>${rows || `<p class="afti-muted">${L("AFTI.WCLOCK.NoPlayers")}</p>`}`,
    ok: { label: L("AFTI.CORE.Save"), icon: "fa-solid fa-check", callback: (ev, button) => new foundry.applications.ux.FormDataExtended(button.form).object }
  });
  if (!data) return;
  const { all: common, ...each } = data;
  await game.settings.set(MODULE_ID, "playerView", common);
  return game.settings.set(MODULE_ID, "playerViews", Object.fromEntries(Object.entries(each).filter(([, v]) => v)));
}

/* ------------------------------------------------------------------ */
/*  Acciones (GM)                                                      */
/* ------------------------------------------------------------------ */

async function advance(seconds, options = {}) {
  if (!game.user.isGM) return ui.notifications.warn(L("AFTI.CORE.OnlyGM"));
  if (!seconds) return;
  return game.time.advance(seconds, { afti: { source: MODULE_ID }, ...options });
}

/** Avanza hasta la próxima vez que sea esa hora. */
async function setTime(hhmm) {
  const target = AFTI.core.time.parse(hhmm);
  if (target === null) return ui.notifications.warn(L("AFTI.WCLOCK.BadTime"));
  const { spm, mph, hpd } = dayConfig();
  const n = now();
  const cur = n.hour * mph + n.minute;
  const perDay = hpd * mph;
  let delta = (target - cur + perDay) % perDay;
  const seconds = delta * spm - n.second;
  return advance(seconds > 0 ? seconds : seconds + perDay * spm);
}

/** Pone una fecha: {year, month (desde 0), day (desde 1), hour, minute}. Lo que falte se queda como está. */
async function setDate(date = {}) {
  const n = now();
  return advance(dateToTime({ year: n.displayYear, month: n.month, day: n.day, hour: n.hour, minute: n.minute, ...date }) - game.time.worldTime);
}

const minutes = m => m * dayConfig().spm;
const hours = h => h * dayConfig().sph;

async function start() {
  if (!game.user.isGM) return;
  if (get("mode") !== "realtime") await game.settings.set(MODULE_ID, "mode", "realtime");
  await game.settings.set(MODULE_ID, "running", true);
}
async function stop() {
  if (!game.user.isGM) return;
  await game.settings.set(MODULE_ID, "running", false);
}

/** Por qué el tiempo real no avanza ahora: "game" (pausa), "combat" o null. */
function pausedReason() {
  if (get("pauseWithGame") && game.paused) return "game";
  if (get("pauseInCombat") && game.combats?.some(c => c.started)) return "combat";
  return null;
}

/** Tiempo real: solo en el GM activo; se detiene con la pausa y en combate (si así se elige). */
function syncRealtime(restart = false) {
  const should = game.ready && game.user.isActiveGM && get("mode") === "realtime" && get("running");
  if (restart && timer) { clearInterval(timer); timer = null; }
  if (should && !timer) {
    const tick = get("tickSeconds");
    timer = setInterval(() => {
      if (!game.user.isActiveGM) { clearInterval(timer); timer = null; return; }
      if (pausedReason()) return;
      game.time.advance(get("rate") * tick, { afti: { source: MODULE_ID, realtime: true } });
    }, tick * 1000);
  } else if (!should && timer) {
    clearInterval(timer);
    timer = null;
  }
}

/* ------------------------------------------------------------------ */
/*  Hooks derivados                                                    */
/* ------------------------------------------------------------------ */

function onUpdateWorldTime(worldTime, dt, options = {}) {
  const prev = worldTime - dt;
  const a = now(prev), b = now(worldTime);
  Hooks.callAll("afti.wclock.tick", b, dt);
  const big = dt < 0 || dt > minutes(5);
  const dayChanged = a.year !== b.year || a.dayOfYear !== b.dayOfYear;
  if (big) {
    Hooks.callAll("afti.wclock.jump", b, dt);
    if (a.phase !== b.phase || dayChanged) Hooks.callAll("afti.wclock.phase", b.phase, a.phase, b);
    if (dayChanged) Hooks.callAll("afti.wclock.day", b);
  } else {
    if (a.minute !== b.minute || a.hour !== b.hour || dayChanged) Hooks.callAll("afti.wclock.minute", b);
    if (a.hour !== b.hour || dayChanged) Hooks.callAll("afti.wclock.hour", b);
    if (a.phase !== b.phase) Hooks.callAll("afti.wclock.phase", b.phase, a.phase, b);
    if (dayChanged) Hooks.callAll("afti.wclock.day", b);
  }
  // Cambio notable (saltos, cambio de hora o de fase): el widget se despliega un momento.
  const realtime = !!options?.afti?.realtime;
  const notable = dt < 0 || (!realtime && dt >= minutes(1)) || a.hour !== b.hour || a.phase !== b.phase;
  // A quien no puede ver la hora no se le avisa de que ha cambiado: sería una pista.
  const view = viewOf();
  if (view === "full" ? notable : view !== "lost" && a.phase !== b.phase) widget?.flash();
  else widget?.refresh();
}

function showWidget() {
  const hidden = widgetMode() === "never" || viewOf() === "none";
  if (hidden) return widget?.close();
  widget ??= new ClockWidget();
  widget.render({ force: true });
}

/* ------------------------------------------------------------------ */

function createApi() {
  return {
    now, phaseAt, daylight, sunAngle, advance, setTime, setDate, start, stop, minutes, hours,
    rest, restDialog, restMinutes, dateDialog,
    timeText, dateText, shownTime, shownDate, viewOf, viewsDialog, PHASES, PHASE_ICONS,
    isRunning: () => get("mode") === "realtime" && get("running"),
    pausedReason,
    phaseLabel: p => L(`AFTI.WCLOCK.Phase.${p}`),
    open: () => { if (viewOf() === "none") return null; widget ??= new ClockWidget(); return widget.render({ force: true }); }
  };
}

Hooks.once("init", () => {
  registerSettings();
  registerRestEffects();
  const api = createApi();
  game.modules.get(MODULE_ID).api = api;
  AFTI.core.register({ id: MODULE_ID, key: "wclock", name: "W.Clock", category: "mundo", api });
});

Hooks.on("updateWorldTime", onUpdateWorldTime);
Hooks.on("pauseGame", () => refreshAll());
Hooks.on("updateCombat", () => refreshAll());
Hooks.on("deleteCombat", () => refreshAll());
Hooks.on("userConnected", () => syncRealtime());

Hooks.once("ready", () => {
  // Migración: quien tenía el reloj oculto lo sigue teniendo oculto.
  if (get("showWidget") === false && widgetMode() === "always") game.settings.set(MODULE_ID, "widget", "never");
  syncRealtime();
  showWidget();
  AFTI.core.ui.register({
    id: "clock", module: MODULE_ID, label: "AFTI.WCLOCK.Title", icon: "fa-solid fa-clock", order: 10,
    refreshOn: ["afti.wclock.minute", "afti.wclock.jump", "afti.wclock.state", "updateSetting"],
    render(element) { ClockWidget.renderControls(element, { big: true }); }
  });
  Hooks.callAll("afti.wclock.ready", AFTI.wclock);
});
