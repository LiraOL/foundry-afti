import {
  MODULE_ID, ordered, move, isCollapsed, setCollapsed, draw, listen, sortable,
  layout, setLayout, columns, layouts, saveLayout, loadLayout, dropLayout, resetLayout
} from "../sections.js";
import { SectionWindow } from "./section-window.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const L = k => game.i18n.localize(k);

/**
 * Panel a pantalla completa para tablet. Muestra las secciones registradas con
 * AFTI.core.ui.register() y vuelve a dibujar cada una cuando salta uno de sus hooks.
 * Cada sección se arrastra para ordenarla, se pliega al pulsar su nombre y se puede sacar a otra ventana.
 *
 * Normalmente las secciones se reparten solas para aprovechar el hueco, y al plegar una cambian de sitio las demás.
 * Con la chincheta cada una se queda en su columna, y además se le puede poner un alto (lo que no cabe se desplaza dentro).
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
      zoom: ControlPanel.#onZoom,
      fix: ControlPanel.#onFix,
      arrange: ControlPanel.#onArrange,
      cols: ControlPanel.#onCols,
      saveLayout: ControlPanel.#onSaveLayout,
      loadLayout: ControlPanel.#onLoadLayout,
      dropLayout: ControlPanel.#onDropLayout,
      resetLayout: ControlPanel.#onResetLayout
    }
  };

  static PARTS = { main: { template: "modules/afti-wcontrol/templates/panel.hbs" } };

  /** Sección ampliada (o null). */
  focused = null;
  /** ¿Se ve la barra para cambiar la disposición? */
  arranging = false;
  #hooks = [];
  #stops = [];

  async _prepareContext() {
    const hidden = new Set(game.settings.get(MODULE_ID, "hiddenSections")), lay = layout(), fixed = lay.fixed && !this.focused;
    const sections = ordered().map(s => ({
      focused: this.focused === s.id, sizable: fixed, height: fixed ? lay.height[s.id] : null,
      id: s.id, icon: s.icon, label: L(s.label ?? s.id), pinned: !!s.pinned,
      hidden: !s.pinned && hidden.has(s.id), collapsed: this.focused !== s.id && isCollapsed(s.id), out: SectionWindow.isOpen(s.id)
    }));
    let visible = sections.filter(s => !s.hidden);
    if (this.focused) visible = visible.filter(s => s.id === this.focused || s.pinned);
    return {
      fixed: lay.fixed, cols: lay.cols, columns: fixed && visible.length ? columns(visible, lay) : null,
      arranging: this.arranging, layouts: layouts().map(l => l.name),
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
    const drop = async (id, target, after, zone) => {
      if (zone) {
        const last = [...zone.querySelectorAll("[data-section]")].map(el => el.dataset.section).filter(x => x !== id).at(-1);
        await setLayout({ col: { ...this.#places(), [id]: Number(zone.dataset.col) } });
        target ??= last;
      }
      if (target) await move(id, target, after);
      this.render();
    };
    const root = this.element.querySelector(".afti-wcontrol-frame");
    sortable(root.querySelector(".afti-wcontrol-nav"), { item: "[data-id]", id: el => el.dataset.id, handle: "[data-id]", horizontal: true, drop });
    if (!this.focused) sortable(root.querySelector(".afti-wcontrol-cols"), {
      item: "[data-section]", id: el => el.dataset.section, handle: "[data-section] > header", grip: ".afti-wcontrol-grip",
      scroll: root.querySelector(".afti-wcontrol-grid"), zone: context.columns ? "[data-col]" : null, drop
    });
    root.querySelectorAll("[data-size]").forEach(el => this.#resizable(el));
  }

  /** En qué columna está ahora cada sección, tal como se ve. */
  #places() {
    const els = [...this.element.querySelectorAll(".afti-wcontrol-cols [data-section]")], left = el => Math.round(el.getBoundingClientRect().left);
    const lefts = [...new Set(els.map(left))].sort((a, b) => a - b);
    return { ...layout().col, ...Object.fromEntries(els.map(el => [el.dataset.section, el.closest("[data-col]") ? Number(el.closest("[data-col]").dataset.col) : lefts.indexOf(left(el))])) };
  }

  /** Tirar del borde de abajo cambia el alto de la sección; doble clic lo quita. */
  #resizable(handle) {
    const section = handle.closest("[data-section]"), id = section.dataset.section, body = section.querySelector(".afti-wcontrol-body");
    const save = async px => {
      const { height } = layout();
      if (px) height[id] = px; else delete height[id];
      section.classList.toggle("sized", !!px);
      body.style.height = px ? `${px}px` : "";
      await setLayout({ height });
    };
    handle.addEventListener("dblclick", () => save(null));
    handle.addEventListener("pointerdown", ev => {
      if (ev.button !== 0) return;
      ev.preventDefault();
      handle.setPointerCapture(ev.pointerId);
      const from = ev.clientY, start = body.offsetHeight, scale = game.settings.get(MODULE_ID, "scale");
      let px = null;
      const onMove = e => {
        if (px === null && Math.abs(e.clientY - from) < 4) return;
        px = Math.round(Math.clamp(start + (e.clientY - from) / scale, 60, 2000));
        section.classList.add("sized");
        body.style.height = `${px}px`;
      };
      const end = () => {
        handle.removeEventListener("pointermove", onMove);
        handle.removeEventListener("pointerup", end);
        handle.removeEventListener("pointercancel", end);
        if (px) save(px);
      };
      handle.addEventListener("pointermove", onMove);
      handle.addEventListener("pointerup", end);
      handle.addEventListener("pointercancel", end);
    });
  }

  /** Al fijar, cada sección se queda en la columna en la que se está viendo. */
  static async #onFix() {
    if (layout().fixed) await setLayout({ fixed: false });
    else {
      const col = this.focused ? layout().col : this.#places();
      await setLayout({ fixed: true, col, ...(this.focused ? {} : { cols: Math.max(1, ...Object.values(col).map(n => n + 1)) }) });
    }
    this.render();
  }

  static #onArrange() { this.arranging = !this.arranging; this.render(); }

  static async #onCols(event, target) {
    await setLayout({ cols: Math.clamp(layout().cols + Number(target.dataset.delta), 1, 8) });
    this.render();
  }

  static async #onSaveLayout() {
    const name = await foundry.applications.api.DialogV2.prompt({
      window: { title: "AFTI.WCONTROL.SaveLayout", icon: "fa-solid fa-table-columns" }, classes: ["afti-app"], rejectClose: false,
      content: `<p>${L("AFTI.WCONTROL.SaveLayoutHint")}</p><input type="text" name="name" class="afti-input-big" maxlength="24" placeholder="${L("AFTI.WCONTROL.LayoutExample")}" autofocus>`,
      ok: { label: L("AFTI.CORE.Save"), icon: "fa-solid fa-floppy-disk", callback: (ev, button) => ({ name: button.form.elements.name.value.trim() }) }
    });
    if (!name?.name) return;
    await saveLayout(name.name);
    this.render();
  }

  static async #onLoadLayout(event, target) {
    await loadLayout(target.dataset.name);
    this.focused = null;
    this.render();
  }

  static async #onDropLayout(event, target) {
    await dropLayout(target.dataset.name);
    this.render();
  }

  static async #onResetLayout() {
    if (!(await AFTI.core.utils.confirm(L("AFTI.WCONTROL.ResetLayout"), L("AFTI.WCONTROL.ResetLayoutConfirm")))) return;
    await resetLayout();
    this.focused = null;
    this.render();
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
    if (!body || body.closest(".collapsed")) return;
    const top = body.scrollTop;
    await draw(id, body, { panel: this, focused: this.focused === id });
    body.scrollTop = top;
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
