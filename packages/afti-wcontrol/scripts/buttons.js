/** Botones del GM: cada uno hace una lista de acciones (sonar una alarma, abrir un portón, sacar a los refuerzos…). */
import { MODULE_ID } from "./sections.js";

const { ApplicationV2 } = foundry.applications.api;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const ICONS = ["bolt", "bell", "door-open", "lightbulb", "music", "volume-high", "skull", "dragon", "users", "person-running", "fire", "cloud-bolt", "moon", "sun", "scroll", "comment", "hand", "star", "flag", "shield-halved", "key", "water"];
const COLORS = ["", "#7a2f2f", "#7a5a1f", "#2f6b3a", "#2b5570", "#56387a", "#4a4550"];

export const all = () => (game.settings.get(MODULE_ID, "buttons") ?? []).filter(b => b?.id);
const store = list => game.settings.set(MODULE_ID, "buttons", list);

/** Ejecuta un botón. Si hay un token seleccionado, hace de «quien lo activa». */
export async function press(id) {
  const b = all().find(x => x.id === id);
  if (!b) return;
  if (!b.actions?.length) return ButtonEditor.edit(b);
  const t = canvas.tokens?.controlled[0];
  return AFTI.core.actions.run(b.actions, {
    userId: game.user.id, scene: canvas.scene?.uuid, token: t?.document.uuid, actor: t?.actor?.uuid, point: t ? { x: t.center.x, y: t.center.y } : undefined
  });
}

let editing = false;

export function registerButtons() {
  AFTI.core.ui.register({
    id: "buttons", module: MODULE_ID, label: "AFTI.WCONTROL.Buttons.Title", icon: "fa-solid fa-bolt", order: 1, refreshOn: ["afti.wcontrol.buttons"],
    render(element) {
      const list = all(), esc = AFTI.core.utils.escape;
      element.innerHTML = `${list.length ? `<div class="afti-wcontrol-buttons">${list.map(b => `<button type="button" class="${editing ? "editing" : ""}" data-id="${b.id}" ${b.color ? `style="--key: ${esc(b.color)}"` : ""} title="${esc(AFTI.core.ui.summary(b.actions ?? []))}">
          <i class="fa-solid fa-${esc(b.icon || "bolt")}"></i><span>${esc(b.label)}</span>${editing ? `<i class="fa-solid fa-pen afti-wcontrol-pen"></i>` : ""}</button>`).join("")}</div>` : `<p class="afti-hint">${L("AFTI.WCONTROL.Buttons.Hint")}</p>`}
        <div class="afti-row"><button type="button" class="afti-btn small" data-new><i class="fa-solid fa-plus"></i> ${L("AFTI.WCONTROL.Buttons.New")}</button>
          ${list.length ? `<button type="button" class="afti-btn small ${editing ? "active" : ""}" data-edit><i class="fa-solid fa-pen"></i> ${L("AFTI.WCONTROL.Buttons.Edit")}</button>` : ""}</div>`;
      element.querySelector("[data-new]").addEventListener("click", () => ButtonEditor.edit({ id: foundry.utils.randomID(10), label: "", icon: "bolt", color: "", actions: [] }));
      element.querySelector("[data-edit]")?.addEventListener("click", () => { editing = !editing; Hooks.callAll("afti.wcontrol.buttons"); });
      element.querySelectorAll("[data-id]").forEach(b => b.addEventListener("click", () => (editing ? ButtonEditor.edit(all().find(x => x.id === b.dataset.id)) : press(b.dataset.id))));
    }
  });
}

class ButtonEditor extends ApplicationV2 {
  constructor({ button, ...options }) {
    super({ id: `afti-wcontrol-button-${button.id}`, ...options });
    this.draft = foundry.utils.deepClone(button);
  }

  static DEFAULT_OPTIONS = {
    tag: "form", classes: ["afti-app", "afti-wcontrol-button"],
    window: { title: "AFTI.WCONTROL.Buttons.One", icon: "fa-solid fa-bolt", resizable: true },
    position: { width: 520, height: "auto" },
    form: { handler: ButtonEditor.#onSubmit, closeOnSubmit: true }
  };

  static edit(button) {
    if (!button) return;
    return (foundry.applications.instances.get(`afti-wcontrol-button-${button.id}`) ?? new ButtonEditor({ button })).render({ force: true });
  }

  async _renderHTML() {
    const d = this.draft, esc = AFTI.core.utils.escape, exists = all().some(b => b.id === d.id), div = document.createElement("div");
    div.className = "afti-col";
    div.innerHTML = `<label class="afti-field wide"><span>${L("AFTI.WCONTROL.Buttons.Name")}</span><input type="text" name="label" value="${esc(d.label)}" autofocus></label>
      <div class="afti-wcontrol-icons">${ICONS.map(i => `<label><input type="radio" name="icon" value="${i}" ${i === d.icon ? "checked" : ""}><i class="fa-solid fa-${i}"></i></label>`).join("")}</div>
      <div class="afti-wcontrol-icons">${COLORS.map(c => `<label style="--key: ${c || "#8d8793"}"><input type="radio" name="color" value="${c}" ${c === (d.color ?? "") ? "checked" : ""}><i class="fa-solid ${c ? "fa-square" : "fa-ban"}"></i></label>`).join("")}</div>
      <strong>${L("AFTI.WCONTROL.Buttons.Does")}</strong><div data-list></div>
      <div class="afti-row">${exists ? `<button type="button" class="afti-btn danger" data-del><i class="fa-solid fa-trash"></i> ${L("AFTI.CORE.Delete")}</button>` : ""}<span class="afti-grow"></span>
        <button type="submit" class="afti-btn primary"><i class="fa-solid fa-floppy-disk"></i> ${L("AFTI.CORE.Save")}</button></div>`;
    return div;
  }

  _replaceHTML(result, content) { content.replaceChildren(result); }

  async _onRender(context, options) {
    await super._onRender(context, options);
    AFTI.core.ui.actionList(this.element.querySelector("[data-list]"), this.draft.actions ??= []);
    this.element.querySelector("[data-del]")?.addEventListener("click", async () => {
      await store(all().filter(b => b.id !== this.draft.id));
      this.close();
    });
  }

  static async #onSubmit(event, form, formData) {
    const { label, icon, color } = formData.object;
    const button = { ...this.draft, label: String(label ?? "").trim() || L("AFTI.WCONTROL.Buttons.One"), icon: icon || "bolt", color: color ?? "" };
    const list = all();
    await store(list.some(b => b.id === button.id) ? list.map(b => (b.id === button.id ? button : b)) : [...list, button]);
  }
}
