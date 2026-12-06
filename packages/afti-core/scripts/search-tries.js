/**
 * Límite de intentos para encontrar algo escondido: por personaje y para todo su grupo.
 * Se guarda en cada cosa: flags.afti-core.tries = {on, person, party, used: {idActor: n}}.
 * Sin límite propio se usan los de los ajustes (0 = sin límite).
 */
const MODULE_ID = "afti-core";
const number = v => Math.max(0, Math.round(Number(v) || 0));
const flag = doc => doc?.flags?.[MODULE_ID]?.tries ?? {};
const PATH = `flags.${MODULE_ID}.tries`;

export const tries = {
  /** Límites que cuentan para esa cosa: {on, person, party} (0 = sin límite). */
  of(doc) {
    const f = flag(doc);
    const on = f.on ?? (game.settings.get(MODULE_ID, "searchTriesPerson") > 0 || game.settings.get(MODULE_ID, "searchTriesParty") > 0);
    return {
      on,
      person: number(f.person ?? game.settings.get(MODULE_ID, "searchTriesPerson")),
      party: number(f.party ?? game.settings.get(MODULE_ID, "searchTriesParty"))
    };
  },
  /** Intentos gastados: {idActor: n}. */
  used: doc => Object.fromEntries(Object.entries(flag(doc).used ?? {}).filter(([, n]) => Number(n) > 0)),
  total: doc => Object.values(tries.used(doc)).reduce((a, n) => a + Number(n), 0),

  /** ¿Le queda algún intento? Los PNJ no tienen límite. */
  canTry(doc, actor) {
    const { on, person, party } = tries.of(doc);
    if (!on || !actor?.hasPlayerOwner) return true;
    const used = tries.used(doc);
    if (person && (used[actor.id] ?? 0) >= person) return false;
    if (!party) return true;
    const ids = new Set([actor.id, ...AFTI.core.utils.party(actor).map(a => a.id)]);
    return Object.entries(used).reduce((sum, [id, n]) => sum + (ids.has(id) ? Number(n) : 0), 0) < party;
  },
  /** Apunta un intento (GM). Se cuenta aunque no haya límite, por si se pone después. */
  async spend(doc, actor) {
    if (!actor?.hasPlayerOwner) return;
    await doc.update({ [`${PATH}.used.${actor.id}`]: (tries.used(doc)[actor.id] ?? 0) + 1 }, { afti: { source: MODULE_ID } });
  },
  /** Cambia el límite (GM): {on, person, party}. */
  async set(doc, data) {
    const out = {};
    if ("on" in data) out[`${PATH}.on`] = !!data.on;
    for (const k of ["person", "party"]) if (k in data) out[`${PATH}.${k}`] = number(data[k]);
    await doc.update(out, { afti: { source: MODULE_ID } });
  },
  /** Cambios que hay que añadir a un update() para poner la cuenta a cero (al volver a esconder algo). */
  cleared(doc) {
    return Object.fromEntries(Object.keys(tries.used(doc)).map(id => [`${PATH}.used.${id}`, 0]));
  },
  async reset(doc) {
    const out = tries.cleared(doc);
    if (!foundry.utils.isEmpty(out)) await doc.update(out, { afti: { source: MODULE_ID } });
  }
};

export function registerTries() {
  for (const key of ["searchTriesPerson", "searchTriesParty"]) game.settings.register(MODULE_ID, key, {
    name: `AFTI.CORE.Settings.${key}.name`, hint: `AFTI.CORE.Settings.${key}.hint`,
    scope: "world", config: true, type: Number, default: 0, range: { min: 0, max: 20, step: 1 }
  });
}
