/** Objetos y zonas escondidos: los descubre la percepción pasiva o una tirada (AFTI.core.search), y los maneja B.Hide. */
import * as I from "./api.js";
import * as Z from "./zones.js";

const { MODULE_ID } = I;
const stamp = () => ({ afti: { source: MODULE_ID } });       // uno nuevo cada vez: Foundry escribe en el objeto que recibe
const isZone = doc => doc.documentName === "RegionBehavior";

/** Puntos por los que se puede ver: el centro y, en las losetas, los lados. */
function points(doc) {
  return isZone(doc) ? [Z.centerOf(doc.parent)] : I.tilePoints(doc);
}

/** Todo lo que tiene CD para descubrirse. */
export function list(scene = canvas.scene) {
  const party = AFTI.core.parties.everyone();
  const docs = [
    ...(scene?.tiles ?? []).filter(t => I.detectDC(t)),
    ...Z.list(scene).filter(b => b.system.kind !== "zone" && I.detectDC(b))
  ];
  return docs.map(doc => {
    const foundBy = I.detectedList(doc);
    return {
      doc, dc: I.detectDC(doc), label: I.labelOf(doc), icon: I.ICONS[isZone(doc) ? doc.system.kind : I.dataOf(doc).type],
      foundBy, ...findOf(doc), points: points(doc), shown: party.length > 0 && party.every(a => foundBy.includes(a.id))
    };
  });
}

/** Quién lo ve al descubrirlo ("", "finder" o "party") y si hace falta una tirada (la percepción pasiva no basta). */
export function findOf(doc) {
  const s = isZone(doc) ? doc.system : I.dataOf(doc)?.detect;
  return { share: s?.share ?? "", rollOnly: !!s?.rollOnly };
}
export const setFind = (doc, data) => doc.update(Object.fromEntries(Object.entries(data).map(([k, v]) => [isZone(doc) ? `system.${k}` : `flags.${MODULE_ID}.detect.${k}`, v])), stamp());

/** Que lo conozca, o deje de conocerlo, un personaje (GM). */
export async function setKnown(doc, actorId, on) {
  const actor = game.actors.get(actorId);
  if (on && actor) return I.markDetected(doc, [actor]);
  await doc.update({ [`flags.${MODULE_ID}.detectedBy`]: I.detectedList(doc).filter(id => id !== actorId) }, stamp());
  AFTI.core.search.forget(doc.uuid);
}

export async function setDC(doc, dc) {
  const n = Math.round(Number(dc)) > 0 ? Math.round(Number(dc)) : null;
  if (isZone(doc)) await doc.update({ "system.detectDC": n }, stamp());
  else await doc.update({ [`flags.${MODULE_ID}.detect`]: n ? { passive: n } : null }, stamp());
  AFTI.core.search.forget(doc.uuid);
}

/** Lo esconde (GM): nadie lo ha descubierto todavía. Una loseta cualquiera pasa a ser un objeto que se puede examinar. */
export async function conceal(doc, dc) {
  const n = Math.max(1, Math.round(Number(dc) || 15));
  if (isZone(doc)) await doc.update({ "system.detectDC": n, [`flags.${MODULE_ID}.detectedBy`]: [], ...AFTI.core.search.tries.cleared(doc) }, stamp());
  else await doc.update({ [`flags.${MODULE_ID}`]: { ...(I.dataOf(doc) ?? I.defaults()), detect: { passive: n }, detectedBy: [] }, ...AFTI.core.search.tries.cleared(doc) }, stamp());
  AFTI.core.search.forget(doc.uuid);
}

/** Lo enseña a todos los personajes (GM). */
export const show = doc => I.markDetected(doc, AFTI.core.parties.everyone());

/** El GM elige en el mapa una loseta, una placa o una trampa. */
export async function pickAndConceal(dc) {
  const zoneOf = region => region.behaviors.find(b => b.type === Z.TYPE && b.system.kind !== "zone");
  const doc = await AFTI.core.ui.pick(["tile", "region"], {
    hint: game.i18n.localize("AFTI.BINTERACT.PickMechanism"), none: game.i18n.localize("AFTI.BINTERACT.NoMechanism"),
    filter: d => (d.documentName === "Tile" ? !I.detectDC(d) : zoneOf(d) && !I.detectDC(zoneOf(d)))
  });
  if (doc) await conceal(doc.documentName === "Tile" ? doc : zoneOf(doc), dc);
}

export function register() {
  AFTI.core.search.register(MODULE_ID, {
    list: scene => list(scene).filter(e => !(isZone(e.doc) && e.doc.disabled)).map(e => ({
      ...e, kind: "mechanism", passive: !e.rollOnly && game.settings.get(MODULE_ID, "passive"), isFound: actor => I.isDetected(e.doc, actor)
    })),
    reveal: (doc, actors) => I.markDetected(doc, actors),
    passiveRange: () => game.settings.get(MODULE_ID, "detectRange")
  });
}
