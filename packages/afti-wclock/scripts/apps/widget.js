import { restDialog } from "./rest.js";
import { dateDialog } from "./date.js";

const { ApplicationV2 } = foundry.applications.api;
const MODULE_ID = "afti-wclock";
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const RATES = [1, 2, 6, 10, 30, 60];

/** Cómo se muestra el reloj en este dispositivo: always | change | never. */
export function widgetMode() {
  return game.settings.get(MODULE_ID, "widget") ?? "always";
}

/**
 * Widget de hora, día y fase.
 * - Asa (⋮⋮) para arrastrarlo; botón «–» para plegarlo en un icono pequeño.
 * - Modo «al cambiar la hora»: plegado salvo unos segundos tras cada cambio de hora.
 * - Los GM tienen los botones de avance y de tiempo real.
 */
export class ClockWidget extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "afti-wclock-widget",
    classes: ["afti-wclock-widget"],
    window: { frame: false, positioned: false }
  };

  #peek = false;        // modo «al cambiar»: desplegado un momento
  #peekTimer = null;

  get collapsed() {
    if (widgetMode() === "change") return !this.#peek;
    return !!game.settings.get(MODULE_ID, "widgetCollapsed");
  }

  async _renderHTML() {
    const div = document.createElement("div");
    div.className = "afti-wclock-inner";
    this.#fill(div);
    return div;
  }

  _replaceHTML(result, content) {
    content.replaceChildren(result);
  }

  _onRender() {
    const pos = game.settings.get(MODULE_ID, "widgetPosition") ?? {};
    const el = this.element;
    el.style.top = `${pos.top ?? 8}px`;
    if (pos.left !== undefined) { el.style.left = `${pos.left}px`; el.style.right = "auto"; }
    else el.style.right = `${pos.right ?? 330}px`;
  }

  /** Contenido: desplegado (hora y botones) o plegado (asa + icono de la fase). */
  #fill(div) {
    const collapsed = this.collapsed;
    div.classList.toggle("collapsed", collapsed);
    this.element?.classList.toggle("collapsed", collapsed);
    if (collapsed) {
      const api = AFTI.wclock;
      const n = api.now();
      const running = game.user.isGM && api.isRunning(), lost = api.viewOf() === "lost";
      div.innerHTML = `<span class="afti-wclock-grip afti-wclock-handle" title="${L("AFTI.WCLOCK.Drag")}"><i class="fa-solid fa-grip-vertical"></i></span>
        <button type="button" class="afti-wclock-pill phase-${lost ? "lost" : n.phase}" data-clock="expand" title="${L("AFTI.WCLOCK.Expand")}">
          <i class="${lost ? "fa-solid fa-question" : api.PHASE_ICONS[n.phase]}"></i>${running ? `<i class="fa-solid fa-play afti-wclock-run"></i>` : ""}</button>`;
    } else {
      ClockWidget.renderControls(div, { big: false, widget: true });
    }
    div.querySelector("[data-clock=expand]")?.addEventListener("click", () => this.setCollapsed(false));
    div.querySelector("[data-clock=collapse]")?.addEventListener("click", () => this.setCollapsed(true));
    div.querySelector(".afti-wclock-handle")?.addEventListener("pointerdown", ev => this.#drag(ev));
  }

  /** Plegar o desplegar. En modo «al cambiar», desplegar es temporal. */
  setCollapsed(value) {
    clearTimeout(this.#peekTimer);
    if (widgetMode() === "change") {
      this.#peek = !value;
      if (this.#peek) this.#peekTimer = setTimeout(() => { this.#peek = false; this.refresh(); }, 10000);
      return this.refresh();
    }
    game.settings.set(MODULE_ID, "widgetCollapsed", !!value);
    this.refresh();
  }

  /** Cambio de hora notable: en modo «al cambiar» se despliega unos segundos. */
  flash() {
    if (widgetMode() === "change") return this.setCollapsed(false);
    this.refresh();
  }

  #drag(ev) {
    ev.preventDefault();
    const el = this.element;
    const rect = el.getBoundingClientRect();
    const dx = ev.clientX - rect.left, dy = ev.clientY - rect.top;
    const move = e => {
      el.style.left = `${Math.clamp(e.clientX - dx, 0, window.innerWidth - 40)}px`;
      el.style.top = `${Math.clamp(e.clientY - dy, 0, window.innerHeight - 30)}px`;
      el.style.right = "auto";
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      const r = el.getBoundingClientRect();
      game.settings.set(MODULE_ID, "widgetPosition", { top: Math.round(r.top), left: Math.round(r.left) });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  refresh() {
    if (!this.rendered) return;
    const inner = this.element.querySelector(".afti-wclock-inner");
    if (inner) this.#fill(inner);
  }

  /** Dibuja la hora y los controles dentro de un elemento (widget o W.Control). */
  static renderControls(el, { big = false, widget = false } = {}) {
    const api = AFTI.wclock;
    const n = api.now();
    const gm = game.user.isGM;
    const view = api.viewOf(), lost = view === "lost";
    const mode = game.settings.get(MODULE_ID, "mode");
    const running = api.isRunning();
    const why = running ? api.pausedReason() : null;
    const phase = lost ? `<i class="fa-solid fa-question"></i> ${L("AFTI.WCLOCK.PhaseUnknown")}` : `<i class="${api.PHASE_ICONS[n.phase]}"></i> ${api.phaseLabel(n.phase)}`;
    const showTime = view !== "phase";
    const limited = gm ? game.users.filter(u => !u.isGM && api.viewOf(u) !== "full").length : 0;
    const b = (act, icon, label, cls = "") => `<button type="button" class="afti-btn ${big ? "" : "small"} ${cls}" data-clock="${act}" title="${label}">${icon ? `<i class="${icon}"></i>` : ""}${big || !icon ? ` <span>${label}</span>` : ""}</button>`;
    const rate = game.settings.get(MODULE_ID, "rate");
    el.classList.toggle("big", big);
    el.innerHTML = `
      <div class="afti-wclock-head">
        ${widget ? `<span class="afti-wclock-grip afti-wclock-handle" title="${L("AFTI.WCLOCK.Drag")}"><i class="fa-solid fa-grip-vertical"></i></span>` : ""}
        ${showTime ? `<span class="afti-wclock-time">${api.shownTime(n)}</span>` : ""}
        <span class="afti-wclock-phase phase-${lost ? "lost" : n.phase}">${phase}</span>
        ${gm && running ? `<span class="afti-badge ${why ? "warn" : "ok"}" title="${why ? L(`AFTI.WCLOCK.Paused.${why}`) : L("AFTI.WCLOCK.RealtimeOn")}">${why ? "❚❚" : `▶ ×${rate}`}</span>` : ""}
        ${widget ? `<button type="button" class="afti-wclock-mini" data-clock="collapse" title="${L("AFTI.WCLOCK.Collapse")}"><i class="fa-solid fa-minus"></i></button>` : ""}
      </div>
      ${showTime ? `<div class="afti-wclock-date" ${gm ? `data-clock="goto" role="button" title="${L("AFTI.WCLOCK.GoTo")}"` : ""}>${api.shownDate(n)}</div>` : ""}
      ${gm && why ? `<div class="afti-wclock-why">${L(`AFTI.WCLOCK.Paused.${why}`)}</div>` : ""}
      ${gm ? `<div class="afti-wclock-buttons">
        ${b("m1", "", "+1 min")}${b("m10", "", "+10 min")}${b("h1", "", "+1 h")}
        ${b("short", "fa-solid fa-mug-hot", L("AFTI.WCLOCK.ShortRest"))}${b("long", "fa-solid fa-bed", L("AFTI.WCLOCK.LongRest"))}
        ${b("goto", "fa-solid fa-calendar-day", L("AFTI.WCLOCK.GoTo"))}
        ${b("views", limited ? "fa-solid fa-eye-slash" : "fa-solid fa-eye", L("AFTI.WCLOCK.Views"), limited ? "active" : "")}
        ${b("toggle", running ? "fa-solid fa-pause" : "fa-solid fa-play", running ? L("AFTI.WCLOCK.Pause") : L("AFTI.WCLOCK.PlayRealtime"), running ? "active" : "ok")}
        ${big ? `<select data-clock="mode" title="${L("AFTI.WCLOCK.Settings.mode.name")}">${["manual", "turn", "realtime"].map(m => `<option value="${m}" ${m === mode ? "selected" : ""}>${L(`AFTI.WCLOCK.Mode.${m}`)}</option>`).join("")}</select>
          <select data-clock="rate" title="${L("AFTI.WCLOCK.Settings.rate.name")}">${[...new Set([...RATES, rate])].sort((x, y) => x - y).map(r => `<option value="${r}" ${r === rate ? "selected" : ""}>${r === 1 ? L("AFTI.WCLOCK.RateReal") : `×${r}`}</option>`).join("")}</select>` : ""}
      </div>` : ""}`;
    el.querySelectorAll("[data-clock]").forEach(btn => btn.addEventListener(btn.tagName === "SELECT" ? "change" : "click", ev => ClockWidget.#act(ev.currentTarget)));
  }

  static async #act(target) {
    const api = AFTI.wclock;
    switch (target.dataset.clock) {
      case "m1": return api.advance(api.minutes(1));
      case "m10": return api.advance(api.minutes(10));
      case "h1": return api.advance(api.hours(1));
      case "short": return restDialog("short");
      case "long": return restDialog("long");
      case "toggle": return api.isRunning() ? api.stop() : api.start();
      case "mode": return game.settings.set(MODULE_ID, "mode", target.value);
      case "rate": return game.settings.set(MODULE_ID, "rate", Number(target.value) || 1);
      case "views": return api.viewsDialog();
      case "goto": return dateDialog();
    }
  }
}
