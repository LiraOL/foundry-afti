/**
 * Compendio de trampas: las que vienen hechas y las que guarda el GM para usarlas más tarde, en cualquier escena.
 * Las guardadas van en un ajuste del mundo y se pueden exportar a un archivo para llevarlas a otro.
 */
import * as I from "./api.js";
import * as Z from "./zones.js";
import * as O from "./options.js";

const { MODULE_ID } = I;
const { ApplicationV2, DialogV2 } = foundry.applications.api;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const snd = (name, hear = "near") => ({ type: "playSound", value: { src: `modules/afti-core/sounds/${name}.wav`, volume: 0.8, hear, range: 12 } });
const hit = (formula, type, ability, dc, { half = true, status = "" } = {}) => ({ type: "damage", value: { formula, type, ability, dc, half, status } });

/** Opciones para el jugador: [cuál, dificultad]. */
const opts = (...list) => list.map(([preset, dc]) => ({ ...O.create(preset), dc }));

/** Trampas que vienen hechas (way: lo que puede hacer el jugador al verla). El nombre y el texto están en los archivos de idioma. */
const READY = [
  { id: "pit", way: [["jump", 12]], avoid: false, icon: "fa-solid fa-circle-down", detectDC: 14, saveAbility: "", damage: "", actions: [snd("stone"), hit("2d6", "bludgeoning", "dex", 13, { half: false, status: "prone" })], once: false },
  { id: "spikes", way: [["jump", 14]], avoid: false, icon: "fa-solid fa-mountain", detectDC: 15, saveAbility: "", damage: "", actions: [snd("stone"), hit("4d6", "piercing", "dex", 13, { status: "prone" })], once: false },
  { id: "arrow", way: [["disarm", 13]], icon: "fa-solid fa-bullseye", detectDC: 13, saveAbility: "", damage: "", actions: [snd("dart"), hit("1d10", "piercing", "dex", 13, { half: false })] },
  { id: "darts", way: [["disarm", 15]], icon: "fa-solid fa-syringe", detectDC: 15, saveAbility: "", damage: "", actions: [snd("dart"), hit("1d4", "piercing", "dex", 14, { half: false }), hit("2d6", "poison", "con", 13, { status: "poisoned" })] },
  { id: "blade", way: [["jump", 15], ["disarm", 15]], icon: "fa-solid fa-scissors", detectDC: 15, saveAbility: "dex", saveDC: 14, damage: "3d8", damageType: "slashing", actions: [snd("click")], once: false },
  { id: "net", way: [["disarm", 12]], icon: "fa-solid fa-border-all", detectDC: 12, saveAbility: "", damage: "", actions: [snd("click"), hit("", "bludgeoning", "dex", 12, { half: false, status: "restrained" })] },
  { id: "gas", way: [["disarm", 15]], icon: "fa-solid fa-smog", detectDC: 15, saveAbility: "", damage: "", actions: [snd("click"), hit("3d6", "poison", "con", 13, { status: "poisoned" })] },
  { id: "sleep", way: [["disarm", 15]], icon: "fa-solid fa-bed", detectDC: 15, saveAbility: "", damage: "", actions: [snd("click"), hit("", "poison", "con", 13, { half: false, status: "unconscious" })] },
  { id: "fire", way: [["jump", 14], ["disarm", 16]], icon: "fa-solid fa-fire", detectDC: 15, saveAbility: "dex", saveDC: 14, damage: "4d6", damageType: "fire", actions: [snd("magic")], once: false },
  { id: "shock", way: [["jump", 14], ["disarm", 17]], icon: "fa-solid fa-bolt", detectDC: 16, saveAbility: "dex", saveDC: 14, damage: "4d6", damageType: "lightning", actions: [snd("magic")], once: false },
  { id: "collapse", icon: "fa-solid fa-hill-rockslide", detectDC: 15, saveAbility: "dex", saveDC: 15, damage: "4d10", damageType: "bludgeoning", actions: [snd("stone", "scene")] },
  { id: "alarm", way: [["jump", 10], ["disarm", 14]], icon: "fa-solid fa-bell", kind: "plate", detectDC: 14, avoid: true, who: "players", once: true, actions: [snd("alarm", "scene")] }
];

/** Lo que se guarda de una zona: todo menos dónde está. */
const FIELDS = ["kind", "label", "who", "detectDC", "share", "rollOnly", "avoid", "saveAbility", "saveDC", "damage", "damageType", "text", "announce", "stop", "once", "destScene", "destLevel", "destX", "destY", "party", "ask", "marker", "actions", "actionsOut", "options"];
export const extract = draft => foundry.utils.deepClone(Object.fromEntries(FIELDS.filter(k => draft[k] !== undefined).map(k => [k, draft[k]])));

export function ready() {
  return READY.map(({ id, icon, way = [], ...data }) => {
    const kind = data.kind ?? "trap", name = L(`AFTI.BINTERACT.Ready.${id}`);
    const text = game.i18n.has(`AFTI.BINTERACT.ReadyText.${id}`) ? L(`AFTI.BINTERACT.ReadyText.${id}`) : "";
    return { id, icon, name, data: { ...Z.TEMPLATES[kind], ...foundry.utils.deepClone(data), options: opts(...way), kind, label: name, text } };
  });
}
export const saved = () => (game.settings.get(MODULE_ID, "library") ?? []).filter(e => e?.id && e.data);
const store = list => game.settings.set(MODULE_ID, "library", list);
export const find = id => [...saved(), ...ready()].find(e => e.id === id) ?? null;

/** Guarda un borrador. Con el mismo nombre que otra, pregunta antes si la cambia. Devuelve el nombre, o null. */
export async function saveAs(draft) {
  const esc = AFTI.core.utils.escape;
  const name = await DialogV2.prompt({
    window: { title: "AFTI.BINTERACT.Library.Save", icon: "fa-solid fa-bookmark" }, classes: ["afti-app"], rejectClose: false,
    content: `<label class="afti-field wide"><span>${L("AFTI.BINTERACT.Field.label")}</span><input type="text" name="name" value="${esc(draft.label || L(`AFTI.BINTERACT.Type.${draft.kind}`))}" autofocus></label>`,
    ok: { label: L("AFTI.CORE.Save"), icon: "fa-solid fa-bookmark", callback: (ev, button) => button.form.elements.name.value.trim() || null }
  });
  if (!name || name === "ok") return null;
  const list = foundry.utils.deepClone(saved());
  const same = list.find(e => e.name.toLowerCase() === name.toLowerCase());
  if (same && !(await AFTI.core.utils.confirm(L("AFTI.BINTERACT.Library.Save"), L("AFTI.BINTERACT.Library.Replace", { name: esc(name) })))) return null;
  const entry = { id: same?.id ?? foundry.utils.randomID(10), name, data: { ...extract(draft), label: name } };
  await store(same ? list.map(e => (e === same ? entry : e)) : [...list, entry]);
  ui.notifications.info(L("AFTI.BINTERACT.Library.Saved", { name }));
  return name;
}

/** Guarda una zona que ya está en el mapa. */
export function saveZone(behavior) {
  const s = behavior.system.toObject();
  return saveAs({ ...Z.toDraft(s), label: s.label || I.labelOf(behavior) });
}

/** El GM marca dónde va y se crea. */
export async function place(id) {
  const entry = find(id);
  return entry && Z.TEMPLATES[entry.data.kind] ? Z.create(entry.data.kind, null, entry.data) : null;
}

function exportFile() {
  const data = { type: "afti-binteract.library", version: 1, entries: saved() };
  foundry.utils.saveDataToFile(JSON.stringify(data, null, 2), "application/json", "afti-trampas.json");
}

async function importFile(file) {
  let entries = null;
  try { entries = JSON.parse(await foundry.utils.readTextFromFile(file))?.entries; } catch { /* no es nuestro archivo */ }
  const good = (Array.isArray(entries) ? entries : []).filter(e => typeof e?.name === "string" && Z.TEMPLATES[e.data?.kind]);
  if (!good.length) return ui.notifications.warn(L("AFTI.BINTERACT.Library.BadFile"));
  const list = foundry.utils.deepClone(saved());
  const names = new Set(list.map(e => e.name.toLowerCase()));
  const added = good.filter(e => !names.has(e.name.toLowerCase())).map(e => ({ id: foundry.utils.randomID(10), name: e.name, data: extract(e.data) }));
  await store([...list, ...added]);
  ui.notifications.info(L("AFTI.BINTERACT.Library.Imported", { n: added.length }));
}

/* ------------------------------------------------------------------ */

let app = null;

export class LibraryApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "afti-binteract-library", classes: ["afti-app"],
    window: { title: "AFTI.BINTERACT.Library.Title", icon: "fa-solid fa-book-skull", resizable: true },
    position: { width: 600, height: 640 }
  };
  static open() {
    if (!game.user.isGM) return ui.notifications.warn(L("AFTI.CORE.OnlyGM"));
    app ??= new LibraryApp();
    return app.render({ force: true });
  }
  static refresh() { if (app?.rendered) app.render(); }

  async _renderHTML() {
    const esc = AFTI.core.utils.escape, b = AFTI.core.utils.button;
    const note = d => [
      d.detectDC ? `${L("AFTI.BINTERACT.Field.dc")} ${d.detectDC}` : "", d.damage ? `${d.damage} ${L("AFTI.BINTERACT.Damage")}` : "",
      AFTI.core.ui.summary(d.actions), d.destScene ? `→ ${AFTI.core.ui.placeName({ scene: d.destScene })}` : ""
    ].filter(Boolean).join(" · ");
    const row = (e, own) => `<li data-id="${e.id}"><i class="${e.icon ?? I.ICONS[e.data.kind]} afti-library-icon"></i>
      <span class="afti-grow"><strong>${esc(e.name)}</strong><br><span class="afti-muted">${esc(note(e.data))}</span></span>
      ${own ? b({ action: "rename", icon: "fa-solid fa-pen", cls: "small", title: L("AFTI.BINTERACT.Library.Rename") }) + b({ action: "delete", icon: "fa-solid fa-trash", cls: "small danger", title: L("AFTI.CORE.Delete") }) : ""}
      ${b({ action: "place", icon: "fa-solid fa-location-dot", label: L("AFTI.BINTERACT.Library.Place"), cls: "small primary" })}</li>`;
    const own = saved();
    const div = document.createElement("div");
    div.className = "afti-col";
    div.innerHTML = `
      <div class="afti-section-title"><i class="fa-solid fa-bookmark"></i> <span class="afti-grow">${L("AFTI.BINTERACT.Library.Own")}</span>
        ${b({ action: "import", icon: "fa-solid fa-file-import", cls: "small", title: L("AFTI.BINTERACT.Library.Import") })}${own.length ? b({ action: "export", icon: "fa-solid fa-file-export", cls: "small", title: L("AFTI.BINTERACT.Library.Export") }) : ""}</div>
      ${own.length ? `<ul class="afti-list">${own.map(e => row(e, true)).join("")}</ul>` : `<p class="afti-empty">${L("AFTI.BINTERACT.Library.Empty")}</p>`}
      <div class="afti-section-title"><i class="fa-solid fa-box-archive"></i> ${L("AFTI.BINTERACT.Library.Ready")}</div>
      <ul class="afti-list">${ready().map(e => row(e, false)).join("")}</ul>
      <input type="file" accept=".json" hidden>`;
    return div;
  }

  _replaceHTML(result, content) {
    const top = content.scrollTop;
    content.replaceChildren(result);
    content.scrollTop = top;
  }

  async _onRender(context, options) {
    await super._onRender(context, options);
    const root = this.element, file = root.querySelector("input[type=file]");
    const entryOf = x => find(x.closest("[data-id]")?.dataset.id);
    const doing = {
      place: async x => {
        const behavior = await place(entryOf(x).id);
        if (behavior) AFTI.binteract.editEvent(behavior);
      },
      rename: async x => {
        const e = entryOf(x);
        const name = await DialogV2.prompt({
          window: { title: "AFTI.BINTERACT.Library.Rename" }, classes: ["afti-app"], rejectClose: false,
          content: `<input type="text" name="name" class="afti-input-big" value="${AFTI.core.utils.escape(e.name)}" autofocus>`,
          ok: { label: L("AFTI.CORE.Save"), callback: (ev, button) => ({ name: button.form.elements.name.value.trim() }) }
        });
        if (name?.name) await store(saved().map(s => (s.id === e.id ? { ...s, name: name.name, data: { ...s.data, label: name.name } } : s)));
      },
      delete: async x => {
        const e = entryOf(x);
        if (await AFTI.core.utils.confirm(L("AFTI.CORE.Delete"), L("AFTI.BINTERACT.Library.DeleteConfirm", { name: AFTI.core.utils.escape(e.name) }))) await store(saved().filter(s => s.id !== e.id));
      },
      export: () => exportFile(),
      import: () => file.click()
    };
    root.querySelectorAll("[data-afti-action]").forEach(x => x.addEventListener("click", async () => {
      try { await doing[x.dataset.aftiAction]?.(x); }
      catch (err) { console.error("AFTI | B.Interact", err); ui.notifications.error(err.message); }
    }));
    file.addEventListener("change", () => { if (file.files[0]) importFile(file.files[0]); });
  }
}

export function register() {
  game.settings.register(MODULE_ID, "library", {
    scope: "world", config: false, type: Array, default: [], onChange: () => { LibraryApp.refresh(); Hooks.callAll("afti.binteract.library"); }
  });
}
