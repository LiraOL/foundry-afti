/**
 * Eventos de puerta: qué pasa al abrirla, al cerrarla o al intentar abrirla si está cerrada con llave,
 * y qué llave la abre.
 * Se guardan en flags.afti-binteract.door del muro y los ejecuta el GM activo.
 */
import { MODULE_ID } from "./api.js";
import { guard, who as whoMatches } from "./rules.js";

export const MOMENTS = ["open", "close", "locked"];
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
/** Una puerta nueva empieza con una campanilla al abrirse. */
export const TEMPLATE = {
  label: "", enabled: true, once: false, who: "all", close: [], locked: [],
  key: null, keyParty: false, keyUse: false, keyTell: true, relock: false,          // key: {uuid, name, img}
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

/** Token del usuario que ha tocado la puerta: el que tenía seleccionado o, si no, el más cercano de los suyos. */
function tokenOf(user, wall, chosen = null) {
  const selected = user && chosen ? wall.parent.tokens.get(chosen) : null;
  if (selected?.actor?.testUserPermission(user, "OWNER")) return selected;
  if (!user || user.isGM) return null;
  const c = centerOf(wall), gs = wall.parent.grid.size;
  const mine = wall.parent.tokens.filter(t => t.actor?.testUserPermission(user, "OWNER"));
  const d = t => Math.hypot(t.x + t.width * gs / 2 - c.x, t.y + t.height * gs / 2 - c.y);
  return mine.sort((a, b) => d(a) - d(b))[0] ?? null;
}

/** Ejecuta las acciones de una puerta (GM activo). test: aunque esté apagada, y sin gastarla. */
export async function run(wall, moment, { userId = null, test = false, tokenId = null } = {}) {
  const d = dataOf(wall);
  const actions = d?.[moment];
  if (!actions?.length || (!test && !d.enabled)) return;
  const user = game.users.get(userId);
  const token = test ? canvas.tokens.controlled[0]?.document : tokenOf(user, wall, tokenId);
  // La abre un jugador, o el GM en nombre de los PNJ.
  if (!test && d.who !== "all" && !(user?.isGM ? d.who === "npcs" : whoMatches(d.who, token?.actor ?? user?.character))) return;
  if (!guard(`${wall.uuid}.${moment}`)) return;
  if (d.once && !test) await save(wall, { enabled: false });
  await AFTI.core.actions.run(actions, {
    userId, test, token: token?.uuid, actor: token?.actor?.uuid ?? user?.character?.uuid, scene: wall.parent.uuid, point: centerOf(wall), wall: wall.uuid
  });
  Hooks.callAll("afti.binteract.door", wall, moment, token);
}

/* ------------------------------------------------------------------ */
/*  Llaves                                                             */
/* ------------------------------------------------------------------ */

const plain = s => String(s ?? "").trim().toLowerCase();

/** La llave en el inventario: una copia de ese objeto, o uno que se llame igual. */
export function findKey(actor, key) {
  if (!actor || !key) return null;
  return actor.items.find(i => {
    if (Number(i.system?.quantity ?? 1) <= 0) return false;
    return (key.uuid && [i.uuid, i._stats?.compendiumSource, i._stats?.duplicateSource, i.flags?.core?.sourceId].includes(key.uuid)) || plain(i.name) === plain(key.name);
  }) ?? null;
}

/** Alguien prueba la puerta cerrada (GM activo): con la llave se abre; sin ella, salta lo que tenga preparado. */
async function tryDoor(wall, user, tokenId) {
  const d = dataOf(wall);
  const token = tokenOf(user, wall, tokenId);
  const actor = token?.actor ?? (user?.isGM ? null : user?.character) ?? null;
  if (d.key && actor) {
    const holders = d.keyParty ? [actor, ...AFTI.core.utils.party(actor).filter(a => a !== actor)] : [actor];
    for (const holder of holders) {
      const item = findKey(holder, d.key);
      if (!item) continue;
      const esc = AFTI.core.utils.escape;
      if (d.keyUse) {
        const n = Number(item.system?.quantity ?? 1);
        if (n > 1) await item.update({ "system.quantity": n - 1 });
        else await item.delete();
      }
      await wall.update({ ds: CONST.WALL_DOOR_STATES.OPEN }, { sound: true, aftiUser: user?.id });
      await ChatMessage.create({
        speaker: token ? ChatMessage.getSpeaker({ token }) : ChatMessage.getSpeaker({ actor }),
        content: `<p><i class="fa-solid fa-key"></i> ${L(d.keyUse ? "AFTI.BINTERACT.Key.OpenedUsed" : "AFTI.BINTERACT.Key.Opened", { who: esc(token?.name ?? actor.name), key: esc(item.name) })}</p>`
      });
      return { ok: true, opened: true };
    }
  }
  run(wall, "locked", { userId: user?.id, tokenId });          // sin esperar: sus acciones pueden usar la misma cola
  return { ok: true, message: d.key ? L(d.keyTell ? "AFTI.BINTERACT.Key.Needs" : "AFTI.BINTERACT.Key.Locked", { key: d.key.name }) : "" };
}

/** Probar una puerta cerrada con llave no cambia nada en Foundry: se avisa al GM. */
function patchLocked() {
  const notify = (control, event) => {
    const wall = control.wall?.document;
    const d = dataOf(wall);
    if (event.button !== 0 || wall?.ds !== CONST.WALL_DOOR_STATES.LOCKED || !(d?.locked?.length || d?.key)) return;
    if (!game.user.can("WALL_DOORS") || (game.paused && !game.user.isGM)) return;
    AFTI.core.askGM(`${MODULE_ID}.doorLocked`, { wall: wall.uuid, token: canvas.tokens.controlled[0]?.id })
      .then(r => { if (r?.message) ui.notifications.info(r.message); }).catch(() => {});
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
  AFTI.core.registerQuery(`${MODULE_ID}.doorLocked`, ({ wall, token }, { user }) => AFTI.core.gmQueue(async () => {
    const doc = await fromUuid(wall);
    return doc?.ds === CONST.WALL_DOOR_STATES.LOCKED && dataOf(doc) ? tryDoor(doc, user, token) : { ok: true };
  }));
  // El estado anterior viaja en las opciones: quitar la llave no es cerrar la puerta.
  Hooks.on("preUpdateWall", (wall, changes, options) => { if ("ds" in changes) options.aftiDoorFrom = wall.ds; });
  Hooks.on("updateWall", (wall, changes, options, userId) => {
    if (!game.user.isActiveGM || !("ds" in changes) || !wall.door || !dataOf(wall)) return;
    const S = CONST.WALL_DOOR_STATES;
    if (changes.ds === S.OPEN) run(wall, "open", { userId: options.aftiUser ?? userId });
    else if (options.aftiDoorFrom === S.OPEN) {
      const d = dataOf(wall);
      run(wall, "close", { userId });
      if (changes.ds === S.CLOSED && d.key && d.relock) wall.update({ ds: S.LOCKED }, { sound: false });
    }
  });
}
