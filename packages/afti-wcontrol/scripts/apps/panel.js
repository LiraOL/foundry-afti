import { MODULE_ID, ordered, move, isCollapsed, setCollapsed, draw, listen, sortable } from "../sections.js";
import { SectionWindow } from "./section-window.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const L = k => game.i18n.localize(k);

/**
 * Panel a pantalla completa para tablet. Muestra las secciones registradas con
 * AFTI.core.ui.register() y vuelve a dibujar cada una cuando salta uno de sus hooks.
 * Cada sección se arrastra para ordenarla, se pliega al pulsar su nombre y se puede sacar a otra ventana.
 */
export class ControlPanel extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "afti-wcontrol",
    classes: ["afti-wcontrol"],
    window: { title: "W.Control", frame: false, positioned: false, resizable: true },
    actions: {
      closePanel: ControlPanel.#onClose,
      pause: ControlPanel.#onPause,
      stopAll: ControlPanel.#onStopAll,
      toggleSection: ControlPanel.#onToggleSection,
      focus: ControlPanel.#onFocus,
      collapse: ControlPanel.#onCollapse,
      collapseAll: ControlPanel.#onCollapseAll,
      popSection: ControlPanel.#onPopSection,
      returnSection: ControlPanel.#onReturnSection,
      popPanel: ControlPanel.#onPopPanel,
      zoom: ControlPanel.#onZoom
    }
  };

  static PARTS = { main: { template: "modules/afti-wcontrol/templates/panel.hbs" } };

  /** Sección ampliada (o null). */
  focused = null;
  #hooks = [];
  #stops = [];

  async _prepareContext() {
    const hidden = new Set(game.settings.get(MODULE_ID, "hiddenSections"));
    const sections = ordered().map(s => ({
      id: s.id, icon: s.icon, label: L(s.label ?? s.id), pinned: !!s.pinned,
      hidden: !s.pinned && hidden.has(s.id), collapsed: this.focused !== s.id && isCollapsed(s.id), out: SectionWindow.isOpen(s.id)
    }));
    let visible = sections.filter(s => !s.hidden);
    if (this.focused) visible = visible.filter(s => s.id === this.focused || s.pinned);
    return {
      sections, visible, focused: this.focused, detached: !!this.window.windowId,
      allCollapsed: visible.length > 0 && visible.every(s => s.collapsed || s.out),
      paused: game.paused, scale: game.settings.get(MODULE_ID, "scale"),
      sceneName: canvas.scene?.navName || canvas.scene?.name || ""
    };
  }

  _onRender(context, options) {
    this.#unhook();
    for (const s of context.visible) {
      this.renderSection(s.id);
      this.#stops.push(listen(s.id, () => this.renderSection(s.id)));
    }
    this.#hooks.push(["afti.wcontrol.windows", Hooks.on("afti.wcontrol.windows", () => this.render())]);
    this.#hooks.push(["afti.core.uiChanged", Hooks.on("afti.core.uiChanged", () => this.render())]);
    this.#hooks.push(["pauseGame", Hooks.on("pauseGame", () => this.#refreshBar())]);
    this.#hooks.push(["canvasReady", Hooks.on("canvasReady", () => this.#refreshBar())]);
    const drop = async (id, target, after) => { await move(id, target, after); this.render(); };
    const root = this.element.querySelector(".afti-wcontrol-frame");
    sortable(root.querySelector(".afti-wcontrol-nav"), { item: "[data-id]", id: el => el.dataset.id, handle: "[data-id]", horizontal: true, drop });
    if (!this.focused) sortable(root.querySelector(".afti-wcontrol-cols"), {
      item: "[data-section]", id: el => el.dataset.section, handle: "[data-section] > header", grip: ".afti-wcontrol-grip",
      scroll: root.querySelector(".afti-wcontrol-grid"), drop
    });
  }

  /** Se aparta para ver el mapa (elegir una puerta, localizar una zona…) y deja un botón para volver. */
  tuck(on = true) {
    if (!this.rendered) return;
    if (this.window.windowId) { if (on) window.focus(); return; }          // está en otra ventana: no tapa el mapa
    this.element.classList.toggle("tucked", on);
    document.getElementById("afti-wcontrol-back")?.remove();
    if (!on) return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "afti-wcontrol-back";
    btn.className = "afti-btn primary";
    btn.innerHTML = `<i class="fa-solid fa-tablet-screen-button"></i> ${L("AFTI.WCONTROL.Back")}`;
    btn.addEventListener("click", () => this.tuck(false));
    document.body.append(btn);
  }

  _onClose(options) {
    document.getElementById("afti-wcontrol-back")?.remove();
    this.#unhook();
    super._onClose?.(options);
  }

  #unhook() {
    for (const [hook, id] of this.#hooks) Hooks.off(hook, id);
    this.#hooks = [];
    for (const stop of this.#stops) stop();
    this.#stops = [];
  }

  /** Vuelve a dibujar una sola sección. */
  async renderSection(id) {
    if (!this.rendered) return;
    const body = this.element.querySelector(`[data-section-body="${id}"]`);
    if (body && !body.closest(".collapsed")) await draw(id, body, { panel: this, focused: this.focused === id });
  }

  #refreshBar() {
    if (!this.rendered) return;
    const btn = this.element.querySelector("[data-action=pause]");
    if (btn) {
      btn.classList.toggle("danger", game.paused);
      btn.innerHTML = game.paused
        ? `<i class="fa-solid fa-play"></i> <span>${L("AFTI.WCONTROL.Unpause")}</span>`
        : `<i class="fa-solid fa-pause"></i> <span>${L("AFTI.WCONTROL.Pause")}</span>`;
    }
    const scene = this.element.querySelector(".afti-wcontrol-scene");
    if (scene) scene.textContent = canvas.scene?.navName || canvas.scene?.name || "";
  }

  static #onClose() { this.close(); }

  static #onPause() { game.togglePause(!game.paused, { broadcast: true }); }

  static async #onStopAll() {
    const ok = await AFTI.core.utils.confirm(L("AFTI.WCONTROL.StopAll"), L("AFTI.WCONTROL.StopAllConfirm"));
    if (ok) await AFTI.wcontrol.stopAll();
  }

  static async #onToggleSection(event, target) {
    const id = target.dataset.id;
    const hidden = new Set(game.settings.get(MODULE_ID, "hiddenSections"));
    if (hidden.has(id)) hidden.delete(id); else hidden.add(id);
    if (this.focused === id) this.focused = null;
    await game.settings.set(MODULE_ID, "hiddenSections", [...hidden]);
    this.render();
  }

  static #onFocus(event, target) {
    const id = target.closest("[data-section]")?.dataset.section;
    this.focused = this.focused === id ? null : id;
    this.render();
  }

  /** Pulsar el nombre pliega o despliega la sección, sin redibujar las demás. */
  static async #onCollapse(event, target) {
    const el = target.closest("[data-section]"), id = el.dataset.section;
    if (this.focused === id) { this.focused = null; return this.render(); }
    const on = !el.classList.contains("collapsed");
    await setCollapsed([id], on);
    el.classList.toggle("collapsed", on);
    target.setAttribute("aria-expanded", String(!on));
    this.renderSection(id);
  }

  static async #onCollapseAll(event, target) {
    await setCollapsed(ordered().map(s => s.id), target.dataset.on === "true");
    this.render();
  }

  /** Saca la sección a su propia ventana del sistema, para llevarla a otro monitor. */
  static #onPopSection(event, target) { return SectionWindow.open(target.closest("[data-section]").dataset.section); }

  static #onReturnSection(event, target) { return SectionWindow.get(target.closest("[data-section]").dataset.section)?.close(); }

  /** Lo mismo con el panel entero. */
  static async #onPopPanel() {
    if (this.window.windowId) { await this.attachWindow(); return this.render(); }
    try { await this.detachWindow(); } catch (err) { console.warn("AFTI | W.Control", err); }
  }

  _onDetach() { this.render(); }

  static async #onZoom(event, target) {
    const cur = game.settings.get(MODULE_ID, "scale");
    const next = Math.round(Math.clamp(cur + Number(target.dataset.delta), 0.8, 2) * 10) / 10;
    await game.settings.set(MODULE_ID, "scale", next);
  }
}
