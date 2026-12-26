/**
 * Semáforo: cada jugador dice cómo está y solo lo ve el GM.
 * Se guarda en el propio usuario (no hace falta que haya un GM conectado) y caduca a las horas:
 * en la sesión siguiente todo el mundo empieza en verde.
 */
export const MODULE_ID = "afti-safety";
export const LIGHTS = ["green", "yellow", "red"];
export const ICONS = { green: "fa-solid fa-check", yellow: "fa-solid fa-exclamation", red: "fa-solid fa-hand" };
const LASTS = 8 * 3600 * 1000;

const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const stamp = () => ({ afti: { source: MODULE_ID } });       // uno nuevo cada vez: Foundry escribe en el objeto que recibe
const alerts = new Map();       // usuario -> aviso fijo en la pantalla del GM

const rawLight = user => user?.flags?.[MODULE_ID]?.light;

/** Color de un jugador ahora mismo. */
export function lightOf(user = game.user) {
  const l = rawLight(user);
  return LIGHTS.includes(l?.level) && Date.now() - (l.time ?? 0) < LASTS ? l.level : "green";
}

/** Jugadores que cuentan: los conectados, y quien se fue dejándolo en amarillo o en rojo. */
export const players = () => game.users.filter(u => !u.isGM && (u.active || lightOf(u) !== "green"))
  .map(user => ({ user, level: lightOf(user), time: rawLight(user)?.time ?? null }))
  .sort((a, b) => LIGHTS.indexOf(b.level) - LIGHTS.indexOf(a.level) || a.user.name.localeCompare(b.user.name));

/** El semáforo de la mesa: el peor color de todos. */
export const overall = () => players()[0]?.level ?? "green";

/** Cambia mi color, o el de un jugador si lo hace el GM. */
export async function setLight(level, user = game.user) {
  if (!LIGHTS.includes(level) || (!user.isSelf && !game.user.isGM)) return;
  if (level === lightOf(user)) return;
  await user.update({ [`flags.${MODULE_ID}.light`]: { level, time: Date.now() } }, stamp());
  if (!user.isSelf) return;
  ui.notifications.info(L(game.users.some(u => u.isGM && u.active) ? `AFTI.SAFETY.Told.${level}` : "AFTI.SAFETY.Told.noGM"));
}

/** GM: todos a verde. */
export async function clearAll() {
  if (!game.user.isGM) return;
  for (const { user, level } of players()) if (level !== "green") await setLight("green", user);
}

/* ------------------------------------------------------------------ */
/*  Aviso al GM                                                        */
/* ------------------------------------------------------------------ */

/** Quita el aviso de la pantalla: ha cambiado de color, o el GM lo ha puesto en verde. */
export function dismiss(user) {
  const n = alerts.get(user.id);
  if (n) ui.notifications.remove(n);
  alerts.delete(user.id);
}

/** Al GM le sale en pantalla: el rojo se queda hasta que lo cierra o el jugador cambia de color. */
export function alertGM(user, open) {
  dismiss(user);
  const level = lightOf(user);
  const text = L(`AFTI.SAFETY.Alert.${level}`, { name: user.name });
  if (level === "green") return void ui.notifications.info(text);
  alerts.set(user.id, ui.notifications[level === "red" ? "error" : "warn"](text, { permanent: level === "red" }));
  const volume = game.settings.get(MODULE_ID, "volume");
  const notes = level === "red" ? [520, 390, 520, 390] : [520, 390];
  notes.forEach((freq, i) => AFTI.core.audio.ting({ freq, volume, delay: i * 0.22, length: 0.5, partials: [[1, 1], [2, 0.25]] }));
  if (level === "red") open();
}

/* ------------------------------------------------------------------ */
/*  Los tres botones                                                   */
/* ------------------------------------------------------------------ */

/** Jugador: elige su color. GM: cuántos hay de cada uno; al pulsar se ve quién. */
function paintRow(row, open) {
  const gm = game.user.isGM, mine = gm ? overall() : lightOf();
  const count = gm ? players().reduce((c, p) => { c[p.level]++; return c; }, { green: 0, yellow: 0, red: 0 }) : null;
  row.innerHTML = LIGHTS.map(l => {
    const label = gm ? L(`AFTI.SAFETY.Count.${l}`, { n: count[l] }) : `${L(`AFTI.SAFETY.Light.${l}`)}: ${L(`AFTI.SAFETY.Means.${l}`)}`;
    return `<button type="button" class="afti-safety-light ${l} ${l === mine ? "on" : ""}" data-light="${l}" ${gm ? "" : `aria-pressed="${l === mine}"`} aria-label="${label}" data-tooltip="${label}"><i class="${ICONS[l]}"></i>${gm ? `<b>${count[l]}</b>` : ""}</button>`;
  }).join("");
  row.querySelectorAll("button").forEach(b => b.addEventListener("click", () => (gm ? open() : setLight(b.dataset.light))));
}

/** Fila para la sección «Afti Tools» de los ajustes: ocupa lo que un botón. */
export function lightRow(open) {
  const row = document.createElement("div");
  row.className = "afti-safety-row";
  row.setAttribute("role", "group");
  row.setAttribute("aria-label", L("AFTI.SAFETY.Title"));
  row.aftiPaint = () => paintRow(row, open);
  row.aftiPaint();
  return row;
}

/** Redibuja los botones y, al GM, el punto de color en la pestaña de ajustes. */
export function refreshLights() {
  document.querySelectorAll(".afti-safety-row").forEach(r => r.aftiPaint?.());
  if (!game.user.isGM) return;
  const tab = document.querySelector('#sidebar [role="tab"][data-tab="settings"], #sidebar-tabs [data-tab="settings"]');
  if (tab) tab.dataset.aftiSafety = overall();
}

/* ------------------------------------------------------------------ */
/*  Ventana                                                            */
/* ------------------------------------------------------------------ */

function since(time) {
  const min = Math.floor((Date.now() - time) / 60000);
  return min < 1 ? L("AFTI.SAFETY.JustNow") : min < 60 ? L("AFTI.SAFETY.Minutes", { n: min }) : L("AFTI.SAFETY.Hours", { n: Math.floor(min / 60) });
}

/** Panel del GM: el color de la mesa y quién ha puesto qué. */
export function boardHTML() {
  const esc = AFTI.core.utils.escape, list = players(), all = overall();
  return `
    <div class="afti-safety-board ${all}">
      <span class="afti-safety-lamps" aria-hidden="true">${[...LIGHTS].reverse().map(l => `<i class="${l} ${l === all ? "on" : ""}"></i>`).join("")}</span>
      <div><strong>${L(`AFTI.SAFETY.Light.${all}`)}</strong><p>${L(`AFTI.SAFETY.Table.${all}`)}</p></div>
    </div>
    ${list.length ? `<ul class="afti-list">${list.map(({ user, level, time }) => `<li data-user="${user.id}">
      <span class="afti-safety-dot ${level}"><i class="${ICONS[level]}"></i></span>
      <span class="afti-grow"><strong>${esc(user.name)}</strong>${user.character ? ` <span class="afti-muted">(${esc(user.character.name)})</span>` : ""}<br>
        <span class="afti-muted">${L(`AFTI.SAFETY.Light.${level}`)}${level !== "green" ? ` · ${since(time)}` : ""}${user.active ? "" : ` · ${L("AFTI.SAFETY.Offline")}`}</span></span>
      ${level === "green" ? "" : `<button type="button" class="afti-btn small" data-do="clear">${L("AFTI.SAFETY.ToGreen")}</button>`}</li>`).join("")}</ul>` : `<p class="afti-empty">${L("AFTI.SAFETY.Nobody")}</p>`}
    <p class="afti-hint">${L("AFTI.SAFETY.GMHint")}</p>
    <div class="afti-row">
      ${all === "green" ? "" : `<button type="button" class="afti-btn afti-grow" data-do="clearAll"><i class="fa-solid fa-check"></i> ${L("AFTI.SAFETY.AllGreen")}</button>`}
      <button type="button" class="afti-btn afti-grow" data-do="vote"><i class="fa-solid fa-check-to-slot"></i> ${L("AFTI.SAFETY.Vote.new")}</button>
    </div>`;
}

/** Panel del jugador: los tres colores en grande, con lo que significan. */
export function chooseHTML() {
  const mine = lightOf();
  return `<div class="afti-safety-choose">${LIGHTS.map(l => `<button type="button" class="afti-safety-light ${l} ${l === mine ? "on" : ""}" data-do="light" data-light="${l}" aria-pressed="${l === mine}">
      <i class="${ICONS[l]}"></i><span><strong>${L(`AFTI.SAFETY.Light.${l}`)}</strong><br>${L(`AFTI.SAFETY.Means.${l}`)}</span></button>`).join("")}</div>
    <p class="afti-hint">${L("AFTI.SAFETY.PlayerHint")}</p>`;
}

export function bindBoard(root, { vote }) {
  const doing = {
    clear: b => setLight("green", game.users.get(b.closest("[data-user]").dataset.user)),
    clearAll: () => clearAll(),
    light: b => setLight(b.dataset.light),
    vote
  };
  root.querySelectorAll("[data-do]").forEach(b => b.addEventListener("click", () => doing[b.dataset.do]?.(b)));
}
