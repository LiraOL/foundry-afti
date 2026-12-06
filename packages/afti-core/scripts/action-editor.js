/**
 * Editor táctil de listas de acciones {type, target, value}: qué pasa, a qué y cómo.
 * Cada tipo describe sus controles al registrarse (ver actions.js); los que no, se editan a mano.
 */
import { pick, pickPoint } from "./map-tools.js";
import { pickPlace, placeName } from "./travel.js";

const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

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

/* ------------------------------------------------------------------ */
/*  Nombres                                                            */
/* ------------------------------------------------------------------ */

/** Nombre legible de un objetivo: «Puerta 2», «Bandido», «Luz 1»… */
export function describe(uuid) {
  if (!uuid) return "";
  if (uuid === "trigger") return L("AFTI.CORE.ActionEditor.Trigger");
  let doc = null;
  try { doc = fromUuidSync(uuid, { strict: false }); } catch { /* no es un uuid */ }
  if (!doc) return /^(Scene|Actor|Item|JournalEntry|Macro|Compendium)\./.test(uuid) ? L("AFTI.CORE.ActionEditor.Gone") : uuid;
  const nth = (list, key) => `${L(`AFTI.CORE.Doc.${key}`)} ${list.findIndex(d => d.id === doc.id) + 1}`;
  const where = doc.parent && doc.parent.documentName === "Scene" && doc.parent !== canvas.scene ? ` (${doc.parent.name})` : "";
  switch (doc.documentName) {
    case "Wall": return (doc.flags?.["afti-binteract"]?.door?.label || nth(doc.parent.walls.filter(w => w.door > 0), "door")) + where;
    case "AmbientLight": return (doc.name || nth([...doc.parent.lights], "light")) + where;
    case "AmbientSound": return (doc.name || nth([...doc.parent.sounds], "sound")) + where;
    case "Tile": return (doc.flags?.["afti-binteract"]?.label || doc.name || nth([...doc.parent.tiles], "tile")) + where;
    default: return (doc.name ?? uuid) + where;
  }
}

/** Resumen corto: «Campanilla · Puerta 2: abrir». */
export function summary(list = []) {
  return list.filter(a => a?.type).map(a => {
    const spec = AFTI.core.actions.spec(a.type);
    if (!spec) return a.type;
    const name = L(spec.label);
    if (a.type === "playSound") return spec.value.fields[0].options().find(o => o.value === a.value?.src)?.label ?? name;
    const own = spec.summary?.(a);
    if (own) return own;
    const value = spec.value?.options?.().find(o => same(o.value, a.value))?.label ?? (spec.value?.point && Number.isFinite(a.value?.x) ? L(spec.value.point).replace("…", "") : undefined);
    const target = a.target && spec.target ? (spec.target.options?.().find(o => o.value === a.target)?.label ?? describe(a.target)) : "";
    if (target) return value ? `${target}: ${value.toLowerCase()}` : `${name}: ${target}`;
    return value ? `${name}: ${value.toLowerCase()}` : name;
  }).join(" · ");
}

/* ------------------------------------------------------------------ */
/*  Controles                                                          */
/* ------------------------------------------------------------------ */

const option = (value, label, selected) => `<option value="${AFTI.core.utils.escape(value)}" ${selected ? "selected" : ""}>${AFTI.core.utils.escape(label)}</option>`;

/** Valor con el que empieza una acción recién añadida. */
function initialValue(spec) {
  const v = spec?.value;
  if (!v) return null;
  if (v.fields) return Object.fromEntries(v.fields.filter(f => f.initial !== undefined).map(f => [f.name, f.initial]));
  if (v.options) return v.options()[0]?.value ?? null;
  return v.initial ?? null;
}

function targetHTML(a, spec) {
  const esc = AFTI.core.utils.escape;
  const t = spec ? spec.target : { uuid: true };
  if (!t) return "";
  if (t.options) {
    const list = t.options();
    return `<select data-f="targetList"><option value="">— ${L("AFTI.CORE.ActionEditor.Choose")} —</option>
      ${list.map(o => option(o.value, o.label, o.value === a.target)).join("")}
      ${a.target && !list.some(o => o.value === a.target) ? option(a.target, describe(a.target), true) : ""}</select>`;
  }
  if (t.pick) {
    return `${t.trigger ? `<select data-f="who">${option("trigger", L("AFTI.CORE.ActionEditor.Trigger"), a.target === "trigger")}${option("", L("AFTI.CORE.ActionEditor.Other"), a.target !== "trigger")}</select>` : ""}
      ${a.target === "trigger" ? "" : `<button type="button" class="afti-btn small afti-action-target ${a.target ? "" : "primary"}" data-f="pick" data-drop title="${esc(a.target ?? "")}">
        <i class="fa-solid fa-crosshairs"></i> ${a.target ? esc(describe(a.target)) : L(`AFTI.CORE.Map.Choose.${t.pick}`)}</button>`}`;
  }
  return `<input type="text" data-f="target" data-drop value="${esc(a.target ?? "")}" placeholder="${L(t.hint ?? "AFTI.CORE.ActionEditor.Target")}" title="${esc(describe(a.target))}" class="afti-grow">`;
}

function fieldHTML(f, value) {
  const esc = AFTI.core.utils.escape;
  const v = value?.[f.name] ?? f.initial ?? "";
  const label = f.label ? `<span>${L(f.label)}</span>` : "";
  const attrs = ["min", "max", "step"].filter(k => f[k] !== undefined).map(k => `${k}="${f[k]}"`).join(" ");
  switch (f.type) {
    case "select": return `<label class="afti-field">${label}<select data-v="${f.name}">${f.options().map(o => option(o.value, o.label, String(o.value) === String(v))).join("")}</select></label>`;
    case "textarea": return `<label class="afti-field wide">${label}<textarea data-v="${f.name}" rows="2">${esc(v)}</textarea></label>`;
    case "checkbox": return `<label class="afti-field check"><input type="checkbox" data-v="${f.name}" ${v ? "checked" : ""}>${label}</label>`;
    case "range": return `<label class="afti-field">${label}<input type="range" data-v="${f.name}" value="${v}" ${attrs}></label>`;
    case "number": return `<label class="afti-field">${label}<input type="number" data-v="${f.name}" value="${v}" ${attrs}></label>`;
    case "place": return `<button type="button" class="afti-btn small ${placeName(v) ? "" : "primary"}" data-place="${f.name}"><i class="fa-solid fa-map-location-dot"></i> ${esc(placeName(v) || L("AFTI.CORE.Travel.Pick"))}</button>`;
    case "sound": {
      const list = f.options();
      const custom = v && !list.some(o => o.value === v);
      return `<label class="afti-field">${label}<select data-sound="${f.name}">${list.map(o => option(o.value, o.label, o.value === v)).join("")}${option("custom", L("AFTI.CORE.Sound.custom"), custom || v === "")}</select></label>
        ${custom || v === "" ? `<file-picker class="afti-field wide" data-v="${f.name}" type="audio" value="${esc(v)}"></file-picker>` : ""}`;
    }
    default: return `<label class="afti-field wide">${label}<input type="text" data-v="${f.name}" value="${esc(v)}" placeholder="${f.hint ? esc(L(f.hint)) : ""}"></label>`;
  }
}

function valueHTML(a, spec) {
  const esc = AFTI.core.utils.escape;
  const v = spec ? spec.value : { raw: true };
  if (!v) return "";
  if (v.options) {
    const list = v.options();
    const known = list.findIndex(o => same(o.value, a.value));
    const isPoint = v.point && a.value && typeof a.value === "object";
    return `<select data-f="option">${list.map((o, i) => option(i, o.label, i === known)).join("")}
      ${v.point ? option("point", L(v.point), isPoint) : ""}
      ${known < 0 && !isPoint ? option("keep", showValue(a.value) || "—", true) : ""}</select>
      ${isPoint ? `<button type="button" class="afti-btn small" data-f="point"><i class="fa-solid fa-location-dot"></i> ${L("AFTI.CORE.ActionEditor.Point")}</button>` : ""}`;
  }
  if (v.number) {
    const n = v.number;
    return `<label class="afti-field"><input type="number" data-f="number" value="${esc(a.value ?? "")}" min="${n.min ?? ""}" max="${n.max ?? ""}" step="${n.step ?? 1}">${v.unit ? `<span>${L(v.unit)}</span>` : ""}</label>`;
  }
  if (v.fields) {
    const value = v.normalize ? v.normalize(a.value) : a.value;
    return v.fields.filter(f => !f.when || f.when(value ?? {})).map(f => fieldHTML(f, value)).join("");
  }
  return `<input type="text" data-f="value" value="${esc(showValue(a.value))}" placeholder="${L("AFTI.CORE.ActionEditor.Value")}">`;
}

/** Con qué se prueba: el token seleccionado hace de «quien lo activa». */
function testContext() {
  const t = canvas.tokens?.controlled[0];
  return { test: true, userId: game.user.id, scene: canvas.scene?.uuid, token: t?.document.uuid, actor: t?.actor?.uuid, point: t?.center ? { x: t.center.x, y: t.center.y } : undefined };
}

/* ------------------------------------------------------------------ */

/** Al crecer o encoger la lista, la ventana que la contiene se recoloca para no salirse de la pantalla. */
export function refit(el) {
  const id = el.closest(".application")?.id;
  const app = id ? foundry.applications.instances.get(id) : null;
  if (app?.rendered && !app.minimized) app.setPosition();
}

/**
 * Dibuja el editor dentro de el. list se modifica en el sitio; onChange(list) tras cada cambio.
 */
export function renderActionList(el, list, { onChange } = {}) {
  const types = AFTI.core.actions.types();
  const esc = AFTI.core.utils.escape;
  el.classList.add("afti-actions-editor");
  el.innerHTML = `${list.map((a, i) => {
    const spec = AFTI.core.actions.spec(a.type);
    return `<div class="afti-action" data-i="${i}">
      <div class="afti-row">
        <i class="${spec?.icon ?? "fa-solid fa-bolt"}"></i>
        <select data-f="type" class="afti-grow">${types.map(t => option(t.type, L(t.label), t.type === a.type)).join("")}${spec ? "" : option(a.type, a.type, true)}</select>
        <button type="button" class="afti-btn small" data-f="test" title="${L("AFTI.CORE.ActionEditor.Test")}"><i class="fa-solid fa-play"></i></button>
        <button type="button" class="afti-btn small" data-f="up" title="${L("AFTI.CORE.ActionEditor.Up")}" ${i ? "" : "disabled"}><i class="fa-solid fa-arrow-up"></i></button>
        <button type="button" class="afti-btn small danger" data-f="remove" title="${L("AFTI.CORE.Delete")}"><i class="fa-solid fa-trash"></i></button>
      </div>
      <div class="afti-row afti-action-body">${targetHTML(a, spec)}${valueHTML(a, spec)}</div>
    </div>`;
  }).join("")}
    <button type="button" class="afti-btn small" data-f="add"><i class="fa-solid fa-plus"></i> ${L("AFTI.CORE.ActionEditor.Add")}</button>`;

  const rerender = () => { renderActionList(el, list, { onChange }); refit(el); };
  const changed = (redraw = false) => { onChange?.(list); if (redraw) rerender(); };

  el.querySelectorAll(".afti-action").forEach(row => {
    const i = Number(row.dataset.i);
    const a = list[i];
    const spec = AFTI.core.actions.spec(a.type);
    const on = (name, type, fn) => row.querySelector(`[data-f=${name}]`)?.addEventListener(type, fn);

    on("type", "change", ev => {
      ev.stopPropagation();
      a.type = ev.currentTarget.value;
      const next = AFTI.core.actions.spec(a.type);
      a.target = next?.target?.trigger ? "trigger" : undefined;
      a.value = initialValue(next);
      changed(true);
    });
    on("test", "click", () => AFTI.core.actions.run(a, testContext()));
    on("up", "click", () => { list.splice(i - 1, 2, a, list[i - 1]); changed(true); });
    on("remove", "click", () => { list.splice(i, 1); changed(true); });

    // Objetivo
    on("who", "change", ev => { a.target = ev.currentTarget.value || undefined; changed(true); });
    on("targetList", "change", ev => { a.target = ev.currentTarget.value || undefined; changed(); });
    on("target", "change", ev => { a.target = ev.currentTarget.value.trim() || undefined; changed(); });
    on("pick", "click", async () => {
      const doc = await pick(spec.target.pick);
      if (doc) { a.target = doc.uuid; changed(true); }
    });
    const drop = row.querySelector("[data-drop]");
    drop?.addEventListener("dragover", ev => ev.preventDefault());
    drop?.addEventListener("drop", ev => {
      ev.preventDefault();
      const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(ev);
      if (data?.uuid) { a.target = data.uuid; changed(true); }
    });

    // Valor
    const choosePoint = async () => {
      const p = await pickPoint();
      if (p) a.value = p;
      changed(true);
    };
    on("option", "change", ev => {
      const v = ev.currentTarget.value;
      if (v === "point") return choosePoint();
      if (v !== "keep") { a.value = spec.value.options()[Number(v)]?.value; changed(true); }
    });
    on("point", "click", choosePoint);
    on("number", "change", ev => { a.value = Number(ev.currentTarget.value) || 0; changed(); });
    on("value", "change", ev => { a.value = parseValue(ev.currentTarget.value); changed(); });
    const setField = (name, value) => {
      const base = spec.value.normalize ? spec.value.normalize(a.value) : a.value;
      a.value = { ...(base && typeof base === "object" ? base : {}), [name]: value };
    };
    row.querySelectorAll("[data-v]").forEach(input => input.addEventListener("change", ev => {
      ev.stopPropagation();
      const f = spec.value.fields.find(x => x.name === input.dataset.v);
      const value = f.type === "checkbox" ? input.checked : ["number", "range"].includes(f.type) ? (input.value === "" ? null : Number(input.value)) : input.value;
      setField(f.name, value);
      changed(f.type === "select");          // algunos campos dependen de otros
    }));
    row.querySelector("[data-place]")?.addEventListener("click", async ev => {
      const name = ev.currentTarget.dataset.place;
      const place = await pickPlace(a.value?.[name]);
      if (place) { setField(name, place); changed(true); }
    });
    row.querySelector("[data-sound]")?.addEventListener("change", ev => {
      ev.stopPropagation();
      const custom = ev.currentTarget.value === "custom";
      setField(ev.currentTarget.dataset.sound, custom ? "" : ev.currentTarget.value);
      if (!custom) AFTI.core.actions.run({ ...a, value: { ...a.value, hear: "trigger" } }, { test: true, userId: game.user.id });   // se oye al elegirlo
      changed(true);
    });
  });
  el.querySelector("[data-f=add]").addEventListener("click", () => {
    const type = types[0].type;
    list.push({ type, target: undefined, value: initialValue(AFTI.core.actions.spec(type)) });
    changed(true);
  });
}
