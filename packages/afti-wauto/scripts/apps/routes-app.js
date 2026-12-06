import * as A from "../api.js";
import { pickPoints, stopPicking, drawRoutes, clearRoutes } from "../canvas.js";

const { ApplicationV2 } = foundry.applications.api;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));

/** Rutas y eventos de una escena. Las rutas se dibujan en el mapa mientras está abierta. */
export class RoutesApp extends ApplicationV2 {
  constructor({ scene = canvas.scene, ...options } = {}) {
    super({ id: `afti-wauto-routes-${scene.id}`, ...options });
    this.scene = scene;
    const f = scene.flags?.[A.MODULE_ID] ?? {};
    this.routes = foundry.utils.deepClone(f.routes ?? {});
    for (const [id, r] of Object.entries(this.routes)) if (!r) delete this.routes[id];
    this.events = foundry.utils.deepClone(f.events ?? []);
    this.selected = Object.keys(this.routes)[0] ?? null;
    this.tab = "routes";
    this.picking = false;
    this.dirty = false;
  }

  static DEFAULT_OPTIONS = {
    classes: ["afti-app", "afti-wauto-routes"],
    window: { title: "AFTI.WAUTO.RoutesTitle", icon: "fa-solid fa-route", resizable: true },
    position: { width: 620, height: 640 },
    actions: {
      tab: RoutesApp.#onTab, select: RoutesApp.#onSelect, addRoute: RoutesApp.#onAddRoute, deleteRoute: RoutesApp.#onDeleteRoute,
      pick: RoutesApp.#onPick, deletePoint: RoutesApp.#onDeletePoint, clearPoints: RoutesApp.#onClearPoints,
      addEvent: RoutesApp.#onAddEvent, deleteEvent: RoutesApp.#onDeleteEvent, save: RoutesApp.#onSave
    }
  };

  get title() { return `${L("AFTI.WAUTO.RoutesTitle")}: ${this.scene.name}`; }

  async _renderHTML() {
    const esc = AFTI.core.utils.escape;
    const div = document.createElement("div");
    div.className = "afti-col afti-wauto-root";
    const tabs = `<nav class="afti-row afti-wauto-tabs">
      <button type="button" class="afti-btn small ${this.tab === "routes" ? "active" : ""}" data-action="tab" data-tab="routes"><i class="fa-solid fa-route"></i> ${L("AFTI.WAUTO.Routes")}</button>
      <button type="button" class="afti-btn small ${this.tab === "events" ? "active" : ""}" data-action="tab" data-tab="events"><i class="fa-solid fa-bell"></i> ${L("AFTI.WAUTO.Events")}</button>
      <span class="afti-grow"></span>
      <button type="button" class="afti-btn small primary" data-action="save" ${this.dirty ? "" : "disabled"}><i class="fa-solid fa-floppy-disk"></i> ${L("AFTI.CORE.Save")}</button>
    </nav>`;
    let body;
    if (this.tab === "routes") {
      const ids = Object.keys(this.routes);
      const r = this.selected ? this.routes[this.selected] : null;
      const list = `<ul class="afti-list afti-wauto-routelist">${ids.map(id => {
        const x = this.routes[id];
        return `<li class="${id === this.selected ? "selected" : ""}" data-action="select" data-id="${id}">
          <i class="fa-solid fa-route"></i><span class="afti-grow"><strong>${esc(x.name || id)}</strong><br>
          <span class="afti-muted">${L(`AFTI.WAUTO.Mode.${x.mode ?? "loop"}`)} · ${(x.points ?? []).length} ${L("AFTI.WAUTO.Points")}</span></span></li>`;
      }).join("")}</ul>
        <button type="button" class="afti-btn small" data-action="addRoute"><i class="fa-solid fa-plus"></i> ${L("AFTI.WAUTO.AddRoute")}</button>`;
      const edit = r ? `
        <div class="afti-col afti-wauto-edit">
          <label class="afti-row">${L("AFTI.WAUTO.Name")} <input type="text" name="name" class="afti-grow" value="${esc(r.name ?? "")}"></label>
          <div class="afti-row">
            <label class="afti-row">${L("AFTI.WAUTO.ModeLabel")}
              <select name="mode">${A.ROUTE_MODES.map(m => `<option value="${m}" ${r.mode === m ? "selected" : ""}>${L(`AFTI.WAUTO.Mode.${m}`)}</option>`).join("")}</select></label>
            <label class="afti-row">${L("AFTI.WAUTO.Speed")}
              <input type="number" name="speed" value="${r.speed ?? A.DEFAULT_SPEED}" min="1" step="1" style="width:4.5rem"></label>
          </div>
          <p class="afti-hint">${L("AFTI.WAUTO.SpeedHint")}</p>
          <ol class="afti-wauto-points">${(r.points ?? []).map((p, i) => `<li class="afti-row" data-i="${i}">
            <span class="afti-grow afti-muted">(${Math.round(p.x)}, ${Math.round(p.y)})</span>
            <label class="afti-row">${L("AFTI.WAUTO.Wait")} <input type="number" name="wait" value="${p.wait ?? 0}" min="0" step="5" style="width:4.5rem"> s</label>
            <button type="button" class="afti-btn small danger" data-action="deletePoint"><i class="fa-solid fa-trash"></i></button></li>`).join("")}</ol>
          ${(r.points ?? []).length ? "" : `<p class="afti-empty">${L("AFTI.WAUTO.NoPoints")}</p>`}
          <div class="afti-row">
            <button type="button" class="afti-btn ${this.picking ? "active primary" : ""}" data-action="pick"><i class="fa-solid fa-location-crosshairs"></i> ${L(this.picking ? "AFTI.WAUTO.StopPicking" : "AFTI.WAUTO.AddPoints")}</button>
            <button type="button" class="afti-btn small" data-action="clearPoints"><i class="fa-solid fa-eraser"></i> ${L("AFTI.WAUTO.ClearPoints")}</button>
            <span class="afti-grow"></span>
            <button type="button" class="afti-btn small danger" data-action="deleteRoute"><i class="fa-solid fa-trash"></i> ${L("AFTI.WAUTO.DeleteRoute")}</button>
          </div>
        </div>` : `<p class="afti-empty">${L("AFTI.WAUTO.NoRoute")}</p>`;
      body = `<div class="afti-wauto-split"><div class="afti-col afti-wauto-left">${list}</div>${edit}</div>`;
    } else {
      body = `<p class="afti-hint">${L("AFTI.WAUTO.EventsHint")}</p>
        <ul class="afti-list afti-wauto-events">${this.events.map((e, i) => `<li data-i="${i}" class="afti-col">
          <div class="afti-row"><i class="fa-solid fa-clock"></i>
            <input type="text" name="at" value="${esc(e.at ?? "")}" placeholder="20:00" style="width:5rem">
            <span class="afti-grow"></span>
            <button type="button" class="afti-btn small danger" data-action="deleteEvent"><i class="fa-solid fa-trash"></i></button></div>
          <div data-actions="${i}"></div></li>`).join("")}</ul>
        ${this.events.length ? "" : `<p class="afti-empty">${L("AFTI.WAUTO.NoEvents")}</p>`}
        <button type="button" class="afti-btn small" data-action="addEvent"><i class="fa-solid fa-plus"></i> ${L("AFTI.WAUTO.AddEvent")}</button>`;
    }
    div.innerHTML = tabs + body;
    return div;
  }

  _replaceHTML(result, content) { content.replaceChildren(result); }

  _onRender() {
    const el = this.element;
    const changed = () => { this.dirty = true; el.querySelector("[data-action=save]")?.removeAttribute("disabled"); this.#draw(); };
    const r = this.selected ? this.routes[this.selected] : null;
    if (this.tab === "routes" && r) {
      el.querySelector("[name=name]")?.addEventListener("change", ev => { r.name = ev.currentTarget.value.trim(); changed(); });
      el.querySelector("[name=mode]")?.addEventListener("change", ev => { r.mode = ev.currentTarget.value; changed(); });
      el.querySelector("[name=speed]")?.addEventListener("change", ev => { r.speed = Math.max(1, Number(ev.currentTarget.value) || A.DEFAULT_SPEED); changed(); });
      el.querySelectorAll(".afti-wauto-points li").forEach(li => {
        li.querySelector("[name=wait]").addEventListener("change", ev => { r.points[Number(li.dataset.i)].wait = Math.max(0, Number(ev.currentTarget.value) || 0); changed(); });
      });
    }
    if (this.tab === "events") {
      el.querySelectorAll(".afti-wauto-events > li").forEach(li => {
        const e = this.events[Number(li.dataset.i)];
        li.querySelector("[name=at]").addEventListener("change", ev => {
          const v = ev.currentTarget.value.trim();
          if (A.atSec(v) === null) { ui.notifications.warn(L("AFTI.WAUTO.BadTime")); ev.currentTarget.value = e.at ?? ""; return; }
          e.at = v; changed();
        });
        e.actions ??= e.action ? [e.action] : [];
        delete e.action;
        AFTI.core.ui.actionList(li.querySelector("[data-actions]"), e.actions, { onChange: changed });
      });
    }
    this.#draw();
  }

  #draw() {
    const norm = Object.fromEntries(Object.entries(this.routes).map(([id, r]) => [id, A.normRoute(r, id)]));
    if (canvas.scene === this.scene) drawRoutes(norm, { selected: this.selected });
  }

  _onClose(options) {
    super._onClose(options);
    stopPicking();
    clearRoutes();
  }

  static #onTab(event, target) { this.tab = target.dataset.tab; stopPicking(); this.render(); }
  static #onSelect(event, target) { this.selected = target.dataset.id; stopPicking(); this.render(); }

  static #onAddRoute() {
    const id = foundry.utils.randomID(8);
    this.routes[id] = { name: L("AFTI.WAUTO.NewRoute"), mode: "loop", speed: A.DEFAULT_SPEED, points: [] };
    this.selected = id;
    this.dirty = true;
    this.render();
  }

  static async #onDeleteRoute() {
    if (!this.selected) return;
    const ok = await AFTI.core.utils.confirm(L("AFTI.WAUTO.DeleteRoute"), L("AFTI.WAUTO.DeleteRouteConfirm"));
    if (!ok) return;
    delete this.routes[this.selected];
    this.selected = Object.keys(this.routes)[0] ?? null;
    this.dirty = true;
    this.render();
  }

  static #onPick() {
    if (this.picking) { stopPicking(); return; }
    if (canvas.scene !== this.scene) return ui.notifications.warn(L("AFTI.WAUTO.ViewScene"));
    const r = this.routes[this.selected];
    if (!r) return;
    this.picking = true;
    this.render();
    pickPoints(p => {
      r.points ??= [];
      r.points.push({ x: p.x, y: p.y, wait: 0 });
      this.dirty = true;
      this.render();
    }, { onEnd: () => { this.picking = false; if (this.rendered) this.render(); } });
  }

  static #onDeletePoint(event, target) {
    const r = this.routes[this.selected];
    r.points.splice(Number(target.closest("[data-i]").dataset.i), 1);
    this.dirty = true;
    this.render();
  }

  static #onClearPoints() {
    const r = this.routes[this.selected];
    if (!r) return;
    r.points = [];
    this.dirty = true;
    this.render();
  }

  static #onAddEvent() {
    this.events.push({ at: "20:00", actions: [] });
    this.dirty = true;
    this.render();
  }

  static #onDeleteEvent(event, target) {
    this.events.splice(Number(target.closest("[data-i]").dataset.i), 1);
    this.dirty = true;
    this.render();
  }

  static async #onSave() {
    const routes = {};
    for (const [id, r] of Object.entries(this.routes)) {
      const n = A.normRoute(r, id);
      routes[id] = { name: n.name, mode: n.mode, speed: n.speed, points: n.points };
    }
    const events = this.events.filter(e => A.atSec(e.at) !== null)
      .map(e => ({ at: e.at, actions: (e.actions ?? []).filter(a => a?.type) }));
    await this.scene.update({
      [`flags.${A.MODULE_ID}.routes`]: foundry.data.operators.ForcedReplacement.create(routes),
      [`flags.${A.MODULE_ID}.events`]: events
    });
    this.dirty = false;
    ui.notifications.info(L("AFTI.WAUTO.Saved"));
    this.render();
  }
}
