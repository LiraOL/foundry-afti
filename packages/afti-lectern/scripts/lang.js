/**
 * Idiomas con Polyglot. Con TalkTo activo se usan los suyos (cuentan también Comprender idiomas y Don de lenguas);
 * sin Polyglot, todo se entiende.
 */
const poly = () => game.polyglot;
const talk = () => (AFTI.core.has("afti-talkto") ? AFTI.talkto?.languages : null);

export const active = () => !!(game.modules.get("polyglot")?.active && poly()?.provider?.languages);

const special = () => ["omniglot", "comprehendLanguages", "truespeech"].map(k => { try { return poly()[k]; } catch { return ""; } }).filter(Boolean);
const all = () => Object.keys(poly().provider.languages).filter(l => !special().includes(l));
export const label = id => poly()?.provider?.languages?.[id]?.label || String(id ?? "").capitalize();

export function known(actor) {
  if (!active() || !actor) return new Set();
  if (talk()) return talk().known(actor);
  let set;
  try { set = poly().getUserLanguages([actor])[0] ?? new Set(); } catch { set = new Set(); }
  if (special().length && set.has(poly().omniglot)) return new Set(all());
  const out = [...set].filter(l => l && !special().includes(l));
  return new Set(out.length ? out : [poly().defaultLanguage || "common"]);
}

export function understands(actor, lang) {
  if (!lang || !active() || special().includes(lang)) return true;
  if (!actor) return false;
  if (talk()) return talk().understands(actor, lang);
  return known(actor).has(lang);
}

/** Idiomas para elegir: los que sabe el personaje; el GM, todos. */
export function choices(actor) {
  if (!active()) return [];
  const list = game.user.isGM || !actor ? all() : [...known(actor)];
  return list.map(id => ({ id, label: label(id) })).sort((a, b) => a.label.localeCompare(b.label));
}

export function optionsHTML(actor, selected = "", { none = true, short = false } = {}) {
  const esc = AFTI.core.utils.escape;
  const opts = choices(actor).map(l => `<option value="${esc(l.id)}" ${l.id === selected ? "selected" : ""}>${esc(l.label)}</option>`);
  if (selected && !choices(actor).some(l => l.id === selected)) opts.push(`<option value="${esc(selected)}" selected>${esc(label(selected))}</option>`);
  return (none ? `<option value="">${game.i18n.localize(short ? "AFTI.LECTERN.Lang.Short" : "AFTI.LECTERN.Lang.None")}</option>` : "") + opts.join("");
}

/** Texto en las letras de ese idioma, y su tipo de letra (algo más pequeña que la de Polyglot, para que quepa en la línea). */
export function scramble(text, salt, lang) {
  try {
    const [, size, family] = /^(\d+)%\s+(.+)$/.exec(poly()._getFontStyle(lang)) ?? [];
    const font = family ? `${Math.round(Math.clamp(Number(size) * 0.7, 90, 140))}% ${family}` : "";
    return { text: poly().scrambleString(text, String(salt), lang), font };
  } catch {
    return { text: text.replace(/\p{L}|\p{N}/gu, "·"), font: "" };
  }
}

/** Cambia en un trozo de HTML los textos de idiomas que el lector no conoce (span.polyglot-journal[data-language]). */
export function scrambleHTML(root, actor, salt) {
  if (!active()) return;
  for (const span of root.querySelectorAll("span.polyglot-journal[data-language]")) {
    const lang = span.dataset.language;
    if (understands(actor, lang)) { span.classList.add("lr-known"); span.dataset.tooltip = label(lang); continue; }
    const walker = document.createTreeWalker(span, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) n.nodeValue = scramble(n.nodeValue, salt, lang).text;
    const { font } = scramble("", salt, lang);
    if (font) span.style.font = font;
    span.classList.add("lr-foreign");
    span.dataset.tooltip = "????";
  }
}
