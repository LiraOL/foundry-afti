/**
 * Editor táctil de listas de acciones {type, target, value}.
 * El objetivo se puede escribir, soltar (arrastrar un documento) o tomar del objeto seleccionado en el mapa.
 */
const L = k => game.i18n.localize(k);
const HINTS = {
  door: "open / close / lock / toggle", light: "true / false / toggle", sound: "true / false / toggle",
  token: "show / hide / {\"x\":0,\"y\":0}", macro: "{ }", chat: "…", journal: "", shop: "open / close",
  weather: "{\"type\":\"rain\",\"intensity\":0.6}"
};

function parseValue(v) {
  const s = String(v ?? "").trim();
  if (s === "") return null;
  if (s === "true") return true;
  if (s === "false") return false;
  if (/^[[{]/.test(s)) { try { return JSON.parse(s); } catch { return s; } }
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  return s;
}

function showValue(v) {
  if (v === null || v === undefined) return "";
  return typeof v === "object" ? JSON.stringify(v) : String(v);
}

/** Objeto seleccionado en el lienzo (muro, luz, sonido, token, loseta…). */
function selectedUuid() {
  const layers = [canvas.activeLayer, canvas.walls, canvas.lighting, canvas.sounds, canvas.tokens, canvas.tiles];
  for (const layer of layers) {
    const obj = layer?.controlled?.[0];
    if (obj?.document?.uuid) return obj.document.uuid;
  }
  return null;
}

/**
 * Dibuja el editor dentro de el. list se modifica en el sitio; onChange(list) tras cada cambio.
 */
export function renderActionList(el, list, { onChange } = {}) {
  const types = AFTI.core.actions.types();
  const esc = AFTI.core.utils.escape;
  el.classList.add("afti-actions-editor");
  el.innerHTML = `${list.map((a, i) => `
    <div class="afti-row afti-action-row" data-i="${i}">
      <select data-f="type">${types.map(t => `<option value="${t.type}" ${t.type === a.type ? "selected" : ""}>${esc(L(t.label))}</option>`).join("")}</select>
      <input type="text" data-f="target" value="${esc(a.target ?? "")}" placeholder="${L("AFTI.CORE.ActionEditor.Target")}" class="afti-grow">
      <button type="button" class="afti-btn small" data-f="pick" title="${L("AFTI.CORE.ActionEditor.Pick")}"><i class="fa-solid fa-crosshairs"></i></button>
      <input type="text" data-f="value" value="${esc(showValue(a.value))}" placeholder="${esc(HINTS[a.type] ?? L("AFTI.CORE.ActionEditor.Value"))}" style="width:9rem">
      <button type="button" class="afti-btn small" data-f="test" title="${L("AFTI.CORE.ActionEditor.Test")}"><i class="fa-solid fa-play"></i></button>
      <button type="button" class="afti-btn small danger" data-f="remove"><i class="fa-solid fa-trash"></i></button>
    </div>`).join("")}
    <button type="button" class="afti-btn small" data-f="add"><i class="fa-solid fa-plus"></i> ${L("AFTI.CORE.ActionEditor.Add")}</button>`;

  const changed = () => onChange?.(list);
  const rerender = () => renderActionList(el, list, { onChange });
  el.querySelectorAll(".afti-action-row").forEach(row => {
    const i = Number(row.dataset.i);
    const a = list[i];
    row.querySelector("[data-f=type]").addEventListener("change", ev => { a.type = ev.currentTarget.value; changed(); rerender(); });
    const target = row.querySelector("[data-f=target]");
    target.addEventListener("change", () => { a.target = target.value.trim() || undefined; changed(); });
    target.addEventListener("dragover", ev => ev.preventDefault());
    target.addEventListener("drop", ev => {
      ev.preventDefault();
      const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(ev);
      if (data?.uuid) { a.target = data.uuid; target.value = data.uuid; changed(); }
    });
    row.querySelector("[data-f=pick]").addEventListener("click", () => {
      const uuid = selectedUuid();
      if (!uuid) return ui.notifications.warn(L("AFTI.CORE.ActionEditor.NothingSelected"));
      a.target = uuid; target.value = uuid; changed();
    });
    row.querySelector("[data-f=value]").addEventListener("change", ev => { a.value = parseValue(ev.currentTarget.value); changed(); });
    row.querySelector("[data-f=test]").addEventListener("click", () => AFTI.core.actions.run(a));
    row.querySelector("[data-f=remove]").addEventListener("click", () => { list.splice(i, 1); changed(); rerender(); });
  });
  el.querySelector("[data-f=add]").addEventListener("click", () => { list.push({ type: types[0]?.type ?? "door", target: undefined, value: null }); changed(); rerender(); });
}
