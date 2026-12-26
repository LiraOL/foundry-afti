/**
 * Votaciones: una tarjeta en el chat, que además se abre en una ventana a todo el mundo.
 * Los votos se guardan en el mensaje y los apunta el GM, porque un jugador no puede cambiar el mensaje de otro.
 */
import { MODULE_ID } from "./light.js";

const { ApplicationV2 } = foundry.applications.api;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const esc = s => AFTI.core.utils.escape(s);
const stamp = () => ({ afti: { source: MODULE_ID } });       // uno nuevo cada vez: Foundry escribe en el objeto que recibe
const MAX = 8;

export const voteOf = message => message?.flags?.[MODULE_ID]?.vote ?? null;
const canClose = (vote, user = game.user) => user.isGM || vote.by === user.id;
const clean = (s, max) => String(s ?? "").trim().slice(0, max);

/**
 * Empieza una votación.
 * @param {{question: string, options?: string[]}} data   sin opciones: sí o no
 */
export async function start({ question, options = [] } = {}) {
  question = clean(question, 200);
  options = [...new Set(options.map(o => clean(o, 80)).filter(Boolean))].slice(0, MAX);
  if (!question) return void ui.notifications.warn(L("AFTI.SAFETY.Vote.needQuestion"));
  if (!options.length) options = [L("AFTI.SAFETY.Vote.yes"), L("AFTI.SAFETY.Vote.no")];
  if (options.length < 2) return void ui.notifications.warn(L("AFTI.SAFETY.Vote.needOptions"));
  if (!game.users.activeGM) return void ui.notifications.warn(L("AFTI.CORE.NoGM"));
  return ChatMessage.create({
    speaker: { alias: game.user.name },
    content: `<p><strong>${esc(question)}</strong></p><ul>${options.map(o => `<li>${esc(o)}</li>`).join("")}</ul>`,       // si se quita el módulo, queda esto
    flags: { [MODULE_ID]: { vote: { question, options, votes: {}, by: game.user.id, closed: false } } }
  });
}

const ask = async (name, data) => {
  try { return await AFTI.core.askGM(`${MODULE_ID}.${name}`, data); } catch (err) { ui.notifications.warn(err.message); }
};
/** Vota, cambia el voto o, si repite la misma opción, lo quita. */
export const cast = (message, option) => ask("cast", { message: message.id, option });
export const close = message => ask("close", { message: message.id });

/** En el GM, de uno en uno. */
export function registerQueries() {
  const withVote = fn => (data, { user }) => AFTI.core.gmQueue(async () => {
    const message = game.messages.get(data.message), vote = voteOf(message);
    if (vote && !vote.closed) await fn(message, vote, data, user);
    return true;
  });
  AFTI.core.registerQuery(`${MODULE_ID}.cast`, withVote((message, vote, { option }, user) => {
    if (!Number.isInteger(option) || !vote.options[option]) return;
    const value = vote.votes[user.id] === option ? new foundry.data.operators.ForcedDeletion() : option;
    return message.update({ [`flags.${MODULE_ID}.vote.votes.${user.id}`]: value }, stamp());
  }));
  AFTI.core.registerQuery(`${MODULE_ID}.close`, withVote((message, vote, data, user) =>
    canClose(vote, user) && message.update({ [`flags.${MODULE_ID}.vote.closed`]: true }, stamp())));
}

/* ------------------------------------------------------------------ */
/*  Tarjeta                                                            */
/* ------------------------------------------------------------------ */

/** Votos de cada opción y las que van ganando. */
function tally(vote) {
  const who = vote.options.map((_, i) => Object.entries(vote.votes ?? {}).filter(([, v]) => v === i).map(([id]) => game.users.get(id)).filter(Boolean));
  const most = Math.max(...who.map(w => w.length));
  return { who, total: who.flat().length, best: most ? who.flatMap((w, i) => (w.length === most ? [i] : [])) : [] };
}

function resultText(vote, { best }) {
  const names = best.map(i => `<strong>${esc(vote.options[i])}</strong>`).join(", ");
  return !best.length ? L("AFTI.SAFETY.Vote.nobody") : L(best.length > 1 ? "AFTI.SAFETY.Vote.tie" : "AFTI.SAFETY.Vote.wins", { options: names });
}

function voteHTML(vote) {
  const t = tally(vote), mine = vote.votes?.[game.user.id];
  const missing = game.users.filter(u => u.active && !u.isGM && !(u.id in (vote.votes ?? {})));
  const foot = vote.closed ? resultText(vote, t)
    : missing.length ? L("AFTI.SAFETY.Vote.missing", { names: missing.map(u => esc(u.name)).join(", ") }) : L("AFTI.SAFETY.Vote.everyone");
  return `<div class="afti-vote ${vote.closed ? "closed" : ""}">
    <p class="afti-vote-q"><i class="fa-solid fa-check-to-slot"></i> <strong>${esc(vote.question)}</strong></p>
    ${vote.options.map((o, i) => `<button type="button" class="afti-vote-option ${mine === i ? "mine" : ""} ${vote.closed && t.best.includes(i) ? "win" : ""}" data-option="${i}" aria-pressed="${mine === i}" ${vote.closed ? "disabled" : ""}>
      <span class="bar" style="width:${t.total ? Math.round(t.who[i].length / t.total * 100) : 0}%"></span>
      <span class="txt">${mine === i ? `<i class="fa-solid fa-check"></i> ` : ""}${esc(o)}</span><b>${t.who[i].length}</b>
      ${t.who[i].length ? `<span class="who">${t.who[i].map(u => `<span style="--who:${u.color.css}">${esc(u.name)}</span>`).join("")}</span>` : ""}</button>`).join("")}
    <div class="afti-vote-foot"><span>${foot}</span>${!vote.closed && canClose(vote) ? `<button type="button" class="afti-vote-close" data-close>${L("AFTI.SAFETY.Vote.end")}</button>` : ""}</div></div>`;
}

function draw(element, message) {
  element.innerHTML = voteHTML(voteOf(message));
  element.querySelectorAll("[data-option]").forEach(b => b.addEventListener("click", () => cast(message, Number(b.dataset.option))));
  element.querySelector("[data-close]")?.addEventListener("click", () => close(message));
}

/** La votación en una ventana: se abre sola y, al terminar, enseña el resultado un momento y se cierra. */
class VoteApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = { classes: ["afti-app", "afti-vote-app"], window: { title: "AFTI.SAFETY.Vote.title", icon: "fa-solid fa-check-to-slot" }, position: { width: 400, height: "auto" } };
  static open = new Map();       // mensaje -> ventana
  constructor(message) {
    super({ id: `afti-vote-${message.id}` });
    this.message = message;
    VoteApp.open.set(message.id, this);
  }
  async _renderHTML() { return document.createElement("div"); }
  _replaceHTML(result, content) {
    content.replaceChildren(result);
    draw(result, this.message);
    if (voteOf(this.message).closed) this.closing ??= setTimeout(() => this.close(), 8000);
  }
  _onClose(options) {
    super._onClose(options);
    clearTimeout(this.closing);
    VoteApp.open.delete(this.message.id);
  }
}

/* ------------------------------------------------------------------ */
/*  Nueva votación                                                     */
/* ------------------------------------------------------------------ */

export class NewVoteApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "afti-vote-new", tag: "form", classes: ["afti-app", "afti-form", "afti-vote-new"],
    window: { title: "AFTI.SAFETY.Vote.new", icon: "fa-solid fa-check-to-slot" }, position: { width: 420, height: "auto" },
    form: { handler: NewVoteApp.#send, closeOnSubmit: false }
  };
  static async open() { return new NewVoteApp().render({ force: true }); }
  async _renderHTML() {
    const row = `<input type="text" name="option" maxlength="80" placeholder="${L("AFTI.SAFETY.Vote.option")}">`;
    return `<label class="afti-col">${L("AFTI.SAFETY.Vote.question")}<input type="text" name="question" maxlength="200" placeholder="${L("AFTI.SAFETY.Vote.questionHint")}" autofocus></label>
      <div class="afti-row">
        <label class="afti-row"><input type="radio" name="kind" value="yesno" checked> ${L("AFTI.SAFETY.Vote.yesno")}</label>
        <label class="afti-row"><input type="radio" name="kind" value="custom"> ${L("AFTI.SAFETY.Vote.custom")}</label></div>
      <div class="afti-col" data-options hidden><div class="afti-col" data-list>${row.repeat(3)}</div>
        <button type="button" class="afti-btn small" data-more><i class="fa-solid fa-plus"></i> ${L("AFTI.SAFETY.Vote.more")}</button></div>
      <button type="submit" class="afti-btn primary"><i class="fa-solid fa-paper-plane"></i> ${L("AFTI.SAFETY.Vote.start")}</button>`;
  }
  _replaceHTML(html, content) {
    content.innerHTML = html;
    const options = content.querySelector("[data-options]"), list = content.querySelector("[data-list]"), more = content.querySelector("[data-more]");
    content.querySelectorAll("[name=kind]").forEach(r => r.addEventListener("change", () => {
      options.hidden = r.value !== "custom";
      if (!options.hidden) list.querySelector("input").focus();
      this.setPosition({ height: "auto" });
    }));
    more.addEventListener("click", () => {
      const input = list.lastElementChild.cloneNode();
      input.value = "";
      list.append(input);
      input.focus();
      more.hidden = list.children.length >= MAX;
      this.setPosition({ height: "auto" });
    });
  }
  static async #send(event, form) {
    const custom = form.elements.kind.value === "custom";
    const options = [...form.querySelectorAll("[name=option]")].map(i => i.value);
    if (custom && !options.some(o => o.trim())) return void ui.notifications.warn(L("AFTI.SAFETY.Vote.needOptions"));
    if (await start({ question: form.elements.question.value, options: custom ? options : [] })) this.close();
  }
}

/** «/voto ¿Descansamos?» o «/voto ¿Adónde vamos? | Al bosque | A la ciudad». Sin nada detrás, abre la ventana. */
export function handleCommand(message) {
  const m = /^\/(?:voto|votar|vote)\b\s*(.*)$/is.exec(message.trim());
  if (!m) return true;
  const [question, ...options] = m[1].split("|").map(s => s.trim());
  if (question) start({ question, options }); else NewVoteApp.open();
  return false;
}

/* ------------------------------------------------------------------ */

export function registerHooks() {
  Hooks.on("renderChatMessageHTML", (message, html) => {
    const content = voteOf(message) && html.querySelector(".message-content");
    if (content) draw(content, message);
  });
  Hooks.on("createChatMessage", message => {
    if (voteOf(message) && game.settings.get(MODULE_ID, "votePopup")) new VoteApp(message).render({ force: true });
  });
  Hooks.on("updateChatMessage", message => { if (voteOf(message)) VoteApp.open.get(message.id)?.render(); });
  Hooks.on("deleteChatMessage", message => VoteApp.open.get(message.id)?.close());
}
