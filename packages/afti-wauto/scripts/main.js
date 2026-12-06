import * as A from "./api.js";
import * as Run from "./runner.js";
import { RoutesApp } from "./apps/routes-app.js";
import { RoutineApp } from "./apps/routine-app.js";
import { PreviewApp } from "./apps/preview-app.js";

const { MODULE_ID } = A;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));

function registerSettings() {
  const reg = (key, data) => game.settings.register(MODULE_ID, key, {
    name: `AFTI.WAUTO.Settings.${key}.name`, hint: `AFTI.WAUTO.Settings.${key}.hint`, ...data
  });
  reg("paused", {
    scope: "world", config: true, type: Boolean, default: false,
    onChange: v => { if (!v) Run.sync(); Hooks.callAll("afti.wauto.paused", v); }
  });
  reg("animate", { scope: "world", config: true, type: Boolean, default: true });
  reg("pauseInCombat", { scope: "world", config: true, type: Boolean, default: true });
}

async function resolveToken(token) {
  if (typeof token === "string") token = await fromUuid(token);
  return token?.document ?? token ?? null;
}

const openApp = (App, key, options) => {
  const app = foundry.applications.instances.get(key) ?? new App(options);
  return app.render({ force: true });
};

function createApi() {
  return {
    STEP_TYPES: A.STEP_TYPES,
    /** Estado que tendría el token en ese instante: {hidden, center, label…}. */
    stateAt: (token, worldTime = game.time.worldTime) => A.stateAt(token, worldTime),
    /** Línea temporal de la escena entre dos instantes (por defecto, hoy). */
    preview: (scene = canvas.scene, from, to) => A.preview(scene, from, to),
    routes: scene => A.routesOf(scene ?? canvas.scene),
    /** Pausa global (sin token) o de un token. */
    async pause(token) {
      if (!token) return game.settings.set(MODULE_ID, "paused", true);
      const doc = await resolveToken(token);
      if (doc) return Run.setPaused(doc, true, "token");
    },
    async resume(token) {
      if (!token) return game.settings.set(MODULE_ID, "paused", false);
      const doc = await resolveToken(token);
      if (doc) return Run.setPaused(doc, false);
    },
    isPaused: token => (token ? !!Run.pauseReason(token.document ?? token) : !!A.setting("paused")),
    pauseReason: token => Run.pauseReason(token.document ?? token),
    /** Coloca todo en su estado actual sin animar. */
    sync: scene => Run.sync(scene ?? null),
    openRoutes: (scene = canvas.scene) => openApp(RoutesApp, `afti-wauto-routes-${scene.id}`, { scene }),
    openRoutine: token => {
      const doc = token.document ?? token;
      return openApp(RoutineApp, `afti-wauto-routine-${doc.id}`, { token: doc });
    },
    openPreview: (scene = canvas.scene) => openApp(PreviewApp, `afti-wauto-preview-${scene.id}`, { scene })
  };
}

/* ------------------------------------------------------------------ */
/*  Hooks                                                              */
/* ------------------------------------------------------------------ */

Hooks.once("init", () => {
  registerSettings();
  const api = createApi();
  game.modules.get(MODULE_ID).api = api;
  AFTI.core.register({ id: MODULE_ID, key: "wauto", name: "W.Auto", category: "mundo", api });
});

Hooks.once("ready", () => {
  AFTI.core.ui.register({
    id: "wauto", module: MODULE_ID, label: "AFTI.WAUTO.Title", icon: "fa-solid fa-route", order: 50,
    refreshOn: ["afti.wclock.minute", "afti.wclock.jump", "afti.wauto.paused", "updateToken", "canvasReady", "combatStart", "deleteCombat"],
    render(element) {
      const esc = AFTI.core.utils.escape;
      const b = AFTI.core.utils.button;
      const docs = canvas.scene?.tokens.filter(t => A.routineOf(t)) ?? [];
      const g = Run.globallyPaused();
      element.innerHTML = `
        <div class="afti-row">
          ${b({ action: "global", icon: `fa-solid ${A.setting("paused") ? "fa-play" : "fa-pause"}`, label: L(A.setting("paused") ? "AFTI.WAUTO.ResumeAll" : "AFTI.WAUTO.PauseAll"), cls: A.setting("paused") ? "primary afti-grow" : "afti-grow" })}
          ${b({ action: "routes", icon: "fa-solid fa-route", title: L("AFTI.WAUTO.Routes"), cls: "small" })}
          ${b({ action: "preview", icon: "fa-solid fa-film", title: L("AFTI.WAUTO.Preview"), cls: "small" })}
          ${b({ action: "sync", icon: "fa-solid fa-arrows-rotate", title: L("AFTI.WAUTO.Sync"), cls: "small" })}
        </div>
        ${g ? `<p class="afti-badge warn">${L(`AFTI.WAUTO.Paused.${g}`)}</p>` : ""}
        ${docs.length ? `<ul class="afti-list">${docs.map(t => {
          const reason = Run.pauseReason(t);
          const st = A.stateAt(t);
          const paused = A.routineOf(t)?.paused;
          return `<li data-id="${t.id}"><img src="${t.texture.src}"><span class="afti-grow"><strong>${esc(t.name)}</strong><br>
            <span class="afti-muted">${esc(st?.label || "—")}</span>
            ${reason && reason !== "global" && reason !== "combat" ? `<span class="afti-badge warn">${L(`AFTI.WAUTO.Paused.${reason}`)}</span>` : ""}</span>
            ${b({ action: "edit", icon: "fa-solid fa-calendar-day", cls: "small" })}
            ${b({ action: "toggle", icon: `fa-solid ${paused ? "fa-play" : "fa-pause"}`, cls: paused ? "small primary" : "small" })}</li>`;
        }).join("")}</ul>` : `<p class="afti-empty">${L("AFTI.WAUTO.NoRoutines")}</p>`}`;
      element.querySelector("[data-afti-action=global]").addEventListener("click", () => game.settings.set(MODULE_ID, "paused", !A.setting("paused")));
      element.querySelector("[data-afti-action=routes]").addEventListener("click", () => AFTI.wauto.openRoutes());
      element.querySelector("[data-afti-action=preview]").addEventListener("click", () => AFTI.wauto.openPreview());
      element.querySelector("[data-afti-action=sync]").addEventListener("click", () => Run.sync());
      element.querySelectorAll("li[data-id]").forEach(li => {
        const doc = canvas.scene.tokens.get(li.dataset.id);
        li.querySelector("[data-afti-action=edit]").addEventListener("click", () => AFTI.wauto.openRoutine(doc));
        li.querySelector("[data-afti-action=toggle]").addEventListener("click", () => Run.setPaused(doc, !A.routineOf(doc)?.paused, "token"));
      });
    }
  });
  if (game.user.isActiveGM) Run.sync();
  Hooks.callAll("afti.wauto.ready", AFTI.wauto);
});

// Motor: cada cambio de hora del reloj (minutos y saltos).
Hooks.on("afti.wclock.tick", () => Run.schedule());
Hooks.on("canvasReady", () => { if (game.user.isActiveGM) Run.sync(canvas.scene); });
Hooks.on("updateScene", (scene, changes) => { if (changes.active && game.user.isActiveGM) Run.sync(scene); });
Hooks.on("deleteCombat", () => { if (game.user.isActiveGM) Run.sync(); });
Hooks.on("afti.talkto.close", () => { if (game.user.isActiveGM) Run.sync(); });
Hooks.on("updateToken", (doc, changes, options) => Run.onUpdateToken(doc, changes, options));

// HUD del token (GM): rutina.
Hooks.on("renderTokenHUD", (hud, html) => {
  if (!game.user.isGM) return;
  const doc = hud.object?.document;
  const root = html instanceof HTMLElement ? html : html[0];
  if (!doc || root.querySelector(".afti-wauto-hud")) return;
  const r = A.routineOf(doc);
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = `control-icon afti-hud-btn afti-wauto-hud ${r?.enabled ? "active" : ""}`;
  btn.dataset.tooltip = `${L("AFTI.WAUTO.RoutineTitle")}${r?.paused ? ` (${L("AFTI.WAUTO.Paused.token")})` : ""}`;
  btn.innerHTML = `<i class="fa-solid ${r?.paused ? "fa-circle-pause" : "fa-calendar-day"}"></i>`;
  btn.addEventListener("click", () => AFTI.wauto.openRoutine(doc));
  root.querySelector(".col.right")?.append(btn);
});

// Herramienta en los controles de tokens (GM): rutas de la escena.
Hooks.on("getSceneControlButtons", controls => {
  if (!game.user.isGM) return;
  const tokens = controls.tokens ?? controls.token;
  if (!tokens?.tools) return;
  tokens.tools.aftiWAuto = {
    name: "aftiWAuto", title: "AFTI.WAUTO.RoutesTitle", icon: "fa-solid fa-route",
    order: 101, button: true, visible: true, onChange: () => AFTI.wauto.openRoutes()
  };
});

// Cabecera de la configuración de escena.
Hooks.on("getHeaderControlsSceneConfig", (app, controls) => {
  if (!game.user.isGM) return;
  controls.push({ icon: "fa-solid fa-route", label: "AFTI.WAUTO.RoutesTitle", action: "aftiWAutoRoutes", onClick: () => AFTI.wauto.openRoutes(app.document) });
});
