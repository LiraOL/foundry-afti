export const MODULE_ID = "afti-wallet";
export const COINS = ["pp", "gp", "ep", "sp", "cp"];          // de mayor a menor valor
export const DEFAULT_ALIASES = { pl: "pp", e: "ep", g: "gp", p: "sp", c: "cp" };
const stamp = () => ({ afti: { source: MODULE_ID } });       // uno nuevo cada vez: Foundry escribe en el objeto que recibe

const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const setting = k => game.settings.get(MODULE_ID, k);

/** Valor de cada moneda en cobre, leído de CONFIG.DND5E.currencies[k].conversion. */
export function coinValues() {
  const cur = CONFIG.DND5E?.currencies ?? {};
  const base = cur.cp?.conversion ?? 100;
  const out = {};
  for (const k of COINS) out[k] = Math.round(base / (cur[k]?.conversion ?? { pp: 0.1, gp: 1, ep: 2, sp: 10, cp: 100 }[k]));
  return out;
}

export const zero = () => ({ pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 });
export const isZero = m => COINS.every(k => !m?.[k]);

function aliases() {
  try { return { ...DEFAULT_ALIASES, ...(setting("aliases") ?? {}) }; } catch { return { ...DEFAULT_ALIASES }; }
}

/**
 * "1g2p3c" -> {pp:0, gp:1, ep:0, sp:2, cp:3}. Devuelve null si la entrada no es válida.
 * Con {errors:true} devuelve {money, error}.
 */
export function parse(input, { errors = false } = {}) {
  const fail = error => (errors ? { money: null, error } : null);
  const text = String(input ?? "").trim();
  if (!text) return fail("Empty");
  if (/-\s*\d/.test(text)) return fail("Negative");
  const al = aliases();
  const letters = Object.keys(al).sort((a, b) => b.length - a.length).map(s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const unit = `(${letters.join("|")})`;
  const whole = new RegExp(`^(\\s*\\d+\\s*${unit}\\s*)+$`, "i");
  if (!whole.test(text)) return fail(/\d\s*[a-z]/i.test(text) ? "UnknownCoin" : "Invalid");
  const money = zero();
  const re = new RegExp(`(\\d+)\\s*${unit}`, "gi");
  for (const m of text.matchAll(re)) {
    const key = al[m[2].toLowerCase()];
    if (!key) return fail("UnknownCoin");
    money[key] += Number(m[1]);
  }
  if (isZero(money)) return fail("Zero");
  return errors ? { money, error: null } : money;
}

/** Valida un Money (enteros, no negativos, no todo cero). */
export function validate(money) {
  if (!money || typeof money !== "object") return "Invalid";
  for (const k of COINS) {
    const v = Number(money[k] ?? 0);
    if (!Number.isFinite(v) || !Number.isInteger(v)) return "Invalid";
    if (v < 0) return "Negative";
  }
  return isZero(money) ? "Zero" : null;
}

export function normalize(money) {
  const out = zero();
  for (const k of COINS) out[k] = Math.max(0, Math.floor(Number(money?.[k] ?? 0)));
  return out;
}

/** {pp, gp...} -> "1 oro, 2 plata, 3 cobre" */
export function format(money) {
  const parts = COINS.filter(k => money?.[k]).map(k => `${money[k]} ${L(`AFTI.WALLET.Coin.${k}`)}`);
  return parts.length ? parts.join(", ") : `0 ${L("AFTI.WALLET.Coin.gp")}`;
}

export function toCopper(money) {
  const v = coinValues();
  return COINS.reduce((t, k) => t + (Number(money?.[k]) || 0) * v[k], 0);
}

/** Cobre -> monedas más altas, sin electro. {below} limita a monedas de menor valor que esa. */
export function fromCopper(cp, { below = null } = {}) {
  const v = coinValues();
  const out = zero();
  let rest = Math.max(0, Math.floor(cp));
  for (const k of COINS) {
    if (k === "ep") continue;
    if (below && v[k] >= v[below]) continue;
    out[k] = Math.floor(rest / v[k]);
    rest -= out[k] * v[k];
  }
  return out;
}

function currencyOf(actor) {
  const c = actor?.system?.currency ?? {};
  const out = zero();
  for (const k of COINS) out[k] = Number(c[k]) || 0;
  return out;
}

export function canPay(actor, money) {
  return toCopper(currencyOf(actor)) >= toCopper(money);
}

/**
 * Calcula la cartera tras pagar, con cambio. No toca nada.
 * Devuelve {ok, after, change} o {ok:false}.
 */
export function computePayment(wallet, pay, { autoChange = true } = {}) {
  const v = coinValues();
  const w = { ...wallet };
  if (toCopper(w) < toCopper(pay)) return { ok: false, reason: "NotEnough" };
  let rest = 0;
  for (const k of COINS) {
    const take = Math.min(w[k], pay[k] || 0);
    w[k] -= take;
    rest += ((pay[k] || 0) - take) * v[k];
  }
  if (rest > 0 && !autoChange) return { ok: false, reason: "NeedChange" };
  const change = zero();
  let guard = 0;
  while (rest > 0 && guard++ < 1000) {
    // Moneda más baja que cubre lo que falta: se rompe y se da cambio.
    const cover = [...COINS].reverse().find(k => w[k] > 0 && v[k] >= rest);
    if (cover) {
      w[cover] -= 1;
      const back = fromCopper(v[cover] - rest, { below: cover });
      for (const k of COINS) { w[k] += back[k]; change[k] += back[k]; }
      rest = 0;
      break;
    }
    // Ninguna moneda cubre el resto: se usan las más altas disponibles.
    const high = COINS.find(k => w[k] > 0);
    if (!high) return { ok: false, reason: "NotEnough" };
    const n = Math.min(w[high], Math.floor(rest / v[high]) || 1);
    w[high] -= n;
    rest -= n * v[high];
    if (rest < 0) {
      const back = fromCopper(-rest, { below: high });
      for (const k of COINS) { w[k] += back[k]; change[k] += back[k]; }
      rest = 0;
    }
  }
  return { ok: true, after: w, change };
}

/** Reparto exacto de un Money entre n partes bajando a monedas menores. */
export function splitMoney(money, n) {
  const v = coinValues();
  const shares = Array.from({ length: n }, zero);
  let carry = 0; // en unidades de la moneda actual
  const order = COINS.filter(k => k !== "ep");
  let carryCp = 0;
  for (let i = 0; i < order.length; i++) {
    const k = order[i];
    if (k === "gp") carryCp += (money.ep || 0) * v.ep; // el electro se reparte convertido a oro y menores
    carry = (money[k] || 0) + Math.floor(carryCp / v[k]);
    carryCp -= Math.floor(carryCp / v[k]) * v[k];
    const each = Math.floor(carry / n);
    for (const s of shares) s[k] += each;
    carryCp += (carry - each * n) * v[k];
  }
  // Cobre sobrante (< n): uno a cada uno de los primeros.
  for (let i = 0; i < carryCp; i++) shares[i % n].cp += 1;
  return shares;
}

/* ------------------------------------------------------------------ */
/*  Operaciones sobre actores                                          */
/* ------------------------------------------------------------------ */

let localQueue = Promise.resolve();
/** Cola local: dos operaciones seguidas del mismo cliente nunca se pisan. */
function serial(fn) {
  const run = localQueue.then(fn);
  localQueue = run.catch(() => {});
  return run;
}

async function writeCurrency(actor, after, entry) {
  const log = foundry.utils.deepClone(actor.getFlag(MODULE_ID, "log") ?? []);
  log.push(entry);
  const size = Math.max(1, setting("logSize") || 50);
  while (log.length > size) log.shift();
  await actor.update({ "system.currency": after, [`flags.${MODULE_ID}.log`]: log }, stamp());
  Hooks.callAll("afti.wallet.changed", actor, entry.delta, entry);
}

function makeEntry(delta, reason, extra = {}) {
  return { id: foundry.utils.randomID(), time: Date.now(), user: game.user.id, delta, reason: reason ?? "", ...extra };
}

async function announce(actor, kind, money, { reason, change, to } = {}) {
  const vis = setting("chatVisibility");
  const data = { actor: actor.name, money: format(money), to: to?.name ?? "" };
  let content = `<div class="afti-wallet-msg ${kind}"><i class="fa-solid fa-coins"></i> ${L(`AFTI.WALLET.Msg.${kind}`, data)}`;
  if (change && !isZero(change)) content += `<br><span class="afti-muted">${L("AFTI.WALLET.Msg.change", { money: format(change) })}</span>`;
  if (reason) content += `<br><em>${AFTI.core.utils.escape(reason)}</em>`;
  content += "</div>";
  const msg = { content, speaker: ChatMessage.getSpeaker({ actor }) };
  if (vis === "gm") msg.whisper = [...new Set([...AFTI.core.utils.gmIds(), game.user.id])];
  else if (vis === "self") msg.whisper = [game.user.id];
  return ChatMessage.create(msg);
}

function ensureActor(actor) {
  if (!actor?.system?.currency) throw new Error(L("AFTI.CORE.NoActor"));
  if (!actor.isOwner) throw new Error(L("AFTI.WALLET.NotOwner", { actor: actor.name }));
}

export async function earn(actor, money, { reason, silent = false } = {}) {
  money = normalize(money);
  const err = validate(money);
  if (err) throw new Error(L(`AFTI.WALLET.Error.${err}`));
  return serial(async () => {
    ensureActor(actor);
    const cur = currencyOf(actor);
    const after = { ...cur };
    for (const k of COINS) after[k] += money[k];
    const entry = makeEntry(money, reason, { kind: "earn" });
    await writeCurrency(actor, after, entry);
    if (!silent) await announce(actor, "earn", money, { reason });
    return { ok: true, entry };
  });
}

export async function pay(actor, money, { reason, silent = false } = {}) {
  money = normalize(money);
  const err = validate(money);
  if (err) throw new Error(L(`AFTI.WALLET.Error.${err}`));
  return serial(async () => {
    ensureActor(actor);
    const cur = currencyOf(actor);
    const res = computePayment(cur, money, { autoChange: setting("autoChange") });
    if (!res.ok) {
      ui.notifications.warn(L(`AFTI.WALLET.Error.${res.reason}`, { actor: actor.name }));
      return { ok: false, reason: res.reason };
    }
    const delta = zero();
    for (const k of COINS) delta[k] = res.after[k] - cur[k];
    const entry = makeEntry(delta, reason, { kind: "pay", paid: money });
    await writeCurrency(actor, res.after, entry);
    if (!silent) await announce(actor, "pay", money, { reason, change: res.change });
    return { ok: true, change: res.change, entry };
  });
}

/** Transferencia directa (requiere ser propietario de ambos; si no, se pide al GM). */
export async function transfer(from, to, money, { reason } = {}) {
  money = normalize(money);
  if (!from.isOwner || !to.isOwner) {
    return AFTI.core.askGM("afti-wallet.transfer", { from: from.uuid, to: to.uuid, money, reason });
  }
  if (!canPay(from, money)) {
    ui.notifications.warn(L("AFTI.WALLET.Error.NotEnough", { actor: from.name }));
    return { ok: false, reason: "NotEnough" };
  }
  const paid = await pay(from, money, { reason, silent: true });
  if (!paid.ok) return paid;
  await earn(to, money, { reason, silent: true });
  await announce(from, "transfer", money, { reason, to });
  return { ok: true, change: paid.change };
}

/** Reparto exacto entre actores. */
export async function split(actors, money, { reason } = {}) {
  actors = actors.filter(a => a?.system?.currency);
  if (!actors.length) throw new Error(L("AFTI.WALLET.NoTargets"));
  const shares = splitMoney(normalize(money), actors.length);
  const results = [];
  for (let i = 0; i < actors.length; i++) {
    if (isZero(shares[i])) continue;
    results.push(await earn(actors[i], shares[i], { reason, silent: true }));
  }
  const lines = actors.map((a, i) => `<li><strong>${a.name}</strong>: ${format(shares[i])}</li>`).join("");
  await ChatMessage.create({
    content: `<div class="afti-wallet-msg split"><i class="fa-solid fa-coins"></i> ${L("AFTI.WALLET.Msg.split", { money: format(money) })}<ul>${lines}</ul>${reason ? `<em>${AFTI.core.utils.escape(reason)}</em>` : ""}</div>`
  });
  return { ok: true, shares };
}

/** Deshace un movimiento del registro (solo GM). */
export async function undo(actor, entryId) {
  if (!game.user.isGM) throw new Error(L("AFTI.CORE.OnlyGM"));
  const log = foundry.utils.deepClone(actor.getFlag(MODULE_ID, "log") ?? []);
  const entry = log.find(e => e.id === entryId);
  if (!entry || entry.undone) return { ok: false };
  const cur = currencyOf(actor);
  const after = { ...cur };
  let direct = true;
  for (const k of COINS) {
    after[k] -= entry.delta[k] || 0;
    if (after[k] < 0) direct = false;
  }
  if (!direct) {
    // Las monedas exactas ya no están: se descuenta el valor con cambio.
    const owe = zero(), give = zero();
    for (const k of COINS) { const d = entry.delta[k] || 0; if (d > 0) owe[k] = d; else give[k] = -d; }
    for (const k of COINS) cur[k] += give[k];
    const res = computePayment(cur, owe);
    if (!res.ok) { ui.notifications.warn(L("AFTI.WALLET.Error.UndoFail")); return { ok: false }; }
    Object.assign(after, res.after);
  }
  entry.undone = true;
  const undoEntry = makeEntry(Object.fromEntries(COINS.map(k => [k, after[k] - currencyOf(actor)[k]])),
    L("AFTI.WALLET.UndoReason", { reason: entry.reason || "" }), { kind: "undo", undoOf: entry.id });
  log.push(undoEntry);
  await actor.update({ "system.currency": after, [`flags.${MODULE_ID}.log`]: log }, stamp());
  Hooks.callAll("afti.wallet.changed", actor, undoEntry.delta, undoEntry);
  await announce(actor, "undo", Object.fromEntries(COINS.map(k => [k, Math.abs(entry.delta[k] || 0)])), { reason: entry.reason });
  return { ok: true };
}

export function balance(actor) { return currencyOf(actor); }
export function log(actor) { return actor?.getFlag(MODULE_ID, "log") ?? []; }
