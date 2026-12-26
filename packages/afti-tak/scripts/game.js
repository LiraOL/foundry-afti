/**
 * Partidas: cada una vive en un mensaje del chat, así que sigue ahí al recargar y queda de recuerdo.
 * Quien juega pide la jugada y la valida y la apunta el GM; si no hay GM, quien creó la partida.
 *
 * flags.afti-tak.game = {
 *   size, komi, manual            manual: el «Tak» lo canta cada cual en vez de avisar solo
 *   seats: [{ user, ai, actor, name, img }]        0 lleva las claras y empieza; ai: nivel, o 0 si juega una persona
 *   moves: ["a1", …]              en PTN
 *   status: "waiting" | "playing" | "done" | "off"        off: rechazada, retirada o anulada
 *   result: { winner, kind: "road" | "flat" | "resign" | "draw", score, flats }
 *   bet, paid                     lo que pone cada parte (monedas de Wallet) y quién lo ha puesto ya: [true, false]
 *   points: [0, 0], round         marcador de las partidas seguidas
 *   ask: { kind: "draw" | "undo", seat }, tak, by, next
 * }
 */
import * as R from "./rules.js";

export const MODULE_ID = "afti-tak";
const L = (k, d) => (d ? game.i18n.format(`AFTI.TAK.${k}`, d) : game.i18n.localize(`AFTI.TAK.${k}`));
const stamp = () => ({ afti: { source: MODULE_ID } });       // uno nuevo cada vez: Foundry escribe en el objeto que recibe

export const gameOf = message => message?.flags?.[MODULE_ID]?.game ?? null;
export const isOpen = seat => !seat.user && !seat.ai;
export const isPlaying = data => data?.status === "playing";
export const turn = data => data.moves.length % 2;
export const total = moves => moves.reduce((n, m) => n + m, 0);

/** Asiento de esa persona: 0, 1 o -1. Si juega con las dos (en la misma pantalla), el que mueve. */
export function seatOf(data, user = game.user) {
  const mine = [0, 1].filter(i => !data.seats[i].ai && data.seats[i].user === user.id);
  return mine.length === 2 ? turn(data) : mine[0] ?? -1;
}
/** ¿Las dos partes las lleva la misma persona? */
export const isShared = data => !data.seats[0].ai && !data.seats[1].ai && !!data.seats[0].user && data.seats[0].user === data.seats[1].user;
/** ¿Puede esa persona hacer la jugada que toca? */
const canMove = (data, user) => {
  const seat = data.seats[turn(data)];
  return seat.ai ? user.isGM || data.by === user.id || data.seats.some(s => !s.ai && s.user === user.id) : seat.user === user.id;
};

/* ------------------------------------------------------------------ */
/*  Posición                                                           */
/* ------------------------------------------------------------------ */

const cache = new Map();
/** Posición tras las primeras `upTo` jugadas (todas si no se dice). */
export function position(message, upTo) {
  const data = gameOf(message), n = Math.min(upTo ?? data.moves.length, data.moves.length);
  const key = `${data.size}|${data.komi}|${data.moves.slice(0, n).join(" ")}`;
  if (!cache.has(key)) {
    if (cache.size > 200) cache.clear();
    cache.set(key, R.replay(data, n));
  }
  return cache.get(key);
}

/** ¿Está quien acaba de mover a una jugada de hacer camino? */
export function takNow(message) {
  const data = gameOf(message);
  if (!isPlaying(data) || !data.moves.length) return false;
  if (data.manual && !data.seats[1 - turn(data)].ai) return data.tak === data.moves.length;       // el ordenador siempre avisa
  const g = position(message);
  return (g.tak ??= R.threatens(g, 1 - R.turnOf(g)));
}

/* ------------------------------------------------------------------ */
/*  PNJ que juegan                                                     */
/* ------------------------------------------------------------------ */

export const npcDefaults = { enabled: false, level: 2, size: 5, bet: "", purse: false };
export const npcOf = actor => ({ ...npcDefaults, ...(actor?.flags?.[MODULE_ID]?.npc ?? {}) });
/** PNJ que juegan a Tak, para el GM: los del mundo y los tokens de la escena con sus propios datos. */
export const npcs = () => [...game.actors, ...(canvas.tokens?.placeables ?? []).filter(t => t.actor && !t.document.actorLink).map(t => t.actor)].filter(a => npcOf(a).enabled);

/* ------------------------------------------------------------------ */
/*  Pedir cosas                                                        */
/* ------------------------------------------------------------------ */

const hostOf = message => game.users.activeGM ?? (message.author?.active ? message.author : null);

/** Pide algo a quien lleva la partida. Devuelve true si se hizo. */
export async function act(message, action, data = {}) {
  const host = hostOf(message), name = `${MODULE_ID}.act`, payload = { message: message.id, action, ...data };
  if (!host) return void ui.notifications.warn(L("Err.noHost"));
  try {
    const res = host.isSelf ? await CONFIG.queries[name](payload, { user: game.user }) : await host.query(name, payload, { timeout: 20000 });
    if (res?.error) ui.notifications.warn(res.error);
    return !res?.error;
  } catch (err) {
    ui.notifications.warn(err.message);
    return false;
  }
}

const person = (user, actor) => ({ user: user.id, ai: 0, actor: actor?.uuid ?? null, name: actor?.name ?? user.name, img: actor?.img ?? user.avatar });
export const seatFor = {
  user: (user, actor = user.character) => person(user, actor),
  computer: level => ({ user: null, ai: level, actor: null, name: L(`Computer.${level}`), img: "icons/svg/clockwork.svg" }),
  npc: (actor, level) => ({ user: null, ai: level, actor: actor.uuid, name: actor.name, img: actor.img }),
  anyone: () => ({ user: null, ai: 0, actor: null, name: "", img: "icons/svg/mystery-man.svg" })
};

/**
 * Crea una partida.
 * @param {object} cfg  { seats: [yo, rival], first: "random"|"me"|"them", size, komi, manual, bet }
 */
export async function create({ seats, first = "random", size = 5, komi = 0, manual = false, bet = null }) {
  const swap = first === "them" || (first === "random" && Math.random() < 0.5);
  const order = swap ? [seats[1], seats[0]] : seats, waits = seats.some(s => isOpen(s) || (s.user && s.user !== game.user.id));
  if (bet && !game.users.activeGM) return void ui.notifications.warn(L("Err.betNeedsGM"));
  const shared = seats.every(s => s.user === game.user.id);       // en la misma pantalla no hay a quién cantárselo
  const data = {
    size: Number(size), komi: Number(komi), manual: !!manual && !shared, seats: order, moves: [], result: null, bet, paid: false,
    status: waits || bet ? "waiting" : "playing", points: [0, 0], round: 1, ask: null, tak: 0, by: game.user.id, next: null
  };
  const message = await ChatMessage.create(messageData(data));
  if (!waits && bet && !await act(message, "accept")) await act(message, "decline");
  return message;
}

function messageData(data) {
  const names = data.seats.map(s => AFTI.core.utils.escape(s.name || L("Anyone")));
  return {
    speaker: { alias: L("Title") },
    content: `<p><strong>Tak ${data.size}×${data.size}</strong>: ${names.join(" – ")}</p>`,       // si se quita el módulo, queda esto
    flags: { [MODULE_ID]: { game: data } }
  };
}

/* ------------------------------------------------------------------ */
/*  Quien lleva la partida (GM o quien la creó), de una en una         */
/* ------------------------------------------------------------------ */

const update = (message, changes) => message.update(Object.fromEntries(Object.entries(changes).map(([k, v]) => [`flags.${MODULE_ID}.game.${k}`, v])), stamp());
const fail = (key, d) => { throw new Error(L(`Err.${key}`, d)); };

/** Cobra la apuesta a las dos partes. Si una no puede, se devuelve lo cobrado. */
async function collect(data) {
  if (!data.bet) return false;
  if (!game.user.isGM || !AFTI.core.has("afti-wallet")) fail("betNeedsGM");
  const paid = [], from = [false, false];
  try {
    for (const [i, seat] of data.seats.entries()) {
      const actor = await fromUuid(seat.actor ?? "");
      if (!actor?.system?.currency) fail("betNeedsActor", { name: seat.name });
      if (!AFTI.wallet.canPay(actor, data.bet)) {
        if (seat.ai && !npcOf(actor).purse) continue;       // la banca cubre a los PNJ
        fail("notEnough", { name: seat.name });
      }
      const res = await AFTI.wallet.pay(actor, data.bet, { reason: L("BetReason"), silent: true });
      if (!res?.ok) fail("notEnough", { name: seat.name });
      paid.push(actor);
      from[i] = true;
    }
  } catch (err) {
    for (const actor of paid) await AFTI.wallet.earn(actor, data.bet, { reason: L("BetBack"), silent: true });
    throw err;
  }
  return from;
}

/** Reparte lo que hay en la mesa: todo a quien gana o, sin ganador, a cada parte lo suyo. */
async function payOut(data, winner) {
  if (!data.paid || !game.user.isGM || !AFTI.core.has("afti-wallet")) return;
  const pot = Object.fromEntries(Object.entries(data.bet).map(([k, v]) => [k, v * 2]));
  for (const i of [0, 1]) {
    if (winner === null ? !data.paid[i] : winner !== i) continue;
    const actor = await fromUuid(data.seats[i].actor ?? "");
    if (actor?.system?.currency) await AFTI.wallet.earn(actor, winner === null ? data.bet : pot, { reason: L(winner === null ? "BetBack" : "BetWon"), silent: winner === null });
  }
}

async function finish(message, data, result, changes = {}) {
  const points = data.points.slice();
  if (result.winner !== null) points[result.winner] += result.score;
  await update(message, { ...changes, status: "done", result, points, ask: null, tak: 0, paid: false });
  await payOut(data, result.winner);
  Hooks.callAll("afti.tak.ended", message, result);
}

/** Lo que se le puede pedir a una partida. (message, data, args, user) */
const ACTIONS = {
  async accept(message, data, { actor: uuid }, user) {
    if (data.status !== "waiting") fail("gone");
    const seats = foundry.utils.deepClone(data.seats), open = seats.findIndex(isOpen);
    if (open >= 0) {
      if (user.id === data.by) fail("ownGame");
      const actor = uuid ? await fromUuid(uuid) : null;
      seats[open] = seatFor.user(user, actor?.testUserPermission(user, "OWNER") ? actor : undefined);
    } else if (!seats.some(s => s.user === user.id && user.id !== data.by) && seats.some(s => s.user && s.user !== data.by)) fail("notInvited");
    checkNpc(data, message.author);
    const paid = await collect({ ...data, seats });
    await update(message, { seats, status: "playing", paid });
  },
  async decline(message, data, args, user) {
    if (data.status !== "waiting") fail("gone");
    if (!user.isGM && user.id !== data.by && !data.seats.some(s => s.user === user.id)) fail("notInvited");
    const kind = user.id === data.by ? "withdrawn" : data.seats.some(s => s.user === user.id) ? "declined" : "cancelled";
    await update(message, { status: "off", result: { winner: null, kind, score: 0 } });
  },
  async move(message, data, { ptn, ply }, user) {
    if (!isPlaying(data)) fail("gone");
    if (ply !== data.moves.length) return;       // llegó dos veces, o tarde
    if (!canMove(data, user)) fail("notYourTurn");
    const g = position(message);
    let next, m;
    try { m = R.fromPTN(data.size, ptn); next = R.play(g, m); }
    catch (err) { if (err instanceof R.RuleError) fail(`Rule.${err.code}`); throw err; }
    const moves = [...data.moves, R.toPTN(g, m)];
    if (next.result) await finish(message, data, { winner: next.result.winner, kind: next.result.kind, score: next.result.score, flats: next.result.flats ?? null }, { moves });
    else await update(message, { moves, tak: 0, ask: data.ask?.kind === "draw" && data.ask.seat === turn(data) ? data.ask : null });       // jugar es decir que no
  },
  async tak(message, data, args, user) {
    // Lo canta quien acaba de mover, antes de que le contesten.
    if (isPlaying(data) && data.manual && data.moves.length && data.seats[1 - turn(data)].user === user.id) await update(message, { tak: data.moves.length });
  },
  async resign(message, data, args, user) {
    const seat = seatOf(data, user);
    if (!isPlaying(data) || seat < 0) fail("gone");
    await finish(message, data, { winner: 1 - seat, kind: "resign", score: R.score(position(message), 1 - seat), flats: null });
  },
  async ask(message, data, { kind }, user) {
    const seat = seatOf(data, user);
    if (!isPlaying(data) || seat < 0 || !["draw", "undo"].includes(kind)) fail("gone");
    if (kind === "undo" && !undoCount(data, seat)) return;
    const other = data.seats[1 - seat];
    if (kind === "undo" && (isShared(data) || (other.ai && !data.bet))) return undo(message, data, seat);
    if (other.ai) fail(kind === "undo" ? "undoBet" : "noDraw");
    if (isShared(data)) return finish(message, data, { winner: null, kind: "draw", score: 0, flats: null });
    await update(message, { ask: { kind, seat } });
  },
  async answer(message, data, { yes }, user) {
    const ask = data.ask;
    if (!isPlaying(data) || !ask || data.seats[1 - ask.seat].user !== user.id) fail("gone");
    if (!yes) return update(message, { ask: null });
    if (ask.kind === "undo") return undo(message, data, ask.seat);
    await finish(message, data, { winner: null, kind: "draw", score: 0, flats: null });
  },
  async rematch(message, data, args, user) {
    if (data.status !== "done" || (data.next && game.messages.has(data.next))) return;
    if (!user.isGM && !data.seats.some(s => s.user === user.id) && data.by !== user.id) fail("notInvited");
    // Empieza quien antes iba en segundo lugar. Con apuesta, las dos partes la ponen otra vez.
    const next = { ...foundry.utils.deepClone(data), seats: data.seats.slice().reverse(), points: data.points.slice().reverse(), round: data.round + 1, moves: [], result: null, ask: null, tak: 0, next: null, status: "playing", paid: false };
    const others = data.seats.some(s => !s.ai && s.user !== user.id);
    if (data.bet && others) Object.assign(next, { status: "waiting", by: user.id });
    else { checkNpc(next, user); next.paid = await collect(next); }
    const created = await ChatMessage.create({ ...messageData(next), flags: { [MODULE_ID]: { game: { ...next, prev: message.id } } } });
    await update(message, { next: created.id });
  },
  /** GM: jugar en persona por un PNJ, o devolvérselo al ordenador. */
  async control(message, data, { seat, level }, user) {
    if (!user.isGM || !isPlaying(data) || !data.seats[seat]?.actor) return;
    const seats = foundry.utils.deepClone(data.seats);
    Object.assign(seats[seat], level ? { ai: level, user: null } : { ai: 0, user: user.id, level: seats[seat].ai });
    await update(message, { seats });
  },
  /** GM: se deja la partida y cada parte recupera lo suyo. */
  async cancel(message, data, args, user) {
    if (!user.isGM || !isPlaying(data)) return;
    await update(message, { status: "off", result: { winner: null, kind: "cancelled", score: 0 }, ask: null, paid: false });
    await payOut(data, null);
  }
};

/** Un jugador solo puede retar con apuesta a un PNJ que juegue, y hasta su tope. */
function checkNpc(data, author) {
  if (!data.bet || author?.isGM) return;
  for (const seat of data.seats) {
    if (!seat.ai) continue;
    const npc = npcOf(fromUuidSync(seat.actor ?? "")), top = AFTI.wallet?.parse(npc.bet);
    if (!npc.enabled || !top || AFTI.wallet.toCopper(data.bet) > AFTI.wallet.toCopper(top)) fail("betTooHigh", { name: seat.name });
  }
}

/** Jugadas que hay que quitar para que vuelva a tocarle a ese asiento. */
export function undoCount(data, seat) {
  const n = isShared(data) ? 1 : turn(data) === seat ? 2 : 1;
  return data.moves.length >= n ? n : 0;
}
const undo = (message, data, seat) => update(message, { moves: data.moves.slice(0, -undoCount(data, seat)), ask: null, tak: 0 });

export function registerQueries() {
  AFTI.core.registerQuery(`${MODULE_ID}.act`, ({ message: id, action, ...args }, { user }) => AFTI.core.gmQueue(async () => {
    const message = game.messages.get(id), data = gameOf(message);
    try {
      if (!data || !Object.hasOwn(ACTIONS, action)) fail("gone");
      await ACTIONS[action](message, data, args, user);
      return { ok: true };
    } catch (err) {
      if (!err.message) throw err;
      return { error: err.message };
    }
  }));
  // Si se borra el mensaje de una partida con dinero en la mesa, vuelve a sus dueños.
  Hooks.on("deleteChatMessage", message => {
    const data = gameOf(message);
    if (data?.paid && game.user.isActiveGM) payOut(data, null);
  });
}

/* ------------------------------------------------------------------ */
/*  Rival automático                                                   */
/* ------------------------------------------------------------------ */

let worker = null, serial = 0;
const waiting = new Map();

function ask(payload) {
  if (!worker) {
    worker = new Worker(foundry.utils.getRoute(`modules/${MODULE_ID}/scripts/ai-worker.js`), { type: "module" });
    worker.onmessage = ({ data }) => { waiting.get(data.id)?.(data); waiting.delete(data.id); };
    worker.onerror = err => { console.error("AFTI | Tak", err.message); for (const fn of waiting.values()) fn({ error: err.message }); waiting.clear(); worker = null; };
  }
  return new Promise(resolve => {
    const id = ++serial;
    waiting.set(id, resolve);
    worker.postMessage({ id, ...payload });
  });
}

/** Quién piensa por el ordenador: quien juega contra él; si no está, quien creó la partida o el GM. */
function thinker(data) {
  const ids = [...data.seats.filter(s => !s.ai).map(s => s.user), data.by];
  return ids.map(id => game.users.get(id)).find(u => u?.active) ?? game.users.activeGM;
}

const thinking = new Set();
/** Si le toca al ordenador y me toca pensar a mí, hace su jugada. */
export async function drive(message) {
  const data = gameOf(message);
  if (!isPlaying(data) || !data.seats[turn(data)].ai || !thinker(data)?.isSelf || !hostOf(message)) return;
  const ply = data.moves.length, key = `${message.id}.${ply}.${data.moves[ply - 1] ?? ""}`;
  if (thinking.has(key)) return;
  thinking.add(key);
  try {
    const level = data.seats[turn(data)].ai;
    const [res] = await Promise.all([ask({ game: { size: data.size, komi: data.komi, moves: data.moves }, level }), AFTI.core.utils.sleep(900)]);
    if (res.error) return void console.error("AFTI | Tak", res.error);
    const now = gameOf(game.messages.get(message.id));       // pudo cambiar mientras pensaba
    if (isPlaying(now) && now.moves.length === ply && now.moves[ply - 1] === data.moves[ply - 1] && now.seats[turn(now)].ai) await act(message, "move", { ptn: res.ptn, ply });
  } finally { thinking.delete(key); }
}

export const all = () => game.messages.filter(m => gameOf(m));
export const playing = () => all().filter(m => ["playing", "waiting"].includes(gameOf(m).status));

/** Lo que ha pasado, en una frase. */
export function statusText(message) {
  const data = gameOf(message), r = data.result, name = i => data.seats[i].name || L("Anyone");
  if (data.status === "waiting") {
    const guest = data.seats.findIndex(s => s.user && s.user !== data.by);
    return data.seats.some(isOpen) ? L("Status.open") : guest < 0 ? L("Status.starting") : L("Status.waiting", { name: name(guest) });
  }
  if (data.status === "off") return L(`Status.${r?.kind ?? "cancelled"}`);
  if (data.status === "playing") return L("Status.turn", { name: name(turn(data)) });
  if (r.winner === null) return r.kind === "flat" ? L("Status.tieFlat", { a: r.flats[0], b: r.flats[1] }) : L("Status.draw");
  return L(`Status.${r.kind}`, { name: name(r.winner), loser: name(1 - r.winner), a: r.flats?.[r.winner], b: r.flats?.[1 - r.winner] });
}
