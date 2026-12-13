/**
 * Moverse junto a criaturas escondidas. Con el movimiento automático de dnd5e, una criatura enemiga cierra el paso
 * aunque esté escondida: quien no la ve se para delante. Aquí:
 * - las marcadas como «se puede atravesar» (en el techo, volando alto…) no cierran el paso ni estorban;
 * - al chocar con una que no ve, el jugador recibe «Algo te cierra el paso» y el GM decide (o lo deja decidido en la criatura)
 *   si la descubre o sigue escondida.
 */
import * as H from "./api.js";

const { MODULE_ID } = H;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const stamp = () => ({ afti: { source: MODULE_ID } });
const esc = s => AFTI.core.utils.escape(s);

/** Mientras se calcula un movimiento de verdad (no la vista previa): los primeros tokens que lo paran. */
let watch = null;
const recent = new Map();          // "mover:escondido" -> hora del último choque (no avisar dos veces seguidas)
const asking = new Set();          // choques que el GM tiene en pantalla

function dropPassable(found) {
  if (!(found instanceof Set)) return;
  for (const t of [...found]) if (H.passable(t.document)) found.delete(t);
}

/** Lo que el personaje ve de ese escondido: descubierto, por las reglas, por el grupo o porque lo ha decidido el GM. */
function seenBy(token, doc) {
  const st = H.state(doc);
  if (!st?.hidden || st.force === "visible") return true;
  if (st.mode === "party" && doc.actor && token.actor) {
    const party = AFTI.core.utils.party(doc.actor).map(a => a.id);
    if (party.includes(doc.actor.id) && party.includes(token.actor.id)) return true;
  }
  return H.canSee(token, doc).visible;
}

/**
 * ¿Ha chocado con él? Tiene que haber quedado al lado y sin pared en medio: si lo paró una pared
 * (aunque al otro lado haya alguien escondido), no ha chocado con nadie.
 */
function nextTo(token, end, other) {
  try {
    const mine = token.document.getOccupiedGridSpaceOffsets(end);
    const theirs = other.document.getOccupiedGridSpaceOffsets(other.document._source);
    if (!mine.some(a => theirs.some(b => Math.abs(a.i - b.i) <= 1 && Math.abs(a.j - b.j) <= 1))) return false;
    const from = token.document.getCenterPoint(end), to = other.document.getCenterPoint(other.document._source);
    return !token.checkCollision(to, { origin: from, type: "move", mode: "any" });
  } catch { return true; }
}

function bumped(token, path, blockers) {
  const end = path?.at(-1);
  if (!end || !token.actor) return;
  for (const other of blockers) {
    const doc = other.document;
    if (!H.state(doc)?.hidden || seenBy(token, doc) || !nextTo(token, end, other)) continue;
    const key = `${token.id}:${doc.id}`, now = Date.now();
    if (now - (recent.get(key) ?? 0) < 4000) continue;
    recent.set(key, now);
    if (!game.user.isGM) ui.notifications.info(L("AFTI.BHIDE.Bump.Blocked"));
    AFTI.core.askGM(`${MODULE_ID}.bump`, { token: doc.uuid, mover: token.document.uuid }, { timeout: 300000 })
      .catch(err => console.warn("AFTI | B.Hide | choque", err));
  }
}

/** Envuelve Token#constrainMovementPath de dnd5e para saber qué token ha parado el movimiento. Se llama en «setup». */
export function patchMovement() {
  if (game.system.id !== "dnd5e") return;
  const wrap = function (wrapped, waypoints, options = {}) {
    let auto = "full";
    try { auto = game.settings.get("dnd5e", "movementAutomation"); } catch { /* sin ajuste */ }
    if (options.preview || watch || auto !== "full" || !this.actor) return wrapped(waypoints, options);
    watch = { first: null };
    let out, seen;
    try { out = wrapped(waypoints, options); }
    finally { seen = watch; watch = null; }
    if (out?.[1] && seen?.first?.length) {
      try { bumped(this, out[0], seen.first); } catch (err) { console.warn("AFTI | B.Hide | choque", err); }
    }
    return out;
  };
  if (globalThis.libWrapper) {
    libWrapper.register(MODULE_ID, "CONFIG.Token.objectClass.prototype.constrainMovementPath", wrap, "WRAPPER");
    return;
  }
  const proto = CONFIG.Token.objectClass.prototype, original = proto.constrainMovementPath;
  if (typeof original !== "function" || original.aftiBHide) return;
  proto.constrainMovementPath = function (...args) { return wrap.call(this, (...a) => original.apply(this, a), ...args); };
  proto.constrainMovementPath.aftiBHide = true;
}

export function registerHooks() {
  Hooks.on("dnd5e.determineOccupiedGridSpaceBlocking", (space, token, { preview } = {}, found) => {
    dropPassable(found);
    if (watch && !preview && !watch.first && found?.size) watch.first = [...found];
  });
  Hooks.on("dnd5e.determineOccupiedGridSpaceDifficult", (space, token, options, found) => dropPassable(found));
}

/** Lo descubren esos personajes (igual que con una tirada de Percepción). */
export async function markFound(doc, actors) {
  await doc.update({ [`flags.${MODULE_ID}.found`]: [...new Set([...(H.state(doc)?.found ?? []), ...actors.map(a => a.id)])] }, stamp());
  Hooks.callAll("afti.bhide.found", doc, actors);
}

/** Que lo vean: descubierto y, si el GM lo tenía escondido a la fuerza o a mano para ellos, visto igualmente. */
async function revealTo(doc, actors) {
  await markFound(doc, actors);
  const st = H.state(doc) ?? {}, ids = actors.map(a => a.id);
  if (st.force !== "hidden" && !ids.some(id => (st.blind ?? []).includes(id))) return;
  await doc.update({
    [`flags.${MODULE_ID}.sees`]: [...new Set([...(st.sees ?? []), ...ids])],
    [`flags.${MODULE_ID}.blind`]: (st.blind ?? []).filter(id => !ids.includes(id))
  }, stamp());
}

async function askGM(doc, who) {
  return foundry.applications.api.DialogV2.wait({
    window: { title: L("AFTI.BHIDE.Bump.Title"), icon: "fa-solid fa-user-ninja" }, classes: ["afti-app"], rejectClose: false,
    content: `<p>${L("AFTI.BHIDE.Bump.Ask", { who: esc(who.name), name: esc(doc.name) })}</p>`,
    buttons: [
      { action: "reveal", label: L("AFTI.BHIDE.Move.reveal"), icon: "fa-solid fa-eye", default: true },
      { action: "stay", label: L("AFTI.BHIDE.Move.stay"), icon: "fa-solid fa-eye-slash" }
    ]
  });
}

/** GM activo: alguien ha chocado con un escondido. Según la criatura (o el ajuste), lo descubre, no, o se pregunta. */
export async function gmBump({ token, mover }, { user } = {}) {
  const doc = await fromUuid(token), who = await fromUuid(mover);
  if (!doc || !who?.actor || !H.state(doc)?.hidden) return { ok: false };
  if (!user?.isGM && !who.testUserPermission(user, "OWNER")) throw new Error(L("AFTI.BHIDE.NotOwner"));
  if (seenBy(who, doc)) return { ok: true, revealed: true };        // ya lo ve (lo mismo que mira su cliente)
  const key = `${who.id}:${doc.id}`;
  if (asking.has(key)) return { ok: true, pending: true };
  let how = H.bumpOf(doc), decided = false;
  if (how === "ask") {
    asking.add(key);
    try { how = (await askGM(doc, who)) === "reveal" ? "reveal" : "stay"; decided = true; }
    finally { asking.delete(key); }
  }
  if (how === "reveal") await revealTo(doc, [who.actor]);
  if (!decided) {
    await ChatMessage.create({
      speaker: { alias: "B.Hide" }, whisper: game.users.filter(u => u.isGM).map(u => u.id),
      content: `<p><i class="fa-solid fa-user-ninja"></i> ${L(how === "reveal" ? "AFTI.BHIDE.Bump.Revealed" : "AFTI.BHIDE.Bump.Stayed", { who: esc(who.name), name: esc(doc.name) })}</p>`
    });
  }
  return { ok: true, revealed: how === "reveal" };
}

/** GM: cambia si se puede atravesar y qué pasa al chocar con él. */
export async function setMove(token, { pass, bump } = {}) {
  const doc = token.document ?? token, update = {};
  if (pass !== undefined) update[`flags.${MODULE_ID}.pass`] = !!pass;
  if (bump !== undefined) update[`flags.${MODULE_ID}.bump`] = H.BUMPS.includes(bump) ? bump : null;
  if (Object.keys(update).length) await doc.update(update, stamp());
}

/** Campos para las ventanas del GM: se puede atravesar y qué pasa al chocar. */
export function moveFields(st = {}) {
  const bump = H.BUMPS.includes(st.bump) ? st.bump : game.settings.get(MODULE_ID, "bump");
  return `<fieldset class="afti-fieldset afti-bhide-move"><legend><i class="fa-solid fa-shoe-prints"></i> ${L("AFTI.BHIDE.Move.title")}</legend>
    <label class="afti-row"><input type="checkbox" name="pass" ${st.pass ? "checked" : ""}> <span class="afti-grow">${L("AFTI.BHIDE.Move.pass")}</span></label>
    <label class="afti-row"><span class="afti-grow">${L("AFTI.BHIDE.Move.bump")}</span>
      <select name="bump">${H.BUMPS.map(v => `<option value="${v}" ${v === bump ? "selected" : ""}>${L(`AFTI.BHIDE.Move.${v}`)}</option>`).join("")}</select></label>
    <p class="afti-hint">${L("AFTI.BHIDE.Move.hint")}</p></fieldset>`;
}
