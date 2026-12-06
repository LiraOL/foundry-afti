import * as I from "./api.js";
import { InteractConfig } from "./apps/config.js";

const { MODULE_ID } = I;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const requested = new Set();      // detecciones ya pedidas al GM en esta sesión
let markers = null;

/* ------------------------------------------------------------------ */
/*  Comportamiento de región: trampa                                   */
/* ------------------------------------------------------------------ */

function defineTrapBehavior() {
  const Base = foundry.data.regionBehaviors?.RegionBehaviorType;
  if (!Base) return;
  const f = foundry.data.fields;
  class TrapBehavior extends Base {
    static LOCALIZATION_PREFIXES = ["AFTI.BINTERACT.Trap"];
    static defineSchema() {
      return {
        label: new f.StringField({ initial: "" }),
        detectDC: new f.NumberField({ initial: 15, integer: true, min: 0, nullable: true }),
        saveAbility: new f.StringField({ initial: "dex", blank: true, choices: () => ({ "": "—", ...Object.fromEntries(Object.entries(CONFIG.DND5E?.abilities ?? {}).map(([k, v]) => [k, v.label ?? k])) }) }),
        saveDC: new f.NumberField({ initial: 13, integer: true, min: 0 }),
        damage: new f.StringField({ initial: "2d6" }),
        damageType: new f.StringField({ initial: "piercing", blank: true, choices: () => ({ "": "—", ...Object.fromEntries(Object.entries(CONFIG.DND5E?.damageTypes ?? {}).map(([k, v]) => [k, v.label ?? k])) }) }),
        text: new f.StringField({ initial: "" }),
        actions: new f.StringField({ initial: "" }),
        once: new f.BooleanField({ initial: true })
      };
    }

    static async #onTokenMoveIn(event) {
      const token = event.data.token;
      const behavior = this.parent;
      const detected = !!this.detectDC && I.isDetected(behavior, token.actor);
      if (!detected && event.user.isSelf) token.stopMovement?.();
      if (!game.user.isActiveGM) return;
      await triggerTrap(behavior, token, { detected });
    }

    static events = {
      [CONST.REGION_EVENTS.TOKEN_MOVE_IN]: this.#onTokenMoveIn
    };
  }
  CONFIG.RegionBehavior.dataModels[`${MODULE_ID}.trap`] = TrapBehavior;
  CONFIG.RegionBehavior.typeIcons[`${MODULE_ID}.trap`] = "fa-solid fa-triangle-exclamation";
}

/** Dispara una trampa de región (GM activo). */
async function triggerTrap(behavior, token, { detected = false } = {}) {
  const sys = behavior.system;
  const actor = token.actor;
  const label = I.labelOf(behavior);
  const speaker = ChatMessage.getSpeaker({ token });
  if (detected) {
    ChatMessage.create({ speaker, content: `<p><i class="fa-solid fa-shoe-prints"></i> ${L("AFTI.BINTERACT.Avoided", { who: token.name, label })}</p>` });
    return;
  }
  ChatMessage.create({ speaker, content: `<h3><i class="fa-solid fa-triangle-exclamation"></i> ${AFTI.core.utils.escape(label)}</h3>${sys.text ? `<p>${sys.text}</p>` : ""}` });
  let saved = false;
  if (actor && sys.saveAbility && sys.saveDC) {
    try {
      const rolls = await actor.rollSavingThrow({ ability: sys.saveAbility, target: sys.saveDC }, { configure: false });
      saved = (rolls?.[0]?.total ?? 0) >= sys.saveDC;
    } catch (err) { console.error("AFTI | B.Interact salvación", err); }
  }
  if (actor && sys.damage) {
    try {
      const roll = await new Roll(sys.damage).evaluate();
      const amount = saved ? Math.floor(roll.total / 2) : roll.total;
      await roll.toMessage({ speaker, flavor: `${label}: ${L(saved ? "AFTI.BINTERACT.HalfDamage" : "AFTI.BINTERACT.FullDamage")}` });
      try { await actor.applyDamage([{ value: amount, type: sys.damageType || undefined }]); }
      catch { await actor.applyDamage(amount); }
    } catch (err) { console.error("AFTI | B.Interact daño", err); }
  }
  if (sys.actions) {
    try { await AFTI.core.actions.run(JSON.parse(sys.actions), { token: token.uuid, actor: actor?.uuid }); }
    catch (err) { console.error("AFTI | B.Interact acciones de trampa", err); }
  }
  Hooks.callAll("afti.binteract.triggered", behavior, token);
  if (sys.once) await behavior.update({ disabled: true });
}

/* ------------------------------------------------------------------ */
/*  Interactuar (jugador)                                              */
/* ------------------------------------------------------------------ */

async function use(target, tokenLike) {
  const tile = typeof target === "string" ? await fromUuid(target) : (target.document ?? target);
  const token = tokenLike?.document ?? tokenLike;
  const d = I.dataOf(tile);
  if (!d || !token) return null;
  if (d.type === "hideSpot" && AFTI.core.has("afti-bhide")) return AFTI.bhide.openHide(token);
  let roll = null;
  if (d.check?.skill && !(d.once && d.used)) {
    const rolls = await token.actor.rollSkill({ skill: d.check.skill });
    roll = rolls?.[0]?.total;
    if (!Number.isFinite(roll)) return null;
  }
  const res = await AFTI.core.askGM(`${MODULE_ID}.use`, { target: tile.uuid, token: token.uuid, roll, userId: game.user.id });
  if (!res?.ok && res?.reason) ui.notifications.warn(res.reason);
  return res;
}

async function interact(tokenLike = canvas.tokens?.controlled[0]) {
  const token = tokenLike?.document ?? tokenLike;
  if (!token?.actor) return ui.notifications.warn(L("AFTI.BINTERACT.SelectToken"));
  const tiles = I.inRange(token);
  if (!tiles.length) return ui.notifications.info(L("AFTI.BINTERACT.NothingNear"));
  if (tiles.length === 1) return use(tiles[0], token);
  const choice = await foundry.applications.api.DialogV2.wait({
    window: { title: L("AFTI.BINTERACT.Interact"), icon: "fa-solid fa-hand-pointer" }, classes: ["afti-app"], rejectClose: false,
    content: `<p>${L("AFTI.BINTERACT.Choose")}</p>`,
    buttons: tiles.slice(0, 6).map(t => ({ action: t.id, label: I.labelOf(t), icon: I.ICONS[I.dataOf(t).type] }))
  });
  const tile = tiles.find(t => t.id === choice);
  if (tile) return use(tile, token);
}

/* ------------------------------------------------------------------ */
/*  Detección pasiva y marcadores                                      */
/* ------------------------------------------------------------------ */

function secrets(scene = canvas.scene) {
  const out = [];
  for (const t of scene?.tiles ?? []) if (I.detectDC(t)) out.push(t);
  for (const r of scene?.regions ?? []) for (const b of r.behaviors) if (b.type === `${MODULE_ID}.trap` && !b.disabled && I.detectDC(b)) out.push(b);
  return out;
}

function pointOf(doc) {
  if (doc.documentName === "RegionBehavior") {
    const b = doc.parent.bounds ?? doc.parent.object?.bounds;
    if (b) return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    const s = doc.parent.shapes?.[0];
    return s ? { x: (s.x ?? 0) + (s.width ?? 0) / 2, y: (s.y ?? 0) + (s.height ?? 0) / 2 } : { x: 0, y: 0 };
  }
  return I.tileCenter(doc);
}

const checkDetection = foundry.utils.throttle(() => {
  if (game.user.isGM || !canvas.ready) return;
  const range = game.settings.get(MODULE_ID, "detectRange") * canvas.grid.size;
  const mine = canvas.tokens.placeables.filter(t => t.actor && t.document.isOwner);
  for (const doc of secrets()) {
    const dc = I.detectDC(doc);
    const p = pointOf(doc);
    const visible = canvas.visibility?.testVisibility?.(p, { tolerance: canvas.grid.size / 2 }) ?? true;
    if (!visible) continue;
    for (const t of mine) {
      const key = `${doc.uuid}|${t.actor.id}`;
      if (requested.has(key) || I.isDetected(doc, t.actor)) continue;
      if (Number(t.actor.system?.skills?.prc?.passive ?? 10) < dc) continue;
      if (Math.hypot(t.center.x - p.x, t.center.y - p.y) > range) continue;
      requested.add(key);
      AFTI.core.askGM(`${MODULE_ID}.detected`, { uuid: doc.uuid, actor: t.actor.uuid }).catch(() => requested.delete(key));
    }
  }
}, 500);

function myActors() {
  return game.actors.filter(a => a.isOwner && a.hasPlayerOwner);
}

/** ¿Este cliente debe ver el secreto? */
function iSee(doc) {
  if (game.user.isGM) return true;
  return myActors().some(a => I.isDetected(doc, a));
}

function drawMarkers() {
  markers?.destroy({ children: true });
  markers = null;
  if (!canvas.ready) return;
  const c = new PIXI.Container();
  c.name = "afti-binteract-markers";
  c.eventMode = "none";
  const gs = canvas.grid.size;
  for (const r of canvas.scene.regions) {
    for (const b of r.behaviors) {
      if (b.type !== `${MODULE_ID}.trap` || b.disabled) continue;
      if (!iSee(b)) continue;
      const p = pointOf(b);
      const g = new PIXI.Graphics();
      const s = gs * 0.45;
      const known = !game.user.isGM || myActors().some(a => I.isDetected(b, a)) || (b.getFlag(MODULE_ID, "detectedBy") ?? []).length;
      g.beginFill(0xc0392b, game.user.isGM && !known ? 0.45 : 0.85).lineStyle(3, 0xffffff, 0.9)
        .drawPolygon([p.x, p.y - s, p.x + s, p.y + s * 0.8, p.x - s, p.y + s * 0.8]).endFill();
      const t = new PIXI.Text("!", { fontFamily: "Signika", fontSize: s, fontWeight: "bold", fill: 0xffffff });
      t.anchor.set(0.5, 0.4);
      t.position.set(p.x, p.y + s * 0.15);
      c.addChild(g, t);
    }
  }
  markers = canvas.interface.addChild(c);
}

/* Losetas secretas: ocultas en los clientes que no las han detectado. */
function onRefreshTile(tile) {
  const d = I.dataOf(tile.document);
  if (!d?.detect || game.user.isGM) return;
  if (!iSee(tile.document) && tile.mesh) tile.mesh.visible = false;
}

/* ------------------------------------------------------------------ */

Hooks.once("init", () => {
  game.settings.register(MODULE_ID, "detectRange", {
    name: "AFTI.BINTERACT.Settings.detectRange.name", hint: "AFTI.BINTERACT.Settings.detectRange.hint",
    scope: "world", config: true, type: Number, default: 6, range: { min: 1, max: 30, step: 1 }
  });
  defineTrapBehavior();
  const api = {
    use, interact, isDetected: I.isDetected, reset: I.reset, dataOf: I.dataOf, inRange: I.inRange,
    trigger: triggerTrap, openConfig: tile => new InteractConfig({ tile: tile.document ?? tile }).render({ force: true }),
    TYPES: I.TYPES, ICONS: I.ICONS
  };
  game.modules.get(MODULE_ID).api = api;
  AFTI.core.register({ id: MODULE_ID, key: "binteract", name: "B.Interact", category: "exploracion", api });
  AFTI.core.registerQuery(`${MODULE_ID}.use`, data => AFTI.core.gmQueue(() => I.gmUse(data)));
  AFTI.core.registerQuery(`${MODULE_ID}.detected`, data => AFTI.core.gmQueue(() => I.gmMarkDetected(data)));
  game.keybindings.register(MODULE_ID, "interact", {
    name: "AFTI.BINTERACT.Interact", editable: [{ key: "KeyE", modifiers: ["Shift"] }],
    onDown: () => { interact(); return true; }
  });
});

Hooks.on("canvasReady", () => { requested.clear(); drawMarkers(); checkDetection(); });
Hooks.on("canvasTearDown", () => { markers?.destroy({ children: true }); markers = null; });
Hooks.on("refreshToken", token => { if (token.document.isOwner) checkDetection(); });
Hooks.on("sightRefresh", () => checkDetection());
Hooks.on("refreshTile", onRefreshTile);
for (const h of ["updateRegionBehavior", "createRegionBehavior", "deleteRegionBehavior", "updateRegion", "deleteRegion"]) Hooks.on(h, () => drawMarkers());
Hooks.on("updateTile", (doc, changed) => {
  if (foundry.utils.hasProperty(changed, `flags.${MODULE_ID}`)) doc.object?.renderFlags.set({ refresh: true });
});

// Configuración en la cabecera del tile (GM).
Hooks.on("getHeaderControlsTileConfig", (app, controls) => {
  if (!game.user.isGM) return;
  controls.push({ icon: "fa-solid fa-hand-pointer", label: "AFTI.BINTERACT.ConfigTitle", action: "aftiBInteract", onClick: () => AFTI.binteract.openConfig(app.document) });
});
// HUD de la loseta (GM) y del token (Interactuar).
Hooks.on("renderTileHUD", (hud, html) => {
  if (!game.user.isGM) return;
  const root = html instanceof HTMLElement ? html : html[0];
  if (root.querySelector(".afti-binteract-hud")) return;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = `control-icon afti-hud-btn afti-binteract-hud ${I.dataOf(hud.object.document) ? "active" : ""}`;
  btn.dataset.tooltip = L("AFTI.BINTERACT.ConfigTitle");
  btn.innerHTML = `<i class="fa-solid fa-hand-pointer"></i>`;
  btn.addEventListener("click", () => AFTI.binteract.openConfig(hud.object.document));
  root.querySelector(".col.right, .col.left")?.append(btn);
});
Hooks.on("renderTokenHUD", (hud, html) => {
  const doc = hud.object?.document;
  if (!doc?.actor || !doc.isOwner) return;
  const root = html instanceof HTMLElement ? html : html[0];
  if (root.querySelector(".afti-binteract-use")) return;
  const near = I.inRange(doc).length;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = `control-icon afti-hud-btn afti-binteract-use ${near ? "active" : ""}`;
  btn.dataset.tooltip = `${L("AFTI.BINTERACT.Interact")}${near ? ` (${near})` : ""}`;
  btn.innerHTML = `<i class="fa-solid fa-hand-pointer"></i>`;
  btn.addEventListener("click", () => interact(doc));
  root.querySelector(".col.left")?.append(btn);
});

Hooks.once("ready", () => {
  AFTI.core.ui.register({
    id: "binteract", module: MODULE_ID, label: "AFTI.BINTERACT.Title", icon: "fa-solid fa-hand-pointer", order: 92,
    refreshOn: ["updateTile", "updateRegionBehavior", "canvasReady", "afti.binteract.used", "afti.binteract.triggered"],
    render(element) {
      const esc = AFTI.core.utils.escape;
      const b = AFTI.core.utils.button;
      const tiles = canvas.scene?.tiles.filter(t => I.dataOf(t)) ?? [];
      const traps = [];
      for (const r of canvas.scene?.regions ?? []) for (const bh of r.behaviors) if (bh.type === `${MODULE_ID}.trap`) traps.push(bh);
      const rows = [
        ...tiles.map(t => { const d = I.dataOf(t); return { uuid: t.uuid, icon: I.ICONS[d.type], label: I.labelOf(t), note: [d.used ? L("AFTI.BINTERACT.IsUsed") : "", d.type === "lever" ? L(`AFTI.BINTERACT.State.${d.state}`) : "", d.detectedBy?.length ? `👁 ${d.detectedBy.length}` : ""].filter(Boolean).join(" · "), tile: true }; }),
        ...traps.map(bh => ({ uuid: bh.uuid, icon: I.ICONS.trap, label: I.labelOf(bh), note: [bh.disabled ? L("AFTI.BINTERACT.IsUsed") : "", (bh.getFlag(MODULE_ID, "detectedBy") ?? []).length ? `👁 ${(bh.getFlag(MODULE_ID, "detectedBy") ?? []).length}` : ""].filter(Boolean).join(" · "), tile: false }))
      ];
      element.innerHTML = rows.length ? `<ul class="afti-list">${rows.map(r => `<li data-uuid="${r.uuid}"><i class="${r.icon}"></i>
        <span class="afti-grow"><strong>${esc(r.label)}</strong><br><span class="afti-muted">${r.note}</span></span>
        ${r.tile ? b({ action: "edit", icon: "fa-solid fa-pen", cls: "small" }) : ""}
        ${b({ action: "reset", icon: "fa-solid fa-rotate-left", cls: "small" })}</li>`).join("")}</ul>`
        : `<p class="afti-empty">${L("AFTI.BINTERACT.NoneInScene")}</p>`;
      element.querySelectorAll("li[data-uuid]").forEach(li => {
        li.querySelector("[data-afti-action=edit]")?.addEventListener("click", async () => AFTI.binteract.openConfig(await fromUuid(li.dataset.uuid)));
        li.querySelector("[data-afti-action=reset]")?.addEventListener("click", () => I.reset(li.dataset.uuid));
      });
    }
  });
  Hooks.callAll("afti.binteract.ready", AFTI.binteract);
});
