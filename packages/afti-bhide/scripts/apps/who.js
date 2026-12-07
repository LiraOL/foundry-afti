/** Quién ve algo escondido, decidido a mano: personaje por personaje (siempre, nunca o según las reglas). */
import * as H from "../api.js";

const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));

/** Los personajes de los jugadores, menos el propio escondido. */
export function people(doc) {
  const here = (canvas.tokens?.placeables ?? []).filter(t => t.actor?.hasPlayerOwner).map(t => game.actors.get(t.actor.id) ?? t.actor);
  return [...new Set([...AFTI.core.parties.everyone(), ...here])].filter(a => a.id !== doc?.actor?.id).sort((a, b) => a.name.localeCompare(b.name));
}

/** Desplegable de un personaje. attr: cómo se marca (name en un formulario, data-who en una lista). */
export const whoSelect = (doc, actor, attr = "data-who") => `<select ${attr}="${attr === "name" ? "who." : ""}${actor.id}">${["auto", "sees", "blind"].map(v =>
  `<option value="${v}" ${H.chosenFor(doc, actor) === v ? "selected" : ""}>${L(`AFTI.BHIDE.Who.${v}`)}</option>`).join("")}</select>`;

export const whoRows = (doc, attr) => people(doc).map(a => `<label class="afti-bhide-who"><img src="${AFTI.core.utils.escape(a.img)}" alt=""><span>${AFTI.core.utils.escape(a.name)}</span>${whoSelect(doc, a, attr)}</label>`).join("")
  || `<p class="afti-muted">${L("AFTI.BHIDE.Who.nobody")}</p>`;

/** Del formulario a { sees, blind }. */
export function readWho(form) {
  const all = [...form.querySelectorAll("[name^='who.']")];
  const ids = v => all.filter(s => s.value === v).map(s => s.name.slice(4));
  return { sees: ids("sees"), blind: ids("blind") };
}
