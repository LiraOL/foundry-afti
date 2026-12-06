import * as H from "./api.js";

const { MODULE_ID } = H;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const SRC = { afti: { source: MODULE_ID } };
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

async function hide(token, { mode = "all", roll = null } = {}) {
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
  const data = { hidden: true, roll: total, mode, force: doc.getFlag(MODULE_ID, "force") ?? null, breakdown: env.breakdown, rules, time: game.time.worldTime };
  await doc.update({ [`flags.${MODULE_ID}`]: data }, SRC);
  try { await doc.actor.toggleStatusEffect?.("hiding", { active: true }); } catch (err) { /* sin estado */ }
  Hooks.callAll("afti.bhide.hidden", doc, data);
  return data;
}

async function reveal(token, { silent = false } = {}) {
  const doc = token.document ?? token;
  if (!doc) return;
  if (!doc.isOwner) return AFTI.core.askGM(`${MODULE_ID}.reveal`, { token: doc.uuid });
  await doc.update({ [`flags.${MODULE_ID}`]: { hidden: false, force: null } }, SRC);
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
  await doc.update(update, SRC);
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
  if (st.force === "hidden") return false;
  if (st.mode === "party" && H.isAlly(game.user, doc)) return undefined;
  const observers = H.observersFor().filter(o => o !== token);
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
    const text = `${L("AFTI.BHIDE.Hidden")} ${st.force === "hidden" ? "⛔" : st.force === "visible" ? "👁" : st.roll}${st.mode === "party" ? " ★" : ""}`;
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
  const party = new Set(H.partyActors().map(a => a.id));
  return canvas.tokens.placeables
    .filter(t => t.document !== doc && t.actor?.hasPlayerOwner && !t.document.hidden && t.actor.id !== doc.actor?.id)
    .map(t => {
      const r = H.canSee(t, doc);
      const ally = st?.mode === "party" && party.has(doc.actor?.id) && party.has(t.actor.id);
      return { name: t.name, sees: ally || r.visible, ally, passive: r.passive, dc: r.dc };
    });
}

async function reportToGM(doc) {
  const list = whoSees(doc);
  const st = H.state(doc);
  if (!list || !st?.hidden) return;
  const esc = AFTI.core.utils.escape;
  const fmt = x => `${esc(x.name)} <span class="afti-muted">(${x.ally ? L("AFTI.BHIDE.Ally")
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
  const mode = await foundry.applications.api.DialogV2.wait({
    window: { title: L("AFTI.BHIDE.HideTitle"), icon: "fa-solid fa-user-ninja" }, classes: ["afti-app"], rejectClose: false,
    content: `<p>${L("AFTI.BHIDE.HideHint", { rules: H.rules() })}</p><ul class="afti-list afti-bhide-mods">${rows}</ul>`,
    buttons: [
      { action: "all", label: L("AFTI.BHIDE.Mode.all"), icon: "fa-solid fa-eye-slash", default: true },
      { action: "party", label: L("AFTI.BHIDE.Mode.party"), icon: "fa-solid fa-people-group" }
    ]
  });
  if (mode) return hide(doc, { mode });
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
      <td>${r.visible ? `<span class="afti-badge ok">${L("AFTI.BHIDE.Sees")}</span>` : `<span class="afti-badge danger">${L("AFTI.BHIDE.DoesNotSee")}</span>`}</td></tr>`;
  }).join("");
  const env = H.environmentModifier(doc.object?.center ?? doc, doc.parent);
  const mods = env.breakdown.map(b => `${esc(b.label)} ${b.value > 0 ? "+" : ""}${b.value}`).join(" · ") || L("AFTI.BHIDE.NoMods");
  const choice = await foundry.applications.api.DialogV2.wait({
    window: { title: `${L("AFTI.BHIDE.Breakdown")}: ${doc.name}`, icon: "fa-solid fa-user-ninja" }, classes: ["afti-app"], rejectClose: false,
    position: { width: 480 },
    content: `<p><strong>${L("AFTI.BHIDE.Roll")}:</strong> ${st.hidden ? st.roll : "—"} · <strong>${L("AFTI.BHIDE.Mods")}:</strong> ${mods}</p>
      <p class="afti-muted">${L("AFTI.BHIDE.RulesNow", { rules: H.rules() })} · ${L(`AFTI.BHIDE.Mode.${st.mode ?? "all"}`)}${st.force ? ` · ${L(`AFTI.BHIDE.Force.${st.force}`)}` : ""}</p>
      <table class="afti-bhide-table"><thead><tr><th>${L("AFTI.BHIDE.Observer")}</th><th>${L("AFTI.BHIDE.Passive")}</th><th>${L("AFTI.BHIDE.DC")}</th><th></th></tr></thead>
      <tbody>${rows || `<tr><td colspan="4" class="afti-empty">${L("AFTI.BHIDE.NoObservers")}</td></tr>`}</tbody></table>`,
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
  reg("gmReport", { scope: "world", config: true, type: Boolean, default: true });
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
    hide, reveal, force, canSee: H.canSee, environmentModifier: H.environmentModifier, rules: H.rules,
    isHidden: t => !!H.state(t.document ?? t)?.hidden, openHide: hideDialog, openBreakdown: breakdownDialog
  };
  game.modules.get(MODULE_ID).api = api;
  AFTI.core.register({ id: MODULE_ID, key: "bhide", name: "B.Hide", category: "exploracion", api });
  AFTI.core.registerQuery(`${MODULE_ID}.reveal`, async ({ token }) => {
    const doc = await fromUuid(token);
    if (doc) await reveal(doc, { silent: true });
    return { ok: true };
  });
  game.keybindings.register(MODULE_ID, "hide", {
    name: "AFTI.BHIDE.HideTitle", editable: [{ key: "KeyH", modifiers: ["Shift"] }],
    onDown: () => { const t = canvas.tokens?.controlled[0]; if (t) hideDialog(t); return true; }
  });
});

Hooks.once("setup", () => {
  AFTI.core.visibility.register(`${MODULE_ID}.stealth`, { priority: 80, test: visibilityTest });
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

// Botón en el HUD del token.
Hooks.on("renderTokenHUD", (hud, html) => {
  const root = html instanceof HTMLElement ? html : html[0];
  const doc = hud.object?.document;
  if (!doc?.actor || root.querySelector(".afti-bhide-hud")) return;
  const hidden = !!H.state(doc)?.hidden;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = `control-icon afti-hud-btn afti-bhide-hud ${hidden ? "active" : ""}`;
  btn.dataset.tooltip = game.user.isGM ? L("AFTI.BHIDE.Breakdown") : (hidden ? L("AFTI.BHIDE.LeaveTitle") : L("AFTI.BHIDE.HideTitle"));
  btn.innerHTML = `<i class="fa-solid fa-user-ninja"></i>`;
  btn.addEventListener("click", ev => {
    ev.preventDefault();
    if (game.user.isGM && !(ev.shiftKey && doc.isOwner)) breakdownDialog(doc);
    else hideDialog(doc);
  });
  root.querySelector(".col.right")?.append(btn);
});

Hooks.once("ready", () => {
  AFTI.core.ui.register({
    id: "bhide", module: MODULE_ID, label: "AFTI.BHIDE.Title", icon: "fa-solid fa-user-ninja", order: 90,
    refreshOn: ["updateToken", "canvasReady", "afti.bhide.hidden", "afti.bhide.revealed"],
    render(element) {
      const hidden = canvas.tokens?.placeables.filter(t => H.state(t.document)?.hidden) ?? [];
      const esc = AFTI.core.utils.escape;
      const b = AFTI.core.utils.button;
      element.innerHTML = `<div class="afti-muted">${L("AFTI.BHIDE.RulesNow", { rules: H.rules() })}</div>` + (hidden.length ? `<ul class="afti-list">${hidden.map(t => {
        const st = H.state(t.document);
        return `<li data-id="${t.id}"><img src="${t.document.texture.src}"><span class="afti-grow"><strong>${esc(t.name)}</strong><br>
          <span class="afti-muted">${L("AFTI.BHIDE.Roll")} ${st.roll} · ${L(`AFTI.BHIDE.Mode.${st.mode ?? "all"}`)}</span>
          ${st.force ? `<span class="afti-badge warn">${L(`AFTI.BHIDE.Force.${st.force}`)}</span>` : ""}</span>
          ${b({ action: "detail", icon: "fa-solid fa-list", cls: "small" })}
          ${b({ action: "reveal", icon: "fa-solid fa-person-rays", cls: "small danger" })}</li>`;
      }).join("")}</ul>` : `<p class="afti-empty">${L("AFTI.BHIDE.NobodyHidden")}</p>`);
      element.querySelectorAll("li[data-id]").forEach(li => {
        const t = canvas.tokens.get(li.dataset.id);
        li.querySelector("[data-afti-action=detail]").addEventListener("click", () => breakdownDialog(t));
        li.querySelector("[data-afti-action=reveal]").addEventListener("click", () => reveal(t));
      });
    }
  });
  Hooks.callAll("afti.bhide.ready", AFTI.bhide);
});
