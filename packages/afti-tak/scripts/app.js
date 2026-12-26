/** La mesa de juego: tablero, piezas, jugadas y lo que se puede pedir. También la tarjeta del chat. */
import * as R from "./rules.js";
import * as G from "./game.js";
import { Board, LOOKS, picture, pieceIcon, describe } from "./board.js";
import { RulesApp } from "./help.js";

const { ApplicationV2 } = foundry.applications.api;
const { MODULE_ID } = G;
const L = (k, d) => (d ? game.i18n.format(`AFTI.TAK.${k}`, d) : game.i18n.localize(`AFTI.TAK.${k}`));
const esc = s => AFTI.core.utils.escape(s);
const setting = k => game.settings.get(MODULE_ID, k);

export function sound(name, volume = 1) {
  const v = setting("volume") * volume;
  if (v > 0) foundry.audio.AudioHelper.play({ src: `modules/${MODULE_ID}/sounds/${name}.wav`, volume: v, autoplay: true, loop: false, channel: "interface" }, false);
}
const chime = notes => notes.forEach((freq, i) => AFTI.core.audio.ting({ freq, volume: setting("volume") * 1.4, delay: i * 0.14, length: 0.7 }));

/** Casillas por las que pasa una jugada. */
function squares(size, m) {
  const out = [m.sq];
  for (let i = 0; i < (m.drops?.length ?? 0); i++) out.push(R.step(size, out[out.length - 1], m.dir));
  return out;
}
const money = bet => (AFTI.core.has("afti-wallet") ? AFTI.wallet.format(bet) : "");
const seatName = seat => seat.name || L("Anyone");
const icon = (cls, label, act, extra = "") => `<button type="button" class="afti-btn small ${extra}" data-act="${act}" title="${label}" aria-label="${label}"><i class="fa-solid ${cls}"></i></button>`;
const button = (cls, label, act, extra = "") => `<button type="button" class="afti-btn small ${extra}" data-act="${act}"><i class="fa-solid ${cls}"></i> ${label}</button>`;

export class TakApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    classes: ["afti-app", "afti-tak"], window: { title: "AFTI.TAK.Title", icon: "fa-solid fa-chess-board", resizable: true }, position: { width: 960, height: 690 }
  };
  static open = new Map();       // mensaje -> ventana
  static show(message) {
    const app = TakApp.open.get(message.id) ?? new TakApp(message);
    if (app.minimized) app.maximize();
    return app.render({ force: true });
  }

  type = "F";          // lo que se va a poner
  hand = null;         // pila en la mano: { sq, count, stack, board, dir, drops, at }
  pending = -1;        // con el dedo: casilla elegida, a falta de confirmar
  review = null;       // jugada que se está mirando, o null si es la partida
  sent = null;         // mi jugada, mientras la apunta el GM
  hover = -1; cursor = -1; turned = false; busy = false;

  constructor(message) {
    super({ id: `afti-tak-${foundry.utils.randomID()}` });       // no lleva el del mensaje: la ventana cambia de partida en la revancha
    this.follow(message);
  }
  /** Pasa a enseñar otra partida (la revancha) en la misma ventana. */
  follow(message) {
    if (this.message) TakApp.open.delete(this.message.id);
    this.message = message;
    TakApp.open.set(message.id, this);
    Object.assign(this, { hand: null, pending: -1, review: null, sent: null, hover: -1, type: "F", shown: G.gameOf(message).moves, takShown: 0 });
    this.queue = Promise.resolve();
  }
  get data() { return G.gameOf(this.message); }
  get seat() { return G.seatOf(this.data); }
  get myTurn() { const d = this.data; return G.isPlaying(d) && !this.busy && !this.sent && this.review === null && this.seat >= 0 && G.turn(d) === this.seat; }
  get flipped() { return (this.seat === 1 && !G.isShared(this.data)) !== this.turned; }
  get title() { const [a, b] = this.data.seats; return `${L("Title")}: ${seatName(a)} – ${seatName(b)}`; }

  async _renderHTML() { return null; }
  _replaceHTML(result, content) {
    if (!this.board) {
      content.innerHTML = `<div class="tak-table">
        <div class="tak-stage"><canvas class="tak-canvas" tabindex="0" role="application" aria-label="${L("BoardLabel")}"></canvas><div class="tak-shout" aria-hidden="true"></div></div>
        <div class="tak-side">
          <div class="tak-seat top"></div><div class="tak-log"></div><div class="tak-seat bottom"></div><div class="tak-tools"></div><div class="tak-actions"></div>
        </div><p class="tak-live" aria-live="polite"></p></div>`;
      const canvas = content.querySelector("canvas");
      this.board = new Board(canvas, { onLand: () => sound("place") });
      this.watcher = new ResizeObserver(() => { const s = canvas.parentElement; this.board.resize(s.clientWidth, s.clientHeight); });
      this.watcher.observe(canvas.parentElement);
      this.#listen(content, canvas);
    }
    this.refresh();
  }
  _onClose(options) {
    super._onClose(options);
    this.watcher?.disconnect();
    TakApp.open.delete(this.message.id);
  }

  /* ---------------- Cambios que llegan ---------------- */

  /** Ha cambiado la partida: enseña la jugada nueva y pone al día lo demás. */
  sync() {
    this.queue = this.queue.then(() => this.#sync()).catch(err => { this.busy = false; console.error("AFTI | Tak", err); });
    return this.queue;
  }
  async #sync() {
    if (!this.board || !this.element) return;
    const { moves, size } = this.data, old = this.shown, n = old.length;
    const mine = this.sent?.ply === n, next = moves.length === n + 1 && old.every((m, i) => m === moves[i]);
    this.shown = moves;
    if (moves.length !== n || !G.isPlaying(this.data)) { this.sent = null; this.hand = null; this.pending = -1; }
    if (next && !mine && this.review === null) {
      const prev = G.position(this.message, n), m = R.fromPTN(size, moves[n]);
      this.busy = true;
      this.refresh();
      await this.board.animate(prev, m, m.drops ? "" : R.PIECE[R.placingColor(prev)][m.type]);
      this.busy = false;
      if (!this.element) return;       // se cerró mientras tanto
    }
    if (this.type === "C" && !G.position(this.message).reserve[Math.max(0, this.seat)][1]) this.type = "F";
    this.refresh();
    if (moves.length !== n) this.#say(this.log(moves.length));
    this.#shout();
  }
  /** «¡Tak!» o el final, en grande sobre el tablero. */
  #shout() {
    const { data } = this, el = this.element.querySelector(".tak-shout"), tak = G.takNow(this.message), key = `${data.status}${data.moves.length}`;
    if (this.shoutKey === key || (!tak && data.status !== "done")) return;
    this.shoutKey = key;
    const text = tak ? L("TakCall") : data.result.winner === null ? L("End.draw") : this.seat < 0 || G.isShared(data) ? L("End.over") : L(data.result.winner === this.seat ? "End.win" : "End.lose");
    el.textContent = text;
    el.classList.remove("show");
    void el.offsetWidth;
    el.classList.add("show");
    if (tak) chime([1320, 1760]);
    else chime(data.result.winner === this.seat || this.seat < 0 ? [880, 1108, 1318, 1760] : [660, 554]);
    this.#say(tak ? L("TakSay", { name: seatName(data.seats[1 - G.turn(data)]) }) : G.statusText(this.message));
  }
  #say(text) { this.element.querySelector(".tak-live").textContent = text; }
  log(n) { const d = this.data; return n ? `${seatName(d.seats[(n - 1) % 2])}: ${d.moves[n - 1]}` : ""; }

  /* ---------------- Tablero ---------------- */

  refresh() {
    if (!this.board || !this.element) return;
    if (this.window.title) this.window.title.innerText = this.title;
    this.paint();
    this.#drawSide();
  }
  paint() {
    const { data, hand } = this, g = G.position(this.message, this.review ?? undefined), n = g.ply, myTurn = this.myTurn;
    const last = n ? squares(data.size, R.fromPTN(data.size, data.moves[n - 1])) : [];
    const v = { size: data.size, look: setting("look"), top: setting("top"), flip: this.flipped, board: g.board, last, sel: -1, targets: [], ghost: null, hand: null, road: null, cursor: this.keys && G.isPlaying(data) && this.board.canvas === document.activeElement ? this.cursor : -1, count: this.hover };
    if (g.result?.road) { v.road = g.result.road; v.last = []; }
    if (this.sent && this.review === null) { v.board = this.sent.board; v.last = this.sent.last; v.road = this.sent.road; }
    else if (hand) {
      v.board = hand.board; v.sel = hand.sq; v.targets = this.targets(); v.last = [];
      this.board.view.board = hand.board;
      v.hand = this.board.handAt(hand.at ?? hand.sq, hand.stack);
    } else if (myTurn) {
      const sq = this.pending >= 0 ? this.pending : this.hover;
      if (sq >= 0 && !g.board[sq]) { v.ghost = { sq, p: R.PIECE[R.placingColor(g)][g.ply < 2 ? "F" : this.type] }; if (this.pending >= 0) v.targets = [sq]; }
    }
    this.board.set(v);
    this.board.canvas.style.cursor = myTurn && this.hover >= 0 && this.#useful(this.hover) ? "pointer" : "default";
  }
  /** Casillas donde puede ir la mano ahora. */
  targets() {
    const { hand } = this, { size } = this.data, enter = sq => sq >= 0 && R.canEnter(hand.board[sq], hand.stack);
    if (!hand.dir) return Object.keys(R.DIRS).map(d => R.step(size, hand.sq, d)).filter(enter);
    return [hand.at, R.step(size, hand.at, hand.dir)].filter((sq, i) => !i || enter(sq));
  }
  #useful(sq) {
    if (this.hand) return sq === this.hand.sq || this.targets().includes(sq);
    const g = G.position(this.message), stack = g.board[sq];
    return !stack || (g.ply >= 2 && R.colorOf(R.topOf(stack)) === R.turnOf(g));
  }

  /** Tocar una casilla. `sure`: con el ratón o el teclado no hace falta confirmar. */
  click(sq, sure = true) {
    if (!this.myTurn || sq < 0) return void this.cancel();
    const g = G.position(this.message), { hand } = this;
    if (hand) {
      if (this.targets().includes(sq)) return void this.dropOne(sq);
      if (sq === hand.sq && !hand.dir && hand.count > 1) return void this.grab(sq, hand.count - 1);
      this.cancel();
      if (sq === hand.sq) return;
    }
    const stack = g.board[sq];
    if (!stack) {
      const m = { type: g.ply < 2 ? "F" : this.type, sq };
      if (sure || this.pending === sq) return void this.commit(m);
      this.pending = sq;
      return void this.refresh();
    }
    this.pending = -1;
    if (g.ply < 2) ui.notifications.info(L("Err.Rule.first"));
    else if (R.colorOf(R.topOf(stack)) === R.turnOf(g)) return void this.grab(sq, Math.min(stack.length, g.size));
    this.refresh();
  }
  grab(sq, count) {
    const g = G.position(this.message), board = g.board.slice();
    count = Math.clamp(count, 1, Math.min(board[sq].length, g.size));
    const stack = board[sq].slice(-count);
    board[sq] = board[sq].slice(0, -count);
    this.pending = -1;
    this.hand = { sq, count, stack, board, dir: null, drops: [], at: null };
    if (!this.targets().length) { this.hand = null; ui.notifications.info(L("Err.stuck")); }
    this.refresh();
  }
  dropOne(sq, n = 1) {
    const { hand } = this, { size } = this.data;
    if (!hand.dir) hand.dir = Object.keys(R.DIRS).find(d => R.step(size, hand.sq, d) === sq);
    if (sq === hand.at) hand.drops[hand.drops.length - 1] += n; else hand.drops.push(n);
    hand.at = sq;
    hand.board = hand.board.slice();
    hand.board[sq] = R.drop(hand.board[sq], hand.stack, n);
    hand.stack = hand.stack.slice(n);
    if (!hand.stack) return void this.commit({ sq: hand.sq, dir: hand.dir, drops: hand.drops });
    sound("place", 0.6);
    this.refresh();
  }
  cancel() { this.hand = null; this.pending = -1; this.refresh(); }

  async commit(m) {
    const g = G.position(this.message);
    let next;
    try { next = R.play(g, m); }
    catch (err) { if (err instanceof R.RuleError) ui.notifications.warn(L(`Err.Rule.${err.code}`)); return void this.cancel(); }
    this.hand = null; this.pending = -1; this.hover = -1;
    this.type = "F";       // muros y angulares se ponen de uno en uno
    this.sent = { ply: g.ply, board: next.board, last: squares(g.size, m), road: next.result?.road ?? null };
    sound("place");
    this.refresh();
    if (!await G.act(this.message, "move", { ptn: R.toPTN(g, m), ply: g.ply })) { this.sent = null; this.refresh(); }
  }

  #listen(content, canvas) {
    const at = ev => { const r = canvas.getBoundingClientRect(); return this.board.pick((ev.clientX - r.left) * this.board.w / r.width, (ev.clientY - r.top) * this.board.h / r.height); };
    const hover = sq => { if (sq !== this.hover) { this.hover = sq; this.paint(); } };
    canvas.addEventListener("pointermove", ev => { if (ev.pointerType !== "touch" && !this.busy) hover(at(ev)); });
    canvas.addEventListener("pointerleave", () => { if (!this.busy) hover(-1); });
    canvas.addEventListener("click", ev => {
      const sq = at(ev), touch = ev.pointerType === "touch";
      this.keys = false;
      if (touch) this.hover = sq;       // al tocar una pila se ve cuántas piezas tiene
      if (this.review !== null) return void this.goto(null);
      this.click(sq, !touch);
      if (touch && !this.hand) this.paint();
    });
    canvas.addEventListener("contextmenu", ev => { ev.preventDefault(); this.cancel(); });
    canvas.addEventListener("blur", () => { if (this.keys) this.paint(); });
    canvas.addEventListener("keydown", ev => this.#key(ev));
    content.addEventListener("click", ev => {
      const b = ev.target.closest("[data-act]");
      if (b && !b.disabled) this.#action(b.dataset.act, b.dataset);
    });
  }
  #key(ev) {
    const { size } = this.data, s = this.flipped ? -1 : 1, move = { ArrowUp: [0, s], ArrowDown: [0, -s], ArrowLeft: [-s, 0], ArrowRight: [s, 0] }[ev.key];
    const type = { 1: "F", 2: "S", 3: "C" }[ev.key];
    if (move) {
      const from = this.cursor < 0 ? Math.floor(size * size / 2) : this.cursor, x = Math.clamp(from % size + move[0], 0, size - 1), y = Math.clamp(Math.floor(from / size) + move[1], 0, size - 1);
      this.cursor = this.cursor < 0 ? from : y * size + x;
      this.keys = true;
      this.hover = this.cursor;
      this.paint();
      this.#say(describe(size, this.board.view.board, this.cursor, L));
    } else if (ev.key === "Enter" || ev.key === " ") {
      if (this.cursor >= 0) { this.keys = true; if (ev.shiftKey && this.hand?.at != null) this.dropOne(this.hand.at, this.hand.stack.length); else this.click(this.cursor); }
    } else if (type) this.#action("type", { type });
    else if (ev.key === "Escape" && (this.hand || this.pending >= 0)) this.cancel();
    else return;
    ev.preventDefault();
    ev.stopPropagation();       // que no se mueva el token ni se cierre la ventana
  }

  /** Mira la posición tras `ply` jugadas; null vuelve a la partida. */
  goto(ply) {
    const n = this.data.moves.length;
    this.hand = null; this.pending = -1;
    this.review = ply === null || (ply >= n && G.isPlaying(this.data)) ? null : Math.clamp(ply, 0, n);
    this.refresh();
  }

  async #action(act, { type, ply, seat } = {}) {
    const { message, data } = this, at = this.review ?? data.moves.length;
    const sure = key => AFTI.core.utils.confirm(L("Title"), L(key));
    switch (act) {
      case "type": if (this.myTurn && !this.element.querySelector(`[data-type="${type}"]`)?.disabled) { this.type = type; this.hand = null; this.refresh(); } return;
      case "more": return this.grab(this.hand.sq, this.hand.count + 1);
      case "less": return this.grab(this.hand.sq, this.hand.count - 1);
      case "dropall": return this.dropOne(this.hand.at, this.hand.stack.length);
      case "put": return this.click(this.pending);
      case "cancel": return this.cancel();
      case "ply": return this.goto(Number(ply));
      case "first": return this.goto(0);
      case "prev": return this.goto(Math.max(0, at - 1));
      case "next": return this.goto(at + 1);
      case "live": return this.goto(null);
      case "flip": this.turned = !this.turned; return this.refresh();
      case "top": await game.settings.set(MODULE_ID, "top", !setting("top")); return;
      case "look": { const all = Object.keys(LOOKS); await game.settings.set(MODULE_ID, "look", all[(all.indexOf(setting("look")) + 1) % all.length]); return; }
      case "rules": return RulesApp.open();
      case "copy": return this.#copy();
      case "resign": if (await sure(data.bet ? "Sure.resignBet" : "Sure.resign")) await G.act(message, "resign"); return;
      case "undo": return G.act(message, "ask", { kind: "undo" });
      case "draw": return G.act(message, "ask", { kind: "draw" });
      case "yes": case "no": return G.act(message, "answer", { yes: act === "yes" });
      case "tak": return G.act(message, "tak");
      case "accept": return accept(message);
      case "decline": return G.act(message, "decline");
      case "rematch": return G.act(message, "rematch");
      case "control": return G.act(message, "control", { seat: Number(seat), level: data.seats[seat].ai ? 0 : data.seats[seat].level || 2 });
      case "stop": if (await sure("Sure.cancel")) await G.act(message, "cancel"); return;
    }
  }
  async #copy() {
    const { data } = this, tag = (k, v) => `[${k} "${String(v).replace(/"/g, "'")}"]`, r = data.result;
    const code = !r || data.status !== "done" ? "*" : r.winner === null ? "1/2-1/2" : ["#-0", "0-#"][r.winner].replace("#", { road: "R", flat: "F" }[r.kind] ?? "1");
    const lines = [tag("Player1", seatName(data.seats[0])), tag("Player2", seatName(data.seats[1])), tag("Size", data.size), ...(data.komi ? [tag("Komi", data.komi)] : []), tag("Result", code), ""];
    for (let i = 0; i < data.moves.length; i += 2) lines.push(`${i / 2 + 1}. ${data.moves.slice(i, i + 2).join(" ")}`);
    await game.clipboard.copyPlainText(`${lines.join("\n")}\n${code}`);
    ui.notifications.info(L("Copied"));
  }

  /* ---------------- Lateral ---------------- */

  #drawSide() {
    const $ = s => this.element.querySelector(s), { data } = this, g = G.position(this.message, this.review ?? undefined), bottom = this.flipped ? 1 : 0;
    this.#drawSeat($(".tak-seat.top"), 1 - bottom, g);
    this.#drawSeat($(".tak-seat.bottom"), bottom, g);
    const log = $(".tak-log"), at = g.ply, rows = [];
    for (let i = 0; i < data.moves.length; i += 2) rows.push(`<li><span>${i / 2 + 1}</span>${[i, i + 1].map(k => (data.moves[k] ? `<button type="button" data-act="ply" data-ply="${k + 1}" class="${k + 1 === at ? "on" : ""}">${esc(data.moves[k])}</button>` : "<b></b>")).join("")}</li>`);
    log.innerHTML = rows.length ? `<ol>${rows.join("")}</ol>` : `<p class="afti-hint">${L("NoMoves")}</p>`;
    const on = log.querySelector(".on");
    if (on) log.scrollTop = on.offsetTop - log.clientHeight / 2;
    this.#drawTools($(".tak-tools"), g);
    this.#drawActions($(".tak-actions"));
  }
  #drawSeat(el, i, g) {
    const { data } = this, seat = data.seats[i], look = setting("look"), [stones, caps] = g.reserve[i], active = G.isPlaying(data) && G.turn(data) === i;
    const user = seat.user ? game.users.get(seat.user) : null, sub = seat.ai ? (seat.actor ? L(`Level.${seat.ai}`) : "") : user && user.name !== seat.name ? user.name : "";
    el.classList.toggle("active", active);
    el.classList.toggle("won", data.status === "done" && data.result.winner === i);
    el.innerHTML = `<img src="${esc(seat.img)}" alt=""><div class="who"><strong>${esc(seatName(seat))}</strong>
        <span class="afti-muted">${[esc(sub), user && !user.active ? L("Away") : "", active && seat.ai ? L("Thinking") : ""].filter(Boolean).join(" · ")}</span></div>
      <div class="stats"><div class="bag" title="${L("Left", { stones, caps })}"><span data-icon="F"></span><b>${stones}</b>${R.SETS[data.size][1] ? `<span data-icon="C"></span><b>${caps}</b>` : ""}</div>
      <div class="flats" title="${L("FlatsHint")}"><span>${L("Flats")}</span><b>${R.flats(g.board)[i]}${i && data.komi ? `<small>+${data.komi}</small>` : ""}</b></div>
      ${data.round > 1 || data.points[0] + data.points[1] ? `<div class="flats" title="${L("PointsHint")}"><span>${L("Points")}</span><b>${data.points[i]}</b></div>` : ""}</div>
      ${G.takNow(this.message) && this.review === null && !active ? `<em class="afti-badge warn tak-called">${L("TakCall")}</em>` : ""}`;
    el.querySelectorAll("[data-icon]").forEach(s => s.append(pieceIcon(R.PIECE[i][s.dataset.icon], look, 26, 26)));
  }
  #drawTools(el, g) {
    const { data, hand, seat } = this;
    if (this.review !== null) {
      el.innerHTML = `<p>${L("Reviewing", { n: this.review, total: data.moves.length })}</p><div class="afti-row">${icon("fa-backward-fast", L("ToStart"), "first")}${icon("fa-backward-step", L("Prev"), "prev")}${icon("fa-forward-step", L("Next"), "next")}${button("fa-play", L(G.isPlaying(data) ? "BackLive" : "BackEnd"), "live", "primary")}</div>`;
      return;
    }
    if (data.status === "waiting") {
      const mine = canAccept(this.message), bet = data.bet ? `<p><i class="fa-solid fa-coins"></i> ${L("BetEach", { money: esc(money(data.bet)) })}</p>` : "";
      el.innerHTML = `<p class="big">${mine ? L("Invited", { name: esc(game.users.get(data.by)?.name ?? "?"), size: data.size }) : esc(G.statusText(this.message))}</p>${bet}<div class="afti-row">${mine ? button("fa-check", L("Accept"), "accept", "ok") : ""}${canDecline(this.message) ? button("fa-xmark", L(data.by === game.user.id ? "Withdraw" : "Decline"), "decline") : ""}</div>`;
      return;
    }
    if (!G.isPlaying(data)) {
      const again = data.status === "done" && !game.messages.get(data.next) && (seat >= 0 || game.user.isGM);
      el.innerHTML = `<p class="big">${esc(G.statusText(this.message))}</p>${data.result?.score ? `<p class="afti-muted">${L("ScoreLine", { n: data.result.score })}</p>` : ""}${data.bet && data.status === "done" ? `<p><i class="fa-solid fa-coins"></i> ${data.result.winner === null ? L("BetReturned") : L("BetTaken", { name: esc(seatName(data.seats[data.result.winner])), money: esc(money(Object.fromEntries(Object.entries(data.bet).map(([k, v]) => [k, v * 2])))) })}</p>` : ""}
        ${again ? button("fa-rotate-right", L("Rematch"), "rematch", "primary") : ""}`;
      return;
    }
    const ask = data.ask, forMe = ask && data.seats[1 - ask.seat].user === game.user.id && !data.seats[1 - ask.seat].ai && !G.isShared(data);
    const question = !ask ? "" : forMe ? `<div class="tak-ask"><p>${L(`Ask.${ask.kind}`, { name: esc(seatName(data.seats[ask.seat])) })}</p><div class="afti-row">${button("fa-check", L("Yes"), "yes", "ok")}${button("fa-xmark", L("No"), "no")}</div></div>` : `<p class="afti-hint">${L(`Asked.${ask.kind}`)}</p>`;
    if (seat < 0 || G.turn(data) !== seat) { el.innerHTML = `${question}<p>${esc(G.statusText(this.message))}</p>`; return; }
    if (hand) {
      const most = Math.min(data.size, G.position(this.message).board[hand.sq].length);       // lo más que se puede coger
      el.innerHTML = `${question}<p>${hand.dir ? L("HandDrop", { n: hand.stack.length }) : hand.count > 1 ? L("HandPick", { n: hand.count }) : L("HandOne")}</p><div class="afti-row">
        ${hand.dir ? button("fa-arrow-down", L("DropAll"), "dropall", "primary") : most > 1 ? `${icon("fa-minus", L("Less"), "less")}<b class="count">${hand.count}</b>${icon("fa-plus", L("More"), "more")}` : ""}${button("fa-xmark", L("Cancel"), "cancel")}</div>`;
      if (!hand.dir && most > 1) {
        el.querySelector("[data-act=less]").disabled = hand.count <= 1;
        el.querySelector("[data-act=more]").disabled = hand.count >= most;
      }
      return;
    }
    const color = R.placingColor(g), first = g.ply < 2, left = g.reserve[color];
    const kinds = ["F", "S", ...(R.SETS[data.size][1] ? ["C"] : [])];
    el.innerHTML = `${question}<p>${this.pending >= 0 ? L("TapAgain") : L(first ? "TurnFirst" : "TurnYours")}</p><div class="tak-pieces" role="radiogroup" aria-label="${L("Place")}">${kinds.map((k, i) => {
      const on = (first ? "F" : this.type) === k, off = (first && k !== "F") || !left[k === "C" ? 1 : 0];
      return `<button type="button" role="radio" aria-checked="${on}" class="${on ? "on" : ""}" data-act="type" data-type="${k}" ${off ? "disabled" : ""} title="${L(`Kind.${k}Hint`)} (${i + 1})"><span></span>${L(`Kind.${k}`)}</button>`;
    }).join("")}</div>${this.pending >= 0 ? `<div class="afti-row">${button("fa-check", L("PutHere"), "put", "primary")}${button("fa-xmark", L("Cancel"), "cancel")}</div>` : ""}`;
    el.querySelectorAll(".tak-pieces button").forEach(b => b.firstElementChild.append(pieceIcon(R.PIECE[color][b.dataset.type], setting("look"), 40, 40)));
  }
  #drawActions(el) {
    const { data, seat } = this, out = [], other = seat >= 0 ? data.seats[1 - seat] : null, shared = G.isShared(data);
    if (G.isPlaying(data) && seat >= 0) {
      if (data.manual && data.moves.length && G.turn(data) !== seat && data.tak !== data.moves.length && !shared) out.push(button("fa-bullhorn", L("TakCall"), "tak", "primary"));
      if (!data.ask) {
        if (G.undoCount(data, seat) && !(other.ai && data.bet)) out.push(button("fa-rotate-left", L("Undo"), "undo"));
        if (!other.ai) out.push(button("fa-handshake", L("Draw"), "draw"));
      }
      out.push(button("fa-flag", L("Resign"), "resign"));
    }
    if (G.isPlaying(data) && game.user.isGM) {
      data.seats.forEach((s, i) => { if (s.actor && (s.ai || s.level)) out.push(`<button type="button" class="afti-btn small" data-act="control" data-seat="${i}" title="${L(s.ai ? "PlayAs" : "GiveBack", { name: esc(s.name) })}" aria-label="${L(s.ai ? "PlayAs" : "GiveBack", { name: esc(s.name) })}"><i class="fa-solid ${s.ai ? "fa-hand" : "fa-gears"}"></i></button>`); });
      out.push(button("fa-ban", L("CancelGame"), "stop"));
    }
    const view = [icon("fa-rotate", L("Flip"), "flip"), icon(setting("top") ? "fa-cube" : "fa-square", L(setting("top") ? "ViewSide" : "ViewTop"), "top"), icon("fa-palette", L("ChangeLook"), "look"), icon("fa-copy", L("CopyPTN"), "copy"), icon("fa-circle-question", L("Rules"), "rules")];
    el.innerHTML = `${out.length ? `<div>${out.join("")}</div>` : ""}<div class="view">${view.join("")}</div>`;
  }
}

/* ------------------------------------------------------------------ */
/*  Invitaciones y tarjeta del chat                                    */
/* ------------------------------------------------------------------ */

/** ¿Puede esta persona sentarse a jugar esa partida? */
export function canAccept(message, user = game.user) {
  const data = G.gameOf(message);
  if (data?.status !== "waiting" || data.by === user.id) return false;
  return data.seats.some(G.isOpen) || data.seats.some(s => s.user === user.id);
}
const canDecline = message => {
  const data = G.gameOf(message);
  return data.status === "waiting" && (game.user.isGM || data.by === game.user.id || data.seats.some(s => s.user === game.user.id));
};

export async function accept(message) {
  const actor = AFTI.core.utils.targetActor();
  if (await G.act(message, "accept", { actor: actor?.isOwner ? actor.uuid : null })) TakApp.show(message);
}

function drawCard(element, message) {
  const data = G.gameOf(message), g = G.position(message), size = data.size;
  const card = document.createElement("div");
  card.className = `tak-card ${data.status}`;
  card.innerHTML = `<p class="tak-names"><strong>${esc(seatName(data.seats[0]))}</strong> – <strong>${esc(seatName(data.seats[1]))}</strong> <span class="afti-badge">${size}×${size}</span></p>
    ${data.bet ? `<p class="tak-bet"><i class="fa-solid fa-coins"></i> ${L("BetEach", { money: esc(money(data.bet)) })}</p>` : ""}
    <p class="tak-status">${esc(G.statusText(message))}</p>
    <div class="tak-buttons">${canAccept(message) ? `<button type="button" data-do="accept"><i class="fa-solid fa-check"></i> ${L("Accept")}</button>` : ""}${canDecline(message) ? `<button type="button" data-do="decline"><i class="fa-solid fa-xmark"></i> ${L(data.by === game.user.id ? "Withdraw" : "Decline")}</button>` : ""}
      ${data.status === "off" ? "" : `<button type="button" data-do="open"><i class="fa-solid fa-chess-board"></i> ${L(data.status === "playing" && G.seatOf(data) >= 0 ? "Play" : "Watch")}</button>`}</div>`;
  if (data.moves.length) {
    const last = R.fromPTN(size, data.moves[data.moves.length - 1]);
    const pic = picture({ size, board: g.board, look: setting("look"), last: g.result?.road ? [] : squares(size, last), road: g.result?.road, w: 260, h: 180 });
    pic.addEventListener("click", () => TakApp.show(message));
    card.querySelector(".tak-status").before(pic);
  }
  const run = { accept: () => accept(message), decline: () => G.act(message, "decline"), open: () => TakApp.show(message) };
  card.querySelectorAll("[data-do]").forEach(b => b.addEventListener("click", () => run[b.dataset.do]()));
  element.replaceChildren(card);
}

/** Mi turno y no estoy mirando: un aviso. */
function remind(message) {
  const data = G.gameOf(message), app = TakApp.open.get(message.id);
  if (!G.isPlaying(data) || G.isShared(data) || G.seatOf(data) !== G.turn(data) || (app?.rendered && !app.minimized)) return;
  ui.notifications.info(L("YourTurn", { name: seatName(data.seats[1 - G.turn(data)]) }));
}

export function registerHooks() {
  Hooks.on("renderChatMessageHTML", (message, html) => {
    const content = G.gameOf(message) && html.querySelector(".message-content");
    if (content) drawCard(content, message);
  });
  Hooks.on("createChatMessage", message => {
    const data = G.gameOf(message);
    if (!data) return;
    const before = TakApp.open.get(data.prev);
    if (before) { before.follow(message); before.render(); }
    else if (data.seats.some(s => s.user === game.user.id) || data.by === game.user.id) { if (data.by === game.user.id || setting("popup")) TakApp.show(message); }
    G.drive(message);
    Hooks.callAll("afti.tak.changed", message);
  });
  Hooks.on("updateChatMessage", (message, changes) => {
    if (!foundry.utils.hasProperty(changes, `flags.${MODULE_ID}`)) return;
    TakApp.open.get(message.id)?.sync();
    remind(message);
    G.drive(message);
    Hooks.callAll("afti.tak.changed", message);
  });
  Hooks.on("deleteChatMessage", message => {
    if (!G.gameOf(message)) return;
    TakApp.open.get(message.id)?.close();
    Hooks.callAll("afti.tak.changed", message);
  });
  Hooks.on("userConnected", () => {
    for (const app of TakApp.open.values()) app.refresh();
    for (const message of G.playing()) G.drive(message);
  });
}
