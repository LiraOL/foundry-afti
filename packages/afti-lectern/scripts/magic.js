/**
 * Tinta mágica: solo la ve quien tiene la magia a la vista. Eso es Detectar magia, Ver lo invisible o Visión verdadera
 * mientras duran (por los efectos activos del personaje, también el de concentración de dnd5e), o visión verdadera
 * en la ficha. Quien no la ve, ve la página en blanco.
 */
import { MODULE_ID, L } from "./books.js";

const SPELLS = {
  ids: ["detect-magic", "see-invisibility", "true-seeing"],
  name: /\bdetect magic\b|\bsee invisibility\b|\btrue seeing\b|\bdetectar (la )?magia\b|\bver (lo )?invisible\b|\bver (la )?invisibilidad\b|\bvisi[oó]n (verdadera|veraz)\b/i
};

const isSource = doc => !!doc && (SPELLS.ids.includes(doc.system?.identifier ?? doc.identifier) || SPELLS.name.test(doc.name ?? ""));

function isSightEffect(effect) {
  if (effect.flags?.[MODULE_ID]?.magicSight || SPELLS.name.test(effect.name ?? "")) return true;
  if (!effect.origin) return false;
  try {
    const source = fromUuidSync(effect.origin);
    return isSource(source?.documentName === "Activity" ? source.item : source);
  } catch { return false; }
}

export function truesightOf(actor) {
  const s = actor?.system?.attributes?.senses;
  return Number(s?.ranges?.truesight ?? s?.truesight ?? 0) || 0;
}

/** ¿Ese personaje ve la tinta mágica ahora mismo? El GM la ve siempre, salvo que controle el token de quien lee. */
export function seesMagic(actor) {
  if (game.user.isGM && !(canvas?.tokens?.controlled ?? []).some(t => t.actor === actor)) return true;
  if (!actor) return false;
  if (truesightOf(actor) > 0) return true;
  return (actor.appliedEffects ?? []).some(isSightEffect);
}

/** Avisa cuando puede haber cambiado (efectos y sentidos). Devuelve la función para dejar de escuchar. */
export function watchMagic(fn) {
  const soon = foundry.utils.debounce(fn, 120);
  const ids = ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect", "updateActor", "controlToken"].map(h => [h, Hooks.on(h, soon)]);
  return () => { for (const [h, id] of ids) Hooks.off(h, id); };
}

/** Al lanzar uno de esos conjuros, un efecto con su duración. Con concentración no hace falta: ya lo pone dnd5e. */
export async function onUseActivity(activity) {
  const item = activity?.item, actor = item?.actor;
  if (!actor?.isOwner || item.type !== "spell" || !isSource(item)) return;
  if ((actor.appliedEffects ?? []).some(isSightEffect)) return;
  const duration = activity.duration?.getEffectData?.() ?? {};
  await actor.createEmbeddedDocuments("ActiveEffect", [{
    name: item.name, img: item.img, origin: item.uuid, transfer: false,
    duration: foundry.utils.isEmpty(duration) ? { value: 600, units: "seconds" } : duration,
    description: `<p>${L("AFTI.LECTERN.MagicSight")}</p>`, flags: { [MODULE_ID]: { magicSight: true } }
  }]);
}
