/**
 * Eventos de puerta: qué pasa al abrirla, al cerrarla o al intentar abrirla si está cerrada con llave.
 * Se guardan en flags.afti-binteract.door del muro y los ejecuta el GM activo.
 */
import { MODULE_ID } from "./api.js";
import { guard, who as whoMatches } from "./rules.js";

export const MOMENTS = ["open", "close", "locked"];
/** Una puerta nueva empieza con una campanilla al abrirse. */
export const TEMPLATE = {
  label: "", enabled: true, once: false, who: "all", close: [], locked: [],
  open: [{ type: "playSound", value: { src: "modules/afti-core/sounds/bell.wav", volume: 0.8, hear: "scene" } }]
};

export function dataOf(wall) {
  const d = wall?.flags?.[MODULE_ID]?.door;
  return d ? { ...TEMPLATE, open: [], ...d } : null;
}

export const list = (scene = canvas.scene) => (scene?.walls ?? []).filter(w => w.door > 0 && dataOf(w));
export const save = (wall, data) => wall.update({ [`flags.${MODULE_ID}.door`]: data });
export const remove = wall => wall.update({ [`flags.${MODULE_ID}.door`]: new foundry.data.operators.ForcedDeletion() });

export function centerOf(wall) {
  const [x0, y0, x1, y1] = wall.c;
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
}

/** Token del usuario que ha tocado la puerta: el más cercano de los suyos. */
function tokenOf(user, wall) {
  if (!user || user.isGM) return null;
  const c = centerOf(wall), gs = wall.parent.grid.size;
  const mine = wall.parent.tokens.filter(t => t.actor?.testUserPermission(user, "OWNER"));
  const d = t => Math.hypot(t.x + t.width * gs / 2 - c.x, t.y + t.height * gs / 2 - c.y);
  return mine.sort((a, b) => d(a) - d(b))[0] ?? null;
}

/** Ejecuta las acciones de una puerta (GM activo). test: aunque esté apagada, y sin gastarla. */
export async function run(wall, moment, { userId = null, test = false } = {}) {
  const d = dataOf(wall);
  const actions = d?.[moment];
  if (!actions?.length || (!test && !d.enabled)) return;
  const user = game.users.get(userId);
  const token = test ? canvas.tokens.controlled[0]?.document : tokenOf(user, wall);
  // La abre un jugador, o el GM en nombre de los PNJ.
  if (!test && d.who !== "all" && !(user?.isGM ? d.who === "npcs" : whoMatches(d.who, token?.actor ?? user?.character))) return;
  if (!guard(`${wall.uuid}.${moment}`)) return;
  if (d.once && !test) await save(wall, { enabled: false });
  await AFTI.core.actions.run(actions, {
    userId, test, token: token?.uuid, actor: token?.actor?.uuid ?? user?.character?.uuid, scene: wall.parent.uuid, point: centerOf(wall), wall: wall.uuid
  });
  Hooks.callAll("afti.binteract.door", wall, moment, token);
}

/** Probar una puerta cerrada con llave no cambia nada en Foundry: se avisa al GM. */
function patchLocked() {
  const notify = (control, event) => {
    const wall = control.wall?.document;
    if (event.button !== 0 || wall?.ds !== CONST.WALL_DOOR_STATES.LOCKED || !dataOf(wall)?.locked?.length) return;
    if (!game.user.can("WALL_DOORS") || (game.paused && !game.user.isGM)) return;
    AFTI.core.askGM(`${MODULE_ID}.doorLocked`, { wall: wall.uuid }).catch(() => {});
  };
  if (globalThis.libWrapper) {
    libWrapper.register(MODULE_ID, "foundry.canvas.containers.DoorControl.prototype._onMouseDown", function (wrapped, event) {
      notify(this, event);
      return wrapped(event);
    }, "WRAPPER");
    return;
  }
  const proto = foundry.canvas.containers.DoorControl.prototype;
  const original = proto._onMouseDown;
  proto._onMouseDown = function (event) {
    notify(this, event);
    return original.call(this, event);
  };
}

export function init() {
  patchLocked();
  AFTI.core.registerQuery(`${MODULE_ID}.doorLocked`, async ({ wall }, { user }) => {
    const doc = await fromUuid(wall);
    if (doc?.ds === CONST.WALL_DOOR_STATES.LOCKED) run(doc, "locked", { userId: user?.id });
    return { ok: true };
  });
  // El estado anterior viaja en las opciones: quitar la llave no es cerrar la puerta.
  Hooks.on("preUpdateWall", (wall, changes, options) => { if ("ds" in changes) options.aftiDoorFrom = wall.ds; });
  Hooks.on("updateWall", (wall, changes, options, userId) => {
    if (!game.user.isActiveGM || !("ds" in changes) || !wall.door || !dataOf(wall)) return;
    const S = CONST.WALL_DOOR_STATES;
    if (changes.ds === S.OPEN) run(wall, "open", { userId });
    else if (options.aftiDoorFrom === S.OPEN) run(wall, "close", { userId });
  });
}
