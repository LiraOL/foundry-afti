/**
 * Zonas que reaccionan al pisarlas: placa de presión, trampa o zona invisible.
 * Son un comportamiento de región; las acciones se guardan en JSON (campos actions y actionsOut).
 */
import * as I from "./api.js";
import { guard, who as whoMatches } from "./rules.js";

const { MODULE_ID } = I;
export const TYPE = `${MODULE_ID}.trap`;
export const KINDS = ["plate", "trap", "zone"];
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const sound = name => [{ type: "playSound", value: { src: `modules/afti-core/sounds/${name}.wav`, volume: 0.8, hear: "near", range: 12 } }];

/** Con qué empieza cada tipo al crearlo desde el botón. */
export const TEMPLATES = {
  plate: { kind: "plate", detectDC: null, avoid: false, saveAbility: "", damage: "", damageType: "", stop: false, announce: false, once: false, actions: sound("click") },
  trap: { kind: "trap", detectDC: 15, avoid: true, saveAbility: "dex", saveDC: 13, damage: "2d6", damageType: "piercing", stop: true, announce: true, once: true, actions: sound("dart") },
  zone: { kind: "zone", detectDC: null, avoid: false, saveAbility: "", damage: "", damageType: "", stop: false, announce: false, once: false, who: "players", actions: [] }
};

export function parseActions(str) {
  if (!str) return [];
  try { const v = JSON.parse(str); return Array.isArray(v) ? v : [v]; } catch { return []; }
}

export function defineBehavior() {
  const Base = foundry.data.regionBehaviors?.RegionBehaviorType;
  if (!Base) return;
  const f = foundry.data.fields;
  const choices = (prefix, list) => Object.fromEntries(list.map(v => [v, `${prefix}.${v}`]));
  const labels = (key) => () => ({ "": "—", ...Object.fromEntries(Object.entries(CONFIG.DND5E?.[key] ?? {}).map(([k, v]) => [k, v.label ?? k])) });
  class TrapBehavior extends Base {
    static LOCALIZATION_PREFIXES = ["AFTI.BINTERACT.Trap"];
    static defineSchema() {
      return {
        kind: new f.StringField({ required: true, initial: "trap", choices: choices("AFTI.BINTERACT.Type", KINDS) }),
        label: new f.StringField({ initial: "" }),
        who: new f.StringField({ required: true, initial: "all", choices: choices("AFTI.BINTERACT.Who", ["all", "players", "npcs"]) }),
        detectDC: new f.NumberField({ initial: 15, integer: true, min: 0, nullable: true }),
        avoid: new f.BooleanField({ initial: true }),
        saveAbility: new f.StringField({ initial: "dex", blank: true, choices: labels("abilities") }),
        saveDC: new f.NumberField({ initial: 13, integer: true, min: 0 }),
        damage: new f.StringField({ initial: "2d6" }),
        damageType: new f.StringField({ initial: "piercing", blank: true, choices: labels("damageTypes") }),
        text: new f.StringField({ initial: "" }),
        announce: new f.BooleanField({ initial: true }),
        stop: new f.BooleanField({ initial: true }),
        actions: new f.StringField({ initial: "" }),
        actionsOut: new f.StringField({ initial: "" }),
        once: new f.BooleanField({ initial: true })
      };
    }

    static async #onTokenMoveIn(event) {
      const token = event.data.token;
      const behavior = this.parent;
      if (!whoMatches(this.who, token.actor)) return;
      if (this.kind === "plate" && others(behavior, token).length) return;       // ya estaba pisada
      const avoided = avoids(behavior, token.actor);
      if (this.stop && !avoided && event.user.isSelf) halt(token);
      if (game.user.isActiveGM) await trigger(behavior, token, { detected: avoided, userId: event.user.id });
    }

    static async #onTokenMoveOut(event) {
      const token = event.data.token;
      const behavior = this.parent;
      if (!game.user.isActiveGM || !this.actionsOut || !whoMatches(this.who, token.actor) || avoids(behavior, token.actor)) return;
      if (this.kind === "plate" && others(behavior, token).length) return;       // aún la pisa otro
      await runActions(behavior, token, this.actionsOut, { userId: event.user.id });
    }

    static events = {
      [CONST.REGION_EVENTS.TOKEN_MOVE_IN]: this.#onTokenMoveIn,
      [CONST.REGION_EVENTS.TOKEN_MOVE_OUT]: this.#onTokenMoveOut
    };
  }
  CONFIG.RegionBehavior.dataModels[TYPE] = TrapBehavior;
  CONFIG.RegionBehavior.typeIcons[TYPE] = "fa-solid fa-shoe-prints";
}

/** Detiene el movimiento y deja el token en la casilla: Foundry lo para justo en el borde, a medio paso. */
async function halt(token) {
  if (!token.stopMovement?.()) return;
  try { await token.object?.movementAnimationPromise; } catch { /* animación interrumpida */ }
  const { x, y } = token.getSnappedPosition();
  if (x !== token.x || y !== token.y) await token.move({ x, y, action: "displace" }, { afti: { source: MODULE_ID } });
}

/** Otros tokens que la pisan y cuentan para ella. */
function others(behavior, token) {
  return [...behavior.parent.tokens].filter(t => t.id !== token.id && whoMatches(behavior.system.who, t.actor) && !avoids(behavior, t.actor));
}

/** Quien la ha descubierto la esquiva, si está marcado así. */
function avoids(behavior, actor) {
  return behavior.system.avoid && !!I.detectDC(behavior) && I.isDetected(behavior, actor);
}

export function centerOf(region) {
  const b = region.bounds ?? region.object?.bounds;
  if (b && Number.isFinite(b.x)) return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  const s = region.shapes?.[0];
  return s ? { x: (s.x ?? 0) + (s.width ?? 0) / 2, y: (s.y ?? 0) + (s.height ?? 0) / 2 } : { x: 0, y: 0 };
}

async function runActions(behavior, token, json, { userId = null } = {}) {
  const list = parseActions(json);
  if (!list.length || !guard(behavior.uuid)) return;
  const region = behavior.parent;
  await AFTI.core.actions.run(list, {
    userId, token: token?.uuid, actor: token?.actor?.uuid, scene: region.parent.uuid, point: centerOf(region),
    ...(token ? { speaker: ChatMessage.getSpeaker({ token }) } : {})
  });
}

/** Dispara una zona (GM activo). test: no se gasta aunque sea de un solo uso. */
export async function trigger(behavior, token, { detected = false, userId = null, test = false } = {}) {
  const sys = behavior.system;
  const label = I.labelOf(behavior);
  const esc = AFTI.core.utils.escape;
  const speaker = token ? ChatMessage.getSpeaker({ token }) : { alias: label };
  if (detected) {
    ChatMessage.create({ speaker, content: `<p><i class="fa-solid fa-shoe-prints"></i> ${L("AFTI.BINTERACT.Avoided", { who: esc(token.name), label: esc(label) })}</p>` });
    return;
  }
  if (sys.once && !test) await behavior.update({ disabled: true });          // antes de las acciones: pueden tardar
  if (sys.announce) {
    ChatMessage.create({ speaker, content: `<h3><i class="${I.ICONS[sys.kind] ?? I.ICONS.trap}"></i> ${esc(label)}</h3>${sys.text ? `<p>${sys.text}</p>` : ""}` });
  }
  if (token?.actor && sys.damage) {
    try { await hurt(token, { formula: sys.damage, type: sys.damageType, ability: sys.saveAbility, dc: sys.saveDC, half: true }, label); }
    catch (err) { console.error("AFTI | B.Interact daño", err); ui.notifications.error(err.message); }
  }
  await runActions(behavior, token, sys.actions, { userId });
  Hooks.callAll("afti.binteract.triggered", behavior, token);
}

/**
 * Salvación, daño y estado sobre un token (GM).
 * @param {{formula, type, ability, dc, half, status}} o   half: superarla deja la mitad de daño (si no, ninguno)
 */
export async function hurt(token, { formula, type, ability, dc, half = true, status } = {}, label = "") {
  const actor = token?.actor;
  if (!actor) throw new Error(L("AFTI.BINTERACT.Err.NoToken"));
  let saved = false;
  if (ability && dc) {
    const rolls = await actor.rollSavingThrow({ ability, target: Number(dc) }, { configure: false });
    saved = (rolls?.[0]?.total ?? 0) >= Number(dc);
  }
  if (formula && !(saved && !half)) {
    const roll = await new Roll(formula).evaluate();
    const amount = saved ? Math.floor(roll.total / 2) : roll.total;
    const result = L(!(ability && dc) ? "AFTI.BINTERACT.DamageTitle" : saved ? "AFTI.BINTERACT.HalfDamage" : "AFTI.BINTERACT.FullDamage");
    await roll.toMessage({ speaker: ChatMessage.getSpeaker({ token }), flavor: label ? `${AFTI.core.utils.escape(label)}: ${result}` : result });
    await actor.applyDamage([{ value: amount, type: type || undefined }]);
  }
  if (status && !saved) await actor.toggleStatusEffect(status, { active: true });
  return { saved };
}

/* ------------------------------------------------------------------ */
/*  Crear y listar                                                     */
/* ------------------------------------------------------------------ */

export function list(scene = canvas.scene) {
  const out = [];
  for (const r of scene?.regions ?? []) for (const b of r.behaviors) if (b.type === TYPE) out.push(b);
  return out;
}

/** Datos del comportamiento a partir de un borrador (las acciones, como listas). */
export function toSystem(d) {
  return { ...d, actions: d.actions?.length ? JSON.stringify(d.actions) : "", actionsOut: d.actionsOut?.length ? JSON.stringify(d.actionsOut) : "" };
}

/** El GM marca las casillas y se crea la zona. Devuelve el comportamiento, o null si cancela. */
export async function create(kind = "plate", rect = null) {
  rect ??= await AFTI.core.ui.drawRect({ hint: L(`AFTI.BINTERACT.DrawHint.${kind}`) });
  if (!rect) return null;
  const base = L(`AFTI.BINTERACT.Type.${kind}`);
  const used = new Set(list().map(b => I.labelOf(b)));
  let name = base, i = 2;
  while (used.has(name)) name = `${base} ${i++}`;
  const [region] = await canvas.scene.createEmbeddedDocuments("Region", [{
    name, color: { plate: "#d9a441", trap: "#c0392b", zone: "#7fb6d9" }[kind],
    shapes: [{ type: "rectangle", ...rect }],
    ...(canvas.level ? { levels: [canvas.level.id] } : {}),
    behaviors: [{ type: TYPE, name, system: toSystem({ ...TEMPLATES[kind], label: name }) }]
  }]);
  return region?.behaviors.contents[0] ?? null;
}

/** Borra la zona: la región entera si solo servía para esto. */
export async function remove(behavior) {
  const region = behavior.parent;
  return region.behaviors.size === 1 ? region.delete() : behavior.delete();
}
