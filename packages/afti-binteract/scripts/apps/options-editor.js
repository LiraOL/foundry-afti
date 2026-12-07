/** Editor de las opciones del jugador. list se modifica en el sitio. Los campos van sin name para no mezclarse con los de la ventana. */
import * as O from "../options.js";

const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const open = new Set();      // las que están desplegadas

const refit = el => { const app = foundry.applications.instances.get(el.closest(".application")?.id); if (app?.rendered && !app.minimized) app.setPosition(); };

export function renderOptions(el, list, { zone = true, onAdd } = {}) {
  const esc = AFTI.core.utils.escape;
  const opt = (v, label, sel) => `<option value="${esc(v)}" ${String(v) === String(sel ?? "") ? "selected" : ""}>${esc(label)}</option>`;
  const field = (label, control, cls = "") => `<label class="afti-field ${cls}"><span>${L(`AFTI.BINTERACT.Option.${label}`)}</span>${control}</label>`;
  const sorted = (entries, label) => entries.map(([k, v]) => [k, label(k, v)]).sort((a, b) => a[1].localeCompare(b[1]));
  const skills = sorted(Object.entries(CONFIG.DND5E.skills), (k, v) => L(v.label)), abilities = Object.entries(CONFIG.DND5E.abilities).map(([k, v]) => [k, L(v.label)]);
  const tools = sorted(Object.entries(CONFIG.DND5E.tools), k => O.toolLabel(k));
  const rolls = sel => `${opt("", L("AFTI.BINTERACT.Option.NoRoll"), sel)}${[["Skills", "skill", skills], ["Abilities", "ability", abilities], ["Tools", "tool", tools]].map(([label, kind, l]) =>
    `<optgroup label="${L(`AFTI.BINTERACT.Option.${label}`)}">${l.map(([k, name]) => opt(`${kind}.${k}`, name, sel)).join("")}</optgroup>`).join("")}`;
  const results = O.RESULTS[zone ? "zone" : "tile"];
  const where = zone ? "zone" : "tile";

  el.classList.add("afti-options-editor");
  el.innerHTML = `${list.length ? "" : `<p class="afti-hint">${L(`AFTI.BINTERACT.Option.Hint.${where}`)}</p>`}
    ${list.map((o, i) => `<details class="afti-event-when" data-i="${i}" ${open.has(o.id) ? "open" : ""}>
      <summary><i class="${o.icon ?? O.PRESETS.other.icon}"></i> ${esc(O.labelOf(o))} <span class="afti-muted">${esc([o.roll ? `${O.rollLabel(o.roll)} ${o.dc}` : "", O.toolOf(o)].filter(Boolean).join(" · "))}</span><i class="fa-solid fa-chevron-down chevron"></i></summary>
      <div class="afti-col">
        <div class="afti-row">${field("Label", `<input type="text" data-o="label" value="${esc(o.label)}" placeholder="${esc(O.rollLabel(o.roll))}">`, "wide")}
          ${field("Roll", `<select data-o="roll">${rolls(o.roll)}</select>`)}
          ${o.roll ? field("DC", `<input type="number" data-o="dc" value="${o.dc ?? 13}" min="1" max="40">`) : ""}
          <button type="button" class="afti-btn small" data-move title="${L("AFTI.CORE.ActionEditor.Up")}" ${i ? "" : "disabled"}><i class="fa-solid fa-arrow-up"></i></button>
          <button type="button" class="afti-btn small danger" data-remove title="${L("AFTI.CORE.Delete")}"><i class="fa-solid fa-trash"></i></button></div>
        <div class="afti-row">${field("Tool", `<select data-o="tool">${opt("", L("AFTI.BINTERACT.Option.NoTool"), o.tool)}${tools.map(([k, name]) => opt(k, name, o.tool)).join("")}${opt("*", L("AFTI.BINTERACT.Option.OtherTool"), o.tool)}</select>`)}
          ${o.tool === "*" ? field("ToolName", `<input type="text" data-o="toolName" value="${esc(o.toolName ?? "")}" placeholder="${L("AFTI.BINTERACT.Option.ToolNameHint")}">`) : ""}
          ${o.tool ? field("NeedLabel", `<select data-o="need">${["must", "adv"].map(v => opt(v, L(`AFTI.BINTERACT.Option.NeedIs.${v}`), o.need)).join("")}</select>`) : ""}</div>
        <div class="afti-row">${field("Result", `<select data-o="result">${results.map(v => opt(v, L(`AFTI.BINTERACT.Option.ResultIs.${v}`), o.result)).join("")}</select>`)}</div>
        <div data-actions="success"></div>
        ${o.roll ? `<div class="afti-row">${field("Fail", `<select data-o="fail">${O.FAILS.map(v => opt(v, L(`AFTI.BINTERACT.Option.FailIs.${where}.${v}`), o.fail)).join("")}</select>`)}
          <label class="afti-row afti-check"><input type="checkbox" data-o="lock" ${o.lock ? "checked" : ""}> ${L("AFTI.BINTERACT.Option.Lock")}</label></div>
        <div data-actions="failure"></div>` : ""}
      </div></details>`).join("")}
    <div class="afti-row">${Object.entries(O.PRESETS).filter(([k]) => (zone ? k !== "force" : k !== "jump")).map(([k, p]) => `<button type="button" class="afti-btn small" data-add="${k}"><i class="${p.icon}"></i> ${L(`AFTI.BINTERACT.Option.${k}`)}</button>`).join("")}</div>`;

  const redraw = () => { renderOptions(el, list, { zone, onAdd }); refit(el); };
  el.querySelectorAll("details[data-i]").forEach(row => {
    const i = Number(row.dataset.i), o = list[i];
    row.addEventListener("toggle", () => { open[row.open ? "add" : "delete"](o.id); refit(el); });
    row.querySelectorAll("[data-o]").forEach(input => input.addEventListener("change", ev => {
      ev.stopPropagation();
      const k = input.dataset.o;
      o[k] = input.type === "checkbox" ? input.checked : input.type === "number" ? Math.max(1, Number(input.value) || 10) : input.value;
      redraw();
    }));
    row.querySelectorAll("[data-actions]").forEach(box => AFTI.core.ui.actionList(box, o[box.dataset.actions] ??= []));
    row.querySelector("[data-move]").addEventListener("click", () => { list.splice(i - 1, 2, o, list[i - 1]); redraw(); });
    row.querySelector("[data-remove]").addEventListener("click", () => { list.splice(i, 1); redraw(); });
  });
  el.querySelectorAll("[data-add]").forEach(b => b.addEventListener("click", () => {
    const o = O.create(b.dataset.add, zone);
    open.add(o.id);
    list.push(o);
    if (onAdd && onAdd(o, list) === true) return;
    redraw();
  }));
}
