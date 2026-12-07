/**
 * Idiomas en las conversaciones, con el módulo Polyglot (si está activo; sin él, todo se entiende como siempre).
 * Los idiomas salen de la ficha de cada personaje, leídos por Polyglot. La magia que permite entenderlos todos
 * (Comprender idiomas, Don de lenguas…) se reconoce por los efectos activos del personaje.
 */
const MODULE_ID = "afti-talkto";
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const poly = () => game.polyglot;
const setting = () => game.settings.get(MODULE_ID, "languageSpells");

export const active = () => !!(game.modules.get("polyglot")?.active && poly()?.provider?.languages);

/** Magia y rasgos de idiomas. `heard`: además, a quien los tiene lo entiende todo el mundo. */
const MAGIC = [
  { id: "understand", heard: false, ids: ["comprehend-languages"], name: /\bcomprehend languages\b|\b(comprender|entender|comprensi[oó]n de) (los )?(idiomas|lenguajes|lenguas)\b/i },
  {
    id: "tongues", heard: true, ids: ["tongues", "tongue-of-the-sun-and-moon"],
    name: /^(spell: )?tongues$|\bdon de (las )?lenguas\b|\btongue of the sun and moon\b|\blengua del sol y (de )?la luna\b/i
  }
];
const magicOf = doc => (doc ? MAGIC.find(m => m.ids.includes(doc.identifier ?? doc.system?.identifier) || m.name.test(doc.name ?? "")) : null) ?? null;

function effectMagic(effect) {
  const own = effect.flags?.[MODULE_ID]?.language;
  if (own) return MAGIC.find(m => m.id === own) ?? null;
  const byName = magicOf({ name: effect.name });
  if (byName || !effect.origin) return byName;
  try {
    const source = fromUuidSync(effect.origin);
    return magicOf(source?.documentName === "Activity" ? source.item : source);
  } catch { return null; }
}

/** Lo que le da la magia ahora mismo: `understands` (entiende todo) y `understood` (lo entienden todos). */
export function magic(actor) {
  const found = [];
  for (const e of actor?.appliedEffects ?? []) { const m = effectMagic(e); if (m) found.push(m); }
  for (const i of actor?.items ?? []) if (i.type === "feat") { const m = magicOf(i); if (m) found.push(m); }
  return { understands: found.length > 0, understood: found.some(m => m.heard) };
}

/* ------------------------------------------------------------------ */

/** Idiomas especiales de Polyglot (los que sirven para entenderlos todos): no se hablan. */
const special = () => ["omniglot", "comprehendLanguages", "truespeech"].map(k => { try { return poly()[k]; } catch { return ""; } }).filter(Boolean);
const all = () => Object.keys(poly().provider.languages).filter(l => !special().includes(l));
export const label = id => poly()?.provider?.languages?.[id]?.label || String(id ?? "").capitalize();
/** Idioma por defecto del mundo (el común). */
export const common = () => poly().defaultLanguage || "common";

function raw(actor) {
  try { return poly().getUserLanguages([actor])[0] ?? new Set(); } catch { return new Set(); }
}

/** Idiomas que habla. Sin ninguno en la ficha, el común. */
export function known(actor) {
  if (!active() || !actor) return new Set();
  const set = raw(actor);
  const omniglot = special().length ? poly().omniglot : "";
  if (omniglot && set.has(omniglot)) return new Set(all());
  const out = [...set].filter(l => l && !special().includes(l));
  return new Set(out.length ? out : [common()]);
}

export function understands(actor, lang) {
  if (!lang || !active() || special().includes(lang)) return true;
  if (!actor) return false;
  return known(actor).has(lang) || special().some(s => raw(actor).has(s)) || magic(actor).understands;
}

const last = new Map();       // uuid del personaje -> último idioma elegido en este cliente

/** Idioma con el que habla ahora: el último elegido, el suyo (PNJ) o el común si lo sabe. */
export function current(actor) {
  if (!active() || !actor) return "";
  const own = actor.flags?.[MODULE_ID]?.language;
  const mine = known(actor), langs = poly().provider.languages;
  const free = game.user.isGM;
  const pick = [last.get(actor.uuid), own].find(l => l && l in langs && (free || mine.has(l)));
  return pick ?? (mine.has(common()) ? common() : [...mine][0]);
}
export function choose(actor, lang) { last.set(actor.uuid, lang); }

/** Idiomas para elegir: los que sabe y, para el GM, también los demás. */
export function choices(actor) {
  const sort = list => list.map(id => ({ id, label: label(id) })).sort((a, b) => a.label.localeCompare(b.label));
  const mine = known(actor);
  return { known: sort([...mine]), others: game.user.isGM ? sort(all().filter(l => !mine.has(l))) : [] };
}

/** <option> de los idiomas de un personaje. */
export function optionsHTML(actor, selected = current(actor)) {
  const esc = AFTI.core.utils.escape;
  const { known: mine, others } = choices(actor);
  const opt = l => `<option value="${esc(l.id)}" ${l.id === selected ? "selected" : ""}>${esc(l.label)}</option>`;
  return mine.map(opt).join("") + (others.length ? `<optgroup label="${L("AFTI.TALKTO.Lang.Others")}">${others.map(opt).join("")}</optgroup>` : "");
}

/** Texto en las letras de ese idioma, y el estilo para dibujarlo. */
export function scramble(text, salt, lang) {
  try {
    const [, size, family] = /^(\d+)%\s+(.+)$/.exec(poly()._getFontStyle(lang)) ?? [];
    return {
      text: poly().scrambleString(text, String(salt), lang),
      style: family ? `font-family: ${family}; font-size: ${Math.round(Math.clamp(Number(size) * 0.75, 90, 170))}%` : ""
    };
  } catch (err) {
    console.warn("AFTI | TalkTo | Polyglot", err);
    return { text: text.replace(/\p{L}|\p{N}/gu, "·"), style: "" };
  }
}

/* ------------------------------------------------------------------ */
/*  Hechizos                                                           */
/* ------------------------------------------------------------------ */

/** Pone (o renueva) el efecto que permite entender los idiomas. */
export async function grant(actor, { id, name, img, origin, duration }) {
  const old = actor.effects.filter(e => e.flags?.[MODULE_ID]?.language === id).map(e => e.id);
  if (old.length) await actor.deleteEmbeddedDocuments("ActiveEffect", old);
  return actor.createEmbeddedDocuments("ActiveEffect", [{
    name, img, origin, duration: foundry.utils.isEmpty(duration) ? { value: 3600, units: "seconds" } : duration,
    description: `<p>${L(`AFTI.TALKTO.Lang.Effect.${id}`)}</p>`, transfer: false, flags: { [MODULE_ID]: { language: id } }
  }]);
}

/** Al lanzar Comprender idiomas o Don de lenguas, el efecto se pone solo (en los objetivos, o en quien lo lanza). */
function onUseActivity(activity) {
  const item = activity?.item, m = item?.type !== "feat" ? magicOf(item) : null;
  if (!m || !item.actor || !active() || !setting()) return;
  const targets = m.heard ? [...game.user.targets].map(t => t.actor).filter(Boolean) : [];
  const data = { id: m.id, name: item.name, img: item.img, origin: item.uuid, duration: activity.duration?.getEffectData?.() ?? {} };
  for (const actor of targets.length ? targets : [item.actor]) {
    const job = actor.isOwner ? grant(actor, data) : AFTI.core.askGM(`${MODULE_ID}.language`, { actor: actor.uuid, item: item.uuid, data });
    Promise.resolve(job).then(() => ui.notifications.info(L(`AFTI.TALKTO.Lang.Cast.${m.id}`, { name: actor.name })))
      .catch(err => ui.notifications.warn(err.message));
  }
}

/** GM: un jugador lanza el hechizo sobre alguien que no controla. */
async function gmGrant({ actor, item, data }, user) {
  const target = await fromUuid(actor), source = await fromUuid(item);
  const m = magicOf(source);
  if (!target || !m || !source.actor?.testUserPermission(user, "OWNER")) throw new Error(L("AFTI.TALKTO.NotOwner"));
  await grant(target, { id: m.id, name: source.name, img: source.img, origin: source.uuid, duration: data?.duration });
  return true;
}

/* ------------------------------------------------------------------ */

/** Personajes con los que este usuario oye, como los cuenta Polyglot: tokens seleccionados y el suyo. */
const listeners = () => new Set([...(canvas?.tokens?.controlled ?? []).map(t => t.actor), game.user.character].filter(Boolean));

/** ¿Lo entiende este usuario fuera de la conversación? */
export function heardByMe(lang) {
  if (!lang || !active() || game.user.isGM) return true;
  return [...listeners()].some(a => understands(a, lang));
}

/** Los hechizos también cuentan para Polyglot: chat y globos. */
function teachPolyglot() {
  const p = poly(), original = p.isLanguageUnderstood, update = p.updateChatMessages;
  // Polyglot 2.11 la llama sin opciones cuando cambia un personaje, y da un error en la consola cada vez.
  if (typeof update === "function") p.updateChatMessages = function (actor, options = {}) { return update.call(this, actor, options); };
  if (typeof original !== "function") return;
  p.isLanguageUnderstood = function (lang) {
    return original.call(this, lang) || [...listeners()].some(a => magic(a).understands);
  };
}

/** Quien tiene Don de lenguas habla en su idioma, pero el mensaje lo entienden todos. Va después de Polyglot. */
function onPreCreateMessage(message, data, options, userId) {
  if (userId !== game.user.id || !active() || message.isRoll) return;
  const lang = message.flags?.polyglot?.language;
  const actor = lang ? ChatMessage.implementation.getSpeakerActor(message.speaker) : null;
  if (actor && magic(actor).understood) message.updateSource({ "flags.polyglot.language": "", [`flags.${MODULE_ID}.language`]: lang });
}

export function initLanguages(onChange) {
  AFTI.core.registerQuery(`${MODULE_ID}.language`, (data, { user }) => gmGrant(data, user));
  Hooks.once("ready", () => {
    if (!active()) return;
    teachPolyglot();
    Hooks.on("preCreateChatMessage", onPreCreateMessage);
    Hooks.on("dnd5e.postUseActivity", onUseActivity);
    // Empieza o acaba un hechizo: los mensajes del chat y la conversación se vuelven a leer.
    const refresh = foundry.utils.debounce(() => {
      try {
        const me = [...listeners()][0];
        if (me && poly().settings.enableChatFeatures) poly().updateChatMessages(me, { controlled: true, skip: true });
      } catch (err) { console.warn("AFTI | TalkTo | Polyglot", err); }
      onChange();
    }, 100);
    for (const h of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"]) Hooks.on(h, e => { if (effectMagic(e)) refresh(); });
    Hooks.on("updateActor", (actor, changes) => { if (foundry.utils.hasProperty(changes, "system.traits.languages")) onChange(); });
  });
}
