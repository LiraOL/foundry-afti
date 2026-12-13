import * as H from "./api.js";
import * as D from "./doors.js";
import { SecretsApp, renderSecrets } from "./apps/secrets-app.js";
import { triesFields, bindTries, readTries } from "./apps/tries.js";
import { people, whoRows, whoSelect, readWho } from "./apps/who.js";
import * as M from "./movement.js";

const { MODULE_ID } = H;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const stamp = () => ({ afti: { source: MODULE_ID } });       // uno nuevo cada vez: Foundry escribe en el objeto que recibe
const seenBefore = new Map();      // targetId -> boolean (para afti.bhide.detected)

/* ------------------------------------------------------------------ */
/*  Comportamiento de región: zona de escondite                        */
/* ------------------------------------------------------------------ */

function defineZoneBehavior() {
  const Base = foundry.data.regionBehaviors?.RegionBehaviorType;
  if (!Base) return;
  class ZoneBehavior extends Base {
    static LOCALIZATION_PREFIXES = ["AFTI.BHIDE.Zone"];
    static defineSchema() {
      const f = foundry.data.fields;
      return {
        label: new f.StringField({ initial: "" }),
        modifier: new f.NumberField({ required: true, initial: 2, integer: true, nullable: false })
      };
    }
  }
  CONFIG.RegionBehavior.dataModels[`${MODULE_ID}.zone`] = ZoneBehavior;
  CONFIG.RegionBehavior.typeIcons[`${MODULE_ID}.zone`] = "fa-solid fa-user-ninja";
}

/* ------------------------------------------------------------------ */
/*  Esconderse y revelarse                                             */
/* ------------------------------------------------------------------ */

/** sees: ids de los personajes que lo ven siempre, aunque se esconda de los demás. */
async function hide(token, { mode = "all", roll = null, sees = [] } = {}) {
  const doc = token.document ?? token;
  if (!doc?.actor) return ui.notifications.warn(L("AFTI.CORE.NoActor"));
  if (!doc.isOwner) return ui.notifications.warn(L("AFTI.BHIDE.NotOwner"));
  const env = H.environmentModifier(doc.object?.center ?? { x: doc.x, y: doc.y }, doc.parent);
  if (game.settings.get(MODULE_ID, "requireCover") && env.total <= 0) {
    return ui.notifications.warn(L("AFTI.BHIDE.NeedCover"));
  }
  let total = roll;
  if (total === null) {
    const rolls = await doc.actor.rollSkill({ skill: "ste" });
    total = rolls?.[0]?.total;
  }
  if (!Number.isFinite(total)) return null;
  const rules = H.rules();
  if (rules === "2024" && total < 15) {
    ui.notifications.info(L("AFTI.BHIDE.Failed2024", { total }));
    ChatMessage.create({ speaker: ChatMessage.getSpeaker({ token: doc }), content: `<p><i class="fa-solid fa-user-ninja"></i> ${L("AFTI.BHIDE.Failed2024", { total })}</p>` });
    return { hidden: false, roll: total };
  }
  return applyHide(doc, { total, mode, env, sees, force: doc.getFlag(MODULE_ID, "force") ?? null });
}

async function applyHide(doc, { total, mode = "all", env = H.environmentModifier(doc.object?.center ?? doc, doc.parent), force = null, method = "roll", sees = [], blind = [], pass = false, bump = null }) {
  if (method === "fixed") env = { total: 0, breakdown: [] };
  const data = { hidden: true, roll: total, mode, force, method, sees, blind, found: [], pass: !!pass, bump: H.BUMPS.includes(bump) ? bump : null, breakdown: env.breakdown, rules: H.rules(), time: game.time.worldTime };
  await doc.update({ [`flags.${MODULE_ID}`]: data, ...AFTI.core.search.tries.cleared(doc) }, stamp());
  try { await doc.actor.toggleStatusEffect?.("hiding", { active: true }); } catch (err) { /* sin estado */ }
  Hooks.callAll("afti.bhide.hidden", doc, data);
  return data;
}

/** Sigilo de un actor: tirada secreta (sin mensaje en el chat) o pasivo (10 + bono). */
async function stealthOf(actor, method) {
  const skill = actor.system?.skills?.ste;
  if (method === "passive") return Number(skill?.passive ?? 10 + (Number(skill?.total) || 0));
  const rolls = await actor.rollSkill({ skill: "ste" }, { configure: false }, { create: false });
  return rolls?.[0]?.total;
}

/**
 * GM: esconde uno o varios tokens sin ventana de tirada.
 * @param {"roll"|"passive"|"fixed"|"chosen"} method   tirar Sigilo por cada uno, usar su Sigilo pasivo, poner un valor o que solo lo vean los elegidos
 * @param {string[]} [sees]  [blind]           ids de los personajes que lo ven siempre, y de los que no lo ven nunca
 * @param {{on, person, party}} [tries]        límite de intentos para encontrarlos
 * @param {boolean} [pass]  [bump]              se puede atravesar, y qué pasa si alguien que no lo ve choca con él
 */
async function gmHide(tokens, { method = "roll", value = 15, tries = null, sees = [], blind = [], pass = false, bump = null } = {}) {
  if (!game.user.isGM) return ui.notifications.warn(L("AFTI.CORE.OnlyGM"));
  const out = [];
  for (const t of [tokens].flat()) {
    const doc = t.document ?? t;
    if (!doc?.actor) continue;
    const total = method === "fixed" ? Number(value) : await stealthOf(doc.actor, method === "chosen" ? "passive" : method);
    if (!Number.isFinite(total)) continue;
    if (tries) await AFTI.core.search.tries.set(doc, tries);
    out.push(await applyHide(doc, { total, method, sees, blind, pass, bump, force: method === "chosen" ? "hidden" : null }));
  }
  return out;
}

/** Decide a mano si un personaje ve a ese escondido: "sees", "blind" o "auto" (según las tiradas). */
async function setWho(token, actorId, value) {
  const doc = token.document ?? token, st = H.state(doc) ?? {};
  const list = (k, v) => [...(st[k] ?? []).filter(id => id !== actorId), ...(value === v ? [actorId] : [])];
  await doc.update({ [`flags.${MODULE_ID}.sees`]: list("sees", "sees"), [`flags.${MODULE_ID}.blind`]: list("blind", "blind") }, stamp());
}

/** GM: cambia el valor de alguien ya escondido (número), o lo vuelve a tirar ("roll"). Se olvida quién lo había descubierto. */
async function setValue(token, value) {
  const doc = token.document ?? token;
  const total = value === "roll" ? await stealthOf(doc.actor, "roll") : Math.round(Number(value));
  if (!Number.isFinite(total)) return;
  await doc.update({ [`flags.${MODULE_ID}`]: { roll: total, force: null, method: value === "roll" ? "roll" : "fixed", found: [] }, ...AFTI.core.search.tries.cleared(doc) }, stamp());
}

async function reveal(token, { silent = false } = {}) {
  const doc = token.document ?? token;
  if (!doc) return;
  if (!doc.isOwner) return AFTI.core.askGM(`${MODULE_ID}.reveal`, { token: doc.uuid });
  await doc.update({ [`flags.${MODULE_ID}`]: { hidden: false, force: null, found: [], sees: [], blind: [], pass: false, bump: null } }, stamp());
  try { await doc.actor?.toggleStatusEffect?.("hiding", { active: false }); } catch (err) { /* sin estado */ }
  if (!silent) ui.notifications.info(L("AFTI.BHIDE.Revealed", { name: doc.name }));
  Hooks.callAll("afti.bhide.revealed", doc);
}

async function force(token, value) {
  if (!game.user.isGM) return ui.notifications.warn(L("AFTI.CORE.OnlyGM"));
  const doc = token.document ?? token;
  const f = value === "visible" || value === "hidden" ? value : null;
  const update = { [`flags.${MODULE_ID}.force`]: f };
  if (f === "hidden" && !H.state(doc)?.hidden) Object.assign(update, { [`flags.${MODULE_ID}.hidden`]: true, [`flags.${MODULE_ID}.roll`]: 99, [`flags.${MODULE_ID}.mode`]: "all" });
  await doc.update(update, stamp());
}

/* ------------------------------------------------------------------ */
/*  Visibilidad en cada cliente                                        */
/* ------------------------------------------------------------------ */

function visibilityTest(token) {
  if (game.user.isGM) return undefined;
  const doc = token.document;
  const st = H.state(doc);
  if (!st?.hidden) return undefined;
  if (doc.isOwner) return undefined;
  if (st.force === "visible") return undefined;
  const all = H.observersFor().filter(o => o !== token), chosen = o => H.chosenFor(doc, o.actor);
  if (all.some(o => chosen(o) === "sees")) return undefined;
  const observers = all.filter(o => chosen(o) !== "blind");
  if (st.force === "hidden" || (all.length && !observers.length)) return false;
  if (st.mode === "party" && H.isAlly(game.user, doc)) return undefined;
  let seen = false;
  for (const o of observers) {
    if (H.canSee(o, token).visible) { seen = true; break; }
  }
  if (seen !== seenBefore.get(token.id)) {
    seenBefore.set(token.id, seen);
    if (seen) Hooks.callAll("afti.bhide.detected", observers[0], token);
  }
  return seen ? undefined : false;
}

/* Indicador del GM y transparencia para el dueño. */
function decorate(token) {
  const st = H.state(token.document);
  const hidden = !!st?.hidden;
  let badge = token.children.find(c => c.name === "afti-bhide-badge");
  const showBadge = hidden && game.user.isGM && game.settings.get(MODULE_ID, "gmIndicator");
  if (!showBadge) { if (badge) { token.removeChild(badge); badge.destroy({ children: true }); } }
  else {
    const text = `${L("AFTI.BHIDE.Hidden")} ${st.force === "hidden" ? "⛔" : st.force === "visible" ? "👁" : st.roll}${st.mode === "party" ? " ★" : ""}${st.sees?.length ? ` 👁${st.sees.length}` : ""}${st.pass ? " ⇡" : ""}`;
    if (!badge || badge.text !== text) {
      if (badge) { token.removeChild(badge); badge.destroy({ children: true }); }
      badge = new PIXI.Container();
      badge.name = "afti-bhide-badge";
      badge.text = text;
      const t = new PIXI.Text(text, { fontFamily: "Signika", fontSize: 16, fill: 0xffffff, fontWeight: "bold" });
      const g = new PIXI.Graphics().beginFill(0x2a1f3d, 0.9).lineStyle(1, 0xd9a441).drawRoundedRect(-4, -2, t.width + 8, t.height + 4, 6).endFill();
      badge.addChild(g, t);
      token.addChild(badge);
    }
    badge.position.set(2, -24);
  }
  // El dueño y el GM lo ven semitransparente (el GM ve siempre todo; así sabe quién está escondido).
  const faded = game.user.isGM ? showBadge : token.document.isOwner;
  if (hidden && faded && token.mesh) token.mesh.alpha = Math.min(token.mesh.alpha, 0.55);
}

/* ------------------------------------------------------------------ */
/*  Informe para el GM: quién ve al escondido                          */
/* ------------------------------------------------------------------ */

/** Personajes de jugadores en la escena y si detectan a `doc`. */
function whoSees(doc) {
  if (!canvas.ready || doc.parent !== canvas.scene) return null;
  const st = H.state(doc);
  const party = new Set(doc.actor ? AFTI.core.utils.party(doc.actor).map(a => a.id) : []);
  return canvas.tokens.placeables
    .filter(t => t.document !== doc && t.actor?.hasPlayerOwner && !t.document.hidden && t.actor.id !== doc.actor?.id)
    .map(t => {
      const r = H.canSee(t, doc);
      const ally = !r.chosen && st?.mode === "party" && party.has(doc.actor?.id) && party.has(t.actor.id);
      return { name: t.name, sees: ally || r.visible, ally, chosen: r.chosen, found: r.found, passive: r.passive, dc: r.dc };
    });
}

async function reportToGM(doc) {
  const list = whoSees(doc);
  const st = H.state(doc);
  if (!list || !st?.hidden) return;
  const esc = AFTI.core.utils.escape;
  const fmt = x => `${esc(x.name)} <span class="afti-muted">(${x.ally ? L("AFTI.BHIDE.Ally") : x.chosen ? L("AFTI.BHIDE.Who.chosen")
    : `${L("AFTI.BHIDE.Passive")} ${x.passive} / ${L("AFTI.BHIDE.DC")} ${Number.isFinite(x.dc) ? x.dc : "∞"}`})</span>`;
  const seen = list.filter(x => x.sees), unseen = list.filter(x => !x.sees);
  const roll = st.force === "hidden" ? "⛔" : st.roll;
  const content = `<div class="afti-bhide-report">
    <p><i class="fa-solid fa-user-ninja"></i> <strong>${L("AFTI.BHIDE.ReportTitle", { name: esc(doc.name), roll })}</strong></p>
    <p><i class="fa-solid fa-eye"></i> ${L("AFTI.BHIDE.SeenBy")} ${seen.map(fmt).join(", ") || "—"}</p>
    <p><i class="fa-solid fa-eye-slash"></i> ${L("AFTI.BHIDE.HiddenFrom")} ${unseen.map(fmt).join(", ") || "—"}</p></div>`;
  await ChatMessage.create({
    content, speaker: { alias: "B.Hide" },
    whisper: game.users.filter(u => u.isGM).map(u => u.id)
  });
}

/* ------------------------------------------------------------------ */
/*  Ventanas                                                           */
/* ------------------------------------------------------------------ */

async function hideDialog(token) {
  const doc = token.document ?? token;
  const st = H.state(doc);
  if (st?.hidden) {
    const ok = await AFTI.core.utils.confirm(L("AFTI.BHIDE.LeaveTitle"), L("AFTI.BHIDE.LeaveHint", { roll: st.roll }));
    if (ok) return reveal(doc);
    return;
  }
  const env = H.environmentModifier(doc.object?.center ?? doc, doc.parent);
  const rows = env.breakdown.map(b => `<li>${AFTI.core.utils.escape(b.label)} <strong>${b.value > 0 ? "+" : ""}${b.value}</strong></li>`).join("") || `<li class="afti-muted">${L("AFTI.BHIDE.NoMods")}</li>`;
  const friends = people(doc).map(a => `<label class="afti-bhide-who"><input type="checkbox" name="sees" value="${a.id}"><span>${AFTI.core.utils.escape(a.name)}</span></label>`).join("");
  const read = mode => (event, button) => ({ mode, sees: [...button.form.querySelectorAll("[name=sees]:checked")].map(i => i.value) });
  const res = await foundry.applications.api.DialogV2.wait({
    window: { title: L("AFTI.BHIDE.HideTitle"), icon: "fa-solid fa-user-ninja" }, classes: ["afti-app"], rejectClose: false,
    content: `<p>${L("AFTI.BHIDE.HideHint", { rules: H.rules() })}</p><ul class="afti-list afti-bhide-mods">${rows}</ul>
      ${friends ? `<details class="afti-bhide-people"><summary>${L("AFTI.BHIDE.Who.friends")}</summary>${friends}</details>` : ""}`,
    buttons: [
      { action: "all", label: L("AFTI.BHIDE.Mode.all"), icon: "fa-solid fa-eye-slash", default: true, callback: read("all") },
      { action: "party", label: L("AFTI.BHIDE.Mode.party"), icon: "fa-solid fa-people-group", callback: read("party") }
    ]
  });
  if (res?.mode) return hide(doc, res);
}

/** GM: cómo esconder los tokens elegidos (recuerda la última forma). */
async function gmHideDialog(tokens = canvas.tokens.controlled) {
  const docs = [tokens].flat().map(t => t.document ?? t).filter(d => d?.actor);
  if (!docs.length) return ui.notifications.warn(L("AFTI.BHIDE.SelectTokens"));
  const esc = AFTI.core.utils.escape;
  const last = game.settings.get(MODULE_ID, "gmMethod");
  const limit = { ...AFTI.core.search.tries.of(null), ...last.tries };
  if (!limit.person && !limit.party) limit.person = 1;
  const radio = (id, extra = "") => `<label class="afti-bhide-method"><input type="radio" name="method" value="${id}" ${last.method === id ? "checked" : ""}>
    <span><strong>${L(`AFTI.BHIDE.Method.${id}`)}</strong>${extra}<br><span class="afti-muted">${L(`AFTI.BHIDE.MethodHint.${id}`)}</span></span></label>`;
  const res = await foundry.applications.api.DialogV2.wait({
    window: { title: L("AFTI.BHIDE.HideTitle"), icon: "fa-solid fa-user-ninja" }, classes: ["afti-app"], rejectClose: false, position: { width: 440 },
    content: `<p>${docs.map(d => `<strong>${esc(d.name)}</strong>`).join(", ")}</p>
      ${radio("roll")}${radio("passive")}${radio("fixed", ` <input type="number" name="value" value="${last.value}" min="1" max="40">`)}${radio("chosen")}
      <details class="afti-bhide-people" ${last.method === "chosen" ? "open" : ""}><summary>${L("AFTI.BHIDE.Who.title")}</summary>${whoRows(docs.length === 1 ? docs[0] : null, "name")}</details>
      ${triesFields(limit, "name")}${M.moveFields(docs.length === 1 ? H.state(docs[0]) ?? {} : {})}`,
    render: (event, dialog) => {
      bindTries(dialog.element);
      const num = dialog.element.querySelector("[name=value]");
      num.addEventListener("focus", () => { dialog.element.querySelector("[name=method][value=fixed]").checked = true; });
      const list = dialog.element.querySelector(".afti-bhide-people");
      dialog.element.querySelectorAll("[name=method]").forEach(r => r.addEventListener("change", () => { if (r.value === "chosen" && r.checked) list.open = true; }));
      list.addEventListener("toggle", () => dialog.setPosition({ height: "auto" }));
    },
    buttons: [{ action: "hide", label: L("AFTI.BHIDE.HideNow"), icon: "fa-solid fa-user-ninja", default: true,
      callback: (event, button) => ({ method: button.form.elements.method.value || "roll", value: Number(button.form.elements.value.value) || 15, tries: readTries(button.form), ...readWho(button.form),
        pass: button.form.elements.pass.checked, bump: button.form.elements.bump.value }) }]
  });
  if (!res?.method) return;
  const { sees, blind, pass, bump, ...prefs } = res;
  await game.settings.set(MODULE_ID, "gmMethod", prefs);
  return gmHide(docs, res);
}

/** Desglose para el GM: qué ve cada jugador. */
async function breakdownDialog(token) {
  const doc = token.document ?? token;
  const st = H.state(doc) ?? {};
  const esc = AFTI.core.utils.escape;
  const observers = canvas.tokens.placeables.filter(t => t.actor?.hasPlayerOwner && t !== doc.object);
  const rows = observers.map(o => {
    const r = H.canSee(o, doc);
    return `<tr><td>${esc(o.name)}</td><td>${r.passive}</td><td>${Number.isFinite(r.dc) ? r.dc : "—"}</td>
      <td>${r.visible ? `<span class="afti-badge ok">${L(r.found ? "AFTI.BHIDE.FoundIt" : "AFTI.BHIDE.Sees")}</span>` : `<span class="afti-badge danger">${L("AFTI.BHIDE.DoesNotSee")}</span>`}</td><td>${st.hidden ? whoSelect(doc, o.actor) : ""}</td></tr>`;
  }).join("");
  const env = H.environmentModifier(doc.object?.center ?? doc, doc.parent);
  const mods = st.method === "fixed" ? L("AFTI.BHIDE.FixedMods") : env.breakdown.map(b => `${esc(b.label)} ${b.value > 0 ? "+" : ""}${b.value}`).join(" · ") || L("AFTI.BHIDE.NoMods");
  const choice = await foundry.applications.api.DialogV2.wait({
    window: { title: `${L("AFTI.BHIDE.Breakdown")}: ${doc.name}`, icon: "fa-solid fa-user-ninja" }, classes: ["afti-app"], rejectClose: false,
    position: { width: 560 },
    render: (event, dialog) => {
      const again = async v => { await setValue(doc, v); await dialog.close(); breakdownDialog(doc); };
      dialog.element.querySelectorAll("[data-who]").forEach(s => s.addEventListener("change", async () => { await setWho(doc, s.dataset.who, s.value); await dialog.close(); breakdownDialog(doc); }));
      dialog.element.querySelector("[name=roll]")?.addEventListener("change", ev => again(ev.currentTarget.value));
      dialog.element.querySelector("[data-reroll]")?.addEventListener("click", () => again("roll"));
      dialog.element.querySelector("[name=pass]")?.addEventListener("change", ev => M.setMove(doc, { pass: ev.currentTarget.checked }));
      dialog.element.querySelector("[name=bump]")?.addEventListener("change", ev => M.setMove(doc, { bump: ev.currentTarget.value }));
    },
    content: `<div class="afti-row"><label class="afti-row"><strong>${L("AFTI.BHIDE.Value")}</strong> <input type="number" name="roll" value="${st.roll ?? ""}" style="width:4.5rem" ${st.hidden ? "" : "disabled"}></label>
        <button type="button" class="afti-btn small" data-reroll ${st.hidden ? "" : "disabled"}><i class="fa-solid fa-dice-d20"></i> ${L("AFTI.BHIDE.Reroll")}</button></div>
      <p><strong>${L("AFTI.BHIDE.Mods")}:</strong> ${mods}</p>
      <p class="afti-muted">${L("AFTI.BHIDE.RulesNow", { rules: H.rules() })} · ${L(`AFTI.BHIDE.Mode.${st.mode ?? "all"}`)}${st.force ? ` · ${L(`AFTI.BHIDE.Force.${st.force}`)}` : ""}</p>
      <table class="afti-bhide-table"><thead><tr><th>${L("AFTI.BHIDE.Observer")}</th><th>${L("AFTI.BHIDE.Passive")}</th><th>${L("AFTI.BHIDE.DC")}</th><th></th><th>${L("AFTI.BHIDE.Who.column")}</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="5" class="afti-empty">${L("AFTI.BHIDE.NoObservers")}</td></tr>`}</tbody></table>
      ${st.hidden ? M.moveFields(st) : ""}`,
    buttons: [
      { action: "visible", label: L("AFTI.BHIDE.Force.visible"), icon: "fa-solid fa-eye" },
      { action: "hidden", label: L("AFTI.BHIDE.Force.hidden"), icon: "fa-solid fa-eye-slash" },
      { action: "auto", label: L("AFTI.BHIDE.Force.auto"), icon: "fa-solid fa-scale-balanced" },
      { action: "reveal", label: L("AFTI.BHIDE.Reveal"), icon: "fa-solid fa-person-rays" }
    ]
  });
  if (choice === "reveal") return reveal(doc);
  if (choice) return force(doc, choice === "auto" ? null : choice);
}

/* ------------------------------------------------------------------ */

function registerSettings() {
  const reg = (key, data) => game.settings.register(MODULE_ID, key, {
    name: `AFTI.BHIDE.Settings.${key}.name`, hint: `AFTI.BHIDE.Settings.${key}.hint`, ...data
  });
  const refresh = () => AFTI.core.visibility.refresh();
  reg("rules", { scope: "world", config: true, type: String, default: "auto", choices: { auto: "AFTI.BHIDE.Rules.auto", 2014: "AFTI.BHIDE.Rules.2014", 2024: "AFTI.BHIDE.Rules.2024" } });
  reg("modifiers", { scope: "world", config: false, type: Object, default: H.DEFAULT_MODIFIERS, onChange: refresh });
  game.settings.registerMenu(MODULE_ID, "modifiersMenu", {
    name: "AFTI.BHIDE.ModsTitle", label: "AFTI.BHIDE.ModsTitle", hint: "AFTI.BHIDE.Settings.modifiers.hint",
    icon: "fa-solid fa-sliders", type: ModifiersMenu, restricted: true
  });
  reg("revealOnAttack", { scope: "world", config: true, type: Boolean, default: true });
  reg("requireCover", { scope: "world", config: true, type: Boolean, default: false });
  reg("objectDC", { scope: "world", config: true, type: Number, default: 15, range: { min: 5, max: 30, step: 1 } });
  reg("passiveDoors", { scope: "world", config: true, type: Boolean, default: true });
  reg("gmMethod", { scope: "client", config: false, type: Object, default: { method: "roll", value: 15 } });
  reg("gmReport", { scope: "world", config: true, type: Boolean, default: true });
  reg("bump", { scope: "world", config: true, type: String, default: "ask", choices: Object.fromEntries(H.BUMPS.map(v => [v, `AFTI.BHIDE.Move.${v}`])) });
  reg("gmIndicator", { scope: "client", config: true, type: Boolean, default: true, onChange: () => canvas.tokens?.placeables.forEach(decorate) });
}

class ModifiersMenu extends foundry.applications.api.HandlebarsApplicationMixin(foundry.applications.api.ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "afti-bhide-mods", tag: "form", classes: ["afti-app"],
    window: { title: "AFTI.BHIDE.ModsTitle", icon: "fa-solid fa-sliders" },
    position: { width: 400, height: "auto" },
    form: { handler: ModifiersMenu.#onSubmit, closeOnSubmit: true }
  };
  static PARTS = { main: { template: "modules/afti-bhide/templates/modifiers.hbs" } };
  async _prepareContext() {
    const m = H.modifiers();
    return { rows: Object.keys(H.DEFAULT_MODIFIERS).map(k => ({ key: k, value: m[k], label: L(`AFTI.BHIDE.Mod.${k}`) })) };
  }
  static async #onSubmit(event, form, formData) {
    const out = {};
    for (const [k, v] of Object.entries(formData.object)) out[k] = Number(v) || 0;
    await game.settings.set(MODULE_ID, "modifiers", out);
  }
}

Hooks.once("init", () => {
  registerSettings();
  defineZoneBehavior();
  const api = {
    hide, gmHide, setValue, setWho, setMove: M.setMove, reveal, force, canSee: H.canSee, environmentModifier: H.environmentModifier, lightLevel: H.lightLevel, darkvisionOf: H.darkvisionOf, rules: H.rules,
    isHidden: t => !!H.state(t.document ?? t)?.hidden, openHide: hideDialog, openGMHide: gmHideDialog, openBreakdown: breakdownDialog,
    /** Puertas: esconder con una CD, descubrir y volver a esconder. */
    doors: D, openSecrets: () => SecretsApp.open(),
    /** Tirada de Percepción: descubre lo escondido que esté cerca. */
    search: token => AFTI.core.search.roll(token ?? AFTI.core.utils.userToken())
  };
  game.modules.get(MODULE_ID).api = api;
  AFTI.core.register({ id: MODULE_ID, key: "bhide", name: "B.Hide", category: "exploracion", api });
  AFTI.core.registerQuery(`${MODULE_ID}.bump`, (data, ctx) => M.gmBump(data, ctx));
  M.registerHooks();
  AFTI.core.registerQuery(`${MODULE_ID}.reveal`, async ({ token }) => {
    const doc = await fromUuid(token);
    if (doc) await reveal(doc, { silent: true });
    return { ok: true };
  });
  game.keybindings.register(MODULE_ID, "hide", {
    name: "AFTI.BHIDE.HideTitle", editable: [{ key: "KeyH", modifiers: ["Shift"] }],
    onDown: () => {
      const list = canvas.tokens?.controlled ?? [];
      if (list.length) game.user.isGM && !H.state(list[0].document)?.hidden ? gmHideDialog(list) : hideDialog(list[0]);
      return true;
    }
  });
  game.keybindings.register(MODULE_ID, "search", {
    name: "AFTI.BHIDE.Search", editable: [{ key: "KeyF", modifiers: ["Shift"] }],
    onDown: () => { api.search(); return true; }
  });

  const mine = () => AFTI.core.utils.userToken();
  AFTI.core.mobile.tile("search", { icon: "fa-solid fa-magnifying-glass", label: "AFTI.BHIDE.Search", order: 20, test: () => !!mine(), run: () => api.search(mine()) });
  AFTI.core.mobile.tile("hide", { icon: "fa-solid fa-user-ninja", label: "AFTI.BHIDE.HideTitle", order: 21, test: () => !!mine(), run: () => hideDialog(mine()) });

  // Criaturas escondidas: las descubre una tirada de Percepción (la pasiva ya se compara en cada cliente).
  AFTI.core.search.register(`${MODULE_ID}.tokens`, {
    list: scene => (scene?.tokens ?? []).filter(t => H.state(t)?.hidden && !H.state(t).force && !t.hidden && t.actor).map(t => ({
      doc: t, kind: "creature", label: t.name, icon: "fa-solid fa-user-ninja", passive: false, points: bodyPoints(t), share: H.state(t).share,
      get dc() { return H.canSee(t, t).dc; },
      dcFor: observer => H.canSee(observer, t).dc,
      isFound: actor => H.isFoundBy(t, actor) || H.chosenFor(t, actor) !== "auto"       // con lo decidido a mano, la tirada no cambia nada
    })),
    reveal: (t, actors) => M.markFound(t, actors)
  });
  D.register();
});

/** Centro y cuatro puntos del cuerpo: basta con alcanzar a ver uno. */
function bodyPoints(t) {
  const gs = t.parent.grid.size, w = t.width * gs, h = t.height * gs;
  return [[0.5, 0.5], [0.2, 0.2], [0.8, 0.2], [0.2, 0.8], [0.8, 0.8]].map(([a, b]) => ({ x: t.x + w * a, y: t.y + h * b }));
}

Hooks.once("setup", () => {
  AFTI.core.visibility.register(`${MODULE_ID}.stealth`, { priority: 80, test: visibilityTest });
  M.patchMovement();
});

// Recalcular cuando cambian el entorno o las tiradas.
const refreshAll = foundry.utils.debounce(() => AFTI.core.visibility.refresh(), 100);
Hooks.on("updateToken", (doc, changed) => {
  if (!foundry.utils.hasProperty(changed, `flags.${MODULE_ID}`)) return;
  refreshAll();
  // Al esconderse alguien, el GM activo recibe en privado quién le ve y quién no.
  const nowHidden = foundry.utils.getProperty(changed, `flags.${MODULE_ID}.hidden`) === true;
  const forced = foundry.utils.getProperty(changed, `flags.${MODULE_ID}.force`) === "hidden";
  if ((nowHidden || forced) && game.user.isActiveGM && game.settings.get(MODULE_ID, "gmReport")) {
    setTimeout(() => reportToGM(doc), 150);
  }
});
for (const h of ["afti.wclock.phase", "afti.wweather.changed", "afti.wlight.applied", "lightingRefresh", "updateRegion", "updateRegionBehavior", "createRegionBehavior", "deleteRegionBehavior", "controlToken"]) {
  Hooks.on(h, () => refreshAll());
}
Hooks.on("refreshToken", token => decorate(token));

// Revelar al atacar o lanzar conjuros.
Hooks.on("dnd5e.postUseActivity", (activity) => {
  if (!game.settings.get(MODULE_ID, "revealOnAttack")) return;
  const actor = activity?.actor;
  if (!actor?.isOwner) return;
  // Solo lo hace un cliente: el que usó la actividad.
  const isAttack = activity.type === "attack" || activity.item?.type === "spell" || activity.type === "save" || activity.type === "damage";
  if (!isAttack) return;
  for (const t of actor.getActiveTokens(false, true)) {
    if (H.state(t)?.hidden && H.state(t)?.force !== "hidden") reveal(t);
  }
});

// GM: ventana de escondidos y secretos desde los controles de tokens.
Hooks.on("getSceneControlButtons", controls => {
  if (!game.user.isGM || !controls.tokens?.tools) return;
  controls.tokens.tools.aftiBHide = {
    name: "aftiBHide", title: "AFTI.BHIDE.Secrets", icon: "fa-solid fa-user-ninja", order: 101, button: true, visible: true, onChange: () => SecretsApp.open()
  };
});

// Botón en el HUD del token.
Hooks.on("renderTokenHUD", (hud, html) => {
  const root = html instanceof HTMLElement ? html : html[0];
  const doc = hud.object?.document;
  if (!doc?.actor || root.querySelector(".afti-bhide-hud")) return;
  const hidden = !!H.state(doc)?.hidden;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = `control-icon afti-hud-btn afti-bhide-hud ${hidden ? "active" : ""}`;
  btn.dataset.tooltip = game.user.isGM && hidden ? L("AFTI.BHIDE.Breakdown") : (hidden ? L("AFTI.BHIDE.LeaveTitle") : L("AFTI.BHIDE.HideTitle"));
  btn.innerHTML = `<i class="fa-solid fa-user-ninja"></i>`;
  btn.addEventListener("click", ev => {
    ev.preventDefault();
    if (!game.user.isGM) return hideDialog(doc);
    if (hidden) return breakdownDialog(doc);
    const sel = canvas.tokens.controlled;
    gmHideDialog(sel.some(t => t.document === doc) ? sel : [doc]);       // con varios seleccionados, a todos
  });
  root.querySelector(".col.right")?.append(btn);
  if (!doc.isOwner) return;
  const search = document.createElement("button");
  search.type = "button";
  search.className = "control-icon afti-hud-btn afti-bhide-search";
  search.dataset.tooltip = L("AFTI.BHIDE.Search");
  search.innerHTML = `<i class="fa-solid fa-magnifying-glass"></i>`;
  search.addEventListener("click", ev => { ev.preventDefault(); AFTI.core.search.roll(hud.object); });
  root.querySelector(".col.left")?.append(search);
});

Hooks.once("ready", () => {
  AFTI.core.ui.register({
    id: "bhide", module: MODULE_ID, label: "AFTI.BHIDE.Title", icon: "fa-solid fa-user-ninja", order: 90,
    refreshOn: ["updateToken", "deleteToken", "controlToken", "updateWall", "updateTile", "updateRegionBehavior", "canvasReady"],
    render: element => renderSecrets(element)
  });
  Hooks.callAll("afti.bhide.ready", AFTI.bhide);
});
