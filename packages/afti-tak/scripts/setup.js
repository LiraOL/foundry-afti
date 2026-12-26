/** Preparar una partida, la pestaña «Tak» de los PNJ y la lista de partidas en marcha. */
import * as R from "./rules.js";
import * as G from "./game.js";
import { picture } from "./board.js";
import { TakApp } from "./app.js";
import { RulesApp } from "./help.js";

const { ApplicationV2 } = foundry.applications.api;
const { MODULE_ID } = G;
const L = (k, d) => (d ? game.i18n.format(`AFTI.TAK.${k}`, d) : game.i18n.localize(`AFTI.TAK.${k}`));
const esc = s => AFTI.core.utils.escape(s);
const option = (value, label, on = false, off = false) => `<option value="${esc(value)}" ${on ? "selected" : ""} ${off ? "disabled" : ""}>${esc(label)}</option>`;
const levels = (on = 2) => [1, 2, 3].map(n => option(n, L(`Level.${n}`), n === Number(on))).join("");
const sizes = (on = 5) => R.SIZES.map(n => option(n, `${n}×${n}${n === 7 ? " *" : ""}`, n === Number(on))).join("");

/** Con quién puede jugar un GM: los tokens elegidos y los PNJ que juegan a Tak. */
function characters() {
  if (!game.user.isGM) return game.actors.filter(a => a.isOwner && a.type === "character");
  const list = [...(canvas.tokens?.controlled ?? []).map(t => t.actor), ...G.npcs()].filter(Boolean);
  return list.filter((a, i) => list.findIndex(b => b.uuid === a.uuid) === i);
}

export class NewGameApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "afti-tak-new", tag: "form", classes: ["afti-app", "afti-form", "afti-tak-new"],
    window: { title: "AFTI.TAK.New", icon: "fa-solid fa-chess-board" }, position: { width: 460, height: "auto" },
    form: { handler: NewGameApp.#send, closeOnSubmit: false }
  };
  static #app = null;
  /** preset: { npc: actor, user: id, size, level } */
  static open(preset = {}) {
    const app = (NewGameApp.#app ??= new NewGameApp());
    app.preset = preset;
    return app.render({ force: true });
  }

  async _renderHTML() {
    const { npc, user, size, level } = this.preset, info = npc ? G.npcOf(npc) : null, gm = game.user.isGM;
    const users = game.users.filter(u => !u.isSelf && u.active), mine = characters(), own = AFTI.core.utils.targetActor();
    const wallet = AFTI.core.has("afti-wallet") && game.users.activeGM;
    const who = gm ? [option("", game.user.name, !own), ...mine.map(a => option(a.uuid, a.name, a.uuid === own?.uuid))] : [...mine.map(a => option(a.uuid, a.name, a.uuid === (own ?? game.user.character)?.uuid)), option("", game.user.name, !mine.length)];
    const last = game.settings.get(MODULE_ID, "lastGame");
    return `<div class="afti-row tak-new-top"><div data-preview></div><div class="afti-col afti-grow">
        ${npc ? `<div class="afti-row"><img src="${esc(npc.img)}" alt="" class="tak-face"><div><strong>${esc(npc.name)}</strong><br><span class="afti-muted">${L(`Level.${info.level}`)}</span></div></div>`
    : `<label class="afti-col">${L("Rival")}<select name="rival">
        ${users.length ? `<optgroup label="${L("Players")}">${users.map(u => option(`user:${u.id}`, u.character ? `${u.character.name} (${u.name})` : u.name, u.id === user)).join("")}</optgroup>` : ""}
        <optgroup label="${L("Computer.name")}">${[1, 2, 3].map(n => option(`ai:${n}`, L(`Computer.${n}`), !user && (level ? n === Number(level) : !users.length && n === 2))).join("")}</optgroup>
        ${gm && G.npcs().length ? `<optgroup label="${L("Npcs")}">${G.npcs().map(a => option(`npc:${a.uuid}`, a.name)).join("")}</optgroup>` : ""}
        <optgroup label="${L("Others")}">${option("anyone", L("Anyone"))}${option("shared", L("SameScreen"))}</optgroup></select></label>`}
        ${who.length > 1 ? `<label class="afti-col">${L("PlayingAs")}<select name="as">${who.join("")}</select></label>` : ""}
        ${gm && !npc ? `<label class="afti-col" data-pilot>${L("WhoMoves")}<select name="pilot">${option(0, L("Me"), true)}${levels(0)}</select></label>` : ""}
      </div></div>
      <div class="afti-row"><label class="afti-col afti-grow">${L("Size")}<select name="size">${sizes(size ?? info?.size ?? last.size)}</select></label>
        <label class="afti-col afti-grow">${L("First")}<select name="first">${["random", "me", "them"].map(v => option(v, L(`FirstIs.${v}`))).join("")}</select></label></div>
      <p class="afti-hint" data-sets></p>
      ${wallet && (!info || info.bet) ? `<label class="afti-col" data-bet>${L("Bet")}<input type="text" name="bet" placeholder="${esc(info?.bet || L("BetHolder"))}" autocomplete="off"><span class="afti-hint">${info ? L("BetUpTo", { money: esc(AFTI.wallet.format(AFTI.wallet.parse(info.bet))) }) : L("BetHint")}</span></label>` : ""}
      <details ${last.komi || last.manual ? "open" : ""}><summary>${L("MoreOptions")}</summary><div class="afti-col">
        <label class="afti-row">${L("Komi")} <select name="komi">${[0, 1, 2, 3, 4].map(n => option(n, n ? `+${n}` : L("KomiNone"), n === last.komi)).join("")}</select></label><p class="afti-hint">${L("KomiHint")}</p>
        <label class="afti-row"><input type="checkbox" name="manual" ${last.manual ? "checked" : ""}> ${L("ManualTak")}</label><p class="afti-hint">${L("ManualTakHint")}</p></div></details>
      <div class="afti-row"><button type="submit" class="afti-btn primary afti-grow"><i class="fa-solid fa-play"></i> <span>${L("Start")}</span></button>
        <button type="button" class="afti-btn" data-rules><i class="fa-solid fa-circle-question"></i> ${L("Rules")}</button></div>`;
  }
  _replaceHTML(html, content) {
    content.innerHTML = html;
    const f = this.form.elements, show = () => {
      const n = Number(f.size.value), [stones, caps] = R.SETS[n];
      content.querySelector("[data-preview]").replaceChildren(picture({ size: n, board: Array(n * n).fill(""), look: game.settings.get(MODULE_ID, "look"), w: 150, h: 120 }));
      content.querySelector("[data-sets]").textContent = `${L("SetLine", { stones, caps })}${n === 7 ? ` * ${L("Help.seven")}` : ""}`;
      const rival = f.rival?.value ?? "", bet = content.querySelector("[data-bet]"), pilot = content.querySelector("[data-pilot]");
      if (bet && !this.preset.npc) bet.hidden = rival === "shared" || rival.startsWith("ai:");
      if (pilot) pilot.hidden = !f.as?.value || rival === "shared";
      if (this.rendered) this.setPosition({ height: "auto" });
    };
    for (const k of ["size", "rival", "as"]) f[k]?.addEventListener("change", show);
    content.querySelector("details").addEventListener("toggle", () => this.setPosition({ height: "auto" }));
    content.querySelector("[data-rules]").addEventListener("click", () => RulesApp.open());
    show();
  }

  static async #send(event, form) {
    const f = form.elements, { npc } = this.preset, rival = npc ? `npc:${npc.uuid}` : f.rival.value, [kind, id] = [rival.slice(0, (rival.indexOf(":") + 1 || rival.length + 1) - 1), rival.slice(rival.indexOf(":") + 1)];
    const asActor = f.as?.value ? await fromUuid(f.as.value) : f.as ? null : game.user.character;
    const pilot = Number(f.pilot?.closest("[hidden]") ? 0 : f.pilot?.value ?? 0);
    const me = pilot && asActor ? G.seatFor.npc(asActor, pilot) : G.seatFor.user(game.user, asActor);
    const actor = kind === "npc" ? await fromUuid(id) : null;
    const them = { user: () => G.seatFor.user(game.users.get(id)), ai: () => G.seatFor.computer(Number(id)), npc: () => G.seatFor.npc(actor, G.npcOf(actor).level), anyone: G.seatFor.anyone, shared: () => ({ ...G.seatFor.user(game.user, null), name: L("Second") }) }[kind]();
    let bet = null;
    const text = f.bet && !f.bet.closest("[hidden]") ? f.bet.value.trim() : "";
    if (text) {
      const { money, error } = AFTI.wallet.parse(text, { errors: true });
      if (error) return void ui.notifications.warn(game.i18n.localize(`AFTI.WALLET.Error.${error}`));
      const top = npc && AFTI.wallet.parse(G.npcOf(npc).bet);
      if (top && AFTI.wallet.toCopper(money) > AFTI.wallet.toCopper(top)) return void ui.notifications.warn(L("Err.betTooHigh", { name: npc.name }));
      if (asActor && !me.ai && !AFTI.wallet.canPay(asActor, money)) return void ui.notifications.warn(L("Err.notEnough", { name: asActor.name }));
      bet = money;
    }
    if (kind === "shared") me.name = asActor?.name ?? game.user.name;
    const cfg = { seats: [me, them], first: f.first.value, size: Number(f.size.value), komi: Number(f.komi.value), manual: f.manual.checked, bet };
    game.settings.set(MODULE_ID, "lastGame", { size: cfg.size, komi: cfg.komi, manual: cfg.manual });
    if (await G.create(cfg)) this.close();
  }
}

/* ------------------------------------------------------------------ */
/*  Pestaña de un PNJ                                                  */
/* ------------------------------------------------------------------ */

export function renderNpcPanel(body, npc, host) {
  const o = G.npcOf(npc), wallet = AFTI.core.has("afti-wallet"), on = v => (v ? "checked" : "");
  body.innerHTML = `<label class="afti-row"><input type="checkbox" data-f="enabled" ${on(o.enabled)}> <strong>${L("Npc.enabled")}</strong></label>
    <p class="afti-hint">${L("Npc.enabledHint")}</p>
    <div class="afti-row"><label>${L("Npc.level")} <select data-f="level">${levels(o.level)}</select></label><label>${L("Size")} <select data-f="size">${sizes(o.size)}</select></label></div>
    ${wallet ? `<label class="afti-row">${L("Npc.bet")} <input type="text" data-f="bet" data-k="bet" value="${esc(o.bet)}" placeholder="${L("BetHolder")}" style="width:8rem"></label><p class="afti-hint">${L("Npc.betHint")}</p>
    <label class="afti-row"><input type="checkbox" data-f="purse" ${on(o.purse)}> ${L("Npc.purse")}</label><p class="afti-hint">${L("Npc.purseHint")}</p>` : `<p class="afti-hint">${L("Npc.noWallet")}</p>`}
    <div class="afti-row"><button type="button" class="afti-btn small" data-play><i class="fa-solid fa-play"></i> ${L("Npc.play")}</button></div>`;
  body.addEventListener("change", ev => {
    const el = ev.target.closest("[data-f]"), k = el?.dataset.f;
    if (!k) return;
    let value = el.type === "checkbox" ? el.checked : ["level", "size"].includes(k) ? Number(el.value) : el.value.trim();
    const error = k === "bet" && value ? AFTI.wallet.parse(value, { errors: true }).error : null;
    if (error) { ui.notifications.warn(game.i18n.localize(`AFTI.WALLET.Error.${error}`)); value = el.value = ""; }
    host.run(() => npc.setFlag(MODULE_ID, "npc", { ...G.npcOf(npc), [k]: value }));
  });
  body.querySelector("[data-play]").addEventListener("click", () => NewGameApp.open({ npc }));
}

/* ------------------------------------------------------------------ */
/*  Sección de W.Control                                               */
/* ------------------------------------------------------------------ */

export function renderSection(element) {
  const list = G.playing().reverse();
  element.innerHTML = `<div class="afti-col"><div class="afti-row"><button type="button" class="afti-btn primary" data-new><i class="fa-solid fa-play"></i> ${L("New")}</button><button type="button" class="afti-btn" data-rules><i class="fa-solid fa-circle-question"></i> ${L("Rules")}</button></div>
    ${list.length ? `<ul class="afti-list">${list.map(m => { const d = G.gameOf(m); return `<li><i class="fa-solid fa-chess-board"></i><span class="afti-grow"><strong>${d.seats.map(s => esc(s.name || L("Anyone"))).join(" – ")}</strong><br><span class="afti-muted">${d.size}×${d.size} · ${esc(G.statusText(m))}</span></span><button type="button" class="afti-btn small" data-id="${m.id}">${L(G.seatOf(d) >= 0 ? "Play" : "Watch")}</button></li>`; }).join("")}</ul>` : `<p class="afti-empty">${L("NoGames")}</p>`}</div>`;
  element.querySelector("[data-new]").addEventListener("click", () => NewGameApp.open());
  element.querySelector("[data-rules]").addEventListener("click", () => RulesApp.open());
  element.querySelectorAll("[data-id]").forEach(b => b.addEventListener("click", () => TakApp.show(game.messages.get(b.dataset.id))));
}
