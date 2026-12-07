/**
 * Zonas que reaccionan al pisarlas: placa de presión, trampa, paso a otra escena o zona invisible.
 * Son un comportamiento de región; las acciones y las opciones del jugador se guardan en JSON (campos actions, actionsOut y options).
 */
import * as I from "./api.js";
import { guard, who as whoMatches } from "./rules.js";
import { isCrossing, landed } from "./options.js";

const { MODULE_ID } = I;
export const TYPE = `${MODULE_ID}.trap`;
export const KINDS = ["plate", "trap", "pass", "zone"];
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const sound = name => [{ type: "playSound", value: { src: `modules/afti-core/sounds/${name}.wav`, volume: 0.8, hear: "near", range: 12 } }];

/** Con qué empieza cada tipo al crearlo desde el botón. */
export const TEMPLATES = {
  plate: { kind: "plate", detectDC: null, avoid: false, saveAbility: "", damage: "", damageType: "", stop: false, announce: false, once: false, actions: sound("click") },
  trap: { kind: "trap", detectDC: 15, avoid: true, saveAbility: "dex", saveDC: 13, damage: "2d6", damageType: "piercing", stop: true, announce: true, once: true, actions: sound("dart") },
  pass: { kind: "pass", detectDC: null, avoid: false, saveAbility: "", damage: "", damageType: "", stop: true, announce: false, once: false, who: "players", party: false, ask: false, marker: true, actions: [] },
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
        share: new f.StringField({ initial: "", blank: true, choices: { "": "AFTI.BINTERACT.Share.default", ...choices("AFTI.BINTERACT.Share", ["finder", "party"]) } }),
        rollOnly: new f.BooleanField({ initial: false }),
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
        options: new f.StringField({ initial: "" }),
        once: new f.BooleanField({ initial: true }),
        // Solo en los pasos
        destScene: new f.StringField({ initial: "" }),
        destLevel: new f.StringField({ initial: "" }),
        destX: new f.NumberField({ initial: null, nullable: true }),
        destY: new f.NumberField({ initial: null, nullable: true }),
        party: new f.BooleanField({ initial: false }),
        ask: new f.BooleanField({ initial: false }),
        marker: new f.BooleanField({ initial: true })
      };
    }

    static async #onTokenMoveIn(event) {
      const token = event.data.token;
      const behavior = this.parent;
      if (!whoMatches(this.who, token.actor)) return;
      if (this.kind === "pass") {
        // Quien acaba de llegar por otro paso no vuelve a cruzar, y uno escondido solo lo usa quien lo ha descubierto.
        if (event.data.movement?.passed?.waypoints?.at(-1)?.action === "displace" || !I.isDetected(behavior, token.actor)) return;
        if (event.user.isSelf) token.stopMovement?.();
        if (game.user.isActiveGM) await trigger(behavior, token, { userId: event.user.id });
        return;
      }
      if (isCrossing(behavior, token)) return;                                   // la está saltando
      if (this.kind === "plate" && others(behavior, token).length) return;       // ya estaba pisada
      const avoided = avoids(behavior, token.actor);
      if (this.stop && !avoided && event.user.isSelf) halt(token);
      if (game.user.isActiveGM) await trigger(behavior, token, { detected: avoided, userId: event.user.id });
    }

    static async #onTokenMoveOut(event) {
      const token = event.data.token;
      const behavior = this.parent;
      if (isCrossing(behavior, token)) return game.user.isActiveGM ? landed(behavior, token) : undefined;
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
  if (token.stopMovement?.()) await settle(token);
}

async function settle(token) {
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
  return behavior.system.kind !== "pass" && behavior.system.avoid && !!I.detectDC(behavior) && I.isDetected(behavior, actor);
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
  if (sys.kind === "pass") {
    if (!token) throw new Error(L("AFTI.BINTERACT.Err.NoToken"));
    if (!destination(behavior)) return ui.notifications.warn(L("AFTI.BINTERACT.Pass.NoDest", { label }));
    if (!(await agrees(behavior, token, userId))) return settle(token);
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
  if (sys.kind === "pass") {
    if (token.rendered && token.object?.movementAnimationPromise) await game.raceWithWindowHidden(token.object.movementAnimationPromise);
    [token] = await AFTI.core.travel(sys.party ? AFTI.core.companions(token) : [token], destination(behavior), { userId });
  }
  Hooks.callAll("afti.binteract.triggered", behavior, token);
}

/* ------------------------------------------------------------------ */
/*  Pasos                                                              */
/* ------------------------------------------------------------------ */

/** A dónde lleva, o null si no se ha elegido o la escena ya no existe. */
export function destination(behavior) {
  const s = behavior.system ?? behavior;
  return game.scenes.get(s.destScene) ? { scene: s.destScene, level: s.destLevel, x: s.destX, y: s.destY } : null;
}

/** Si el paso pregunta, se le pregunta a quien ha movido el token (al GM no). */
async function agrees(behavior, token, userId) {
  const user = game.users.get(userId);
  if (!behavior.system.ask || !user?.active || user.isGM) return true;
  try {
    const yes = await user.query(`${MODULE_ID}.askPass`, { label: I.labelOf(behavior) }, { timeout: 60000 });
    return yes === true && behavior.parent.tokens.has(token);
  } catch { return false; }
}

/** Pregunta en el equipo del jugador. */
export const askPass = ({ label }) => AFTI.core.utils.confirm(label, L("AFTI.BINTERACT.Pass.Ask", { label: AFTI.core.utils.escape(label) })).then(r => r === true);

/** Paso de vuelta: en el destino, uno que trae aquí. null si ya hay uno o no hay destino. */
export function returnOf(behavior) {
  const to = destination(behavior);
  return to ? list(game.scenes.get(to.scene)).find(b => b.system.kind === "pass" && b !== behavior && b.system.destScene === behavior.parent.parent.id) ?? null : null;
}

export async function createReturn(behavior) {
  const to = destination(behavior);
  if (!to || returnOf(behavior)) return null;
  const origin = behavior.parent.parent, dest = game.scenes.get(to.scene);
  const back = origin.grid.getTopLeftPoint(centerOf(behavior.parent));
  const name = L("AFTI.BINTERACT.Pass.ReturnName", { scene: origin.navName || origin.name });
  const size = { width: dest.grid.sizeX, height: dest.grid.sizeY };
  const at = Number.isFinite(to.x) ? { x: to.x, y: to.y } : dest.grid.getTopLeftPoint({ x: dest.dimensions.sceneX + dest.dimensions.sceneWidth / 2, y: dest.dimensions.sceneY + dest.dimensions.sceneHeight / 2 });
  const { who, party, ask, marker } = behavior.system;
  const [region] = await dest.createEmbeddedDocuments("Region", [{
    name, color: COLORS.pass, shapes: [{ type: "rectangle", ...at, ...size }], ...(to.level ? { levels: [to.level] } : {}),
    behaviors: [{ type: TYPE, name, system: toSystem({
      ...TEMPLATES.pass, label: name, who, party, ask, marker, destScene: origin.id, destLevel: [...(behavior.parent.levels ?? [])][0] ?? "", destX: Math.round(back.x), destY: Math.round(back.y)
    }) }]
  }]);
  return region?.behaviors.contents[0] ?? null;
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

/** Datos del comportamiento a partir de un borrador (las acciones y las opciones, como listas), y al revés. */
const LISTS = ["actions", "actionsOut", "options"];
export const toSystem = d => ({ ...d, ...Object.fromEntries(LISTS.map(k => [k, d[k]?.length ? JSON.stringify(d[k]) : ""])) });
export const toDraft = system => ({ ...system, ...Object.fromEntries(LISTS.map(k => [k, parseActions(system[k])])) });

const COLORS = { plate: "#d9a441", trap: "#c0392b", pass: "#6fbf73", zone: "#7fb6d9" };

/** El GM marca las casillas y se crea la zona (data: con qué empieza). Devuelve el comportamiento, o null si cancela. */
export async function create(kind = "plate", rect = null, data = null) {
  rect ??= await AFTI.core.ui.drawRect({ hint: L(`AFTI.BINTERACT.DrawHint.${kind}`) });
  if (!rect) return null;
  const base = data?.label || L(`AFTI.BINTERACT.Type.${kind}`);
  const used = new Set(list().map(b => I.labelOf(b)));
  let name = base, i = 2;
  while (used.has(name)) name = `${base} ${i++}`;
  const [region] = await canvas.scene.createEmbeddedDocuments("Region", [{
    name, color: COLORS[kind],
    shapes: [{ type: "rectangle", ...rect }],
    ...(canvas.level ? { levels: [canvas.level.id] } : {}),
    behaviors: [{ type: TYPE, name, system: toSystem({ ...TEMPLATES[kind], ...data, kind, label: name }) }]
  }]);
  return region?.behaviors.contents[0] ?? null;
}

/** Borra la zona: la región entera si solo servía para esto. */
export async function remove(behavior) {
  const region = behavior.parent;
  return region.behaviors.size === 1 ? region.delete() : behavior.delete();
}
