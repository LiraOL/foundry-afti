import { GalleryApp } from "./apps/gallery.js";

export const MODULE_ID = "afti-gallery";
const LOCAL_CATALOG = `modules/${MODULE_ID}/catalog.json`;

/** Catálogo remoto: el catalog.json de la rama main del repositorio del módulo (campo «url»). */
function defaultUrl() {
  const m = /github\.com\/([^/<>]+)\/([^/<>]+)/.exec(game.modules.get(MODULE_ID)?.url ?? "");
  return m ? `https://raw.githubusercontent.com/${m[1]}/${m[2]}/main/catalog.json` : "";
}

let cache = null;

function registerSettings() {
  game.settings.register(MODULE_ID, "catalogUrl", {
    name: "AFTI.GALLERY.Settings.catalogUrl.name", hint: "AFTI.GALLERY.Settings.catalogUrl.hint",
    scope: "world", config: true, type: String, default: defaultUrl()
  });
  game.settings.register(MODULE_ID, "showPlanned", {
    name: "AFTI.GALLERY.Settings.showPlanned.name", hint: "AFTI.GALLERY.Settings.showPlanned.hint",
    scope: "client", config: true, type: Boolean, default: true
  });
}

async function fetchJSON(url) {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}

/** Catálogo: local + remoto (el remoto gana si trae versión o estado distinto). */
async function loadCatalog({ force = false } = {}) {
  if (cache && !force) return cache;
  let local = { modules: [] };
  try { local = await fetchJSON(LOCAL_CATALOG); } catch (err) { console.warn("AFTI | catálogo local", err); }
  const byId = new Map(local.modules.map(m => [m.id, { ...m, source: "local" }]));
  const url = game.settings.get(MODULE_ID, "catalogUrl");
  if (url && !url.includes("<usuario>")) {
    try {
      const remote = await fetchJSON(url);
      for (const m of remote.modules ?? []) byId.set(m.id, { ...(byId.get(m.id) ?? {}), ...m, source: "remote" });
    } catch (err) { AFTI.core.log(MODULE_ID, "sin catálogo remoto", err.message); }
  }
  cache = [...byId.values()];
  return cache;
}

/** Estado de una entrada del catálogo. */
function stateOf(entry) {
  const mod = game.modules.get(entry.id);
  if (entry.status === "planned" && !mod) return "planned";
  if (!mod) return "notInstalled";
  if (!mod.active) return "installed";
  return "active";
}

/** Dependencias que faltan o están inactivas. */
function missingDeps(entry) {
  const out = [];
  for (const dep of entry.requires ?? []) {
    if (dep === game.system.id) continue;
    if (dep === "dnd5e") { out.push({ id: dep, state: "system" }); continue; }
    const m = game.modules.get(dep);
    if (!m) out.push({ id: dep, state: "notInstalled" });
    else if (!m.active) out.push({ id: dep, state: "installed" });
  }
  return out;
}

/** Activa un módulo y sus requisitos (solo GM) y recarga. */
async function activate(id) {
  if (!game.user.isGM) return ui.notifications.warn(game.i18n.localize("AFTI.CORE.OnlyGM"));
  const config = foundry.utils.deepClone(game.settings.get("core", "moduleConfiguration"));
  const visit = (mid, seen = new Set()) => {
    if (seen.has(mid)) return;
    seen.add(mid);
    const mod = game.modules.get(mid);
    if (!mod) throw new Error(game.i18n.format("AFTI.GALLERY.MissingInstall", { id: mid }));
    config[mid] = true;
    for (const r of mod.relationships?.requires ?? []) if (r.type === "module") visit(r.id, seen);
  };
  try { visit(id); } catch (err) { return ui.notifications.error(err.message); }
  const ok = await AFTI.core.utils.confirm(game.i18n.localize("AFTI.GALLERY.Activate"),
    game.i18n.format("AFTI.GALLERY.ActivateConfirm", { id }));
  if (!ok) return;
  await game.settings.set("core", "moduleConfiguration", config);
  foundry.utils.debouncedReload();
}

async function copyManifest(entry) {
  const text = entry.manifest ?? "";
  try {
    await navigator.clipboard.writeText(text);
    ui.notifications.info(game.i18n.localize("AFTI.GALLERY.Copied"));
  } catch {
    AFTI.core.utils.showHTML(entry.name, `<p>${game.i18n.localize("AFTI.GALLERY.CopyManual")}</p><input type="text" value="${AFTI.core.utils.escape(text)}" readonly style="width:100%">`);
  }
}

/** Abre o configura un módulo activo. */
function openModule(entry) {
  const key = entry.key ?? AFTI.modules[entry.id]?.key;
  const api = key ? AFTI[key] : null;
  if (typeof api?.open === "function") return api.open();
  if (typeof api?.openConfig === "function") return api.openConfig();
  const app = new foundry.applications.settings.SettingsConfig({ initialCategory: entry.id });
  return app.render({ force: true });
}

function createApi() {
  let app = null;
  return {
    open() {
      app ??= new GalleryApp();
      return app.render({ force: true });
    },
    loadCatalog, stateOf, missingDeps, activate, copyManifest, openModule,
    refresh: () => loadCatalog({ force: true }).then(() => app?.render())
  };
}

Hooks.once("init", () => {
  registerSettings();
  const api = createApi();
  game.modules.get(MODULE_ID).api = api;
  AFTI.core.register({ id: MODULE_ID, key: "gallery", name: "Afti Tools", category: "control", api });
});

// Botón en la pestaña de ajustes del juego.
Hooks.on("renderSettings", (app, html) => {
  if (!game.user.isGM) return;
  const root = html instanceof HTMLElement ? html : html[0];
  if (!root || root.querySelector(".afti-gallery-open")) return;
  const section = AFTI.core.utils.settingsSection(root);
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "afti-gallery-open";
  btn.innerHTML = `<i class="fa-solid fa-toolbox"></i> Afti Tools`;
  btn.addEventListener("click", () => AFTI.gallery.open());
  section.querySelector("h4").after(btn);
});

Hooks.once("ready", () => Hooks.callAll("afti.gallery.ready", AFTI.gallery));
