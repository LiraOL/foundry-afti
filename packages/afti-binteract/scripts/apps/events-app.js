/** GM: todos los eventos de la escena (placas, trampas, zonas, puertas y objetos). Se usa en su ventana y en W.Control. */
import * as I from "../api.js";
import * as Z from "../zones.js";
import * as D from "../doors.js";
import { EventEditor } from "./event-editor.js";
import * as Lib from "../library.js";

const { ApplicationV2 } = foundry.applications.api;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const CREATE = ["plate", "trap", "pass", "zone", "door", "tile"];
const CREATE_ICON = { ...I.ICONS, tile: "fa-solid fa-toggle-on" };

const kindOf = doc => ({ Wall: "door", Tile: "tile" }[doc.documentName] ?? "zone");

export function isEnabled(doc) {
  if (kindOf(doc) === "door") return !!D.dataOf(doc)?.enabled;
  if (kindOf(doc) === "tile") { const d = I.dataOf(doc); return !(d.used && (d.once || d.type === "trap")); }
  return !doc.disabled;
}

export async function setEnabled(doc, on) {
  if (kindOf(doc) === "door") return D.save(doc, { enabled: !!on });
  if (kindOf(doc) === "tile") return doc.update({ [`flags.${I.MODULE_ID}.used`]: !on });
  return doc.update({ disabled: !on });
}

/** Fila de la lista: icono, nombre, cuándo salta y qué hace. */
function rowData(doc) {
  const S = AFTI.core.ui.summary;
  const join = parts => parts.filter(([, v]) => v).map(([k, v]) => `${L(`AFTI.BINTERACT.When.${k}`)}: ${v}`).join(" — ");
  if (kindOf(doc) === "door") {
    const d = D.dataOf(doc);
    return { icon: I.ICONS.door, label: AFTI.core.ui.describe(doc.uuid), note: [d.key ? L("AFTI.BINTERACT.Key.Short", { key: d.key.name }) : "", join(D.MOMENTS.map(m => [m, S(d[m])]))].filter(Boolean).join(" — ") };
  }
  if (kindOf(doc) === "tile") {
    const d = I.dataOf(doc);
    const state = d.type === "lever" ? L(`AFTI.BINTERACT.State.${d.state}`) : "";
    return { icon: I.ICONS[d.type], label: I.labelOf(doc), note: [state, join([["use", S(d.onSuccess)], ["fail", S(d.onFail)]])].filter(Boolean).join(" · ") };
  }
  const s = doc.system;
  if (s.kind === "pass") {
    const to = AFTI.core.ui.placeName({ scene: s.destScene });
    return { icon: I.ICONS.pass, label: I.labelOf(doc), note: [to ? `→ ${to}` : L("AFTI.BINTERACT.Pass.NoDestShort"), S(Z.parseActions(s.actions))].filter(Boolean).join(" · ") };
  }
  const hit = [s.damage ? `${s.damage} ${L("AFTI.BINTERACT.Damage")}` : "", S(Z.parseActions(s.actions))].filter(Boolean).join(" · ");
  return { icon: I.ICONS[s.kind], label: I.labelOf(doc), note: join([[s.kind === "zone" ? "enter" : "in", hit], [s.kind === "zone" ? "leave" : "out", S(Z.parseActions(s.actionsOut))]]) };
}

const events = scene => [...Z.list(scene), ...D.list(scene), ...(scene?.tiles ?? []).filter(t => I.dataOf(t))];
const pointOf = doc => (kindOf(doc) === "door" ? D.centerOf(doc) : kindOf(doc) === "tile" ? I.tileCenter(doc) : Z.centerOf(doc.parent));

/** Prueba: como si lo activase el token seleccionado. No gasta los de un solo uso. */
async function test(doc) {
  const token = canvas.tokens.controlled[0]?.document ?? null;
  if (kindOf(doc) === "door") {
    const d = D.dataOf(doc);
    const moment = D.MOMENTS.find(m => d[m]?.length);
    return moment ? D.run(doc, moment, { userId: game.user.id, test: true }) : null;
  }
  if (!token) return ui.notifications.warn(L("AFTI.BINTERACT.TestToken"));
  if (kindOf(doc) === "tile") {
    return AFTI.core.actions.run(I.dataOf(doc).onSuccess, { test: true, userId: game.user.id, token: token.uuid, actor: token.actor?.uuid, scene: doc.parent.uuid, point: pointOf(doc) });
  }
  return Z.trigger(doc, token, { userId: game.user.id, test: true });
}

async function remove(doc) {
  const { label } = rowData(doc);
  const text = L(kindOf(doc) === "zone" ? "AFTI.BINTERACT.DeleteZone" : "AFTI.BINTERACT.DeleteEvent", { name: AFTI.core.utils.escape(label) });
  if (!(await AFTI.core.utils.confirm(L("AFTI.CORE.Delete"), text))) return;
  if (kindOf(doc) === "door") return D.remove(doc);
  if (kindOf(doc) === "tile") return doc.update({ [`flags.${I.MODULE_ID}`]: new foundry.data.operators.ForcedDeletion() });
  return Z.remove(doc);
}

export function renderEvents(element) {
  const esc = AFTI.core.utils.escape;
  const b = (act, icon, title, cls = "") => `<button type="button" class="afti-btn small ${cls}" data-do="${act}" title="${L(title)}" aria-label="${L(title)}"><i class="${icon}"></i></button>`;
  const list = events(canvas.scene);
  element.innerHTML = `
    <div class="afti-section-title"><i class="fa-solid fa-plus"></i> ${L("AFTI.BINTERACT.NewEvent")}</div>
    <div class="afti-binteract-new">${CREATE.map(k => `<button type="button" class="afti-btn" data-new="${k}" title="${L(`AFTI.BINTERACT.NewHint.${k}`)}"><i class="${CREATE_ICON[k]}"></i><span>${L(`AFTI.BINTERACT.New.${k}`)}</span></button>`).join("")}</div>
    <button type="button" class="afti-btn" data-library><i class="fa-solid fa-book-skull"></i> ${L("AFTI.BINTERACT.Library.Title")}</button>
    ${list.length ? `<ul class="afti-list afti-binteract-events">${list.map(doc => {
      const r = rowData(doc), on = isEnabled(doc), seen = kindOf(doc) === "door" ? 0 : I.detectedList(doc).length;
      return `<li data-uuid="${doc.uuid}" class="${on ? "" : "off"}">
        <button type="button" class="afti-btn small ${on ? "active" : ""}" data-do="toggle" title="${L(on ? "AFTI.BINTERACT.IsOn" : "AFTI.BINTERACT.IsOff")}"><i class="${r.icon}"></i></button>
        <span class="afti-grow"><strong>${esc(r.label)}</strong>${on ? "" : ` <span class="afti-badge">${L("AFTI.BINTERACT.Off")}</span>`}${seen ? ` <span class="afti-badge" title="${L("AFTI.BINTERACT.DetectedBy")}"><i class="fa-solid fa-eye"></i> ${seen}</span>` : ""}
          <br><span class="afti-muted">${esc(r.note) || L("AFTI.BINTERACT.DoesNothing")}</span></span>
        <span class="afti-binteract-tools">${b("edit", "fa-solid fa-pen", "AFTI.CORE.Edit")}${b("test", "fa-solid fa-play", "AFTI.CORE.ActionEditor.Test")}
        ${b("locate", "fa-solid fa-location-crosshairs", "AFTI.BINTERACT.Locate")}${kindOf(doc) === "zone" ? b("save", "fa-solid fa-bookmark", "AFTI.BINTERACT.Library.Save") : ""}${kindOf(doc) === "door" ? "" : b("reset", "fa-solid fa-rotate-left", "AFTI.BINTERACT.Reset")}${b("remove", "fa-solid fa-trash", "AFTI.CORE.Delete", "danger")}</span></li>`;
    }).join("")}</ul>` : `<p class="afti-empty">${L("AFTI.BINTERACT.NoneInScene")}</p>`}`;

  const safe = async fn => { try { await fn(); } catch (err) { console.error("AFTI | B.Interact", err); ui.notifications.error(err.message); } };
  element.querySelectorAll("[data-new]").forEach(btn => btn.addEventListener("click", () => safe(() => EventEditor.create(btn.dataset.new))));
  element.querySelector("[data-library]").addEventListener("click", () => Lib.LibraryApp.open());
  element.querySelectorAll("li[data-uuid]").forEach(li => {
    const doc = list.find(d => d.uuid === li.dataset.uuid);
    const on = (act, fn) => li.querySelector(`[data-do=${act}]`)?.addEventListener("click", () => safe(fn));
    on("toggle", () => setEnabled(doc, !isEnabled(doc)));
    on("edit", () => EventEditor.edit(doc));
    on("test", () => test(doc));
    on("locate", () => AFTI.core.ui.locate(pointOf(doc)));
    on("reset", () => I.reset(doc));
    on("save", () => Lib.saveZone(doc));
    on("remove", () => remove(doc));
  });
}

/* ------------------------------------------------------------------ */

let app = null;

export class EventsApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "afti-binteract-events", classes: ["afti-app"],
    window: { title: "AFTI.BINTERACT.Events", icon: "fa-solid fa-bolt", resizable: true },
    position: { width: 580, height: "auto" }
  };
  static HOOKS = ["updateTile", "deleteTile", "createRegion", "updateRegion", "deleteRegion", "createRegionBehavior", "updateRegionBehavior", "deleteRegionBehavior", "updateWall", "deleteWall", "canvasReady"];
  #hooks = [];

  static open() {
    if (!game.user.isGM) return ui.notifications.warn(L("AFTI.CORE.OnlyGM"));
    app ??= new EventsApp();
    return app.render({ force: true });
  }

  async _renderHTML() {
    const div = document.createElement("div");
    div.className = "afti-col";
    renderEvents(div);
    return div;
  }
  _replaceHTML(result, content) { content.replaceChildren(result); }

  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    const refresh = foundry.utils.debounce(() => this.rendered && this.render(), 120);
    this.#hooks = EventsApp.HOOKS.map(h => [h, Hooks.on(h, refresh)]);
  }
  _onClose(options) {
    super._onClose(options);
    for (const [h, id] of this.#hooks) Hooks.off(h, id);
    this.#hooks = [];
  }
}
