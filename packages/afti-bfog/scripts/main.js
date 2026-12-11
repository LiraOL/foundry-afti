import { createFogFilterClass } from "./filter.js";

const MODULE_ID = "afti-bfog";
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/* ------------------------------------------------------------------ */
/*  Configuración por escena                                           */
/* ------------------------------------------------------------------ */

function sceneConfig(scene = canvas.scene) {
  const f = scene?.flags?.[MODULE_ID] ?? {};
  return {
    enabled: f.enabled ?? true,
    exploredSaturation: Number.isFinite(f.exploredSaturation) ? f.exploredSaturation : 0.2,
    exploredBrightness: Number.isFinite(f.exploredBrightness) ? f.exploredBrightness : 0.5,
    ghosts: f.ghosts ?? true
  };
}

/** Aplica el estilo de lo recordado al filtro de visibilidad de este cliente. */
function applyStyle() {
  const u = canvas.visibility?.filter?.uniforms;
  if (!u || !("aftiOn" in u)) return;
  const cfg = sceneConfig();
  u.aftiOn = cfg.enabled;
  u.aftiSat = cfg.exploredSaturation;
  u.aftiBright = cfg.exploredBrightness;
}

/* ------------------------------------------------------------------ */
/*  Última posición conocida (cada jugador, en sus flags)              */
/* ------------------------------------------------------------------ */

const lastPos = new Map();       // tokenId -> {x, y}
const wasVisible = new Map();    // tokenId -> boolean
let memory = {};                 // tokenId -> {x, y, img, w, h, name, time}
let dirty = false;
let ghostLayer = null;
let painting = 0;                // solo vale el último dibujo pedido

/** Tokens que este cliente recuerda: los que no son suyos. */
function tracked(token) {
  return !game.user.isGM && !token.document.isOwner && !token.document.hidden;
}

function loadMemory() {
  memory = foundry.utils.deepClone(game.user.getFlag(MODULE_ID, `seen.${canvas.scene?.id}`) ?? {});
  lastPos.clear();
  wasVisible.clear();
}

const saveMemory = foundry.utils.debounce(async () => {
  if (!dirty || !canvas.scene) return;
  dirty = false;
  const key = `flags.${MODULE_ID}.seen.${canvas.scene.id}`;
  try {
    await game.user.update({ [key]: foundry.data.operators.ForcedReplacement.create(foundry.utils.deepClone(memory)) });
  } catch (err) {
    // Si el usuario no puede escribir sus flags, la memoria se queda en esta sesión.
    AFTI.core.log(MODULE_ID, "no se pudo guardar la memoria", err);
  }
}, 4000);

function remember(token) {
  const p = lastPos.get(token.id) ?? { x: token.document.x, y: token.document.y };
  memory[token.id] = {
    x: p.x, y: p.y, img: token.document.texture.src, w: token.document.width, h: token.document.height,
    name: token.document.name, time: game.time.worldTime
  };
  dirty = true;
  saveMemory();
  drawGhosts();
}

function forgetToken(id) {
  if (!(id in memory)) return;
  delete memory[id];
  dirty = true;
  saveMemory();
  drawGhosts();
}

function onRefreshToken(token, flags) {
  if (!tracked(token)) return;
  if (AFTI.core.has("afti-wweather") && AFTI.wweather.flashState?.()) return;      // lo visto con un relámpago no se recuerda
  const visible = !!token.visible;
  if (visible) lastPos.set(token.id, { x: token.x, y: token.y });
  const before = wasVisible.get(token.id);
  wasVisible.set(token.id, visible);
  if (before === undefined) {
    // Al entrar en la escena: hasta ahora no se sabía si este token se ve.
    if (visible) forgetToken(token.id);
    else if (token.id in memory) drawGhosts();
    return;
  }
  if (before && !visible) remember(token);
  else if (!before && visible) forgetToken(token.id);
}

function clearGhosts() {
  painting++;
  ghostLayer?.destroy({ children: true });
  ghostLayer = null;
}

/** Varios tokens que se pierden de vista a la vez se dibujan juntos. */
const drawGhosts = foundry.utils.debounce(paintGhosts, 50);

async function paintGhosts() {
  clearGhosts();
  if (!canvas.ready || game.user.isGM || !sceneConfig().ghosts) return;
  const ids = Object.keys(memory);
  if (!ids.length) return;
  const mine = painting;
  const c = new PIXI.Container();
  c.name = "afti-bfog-ghosts";
  c.eventMode = "none";
  c.zIndex = -10;
  const gs = canvas.grid.size;
  const alpha = game.settings.get(MODULE_ID, "ghostOpacity");
  for (const id of ids) {
    const m = memory[id];
    const tok = canvas.tokens.get(id);
    if (!tok || tok.visible) continue;          // el token ya no existe o se ve: sin fantasma
    try {
      const tex = await foundry.canvas.loadTexture(m.img);
      if (!tex) continue;
      const s = new PIXI.Sprite(tex);
      s.width = (m.w ?? 1) * gs;
      s.height = (m.h ?? 1) * gs;
      s.position.set(m.x, m.y);
      s.alpha = alpha;
      s.tint = 0xb0b8c8;
      c.addChild(s);
      const q = new PIXI.Text("?", { fontFamily: "Signika", fontSize: gs * 0.35, fill: 0xffffff, stroke: 0x000000, strokeThickness: 4 });
      q.anchor.set(1, 0);
      q.position.set(m.x + s.width - 4, m.y + 2);
      q.alpha = Math.min(1, alpha + 0.3);
      c.addChild(q);
    } catch (err) { /* textura no disponible */ }
  }
  if (!canvas.ready || mine !== painting) { c.destroy({ children: true }); return; }
  ghostLayer = canvas.interface.addChild(c);
  canvas.interface.sortChildren?.();
}

/* ------------------------------------------------------------------ */
/*  Excepciones del GM: alwaysVisibleTo                                */
/* ------------------------------------------------------------------ */

function grantedTo(tokenDoc, userId = game.user.id) {
  return (tokenDoc.getFlag(MODULE_ID, "alwaysVisibleTo") ?? []).includes(userId);
}

async function grantSight(user, token) {
  const doc = token.document ?? token;
  const id = user.id ?? user;
  const list = new Set(doc.getFlag(MODULE_ID, "alwaysVisibleTo") ?? []);
  list.add(id);
  return doc.setFlag(MODULE_ID, "alwaysVisibleTo", [...list]);
}

async function revokeSight(user, token) {
  const doc = token.document ?? token;
  const id = user.id ?? user;
  const list = (doc.getFlag(MODULE_ID, "alwaysVisibleTo") ?? []).filter(u => u !== id);
  return doc.setFlag(MODULE_ID, "alwaysVisibleTo", list);
}

/** Borra la memoria de un jugador en una escena (o en todas). */
async function forget(user = game.user, scene = canvas.scene) {
  user = typeof user === "string" ? game.users.get(user) : user;
  if (!user) return;
  const id = scene?.id ?? scene ?? null;
  const key = `flags.${MODULE_ID}.seen${id ? `.${id}` : ""}`;
  if (user.isSelf) forgetHere(id);
  if (foundry.utils.hasProperty(user, key)) await user.update({ [key]: new foundry.data.operators.ForcedDeletion() });
  if (!user.isSelf) AFTI.core.broadcast(`${MODULE_ID}.forget`, { user: user.id, scene: id }, { local: false });
}

/** Olvida lo que se ve ahora en el mapa, si es de esa escena. */
function forgetHere(sceneId) {
  if (sceneId && sceneId !== canvas.scene?.id) return;
  memory = {};
  drawGhosts();
}

/** Al reiniciar la niebla de una escena también se olvidan sus tokens. Cada jugador borra lo suyo; el GM, lo de los que no están. */
function onResetFog({ sceneId }) {
  if (!game.user.isGM) return forget(game.user, sceneId);
  if (AFTI.core.isActiveGM()) for (const u of game.users) if (!u.isGM && !u.active) forget(u, sceneId);
}

/* ------------------------------------------------------------------ */
/*  Comprobación: por qué un jugador no tendría niebla                 */
/* ------------------------------------------------------------------ */

const FOG = () => CONST.FOG_EXPLORATION_MODES ?? { DISABLED: 0, INDIVIDUAL: 1, SHARED: 2 };
const fogMode = scene => scene?.fog?.mode ?? (scene?.fog?.exploration === false ? FOG().DISABLED : FOG().INDIVIDUAL);

/**
 * Lista de avisos para la escena: `{id, level: "danger"|"warn"|"info", text, fix?}`.
 * `fix` es una función que lo corrige (solo GM).
 */
function diagnose(scene = canvas.scene) {
  const out = [];
  if (!scene) return out;
  const add = (id, level, data = {}, fix = null) => out.push({ id, level, text: L(`AFTI.BFOG.Diag.${id}`, data), fix });
  if (!scene.tokenVision) add("vision", "danger", {}, () => scene.update({ tokenVision: true }));
  if (fogMode(scene) === FOG().DISABLED) add("exploration", "warn", {}, () => scene.update({ "fog.mode": FOG().INDIVIDUAL }));
  // Con la regla de la noche de W.Light, la luz global es solo la del día.
  if (scene.environment?.globalLight?.enabled && !AFTI.wlight?.night?.applies(scene)) add("globalLight", "info", {}, () => scene.update({ "environment.globalLight.enabled": false }));
  if (scene === canvas.scene && canvas.ready) {
    const NONE = CONST.WALL_SENSE_TYPES?.NONE ?? 0;
    if (!canvas.walls.placeables.some(w => (w.document.sight ?? NONE) !== NONE)) add("walls", "info");
    const pcs = canvas.tokens.placeables.filter(t => t.actor?.hasPlayerOwner);
    const d = scene.dimensions;
    const diagonal = Math.hypot(d.sceneWidth, d.sceneHeight) / d.size * d.distance;
    const huge = pcs.filter(t => t.document.sight.enabled && t.document.sight.range >= diagonal * 0.6);
    if (huge.length) add("range", "warn", { names: huge.map(t => t.name).join(", "), max: Math.round(diagonal) });
    const blind = pcs.filter(t => !t.document.sight.enabled);
    if (blind.length) add("noSight", "warn", { names: blind.map(t => t.name).join(", ") },
      () => canvas.scene.updateEmbeddedDocuments("Token", blind.map(t => ({ _id: t.id, "sight.enabled": true }))));
    if (!pcs.length) add("noPcs", "info");
  }
  return out;
}

/** GM: ver la escena con la visión de todos los tokens de jugadores (otra vez = vista normal). */
function viewAsParty() {
  if (!game.user.isGM || !canvas.ready) return false;
  const pcs = canvas.tokens.placeables.filter(t => t.actor?.hasPlayerOwner && t.document.sight.enabled);
  const on = pcs.length && pcs.every(t => t.controlled) && canvas.tokens.controlled.length === pcs.length;
  canvas.tokens.releaseAll();
  if (on) return false;
  if (!pcs.length) { ui.notifications.warn(L("AFTI.BFOG.Diag.noPcs")); return false; }
  pcs.forEach((t, i) => t.control({ releaseOthers: i === 0 }));
  ui.notifications.info(L("AFTI.BFOG.ViewingAsParty"));
  return true;
}

/** Lista de avisos en HTML (con botón «Arreglar» si se puede). */
function diagnoseHTML(list) {
  const esc = AFTI.core.utils.escape;
  const icon = { danger: "fa-solid fa-circle-exclamation", warn: "fa-solid fa-triangle-exclamation", info: "fa-solid fa-circle-info" };
  if (!list.length) return `<p class="afti-bfog-ok"><i class="fa-solid fa-circle-check"></i> ${L("AFTI.BFOG.Diag.ok")}</p>`;
  return `<ul class="afti-bfog-diag">${list.map((d, i) => `<li class="${d.level}"><i class="${icon[d.level]}"></i>
    <span class="afti-grow">${esc(d.text)}</span>${d.fix ? `<button type="button" class="afti-btn small" data-fix="${i}">${L("AFTI.BFOG.Fix")}</button>` : ""}</li>`).join("")}</ul>`;
}

function bindFixes(element, list, after) {
  element.querySelectorAll("[data-fix]").forEach(b => b.addEventListener("click", async ev => {
    ev.preventDefault();
    await list[Number(b.dataset.fix)]?.fix?.();
    after?.();
  }));
}

/* ------------------------------------------------------------------ */
/*  Ventanas del GM                                                    */
/* ------------------------------------------------------------------ */

class FogConfig extends HandlebarsApplicationMixin(ApplicationV2) {
  constructor({ scene, ...options } = {}) {
    super({ id: `afti-bfog-config-${scene.id}`, ...options });
    this.scene = scene;
  }
  static DEFAULT_OPTIONS = {
    tag: "form", classes: ["afti-app"],
    window: { title: "AFTI.BFOG.ConfigTitle", icon: "fa-solid fa-cloud" },
    position: { width: 440, height: "auto" },
    form: { handler: FogConfig.#onSubmit, closeOnSubmit: true }
  };
  static PARTS = { main: { template: "modules/afti-bfog/templates/config.hbs" } };
  async _prepareContext() {
    const mode = fogMode(this.scene);
    return {
      cfg: sceneConfig(this.scene), tokenVision: this.scene.tokenVision,
      fogModes: Object.entries(FOG()).map(([k, v]) => ({ value: v, label: L(`AFTI.BFOG.FogModes.${k}`), selected: v === mode }))
    };
  }
  _onRender() {
    this.#diag = diagnose(this.scene);
    const box = this.element.querySelector(".afti-bfog-diagbox");
    if (box) { box.innerHTML = diagnoseHTML(this.#diag); bindFixes(box, this.#diag, () => this.render()); }
  }
  #diag = [];
  static async #onSubmit(event, form, formData) {
    const d = formData.object;
    await this.scene.update({
      [`flags.${MODULE_ID}`]: {
        enabled: !!d.enabled, ghosts: !!d.ghosts,
        exploredSaturation: Math.clamp(Number(d.exploredSaturation), 0, 1),
        exploredBrightness: Math.clamp(Number(d.exploredBrightness), 0, 1)
      },
      tokenVision: !!d.tokenVision,
      "fog.mode": Number(d.fogMode ?? FOG().INDIVIDUAL)
    });
  }
}

class SightDialog extends HandlebarsApplicationMixin(ApplicationV2) {
  constructor({ token, ...options } = {}) {
    super({ id: `afti-bfog-sight-${token.id}`, ...options });
    this.token = token;
  }
  static DEFAULT_OPTIONS = {
    tag: "form", classes: ["afti-app"],
    window: { title: "AFTI.BFOG.SightTitle", icon: "fa-solid fa-eye" },
    position: { width: 360, height: "auto" },
    form: { handler: SightDialog.#onSubmit, closeOnSubmit: true }
  };
  static PARTS = { main: { template: "modules/afti-bfog/templates/sight.hbs" } };
  async _prepareContext() {
    const list = this.token.getFlag(MODULE_ID, "alwaysVisibleTo") ?? [];
    return { name: this.token.name, users: game.users.filter(u => !u.isGM).map(u => ({ id: u.id, name: u.name, color: u.color?.css ?? u.color, checked: list.includes(u.id) })) };
  }
  static async #onSubmit(event, form, formData) {
    const ids = Object.entries(formData.object).filter(([, v]) => v).map(([k]) => k);
    await this.token.setFlag(MODULE_ID, "alwaysVisibleTo", ids);
  }
}

/* ------------------------------------------------------------------ */

function registerSettings() {
  game.settings.register(MODULE_ID, "ghostOpacity", {
    name: "AFTI.BFOG.Settings.ghostOpacity.name", hint: "AFTI.BFOG.Settings.ghostOpacity.hint",
    scope: "client", config: true, type: Number, default: 0.35, range: { min: 0.05, max: 1, step: 0.05 },
    onChange: () => drawGhosts()
  });
}

Hooks.once("init", () => {
  registerSettings();
  CONFIG.Canvas.visibilityFilter = createFogFilterClass(CONFIG.Canvas.visibilityFilter);
  const api = {
    forget, grantSight, revokeSight, sceneConfig, diagnose, viewAsParty,
    memory: () => foundry.utils.deepClone(memory),
    openConfig: (scene = canvas.scene) => new FogConfig({ scene }).render({ force: true }),
    openSight: token => new SightDialog({ token: token.document ?? token }).render({ force: true })
  };
  game.modules.get(MODULE_ID).api = api;
  AFTI.core.register({ id: MODULE_ID, key: "bfog", name: "B.Fog", category: "exploracion", api });
});

Hooks.once("setup", () => {
  // Excepción del GM: este jugador ve el token aunque esté fuera de su visión.
  AFTI.core.visibility.register(`${MODULE_ID}.grant`, {
    priority: 50,
    test: token => (!game.user.isGM && !token.document.hidden && grantedTo(token.document)) ? true : undefined
  });
  AFTI.core.on(`${MODULE_ID}.forget`, ({ user, scene }) => {
    if (user !== game.user.id) return;
    forgetHere(scene);
  });
});

Hooks.once("ready", () => game.socket.on("resetFog", onResetFog));
Hooks.on("canvasReady", () => { applyStyle(); loadMemory(); drawGhosts(); });
Hooks.on("canvasTearDown", clearGhosts);
Hooks.on("refreshToken", onRefreshToken);
Hooks.on("deleteToken", doc => { if (doc.parent === canvas.scene) forgetToken(doc.id); });
Hooks.on("updateScene", (scene, changed) => {
  if (scene === canvas.scene && foundry.utils.hasProperty(changed, `flags.${MODULE_ID}`)) { applyStyle(); drawGhosts(); }
});
Hooks.on("updateToken", (doc, changed) => {
  if (foundry.utils.hasProperty(changed, `flags.${MODULE_ID}`)) doc.object?.renderFlags.set({ refreshVisibility: true });
});

// Cabecera de la configuración de escena y HUD del token (GM).
Hooks.on("getHeaderControlsSceneConfig", (app, controls) => {
  if (!game.user.isGM) return;
  controls.push({ icon: "fa-solid fa-cloud", label: "AFTI.BFOG.ConfigTitle", action: "aftiBFog", onClick: () => AFTI.bfog.openConfig(app.document) });
});
Hooks.on("renderTokenHUD", (hud, html) => {
  if (!game.user.isGM) return;
  const root = html instanceof HTMLElement ? html : html[0];
  if (root.querySelector(".afti-bfog-hud")) return;
  const doc = hud.object?.document;
  const n = (doc?.getFlag(MODULE_ID, "alwaysVisibleTo") ?? []).length;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = `control-icon afti-hud-btn afti-bfog-hud ${n ? "active" : ""}`;
  btn.dataset.tooltip = L("AFTI.BFOG.SightTitle");
  btn.innerHTML = `<i class="fa-solid fa-eye-low-vision"></i>`;
  btn.addEventListener("click", () => AFTI.bfog.openSight(doc));
  root.querySelector(".col.right")?.append(btn);
});

Hooks.once("ready", () => {
  AFTI.core.ui.register({
    id: "bfog", module: MODULE_ID, label: "AFTI.BFOG.Title", icon: "fa-solid fa-cloud", order: 91,
    refreshOn: ["updateScene", "canvasReady", "createWall", "deleteWall", "updateToken", "controlToken"],
    render(element) {
      const scene = canvas.scene;
      if (!scene) { element.innerHTML = "—"; return; }
      const cfg = sceneConfig(scene);
      const b = AFTI.core.utils.button;
      const diag = diagnose(scene);
      const pcs = canvas.tokens.placeables.filter(t => t.actor?.hasPlayerOwner && t.document.sight.enabled);
      const asParty = pcs.length && pcs.every(t => t.controlled);
      element.innerHTML = `
        <p class="afti-hint">${L("AFTI.BFOG.GmNote")}</p>
        <div class="afti-row">
          ${b({ action: "party", icon: asParty ? "fa-solid fa-crown" : "fa-solid fa-users-viewfinder", label: L(asParty ? "AFTI.BFOG.ViewAsGM" : "AFTI.BFOG.ViewAsParty"), cls: `afti-grow ${asParty ? "active" : "primary"}` })}
        </div>
        ${diagnoseHTML(diag)}
        <div class="afti-row">
          ${b({ action: "vision", icon: "fa-solid fa-eye", label: L("AFTI.BFOG.TokenVision"), cls: scene.tokenVision ? "active" : "" })}
          ${b({ action: "style", icon: "fa-solid fa-palette", label: L("AFTI.BFOG.Styled"), cls: cfg.enabled ? "active" : "" })}
          ${b({ action: "ghosts", icon: "fa-solid fa-ghost", label: L("AFTI.BFOG.Ghosts"), cls: cfg.ghosts ? "active" : "" })}
        </div>
        <div class="afti-row">
          ${b({ action: "resetFog", icon: "fa-solid fa-rotate-left", label: L("AFTI.BFOG.ResetFog"), cls: "danger" })}
          ${b({ action: "forgetAll", icon: "fa-solid fa-eraser", label: L("AFTI.BFOG.ForgetAll") })}
          ${b({ action: "config", icon: "fa-solid fa-sliders" })}
        </div>`;
      const on = (a, fn) => element.querySelector(`[data-afti-action=${a}]`)?.addEventListener("click", fn);
      on("vision", () => scene.update({ tokenVision: !scene.tokenVision }));
      on("style", () => scene.setFlag(MODULE_ID, "enabled", !cfg.enabled));
      on("ghosts", () => scene.setFlag(MODULE_ID, "ghosts", !cfg.ghosts));
      on("resetFog", async () => {
        if (await AFTI.core.utils.confirm(L("AFTI.BFOG.ResetFog"), L("AFTI.BFOG.ResetFogConfirm"))) canvas.fog.reset();
      });
      on("forgetAll", async () => { for (const u of game.users.filter(u => !u.isGM)) await forget(u, scene); ui.notifications.info(L("AFTI.BFOG.Forgotten")); });
      on("config", () => AFTI.bfog.openConfig(scene));
      on("party", () => viewAsParty());
      bindFixes(element, diag);
    }
  });
  Hooks.callAll("afti.bfog.ready", AFTI.bfog);
});
