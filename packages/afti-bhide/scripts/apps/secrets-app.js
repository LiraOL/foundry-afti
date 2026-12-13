/** GM: todo lo escondido de la escena (criaturas, puertas y mecanismos). Se usa en su ventana y en W.Control. */
import * as H from "../api.js";
import * as D from "../doors.js";
import { triesFields } from "./tries.js";
import { people, whoRows } from "./who.js";

const { MODULE_ID } = H;
const { ApplicationV2 } = foundry.applications.api;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const mechanisms = () => (AFTI.core.has("afti-binteract") ? AFTI.binteract.secrets : null);
const openTries = new Set();        // cosas con el límite de intentos desplegado

/** Botón de intentos (con los gastados) y, desplegado, el límite. */
function triesButton(doc) {
  const T = AFTI.core.search.tries, t = T.of(doc), n = T.total(doc);
  const max = t.on ? t.party || (t.person ? `${t.person}×` : 0) : 0;
  return `<button type="button" class="afti-btn small ${t.on && (t.person || t.party) ? "active" : ""}" data-do="tries" title="${L("AFTI.BHIDE.Tries.title")}" aria-label="${L("AFTI.BHIDE.Tries.title")}"><i class="fa-solid fa-magnifying-glass"></i>${n || max ? ` ${n}${max ? `/${max}` : ""}` : ""}</button>`;
}
function triesPanel(doc) {
  if (!openTries.has(doc.uuid)) return "";
  const T = AFTI.core.search.tries;
  const used = Object.entries(T.used(doc)).map(([id, n]) => `${game.actors.get(id)?.name ?? "?"} ${n}`).join(", ");
  return `<div class="afti-bhide-triesbox">${triesFields(T.of(doc))}
    <div class="afti-row"><span class="afti-grow afti-muted">${used ? AFTI.core.utils.escape(L("AFTI.BHIDE.Tries.used", { list: used })) : L("AFTI.BHIDE.Tries.none")}</span>
    ${used ? btn("resetTries", "fa-solid fa-rotate-left", "AFTI.BHIDE.Tries.reset") : ""}</div></div>`;
}

/** Quién lo ve: al descubrirlo, con o sin tirada, y personaje por personaje. */
const openWho = new Set();
const whoButton = (doc, active) => `<button type="button" class="afti-btn small ${active ? "active" : ""}" data-do="who" title="${L("AFTI.BHIDE.Who.title")}" aria-label="${L("AFTI.BHIDE.Who.title")}"><i class="fa-solid fa-users-viewfinder"></i></button>`;
function whoPanel(doc, kind, { share = "", rollOnly = false, foundBy = [] } = {}) {
  if (!openWho.has(doc.uuid)) return "";
  const esc = AFTI.core.utils.escape;
  const common = kind === "door" ? "" : `<label class="afti-row"><span>${L("AFTI.BHIDE.Who.share")}</span><select data-find="share">${["", "finder", "party"].map(v => `<option value="${v}" ${v === share ? "selected" : ""}>${L(v ? `AFTI.CORE.Search.Share.${v}` : "AFTI.BHIDE.Who.shareDefault")}</option>`).join("")}</select></label>`;
  const roll = kind === "token" ? "" : `<label class="afti-row"><input type="checkbox" data-find="rollOnly" ${rollOnly ? "checked" : ""}> ${L("AFTI.BHIDE.Who.rollOnly")}</label>`;
  const list = kind === "token" ? whoRows(doc) : kind === "door" ? "" : people().map(a => `<label class="afti-bhide-who"><img src="${esc(a.img)}" alt=""><span>${esc(a.name)}</span><input type="checkbox" data-known="${a.id}" ${foundBy.includes(a.id) ? "checked" : ""}></label>`).join("");
  return `<div class="afti-bhide-triesbox"><div class="afti-row">${common}${roll}</div>${list ? `<div class="afti-bhide-people">${kind === "token" ? "" : `<strong>${L("AFTI.BHIDE.Who.known")}</strong>`}${list}</div>` : ""}</div>`;
}

const actorNames = ids => (ids ?? []).map(id => game.actors.get(id)?.name).filter(Boolean).join(", ");

function tokenRow(t) {
  const esc = AFTI.core.utils.escape;
  const st = H.state(t);
  const found = actorNames(st.found);
  const note = [st.force ? L(`AFTI.BHIDE.Force.${st.force}`) : "", st.mode === "party" ? L("AFTI.BHIDE.Mode.party") : "", found ? L("AFTI.BHIDE.FoundBy", { names: found }) : "",
    st.sees?.length ? L("AFTI.BHIDE.Who.seesList", { names: actorNames(st.sees) }) : "", st.blind?.length ? L("AFTI.BHIDE.Who.blindList", { names: actorNames(st.blind) }) : "",
    st.pass ? L("AFTI.BHIDE.Move.passShort") : ""].filter(Boolean).join(" · ");
  return `<li data-kind="token" data-id="${t.id}"><img src="${esc(t.texture.src)}" alt="">
    <span class="afti-grow"><strong>${esc(t.name)}</strong>${note ? `<br><span class="afti-muted">${esc(note)}</span>` : ""}</span>
    <input type="number" data-do="value" value="${st.roll}" title="${L("AFTI.BHIDE.Value")}">
    ${btn("reroll", "fa-solid fa-dice-d20", "AFTI.BHIDE.Reroll")}${btn("pass", "fa-solid fa-shoe-prints", "AFTI.BHIDE.Move.passShort", st.pass ? "active" : "")}${btn("detail", "fa-solid fa-list", "AFTI.BHIDE.Breakdown")}${triesButton(t)}${whoButton(t, st.sees?.length || st.blind?.length || st.share)}${btn("show", "fa-solid fa-eye", "AFTI.BHIDE.Reveal", "danger")}${triesPanel(t)}${whoPanel(t, "token", st)}</li>`;
}

function btn(act, icon, title, cls = "") {
  return `<button type="button" class="afti-btn small ${cls}" data-do="${act}" title="${L(title)}" aria-label="${L(title)}"><i class="${icon}"></i></button>`;
}

/** Fila de una puerta o un mecanismo. */
function objectRow({ doc, kind, id, icon, label, dc, hidden, note, find = {} }) {
  const esc = AFTI.core.utils.escape;
  return `<li data-kind="${kind}" data-id="${id}"><i class="${icon} afti-bhide-icon"></i>
    <span class="afti-grow"><strong>${esc(label)}</strong><br><span class="afti-muted">${esc(note)}</span></span>
    <input type="number" data-do="value" value="${dc ?? ""}" placeholder="—" min="1" title="${L("AFTI.BHIDE.DoorDC")}">
    ${btn("locate", "fa-solid fa-location-crosshairs", "AFTI.BHIDE.Locate")}${hidden ? triesButton(doc) : ""}${hidden || kind === "mechanism" ? whoButton(doc, find.share || find.rollOnly) : ""}
    ${hidden ? btn("show", "fa-solid fa-eye", "AFTI.BHIDE.Reveal", "danger") : btn("conceal", "fa-solid fa-eye-slash", "AFTI.BHIDE.ConcealAgain")}${hidden ? triesPanel(doc) : ""}${hidden || kind === "mechanism" ? whoPanel(doc, kind, find) : ""}</li>`;
}

const titled = (key, rows) => (rows.length ? `<div class="afti-section-title">${L(key)}</div><ul class="afti-list afti-bhide-list">${rows.join("")}</ul>` : "");

export function renderSecrets(element) {
  const scene = canvas.scene;
  const tokens = (scene?.tokens ?? []).filter(t => H.state(t)?.hidden);
  const doors = D.list(scene);
  const mech = mechanisms()?.list(scene) ?? [];
  const selected = (canvas.tokens?.controlled ?? []).filter(t => t.actor && !H.state(t.document)?.hidden);
  const b = (act, icon, label, { disabled = false, primary = false } = {}) => `<button type="button" class="afti-btn small ${primary ? "primary" : ""}" data-do="${act}" ${disabled ? "disabled" : ""}><i class="${icon}"></i> ${label}</button>`;
  element.innerHTML = `
    <div class="afti-row">
      ${b("hideSelected", "fa-solid fa-user-ninja", selected.length ? L("AFTI.BHIDE.HideSelected", { n: selected.length }) : L("AFTI.BHIDE.HidePick"), { primary: true })}
      ${b("hideDoor", "fa-solid fa-door-closed", L("AFTI.BHIDE.HideDoor"))}
      ${mechanisms() ? b("hideMechanism", "fa-solid fa-gears", L("AFTI.BHIDE.HideMechanism")) : ""}
    </div>
    ${titled("AFTI.BHIDE.Title", tokens.map(tokenRow))}
    ${titled("AFTI.BHIDE.Doors", doors.map(w => objectRow({
      doc: w, kind: "door", id: w.id, icon: "fa-solid fa-door-closed", label: AFTI.core.ui.describe(w.uuid), dc: D.dcOf(w), hidden: D.isSecret(w), find: { rollOnly: !!D.dataOf(w).rollOnly },
      note: !D.isSecret(w) ? L("AFTI.BHIDE.IsFound") : D.dcOf(w) ? L("AFTI.BHIDE.IsHidden") : L("AFTI.BHIDE.NoDC")
    })))}
    ${titled("AFTI.BHIDE.Mechanisms", mech.map(m => objectRow({
      doc: m.doc, kind: "mechanism", id: m.doc.uuid, icon: m.icon, label: m.label, dc: m.dc, hidden: !m.shown, find: m,
      note: m.foundBy.length ? L("AFTI.BHIDE.FoundBy", { names: actorNames(m.foundBy) }) : L("AFTI.BHIDE.IsHidden")
    })))}
    ${tokens.length + doors.length + mech.length ? "" : `<p class="afti-empty">${L("AFTI.BHIDE.NothingHidden")}</p>`}
    <p class="afti-hint">${L("AFTI.BHIDE.SecretsHint", { n: game.settings.get("afti-core", "searchRange") })}</p>`;

  const on = (act, fn, type = "click") => element.querySelector(`:scope > .afti-row [data-do=${act}]`)?.addEventListener(type, () => safe(fn));
  on("hideSelected", async () => {
    if (selected.length) return AFTI.bhide.openGMHide(selected);
    const doc = await AFTI.core.ui.pick("token", { filter: d => d.actor && !H.state(d)?.hidden });
    if (doc) return AFTI.bhide.openGMHide([doc]);
  });
  on("hideDoor", async () => {
    const doc = await AFTI.core.ui.pick("door", { hint: L("AFTI.BHIDE.PickDoor"), filter: w => !(D.isSecret(w) && D.dcOf(w)) });
    if (doc) await D.conceal(doc);
  });
  on("hideMechanism", () => mechanisms().pickAndConceal(game.settings.get(MODULE_ID, "objectDC")));

  element.querySelectorAll("li[data-kind]").forEach(li => {
    const { kind, id } = li.dataset;
    const row = (act, fn, type = "click") => li.querySelector(`[data-do=${act}]`)?.addEventListener(type, ev => safe(() => fn(ev)));
    const doc = kind === "token" ? scene.tokens.get(id) : kind === "door" ? scene.walls.get(id) : mech.find(x => x.doc.uuid === id)?.doc;
    const T = AFTI.core.search.tries;
    row("tries", () => { openTries.has(doc.uuid) ? openTries.delete(doc.uuid) : openTries.add(doc.uuid); renderSecrets(element); });
    row("resetTries", () => T.reset(doc));
    row("who", () => { openWho.has(doc.uuid) ? openWho.delete(doc.uuid) : openWho.add(doc.uuid); renderSecrets(element); });
    li.querySelectorAll("[data-find]").forEach(input => input.addEventListener("change", () => safe(() => {
      const value = input.type === "checkbox" ? input.checked : input.value;
      if (kind === "token") return doc.update({ [`flags.${MODULE_ID}.share`]: value });
      return kind === "door" ? D.setRollOnly(doc, value) : mechanisms().setFind(doc, { [input.dataset.find]: value });
    })));
    li.querySelectorAll("[data-who]").forEach(s => s.addEventListener("change", () => safe(() => AFTI.bhide.setWho(doc, s.dataset.who, s.value))));
    li.querySelectorAll("[data-known]").forEach(c => c.addEventListener("change", () => safe(() => mechanisms().setKnown(doc, c.dataset.known, c.checked))));
    li.querySelectorAll("[data-try]").forEach(input => input.addEventListener("change", () => safe(() => {
      if (input.dataset.try !== "limit") return T.set(doc, { [input.dataset.try]: input.value });
      const now = T.of(doc);
      return T.set(doc, { on: input.checked, ...(input.checked && !now.person && !now.party ? { person: 1 } : {}) });      // al marcarla, un intento cada uno
    })));
    if (kind === "token") {
      const t = scene.tokens.get(id);
      row("value", ev => AFTI.bhide.setValue(t, ev.target.value), "change");
      row("reroll", () => AFTI.bhide.setValue(t, "roll"));
      row("pass", () => AFTI.bhide.setMove(t, { pass: !H.state(t)?.pass }));
      row("detail", () => AFTI.bhide.openBreakdown(t));
      row("show", () => AFTI.bhide.reveal(t));
    } else if (kind === "door") {
      const w = scene.walls.get(id);
      row("value", ev => D.setDC(w, ev.target.value), "change");
      row("locate", () => AFTI.core.ui.locate(D.center(w)));
      row("show", () => D.reveal(w));
      row("conceal", () => D.conceal(w));
    } else {
      const m = mech.find(x => x.doc.uuid === id);
      row("value", ev => mechanisms().setDC(m.doc, ev.target.value), "change");
      row("locate", () => AFTI.core.ui.locate(m.points[0]));
      row("show", () => mechanisms().show(m.doc));
      row("conceal", () => mechanisms().conceal(m.doc, m.dc));
    }
  });
}

async function safe(fn) {
  try { await fn(); } catch (err) { console.error("AFTI | B.Hide", err); ui.notifications.error(err.message); }
}

/* ------------------------------------------------------------------ */

const HOOKS = ["updateToken", "deleteToken", "controlToken", "updateWall", "deleteWall", "updateTile", "deleteTile", "updateRegionBehavior", "deleteRegionBehavior", "canvasReady"];
let app = null;

export class SecretsApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "afti-bhide-secrets", classes: ["afti-app"],
    window: { title: "AFTI.BHIDE.Secrets", icon: "fa-solid fa-user-ninja", resizable: true },
    position: { width: 560, height: "auto" }
  };
  #hooks = [];

  static open() {
    if (!game.user.isGM) return ui.notifications.warn(L("AFTI.CORE.OnlyGM"));
    app ??= new SecretsApp();
    return app.render({ force: true });
  }

  async _renderHTML() {
    const div = document.createElement("div");
    div.className = "afti-col";
    renderSecrets(div);
    return div;
  }
  _replaceHTML(result, content) { content.replaceChildren(result); }

  _onFirstRender(context, options) {
    super._onFirstRender(context, options);
    const refresh = foundry.utils.debounce(() => this.rendered && this.render(), 120);
    this.#hooks = HOOKS.map(h => [h, Hooks.on(h, refresh)]);
  }
  _onClose(options) {
    super._onClose(options);
    for (const [h, id] of this.#hooks) Hooks.off(h, id);
    this.#hooks = [];
  }
}
