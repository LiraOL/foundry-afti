/**
 * Llevar tokens a otra escena (o a otro punto de la misma). Lo hace un GM; los jugadores de esos tokens van detrás.
 * Un lugar es {scene, level?, x?, y?}: id de la escena y esquina de la casilla. Sin casilla, el centro del mapa.
 */
import { pickPoint } from "./map-tools.js";
import { partyOf } from "./parties.js";

const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const stamp = () => ({ afti: { source: "afti-core" } });       // uno nuevo cada vez: Foundry escribe en el objeto que recibe
const nameOf = scene => scene?.navName || scene?.name || "";

/** Nombre del lugar, o "" si no se ha elegido o ya no existe. */
export const placeName = place => nameOf(game.scenes.get(place?.scene));

/** Tokens del grupo de ese token que están en su misma escena (él el primero). */
export function companions(token) {
  const ids = new Set(partyOf(token.actor).map(a => a.id));
  return [token, ...token.parent.tokens.filter(t => t !== token && !t.hidden && ids.has(t.actorId))];
}

/** Casillas libres alrededor del punto de llegada, de la más cercana a la más lejana. */
function* cellsAround(dest, start) {
  const { sizeX, sizeY } = dest.grid;
  const list = [];
  for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) list.push({ i, j, d: Math.hypot(i, j) });
  list.sort((a, b) => a.d - b.d);
  for (const { i, j } of list) yield { x: start.x + i * sizeX, y: start.y + j * sizeY };
}

/**
 * @param {TokenDocument[]} tokens
 * @param {{scene: string, level?: string, x?: number, y?: number}} place
 * @param {{userId?: string}} [options]   quién lo ha provocado: también cambia de escena aunque no sea su personaje
 * @returns {Promise<TokenDocument[]>}    los tokens en su destino, en el mismo orden
 */
export async function travel(tokens, place, { userId = null } = {}) {
  if (!game.user.isGM) throw new Error(L("AFTI.CORE.OnlyGM"));
  const dest = game.scenes.get(place?.scene);
  if (!dest) throw new Error(L("AFTI.CORE.Travel.NoScene"));
  const level = (place.level && dest.levels?.has(place.level) ? dest.levels.get(place.level) : dest.initialLevel) ?? null;
  const dim = dest.dimensions;
  const start = Number.isFinite(place.x) && Number.isFinite(place.y) ? { x: place.x, y: place.y }
    : dest.grid.getTopLeftPoint({ x: dim.sceneX + dim.sceneWidth / 2, y: dim.sceneY + dim.sceneHeight / 2 });

  const moving = new Set(tokens);
  // El mismo personaje ya puesto en el destino: se queda solo el que llega.
  const stale = dest.tokens.filter(t => t.actorLink && !moving.has(t) && tokens.some(m => m.parent !== dest && m.actorLink && m.actorId === t.actorId));
  const size = t => ({ width: t.width * dest.grid.sizeX, height: t.height * dest.grid.sizeY });
  const busy = dest.tokens.filter(t => !moving.has(t) && !stale.includes(t) && (!level || !t.level || t.level === level.id)).map(t => ({ x: t.x, y: t.y, ...size(t) }));
  const area = { x: dim.sceneX, y: dim.sceneY, width: dim.sceneWidth, height: dim.sceneHeight };
  const hits = (a, b) => a.x < b.x + b.width - 2 && b.x < a.x + a.width - 2 && a.y < b.y + b.height - 2 && b.y < a.y + a.height - 2;
  const inside = r => r.x >= area.x - 2 && r.y >= area.y - 2 && r.x + r.width <= area.x + area.width + 2 && r.y + r.height <= area.y + area.height + 2;
  const spots = tokens.map(t => {
    const s = size(t);
    let found = { ...start, ...s };
    for (const p of cellsAround(dest, start)) {
      const r = { ...p, ...s };
      if (inside(r) && !busy.some(b => hits(r, b))) { found = r; break; }
    }
    busy.push(found);
    return { x: Math.round(found.x), y: Math.round(found.y) };
  });

  const out = new Map(), create = [], remove = new Map();
  for (const [i, token] of tokens.entries()) {
    if (token.parent === dest) {
      await token.move({ ...spots[i], action: "displace", ...(level && token.level !== level.id ? { level: level.id } : {}) }, { ...stamp(), animate: false });
      out.set(token, token);
      continue;
    }
    const data = token.toObject();
    Object.assign(data, spots[i], level ? { level: level.id, elevation: Number.isFinite(level.elevation?.bottom) ? level.elevation.bottom : 0 } : {});
    if (dest.tokens.has(data._id)) data._id = foundry.utils.randomID();
    create.push(data);
    out.set(token, data._id);
    if (!remove.has(token.parent)) remove.set(token.parent, {});
    remove.get(token.parent)[token.id] = `${dest.uuid}.Token.${data._id}`;      // los combates siguen al token nuevo
  }
  const viewers = game.users.filter(u => u.active && !u.isGM).map(u => ({ user: u, scene: u.viewedScene }));
  const ops = [];
  if (stale.length) ops.push({ action: "delete", documentName: "Token", ids: stale.map(t => t.id), parent: dest, ...stamp() });
  if (create.length) ops.push({ action: "create", documentName: "Token", parent: dest, data: create, keepId: true, ...stamp() });
  for (const [scene, replacements] of remove) ops.push({ action: "delete", documentName: "Token", ids: Object.keys(replacements), parent: scene, replacements, ...stamp() });
  if (ops.length) await foundry.documents.modifyBatch(ops);
  const arrived = tokens.map(t => { const r = out.get(t); return typeof r === "string" ? dest.tokens.get(r) : r; }).filter(Boolean);

  // Van detrás quien lo ha provocado y los dueños que no tienen otro personaje en la escena de la que salen.
  const origins = [...remove.keys()];
  for (const { user, scene } of viewers) {
    const mine = arrived.filter(t => t.testUserPermission(user, "OWNER"));
    if (!mine.length || !origins.length) continue;
    const other = game.scenes.get(scene);
    const stays = origins.includes(other) && user.id !== userId && !mine.some(t => t.actorId === user.character?.id)
      && other.tokens.some(t => !t.hidden && t.testUserPermission(user, "OWNER"));
    if (!stays) dest.pullUsers([user], { ...(level ? { level: level.id } : {}), controlledTokens: mine.map(t => t.id) });
  }
  if (origins.length) {
    ui.notifications.info(L("AFTI.CORE.Travel.Done", { names: arrived.map(t => t.name).join(", "), scene: nameOf(dest) }));
    Hooks.callAll("afti.core.travelled", arrived, { from: origins, to: dest });          // solo en el equipo del GM que los lleva
  }
  return arrived;
}

/** El GM elige una escena y una casilla de ella. Enseña esa escena y después vuelve a la de antes. Devuelve el lugar, o null. */
export async function pickPlace(initial = null) {
  const esc = AFTI.core.utils.escape;
  const here = canvas.scene;
  const scenes = game.scenes.contents.sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
  const id = await foundry.applications.api.DialogV2.prompt({
    window: { title: "AFTI.CORE.Travel.Pick", icon: "fa-solid fa-map-location-dot" }, classes: ["afti-app"], rejectClose: false, position: { width: 420 },
    content: `<p>${L("AFTI.CORE.Travel.PickHint")}</p><select name="scene" class="afti-input-big" autofocus>${scenes.map(s =>
      `<option value="${s.id}" ${s.id === (initial?.scene ?? "") ? "selected" : ""}>${esc(nameOf(s))}${s === here ? ` (${L("AFTI.CORE.Travel.Here")})` : ""}</option>`).join("")}</select>`,
    ok: { label: L("AFTI.CORE.Travel.Next"), icon: "fa-solid fa-crosshairs", callback: (ev, button) => button.form.elements.scene.value }
  });
  const scene = game.scenes.get(id);
  if (!scene) return null;
  const level = canvas.level?.id;
  if (scene !== here) await scene.view();
  if (!canvas.ready) await new Promise(resolve => Hooks.once("canvasReady", resolve));
  const p = await pickPoint({ hint: L("AFTI.CORE.Travel.PointHint", { scene: nameOf(scene) }) });
  const place = p ? { scene: scene.id, level: canvas.level?.id ?? "", x: p.x, y: p.y } : null;
  if (here && scene !== here) await here.view(level ? { level } : {});
  return place;
}

/* ------------------------------------------------------------------ */
/*  Al recargar la página                                              */
/* ------------------------------------------------------------------ */

// Foundry lleva a los jugadores a la escena activa. Quien estaba en otra con su personaje vuelve a ella,
// salvo que el GM haya activado otra mientras tanto o se haya llevado el token.
const placeKey = () => `afti-core.place.${game.world.id}.${game.user.id}`;
const hasMine = scene => scene.tokens.some(t => !t.hidden && t.isOwner);

Hooks.on("canvasReady", () => {
  if (game.user.isGM || !game.ready) return;
  const scene = canvas.scene, active = game.scenes.active;
  if (scene && scene !== active && hasMine(scene)) localStorage.setItem(placeKey(), JSON.stringify({ scene: scene.id, active: active?.id ?? null }));
  else localStorage.removeItem(placeKey());
});

Hooks.once("ready", () => {
  if (game.user.isGM) return;
  const { scene, active } = JSON.parse(localStorage.getItem(placeKey()) ?? "{}");
  const dest = game.scenes.get(scene);
  if (dest && !dest.isView && active === (game.scenes.active?.id ?? null) && hasMine(dest)) return dest.view();
  if (!dest?.isView) localStorage.removeItem(placeKey());
});
