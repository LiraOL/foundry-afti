/**
 * Descansos: el GM elige quién descansa, cada personaje hace su descanso de D&D 5e y el reloj avanza una sola vez.
 * Con otro sistema de juego solo avanza el reloj.
 */
const { DialogV2 } = foundry.applications.api;
const MODULE_ID = "afti-wclock";
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const TITLES = { short: "AFTI.WCLOCK.ShortRest", long: "AFTI.WCLOCK.LongRest" };

/** Minutos que dura, según la variante de descansos del sistema (normal, realista o épica). */
export function restMinutes(type) {
  const durations = CONFIG.DND5E?.restTypes?.[type]?.duration;
  let variant = "normal";
  try { variant = game.settings.get("dnd5e", "restVariant"); } catch { /* otro sistema */ }
  return durations?.[variant] ?? (type === "long" ? 480 : 60);
}

function durationText(min) {
  if (min >= 1440 && min % 1440 === 0) return L(min === 1440 ? "AFTI.WCLOCK.Span.day" : "AFTI.WCLOCK.Span.days", { n: min / 1440 });
  return min >= 60 && min % 60 === 0 ? `${min / 60} h` : `${min} min`;
}

/**
 * Hace el descanso (GM).
 * @param {"short"|"long"} type
 * @param {{actors?: Actor[], hitDice?: boolean, advance?: boolean}} [options]
 */
export async function rest(type, { actors = AFTI.core.utils.party(), hitDice = true, advance = true } = {}) {
  if (!game.user.isGM) return ui.notifications.warn(L("AFTI.CORE.OnlyGM"));
  const done = [], failed = [];
  for (const actor of actors) {
    if (typeof actor?.initiateRest !== "function") continue;
    try {
      const result = await actor.initiateRest({ type, dialog: false, autoHD: type === "short" && hitDice, advanceTime: false, advanceBastionTurn: false });
      (result ? done : failed).push(actor);
    } catch (err) {
      console.error("AFTI | W.Clock descanso", actor.name, err);
      failed.push(actor);
    }
  }
  if (advance) await AFTI.wclock.advance(AFTI.wclock.minutes(restMinutes(type)));
  if (done.length) ui.notifications.info(L("AFTI.WCLOCK.Rest.Done", { type: L(TITLES[type]), names: done.map(a => a.name).join(", ") }));
  if (failed.length) ui.notifications.warn(L("AFTI.WCLOCK.Rest.Failed", { names: failed.map(a => a.name).join(", ") }));
  Hooks.callAll("afti.wclock.rest", type, done);
  return done;
}

/* ------------------------------------------------------------------ */
/*  Descanso largo: se acaban los efectos temporales                   */
/* ------------------------------------------------------------------ */

const DAY = 86400;

/** ¿Se acaba con un descanso largo? Lo que dura 24 h o menos (o hasta un momento del combate). Lo que no tiene duración se queda. */
function endsWithRest(effect) {
  if (!effect.isTemporary) return false;
  const d = effect.duration ?? {};
  if (!Number.isFinite(d.value)) return true;               // solo «hasta el final del turno» y similares
  const s = Number(d.seconds);
  return Number.isFinite(s) && s <= DAY;
}

/** Tras un descanso largo (desde W.Clock o desde la ficha), quita esos efectos. Lo hace el cliente que descansa. */
async function onRestCompleted(actor, result) {
  if (result?.type !== "long" || !actor?.isOwner || !game.settings.get(MODULE_ID, "restEffects")) return;
  const gone = actor.effects.filter(endsWithRest);
  if (!gone.length) return;
  const names = [...new Set(gone.map(e => e.name))];
  await actor.deleteEmbeddedDocuments("ActiveEffect", gone.map(e => e.id), { isRest: true });
  // Ayuda y similares suben el máximo: sin ellos, los puntos de golpe no pueden pasar del máximo nuevo.
  const hp = actor.system?.attributes?.hp, max = hp?.effectiveMax ?? hp?.max;
  if (Number.isFinite(max) && hp.value > max) await actor.update({ "system.attributes.hp.value": max }, { isRest: true });
  const esc = AFTI.core.utils.escape;
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p><i class="fa-solid fa-hourglass-end"></i> ${L("AFTI.WCLOCK.Rest.EffectsGone", { name: esc(actor.name), list: names.map(esc).join(", ") })}</p>`
  });
}

export function registerRestEffects() {
  Hooks.on("dnd5e.restCompleted", (actor, result) => { onRestCompleted(actor, result).catch(err => console.error("AFTI | W.Clock descanso", err)); });
}

/** Grupos de la lista: cada party y, al final, los personajes sin grupo. */
function groups() {
  const P = AFTI.core.parties, active = P.active();
  if (!active) return [{ label: "", on: true, actors: AFTI.core.utils.party() }];
  const list = P.list().map(p => ({ label: p.name, color: p.color, on: p.id === active.id, actors: P.members(p) }));
  const loose = P.everyone().filter(a => !P.of(a));
  if (loose.length) list.push({ label: L("AFTI.WCLOCK.Rest.NoParty"), on: false, actors: loose });
  return list.filter(g => g.actors.length).sort((a, b) => b.on - a.on);
}

function row(actor, type, on) {
  const esc = AFTI.core.utils.escape;
  const at = actor.system?.attributes ?? {};
  const hp = at.hp, hd = at.hd;
  const dead = AFTI.core.utils.isDead(actor);
  const info = [
    Number.isFinite(hp?.value) ? `<span title="${L("AFTI.WCLOCK.Rest.HP")}"><i class="fa-solid fa-heart"></i> ${hp.value}/${hp.effectiveMax ?? hp.max}</span>` : "",
    type === "short" && Number.isFinite(hd?.value) ? `<span title="${L("AFTI.WCLOCK.Rest.HD")}"><i class="fa-solid fa-dice-d20"></i> ${hd.value}/${hd.max}</span>` : ""
  ].join("");
  return `<label class="afti-row afti-party-pick"><input type="checkbox" name="who" value="${actor.uuid}" ${on && !dead ? "checked" : ""}>
    <img src="${actor.img}" alt=""><span class="afti-grow">${esc(actor.name)}</span><span class="afti-wclock-restinfo">${dead ? `<i class="fa-solid fa-skull"></i>` : info}</span></label>`;
}

/** Ventana para elegir quién descansa. */
export async function restDialog(type) {
  if (!game.user.isGM) return;
  const span = durationText(restMinutes(type));
  const advanceSpan = () => AFTI.wclock.advance(AFTI.wclock.minutes(restMinutes(type)));
  if (game.system.id !== "dnd5e") return advanceSpan();
  const esc = AFTI.core.utils.escape;
  const prefs = game.settings.get(MODULE_ID, "restPrefs");
  const list = groups();
  const many = list.length > 1;
  const body = list.map((g, i) => `<div class="afti-col" data-group="${i}">
    ${g.label ? `<label class="afti-row afti-wclock-restgroup" ${g.color ? `style="--party: ${esc(g.color)}"` : ""}>${many ? `<input type="checkbox" data-all>` : ""}<strong class="afti-grow"><i class="fa-solid fa-people-group"></i> ${esc(g.label)}</strong></label>` : ""}
    ${g.actors.map(a => row(a, type, g.on)).join("")}</div>`).join("");
  const choice = await DialogV2.prompt({
    window: { title: TITLES[type], icon: type === "long" ? "fa-solid fa-bed" : "fa-solid fa-mug-hot" },
    classes: ["afti-app", "afti-wclock-rest"], rejectClose: false, position: { width: 420 },
    content: `<p class="afti-hint">${L("AFTI.WCLOCK.Rest.Hint")}</p>
      <div class="afti-col afti-party-picks">${body || `<p class="afti-empty">${L("AFTI.CORE.Party.NoCharacters")}</p>`}</div>
      ${type === "short" ? `<label class="afti-row"><input type="checkbox" name="hitDice" ${prefs.hitDice !== false ? "checked" : ""}> <span class="afti-grow">${L("AFTI.WCLOCK.Rest.HitDice")}</span></label>`
        : `<label class="afti-row"><input type="checkbox" name="effects" ${game.settings.get(MODULE_ID, "restEffects") ? "checked" : ""}> <span class="afti-grow">${L("AFTI.WCLOCK.Rest.Effects")}</span></label>`}
      <label class="afti-row"><input type="checkbox" name="advance" ${prefs.advance !== false ? "checked" : ""}> <span class="afti-grow">${L("AFTI.WCLOCK.Rest.Advance", { span })}</span></label>`,
    ok: {
      label: L("AFTI.WCLOCK.Rest.Go"), icon: "fa-solid fa-check",
      callback: (ev, button) => ({
        uuids: [...button.form.querySelectorAll("[name=who]:checked")].map(i => i.value),
        hitDice: button.form.elements.hitDice?.checked ?? prefs.hitDice, advance: button.form.elements.advance.checked,
        effects: button.form.elements.effects?.checked
      })
    },
    render: (ev, dialog) => {
      const root = dialog.element;
      for (const g of root.querySelectorAll("[data-group]")) {
        const all = g.querySelector("[data-all]"), boxes = [...g.querySelectorAll("[name=who]")];
        if (!all) continue;
        const sync = () => { const n = boxes.filter(b => b.checked).length; all.checked = n === boxes.length; all.indeterminate = n > 0 && n < boxes.length; };
        all.addEventListener("change", () => { for (const b of boxes) b.checked = all.checked; });
        for (const b of boxes) b.addEventListener("change", sync);
        sync();
      }
    }
  });
  if (!choice) return;
  await game.settings.set(MODULE_ID, "restPrefs", { hitDice: choice.hitDice, advance: choice.advance });
  // La casilla del descanso largo es el mismo ajuste del mundo: vale también para los descansos desde la ficha.
  if (choice.effects !== undefined && choice.effects !== game.settings.get(MODULE_ID, "restEffects")) await game.settings.set(MODULE_ID, "restEffects", choice.effects);
  const actors = choice.uuids.map(u => fromUuidSync(u)).filter(Boolean);
  if (!actors.length) return choice.advance ? advanceSpan() : undefined;
  return rest(type, { actors, hitDice: choice.hitDice, advance: choice.advance });
}
