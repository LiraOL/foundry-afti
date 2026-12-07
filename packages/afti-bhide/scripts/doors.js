/**
 * Puertas escondidas: una puerta secreta de Foundry con una CD (flags.afti-bhide.dc).
 * Al descubrirla pasa a ser una puerta normal, a la vista de todos, y se puede volver a esconder.
 */
import { MODULE_ID } from "./api.js";

const stamp = () => ({ afti: { source: MODULE_ID } });       // uno nuevo cada vez: Foundry escribe en el objeto que recibe
const T = () => CONST.WALL_DOOR_TYPES;
const setting = k => game.settings.get(MODULE_ID, k);

export const dataOf = wall => wall?.flags?.[MODULE_ID] ?? {};
export const isSecret = wall => wall?.door === T().SECRET;
/** CD para descubrirla, o null si solo la enseña el GM. */
export const dcOf = wall => Number(dataOf(wall).dc) || null;

/** Puertas de la escena que son (o fueron) secretas. */
export function list(scene = canvas.scene) {
  return (scene?.walls ?? []).filter(w => isSecret(w) || (w.door && dataOf(w).found));
}

/** Esconde una puerta (GM). */
export async function conceal(wall, dc = dcOf(wall) ?? setting("objectDC")) {
  await wall.update({ door: T().SECRET, [`flags.${MODULE_ID}`]: { dc: Math.max(1, Math.round(Number(dc) || 15)), found: false }, ...AFTI.core.search.tries.cleared(wall) }, stamp());
  AFTI.core.search.forget(wall.uuid);
}

export async function setDC(wall, dc) {
  const n = Math.round(Number(dc));
  await wall.update({ [`flags.${MODULE_ID}.dc`]: n > 0 ? n : null }, stamp());
  AFTI.core.search.forget(wall.uuid);
}

/** Que solo la descubra una tirada, o también la percepción pasiva. */
export const setRollOnly = (wall, on) => wall.update({ [`flags.${MODULE_ID}.rollOnly`]: !!on }, stamp());

/** La puerta queda a la vista de todos (GM). */
export async function reveal(wall) {
  await wall.update({ door: T().DOOR, [`flags.${MODULE_ID}.found`]: true }, stamp());
  Hooks.callAll("afti.bhide.doorFound", wall);
}

export function center(wall) {
  const [x0, y0, x1, y1] = wall.c;
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
}

/** Un punto a cada lado de la puerta: el muro no tapa su propia cara. */
function faces(wall) {
  const [x0, y0, x1, y1] = wall.c;
  const len = Math.hypot(x1 - x0, y1 - y0) || 1, d = 8;
  const nx = -(y1 - y0) / len * d, ny = (x1 - x0) / len * d;
  const c = center(wall);
  return [{ x: c.x + nx, y: c.y + ny }, { x: c.x - nx, y: c.y - ny }];
}

export function register() {
  AFTI.core.search.register(`${MODULE_ID}.doors`, {
    list: scene => (scene?.walls ?? []).filter(w => isSecret(w) && dcOf(w)).map(w => ({
      doc: w, kind: "door", label: AFTI.core.ui.describe(w.uuid), icon: "fa-solid fa-door-closed", dc: dcOf(w),
      points: faces(w), passive: setting("passiveDoors") && !dataOf(w).rollOnly, isFound: () => false
    })),
    reveal: wall => reveal(wall)
  });

  // CD en la ventana del muro, junto al tipo de puerta.
  Hooks.on("renderWallConfig", (app, element) => {
    const root = element instanceof HTMLElement ? element : element?.[0];
    const door = root?.querySelector("[name=door]");
    if (!door || root.querySelector(`[name="flags.${MODULE_ID}.dc"]`)) return;
    const group = document.createElement("div");
    group.className = "form-group";
    group.innerHTML = `<label>${game.i18n.localize("AFTI.BHIDE.DoorDC")}</label>
      <div class="form-fields"><input type="number" name="flags.${MODULE_ID}.dc" min="1" max="40" value="${dcOf(app.document) ?? ""}" placeholder="—"></div>
      <p class="hint">${game.i18n.localize("AFTI.BHIDE.DoorDCHint")}</p>`;
    const sync = () => { group.hidden = Number(door.value) !== T().SECRET; };
    door.addEventListener("change", sync);
    sync();
    door.closest(".form-group").after(group);
  });
}
