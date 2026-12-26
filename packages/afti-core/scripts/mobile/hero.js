/**
 * La ficha condensada: lo que se usa en la mesa, en dos hojas.
 *   «Personaje»: puntos de golpe, estados, características, salvaciones y habilidades. Un toque, una tirada.
 *   «Acciones»: ataques, conjuros, mochila y rasgos.
 * Está hecha para D&D 5e. Con otro sistema, las dos hojas llevan a la ficha normal.
 */
import { L, esc, defineSheet, openSheet, closeSheet, redraw, refreshSheet, buzz, isOn } from "./shell.js";
import { hero, heroes, choose } from "./who.js";
import { setNext } from "./nearby.js";

const quiet = () => ({ configure: false });       // sin la ventana de opciones de la tirada
const is5e = actor => game.system.id === "dnd5e" && !!actor?.system?.abilities;
const sign = n => (Number(n) >= 0 ? `+${Number(n)}` : `−${Math.abs(Number(n))}`);
const img = (src, cls = "") => `<img class="${cls}" src="${esc(src || "icons/svg/mystery-man.svg")}" alt="" loading="lazy">`;
const plain = html => String(html ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

/* ------------------------------------------------------------------ */
/*  Ventaja y desventaja                                               */
/* ------------------------------------------------------------------ */

let mode = 0;       // −1 desventaja · 0 normal · 1 ventaja. Vale para una tirada.
const modeHTML = () => `<div class="am-seg">${[[-1, "Dis"], [0, "Normal"], [1, "Adv"]].map(([v, k]) =>
  `<button type="button" data-am="mode" data-v="${v}" class="${v === mode ? "on" : ""} ${v < 0 ? "bad" : v > 0 ? "good" : ""}">${L(k)}</button>`).join("")}</div>`;

/** Opciones de la tirada. Después vuelve a «normal», para no dejarse la ventaja puesta. */
function withMode(config = {}) {
  const out = { ...config, advantage: mode > 0, disadvantage: mode < 0 };
  if (mode) { mode = 0; redraw(); }
  return out;
}
const setMode = b => { mode = Number(b.dataset.v); redraw(); };

/* ------------------------------------------------------------------ */
/*  Personaje                                                          */
/* ------------------------------------------------------------------ */

let amount = "";      // cifra para daño o curación

function header(actor) {
  const list = heroes(), d = actor.system.details ?? {};
  const classes = Object.values(actor.classes ?? {}).map(c => `${c.name} ${c.system.levels}`).join(" / ");
  return `<header class="am-head">${img(actor.img)}<div><h2>${esc(actor.name)}</h2><small>${esc(classes || (d.level ? L("Level", { n: d.level }) : ""))}</small></div>
    ${list.length > 1 ? `<button type="button" class="am-btn" data-am="switch" aria-label="${L("Switch")}"><i class="fa-solid fa-people-arrows"></i></button>` : ""}</header>`;
}

function hpBlock(actor) {
  const hp = actor.system.attributes.hp, max = hp.effectiveMax ?? hp.max ?? 0, pct = max ? Math.clamp(hp.value / max * 100, 0, 100) : 0;
  const death = actor.system.attributes.death, pips = (n, cls) => Array.from({ length: 3 }, (_, i) => `<i class="${cls} ${i < n ? "on" : ""}"></i>`).join("");
  return `<section class="am-card">
    <div class="am-hpbar ${pct <= 25 ? "low" : pct <= 50 ? "mid" : ""}"><i style="width:${pct}%"></i><b>${hp.value} / ${max}${hp.temp ? ` <em>+${hp.temp}</em>` : ""}</b></div>
    ${hp.value <= 0 && max && death ? `<div class="am-row"><span class="am-pips">${pips(death.success, "good")}</span><button type="button" class="am-btn primary grow" data-am="death"><i class="fa-solid fa-skull"></i> ${L("DeathSave")}</button><span class="am-pips">${pips(death.failure, "bad")}</span></div>` : ""}
    <div class="am-row am-amount">${[1, 5, 10].map(n => `<button type="button" class="am-btn" data-am="plus" data-n="${n}">+${n}</button>`).join("")}
      <input type="text" inputmode="numeric" pattern="[0-9]*" name="amount" value="${esc(amount)}" placeholder="0" aria-label="${L("Amount")}">
      <button type="button" class="am-btn ghost" data-am="clear" aria-label="${L("Clear")}"><i class="fa-solid fa-delete-left"></i></button></div>
    <div class="am-row am-thirds"><button type="button" class="am-btn bad" data-am="hp" data-do="damage">${L("Damage")}</button>
      <button type="button" class="am-btn good" data-am="hp" data-do="heal">${L("Heal")}</button>
      <button type="button" class="am-btn" data-am="hp" data-do="temp">${L("Temp")}</button></div></section>`;
}

function vitals(actor) {
  const a = actor.system.attributes, mv = a.movement ?? {}, hd = a.hd;
  const cell = (label, value, act = "", cls = "") => act
    ? `<button type="button" class="am-cell ${cls}" data-am="${act}"><small>${label}</small><b>${esc(value)}</b></button>`
    : `<div class="am-cell ${cls}"><small>${label}</small><b>${esc(value)}</b></div>`;
  const speeds = ["walk", "fly", "swim", "climb", "burrow"].filter(k => Number(mv[k]) > 0);
  return `<section class="am-cells">
    ${cell(L("AC"), a.ac?.value ?? "—")}${cell(L("Init"), sign(a.init?.total ?? 0), "init")}
    ${cell(L("Speed"), speeds.length ? `${mv[speeds[0]]} ${mv.units ?? ""}` : "—")}
    ${cell(L("Passive"), actor.system.skills?.prc?.passive ?? "—")}${cell(L("Prof"), sign(a.prof ?? 0))}
    ${cell(L("Inspiration"), a.inspiration ? "★" : "☆", "inspiration", a.inspiration ? "on" : "")}
    </section>${hd?.max ? `<p class="am-note">${L("HitDice", { n: hd.value, max: hd.max })}</p>` : ""}`;
}

function states(actor) {
  const conc = [...(actor.concentration?.effects ?? [])];
  const list = actor.appliedEffects.concat([...actor.effects].filter(e => e.statuses.size && !e.disabled))
    .filter((e, i, all) => all.indexOf(e) === i && (e.statuses.size || e.isTemporary) && !conc.includes(e));
  return `${conc.length ? `<section class="am-card am-row am-conc"><i class="fa-solid fa-brain"></i><span class="grow">${esc(conc.map(e => e.name).join(", "))}</span><button type="button" class="am-btn" data-am="endConc">${L("End")}</button></section>` : ""}
    <section class="am-chips">${list.map(e => `<button type="button" class="am-chip" data-am="state" data-id="${[...e.statuses][0] ?? ""}" data-effect="${e.uuid}">${img(e.img)} ${esc(e.name)}</button>`).join("")}
      <button type="button" class="am-chip ghost" data-am="states"><i class="fa-solid fa-plus"></i> ${L("States")}</button></section>`;
}

function abilities(actor) {
  return `<h3>${L("Abilities")}</h3><section class="am-abil">${Object.entries(actor.system.abilities).filter(([k]) => CONFIG.DND5E.abilities[k]).map(([k, a]) => `<div>
    <button type="button" data-am="check" data-k="${k}"><small>${esc(CONFIG.DND5E.abilities[k].label)}</small><b>${sign(a.mod)}</b><em>${a.value}</em></button>
    <button type="button" data-am="save" data-k="${k}" class="${a.proficient ? "prof" : ""}">${L("Save")} ${sign(a.save?.value ?? a.save ?? a.mod)}</button></div>`).join("")}</section>`;
}

function skills(actor) {
  const list = Object.entries(actor.system.skills ?? {}).map(([k, s]) => ({ k, s, label: CONFIG.DND5E.skills[k]?.label ?? k })).sort((a, b) => a.label.localeCompare(b.label));
  const tools = Object.entries(actor.system.tools ?? {}).filter(([, t]) => t.value || t.effectValue);
  const toolName = k => dnd5e.documents?.Trait?.keyLabel?.(k, { trait: "tool" }) ?? k;
  return `<h3>${L("Skills")}</h3><section class="am-skills">${list.map(({ k, s, label }) =>
    `<button type="button" data-am="skill" data-k="${k}" class="p${s.value > 1 ? 2 : s.value > 0 ? 1 : 0}"><span>${esc(label)}</span><b>${sign(s.total)}</b></button>`).join("")}
    ${tools.map(([k, t]) => `<button type="button" data-am="tool" data-k="${k}" class="p1"><span>${esc(toolName(k))}</span><b>${sign(t.total)}</b></button>`).join("")}</section>`;
}

function rests() {
  let allowed = true;
  try { allowed = game.user.isGM || game.settings.get("dnd5e", "allowRests"); } catch { /* sin ese ajuste */ }
  return `<section class="am-row am-wrap">${allowed ? `<button type="button" class="am-btn grow" data-am="rest" data-kind="short"><i class="fa-solid fa-mug-hot"></i> ${L("ShortRest")}</button>
    <button type="button" class="am-btn grow" data-am="rest" data-kind="long"><i class="fa-solid fa-bed"></i> ${L("LongRest")}</button>` : ""}
    <button type="button" class="am-btn grow" data-am="fullSheet"><i class="fa-solid fa-id-card"></i> ${L("FullSheet")}</button></section>`;
}

const nobody = () => ({ body: `<p class="am-empty">${L("NoHero")}</p>` });
const generic = actor => ({ body: `${header(actor)}<p class="am-empty">${L("OtherSystem")}</p><section class="am-row"><button type="button" class="am-btn primary grow" data-am="fullSheet"><i class="fa-solid fa-id-card"></i> ${L("FullSheet")}</button></section>` });

const heroActions = {
  mode: setMode,
  switch: () => openSheet("switch"),
  plus: b => { amount = String((Number(amount) || 0) + Number(b.dataset.n)); redraw(); },
  clear: () => { amount = ""; redraw(); },
  hp: async b => {
    const n = Math.floor(Number(amount)), actor = hero();
    if (!(n > 0)) return ui.notifications.info(L("AmountFirst"));
    amount = "";
    document.activeElement?.blur?.();
    if (b.dataset.do === "temp") await actor.applyTempHP(n);
    else await actor.applyDamage(b.dataset.do === "heal" ? -n : n);
    redraw();
  },
  death: () => hero().rollDeathSave(withMode(), quiet()),
  init: () => rollInitiative(hero()),
  inspiration: () => { const a = hero(); return a.update({ "system.attributes.inspiration": !a.system.attributes.inspiration }); },
  check: b => hero().rollAbilityCheck(withMode({ ability: b.dataset.k }), quiet()),
  save: b => hero().rollSavingThrow(withMode({ ability: b.dataset.k }), quiet()),
  skill: b => hero().rollSkill(withMode({ skill: b.dataset.k }), quiet()),
  tool: b => hero().rollToolCheck(withMode({ tool: b.dataset.k }), quiet()),
  endConc: () => hero().endConcentration(),
  states: () => openSheet("states"),
  state: async b => {
    const effect = await fromUuid(b.dataset.effect);
    if (await AFTI.core.utils.confirm(effect.name, L("RemoveState", { name: esc(effect.name) }))) await effect.delete();
  },
  rest: b => (b.dataset.kind === "long" ? hero().longRest() : hero().shortRest()),
  fullSheet: () => hero().sheet.render({ force: true })
};

/** En combate, la iniciativa de su token; fuera, una tirada suelta. */
export async function rollInitiative(actor) {
  const mine = game.combat?.combatants.find(c => c.actor === actor && c.initiative === null);
  if (mine) return game.combat.rollInitiative([mine.id]);
  if (game.combat?.combatants.some(c => c.actor === actor)) return ui.notifications.info(L("InitDone"));
  const roll = actor.getInitiativeRoll?.(withMode()) ?? new Roll("1d20");
  await roll.evaluate();
  return roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: L("Init") });
}

/* ------------------------------------------------------------------ */
/*  Acciones                                                           */
/* ------------------------------------------------------------------ */

let seg = "fight", allSpells = false;
const SEGS = [["fight", "fa-solid fa-hand-fist"], ["spells", "fa-solid fa-wand-sparkles"], ["bag", "fa-solid fa-sack"], ["feats", "fa-solid fa-star"]];
const BAG = ["weapon", "equipment", "consumable", "tool", "container", "loot"];
const prepared = i => i.system.level === 0 || ["innate", "atwill", "pact"].includes(i.system.method) || Number(i.system.prepared) > 0;
const acts = i => [...(i.system.activities ?? [])];
/* Sin identificar, el jugador no ve alcances ni daños. Un objeto misterioso de Loot se puede usar para descubrirlo. */
const unknown = i => i.system.identified === false && !game.user.isGM;
const mystery = i => unknown(i) && !!i.flags?.["afti-loot"]?.mystery;
const usable = i => acts(i).length > 0 || mystery(i);
const firstOf = (i, test) => acts(i).find(test) ?? null;

function usesOf(item) {
  const u = item.system.uses;
  if (Number(u?.max) > 0 && !(item.system.quantity > 1 && Number(u.max) === 1)) return `${u.value}/${u.max}`;
  if (item.type === "consumable" && item.system.quantity > 1) return `×${item.system.quantity}`;
  return "";
}

/** Una fila: el texto abre el detalle y los botones de la derecha hacen la acción. */
function row(item, { sub = "", use = true } = {}) {
  const hit = firstOf(item, a => a.type === "attack"), dmg = item.type === "weapon" ? firstOf(item, hurts) : null;
  const damage = item.labels?.damages?.map(d => d.formula).filter(Boolean).join(" + ") ?? "";
  const quick = item.type === "weapon" && hit;
  const uses = usesOf(item);
  const buttons = quick
    ? `<button type="button" class="am-act" data-am="attack" data-id="${item.id}" aria-label="${L("Attack")}"><small>${L("Attack")}</small><b>${esc(unknown(item) ? "?" : item.labels?.toHit ?? hit.labels?.toHit ?? "")}</b></button>
       ${dmg && damage && !unknown(item) ? `<button type="button" class="am-act dmg" data-am="damage" data-id="${item.id}" aria-label="${L("Damage")}"><small>${L("Damage")}</small><b>${esc(damage.replaceAll(" ", ""))}</b></button>` : ""}`
    : use && usable(item) ? `<button type="button" class="am-act one" data-am="use" data-id="${item.id}"><b>${L(item.type === "spell" ? "Cast" : "Use")}</b></button>` : "";
  return `<li><button type="button" class="am-item" data-am="detail" data-id="${item.id}">${img(item.img)}<span><b>${esc(item.name)}${uses ? ` <em>${esc(uses)}</em>` : ""}</b><small>${sub}</small></span></button>${buttons}</li>`;
}

const subOf = i => unknown(i) ? "" : [i.labels?.range && i.labels.range !== "Self" ? i.labels.range : i.labels?.reach, i.labels?.target, i.type !== "weapon" ? i.labels?.damages?.map(d => d.label).join(", ") : ""].filter(Boolean).map(t => esc(plain(t))).join(" · ");
const block = (title, list, extra = "") => (list.length ? `<h3>${title}${extra}</h3><ul class="am-list">${list.join("")}</ul>` : "");
const byName = (a, b) => (a.sort ?? 0) - (b.sort ?? 0) || a.name.localeCompare(b.name);

function fight(actor) {
  const items = actor.items.filter(i => acts(i).length && i.type !== "spell" && (i.type === "weapon" ? i.system.equipped !== false : i.type === "feat" || (i.type === "equipment" && i.system.equipped) || i.type === "consumable"));
  const weapons = items.filter(i => i.type === "weapon").sort(byName), groups = { action: [], bonus: [], reaction: [], other: [] };
  for (const i of items.filter(i => i.type !== "weapon" && i.type !== "consumable").sort(byName)) (groups[acts(i)[0].activation?.type] ?? groups.other).push(i);
  const out = block(L("Weapons"), weapons.map(i => row(i, { sub: subOf(i) })))
    + Object.entries(groups).map(([k, list]) => block(L(`Act.${k}`), list.map(i => row(i, { sub: subOf(i) })))).join("");
  const spare = actor.items.filter(i => i.type === "weapon" && i.system.equipped === false).length;
  return (out || `<p class="am-empty">${L("NoActions")}</p>`) + (spare ? `<p class="am-note">${L("SpareWeapons", { n: spare })}</p>` : "");
}

function spells(actor) {
  const all = actor.items.filter(i => i.type === "spell");
  if (!all.length) return `<p class="am-empty">${L("NoSpells")}</p>`;
  const list = all.filter(i => allSpells || prepared(i)), slots = Object.values(actor.system.spells ?? {}).filter(s => s.max > 0);
  const slotOf = lv => slots.filter(s => s.level === lv);
  const levels = [...new Set(list.map(i => i.system.level))].sort((a, b) => a - b);
  const pips = lv => slotOf(lv).map(s => ` <span class="am-slots" title="${esc(s.label)}">${Array.from({ length: s.max }, (_, n) => `<i class="${n < s.value ? "on" : ""}"></i>`).join("")}</span>`).join("");
  const tags = i => [i.system.properties?.has?.("concentration") ? `<i class="fa-solid fa-brain" title="${L("Concentration")}"></i>` : "", i.system.properties?.has?.("ritual") ? `<i class="fa-solid fa-book-open" title="${L("Ritual")}"></i>` : ""].join(" ");
  return levels.map(lv => block(esc(CONFIG.DND5E.spellLevels[lv] ?? lv), list.filter(i => i.system.level === lv).sort((a, b) => a.name.localeCompare(b.name))
    .map(i => row(i, { sub: `${tags(i)} ${subOf(i)}${prepared(i) ? "" : ` · ${L("NotPrepared")}`}` })), pips(lv))).join("")
    + `<section class="am-row"><button type="button" class="am-btn grow" data-am="allSpells">${L(allSpells ? "OnlyPrepared" : "AllSpells", { n: all.length })}</button></section>`;
}

function bag(actor) {
  const items = actor.items.filter(i => BAG.includes(i.type)), cur = Object.entries(actor.system.currency ?? {}).filter(([, n]) => n);
  const names = { weapon: "Weapons", equipment: "Equipment", consumable: "Consumables", tool: "Tools", container: "Containers", loot: "Loot" };
  return `<section class="am-chips">${cur.map(([k, n]) => `<span class="am-chip">${img(CONFIG.DND5E.currencies[k]?.icon)} <b>${n}</b> ${esc(CONFIG.DND5E.currencies[k]?.abbreviation ?? k)}</span>`).join("") || `<span class="am-chip">${L("NoMoney")}</span>`}</section>`
    + BAG.map(t => block(L(`Bag.${names[t]}`), items.filter(i => i.type === t).sort(byName).map(i => row(i, {
      use: t !== "weapon" || i.system.equipped, sub: [i.system.quantity > 1 && !usesOf(i).startsWith("×") ? `×${i.system.quantity}` : "", i.system.equipped ? `<i class="fa-solid fa-shirt"></i> ${L("Equipped")}` : ""].filter(Boolean).join(" · ")
    })))).join("");
}

function feats(actor) {
  return block(L("Seg.feats"), actor.items.filter(i => i.type === "feat").sort(byName).map(i => row(i, { sub: subOf(i) }))) || `<p class="am-empty">${L("NoActions")}</p>`;
}

/* Del ataque al daño: se recuerda la última tirada de ataque para saber si fue crítico, con qué munición y a cuántas manos. */
const lastAttack = new Map();       // id del objeto → { roll, time }
const hurts = a => !!(a.damage?.parts?.length || a.labels?.damage?.length);

function rollDamage(activity) {
  const last = lastAttack.get(activity.item.id), roll = last && Date.now() - last.time < 120000 ? last.roll : null;
  setNext(null);
  return activity.rollDamage({ isCritical: !!roll?.isCritical, attackMode: roll?.options?.attackMode, ammunition: activity.actor?.items.get(roll?.options?.ammunition) }, quiet());
}

const offerDamage = activity => setNext({
  id: `damage.${activity.item.id}`, icon: "fa-solid fa-burst", label: `${L(lastAttack.get(activity.item.id)?.roll.isCritical ? "CritDamage" : "Damage")} · ${activity.item.name}`, run: () => rollDamage(activity)
});

function watchRolls() {
  const ours = a => isOn() && a?.actor && a.actor === hero();
  Hooks.on("dnd5e.rollAttack", (rolls, { subject } = {}) => {
    if (!ours(subject) || !rolls?.[0]) return;
    lastAttack.set(subject.item.id, { roll: rolls[0], time: Date.now() });
    if (hurts(subject)) offerDamage(subject);
  });
  Hooks.on("dnd5e.postUseActivity", activity => { if (ours(activity) && activity.type === "save" && hurts(activity)) { lastAttack.delete(activity.item.id); offerDamage(activity); } });
  Hooks.on("dnd5e.rollDamage", (rolls, { subject } = {}) => { if (ours(subject)) setNext(null); });
}

const RENDER = { fight, spells, bag, feats };
const itemOf = (b, data) => hero()?.items.get(b.dataset.id ?? data.item);
const noEvent = { event: null };

const actActions = {
  mode: setMode,
  seg: b => { seg = b.dataset.v; openSheet("acts", { top: true }); },
  allSpells: () => { allSpells = !allSpells; redraw(); },
  detail: b => openSheet("item", { item: b.dataset.id, actor: hero().uuid, top: true }),
  attack: (b, data) => firstOf(itemOf(b, data), a => a.type === "attack").rollAttack(withMode(), quiet()),
  damage: (b, data) => rollDamage(firstOf(itemOf(b, data), hurts)),
  // Al usarlo, la hoja se aparta: la tarjeta con sus tiradas queda sobre el mapa.
  use: async (b, data) => { if (await itemOf(b, data).use(noEvent)) closeSheet(); }
};

/* ------------------------------------------------------------------ */
/*  Detalle de un objeto, estados y cambio de personaje                */
/* ------------------------------------------------------------------ */

const itemSheet = {
  render(data) {
    const i = hero()?.items.get(data.item);
    if (!i) return { body: `<p class="am-empty">${L("Gone")}</p>` };
    const s = i.system;
    const facts = unknown(i) ? [] : [i.labels?.level, i.labels?.school, i.labels?.activation, i.labels?.range, i.labels?.target, i.labels?.duration, i.labels?.components?.vsm, i.labels?.save, i.labels?.damages?.map(d => d.label).join(", ")].filter(Boolean).map(t => plain(t));
    const hit = i.type === "weapon" && firstOf(i, a => a.type === "attack");
    return {
      body: `<header class="am-head">${img(i.img)}<div><h2>${esc(i.name)}</h2><small>${esc([...new Set(facts)].join(" · "))}</small></div></header><div class="am-prose">…</div>`,
      foot: `<div class="am-row am-wrap"><button type="button" class="am-btn ghost" data-am="back" aria-label="${L("Back")}"><i class="fa-solid fa-arrow-left"></i></button>
        ${hit ? `<button type="button" class="am-btn primary grow" data-am="attack">${L("Attack")} ${esc(unknown(i) ? "" : i.labels?.toHit ?? "")}</button>` : usable(i) ? `<button type="button" class="am-btn primary grow" data-am="use">${L(i.type === "spell" ? "Cast" : "Use")}</button>` : ""}
        ${"equipped" in s && i.type !== "container" ? `<button type="button" class="am-btn" data-am="equip">${L(s.equipped ? "Unequip" : "Equip")}</button>` : ""}
        ${i.type === "spell" && s.level > 0 && s.method === "spell" && Number(s.prepared) < 2 ? `<button type="button" class="am-btn" data-am="prepare">${L(Number(s.prepared) ? "Unprepare" : "Prepare")}</button>` : ""}
        <button type="button" class="am-btn" data-am="show" aria-label="${L("ToChat")}"><i class="fa-solid fa-comment"></i></button></div>`
    };
  },
  async drawn(el, data) {
    const i = hero()?.items.get(data.item), box = el.querySelector(".am-prose");
    if (!i || !box) return;
    const d = i.system.description ?? {}, text = unknown(i) ? i.system.unidentified?.description : d.value;
    const html = await foundry.applications.ux.TextEditor.implementation.enrichHTML(text ?? "", { relativeTo: i, secrets: i.isOwner && game.user.isGM, rollData: i.getRollData() });
    if (box.isConnected) box.innerHTML = html || `<p class="am-empty">${L("NoText")}</p>`;
  },
  actions: {
    ...actActions,
    back: () => openSheet("acts"),
    equip: (b, data) => { const i = itemOf(b, data); return i.update({ "system.equipped": !i.system.equipped }); },
    prepare: (b, data) => { const i = itemOf(b, data); return i.update({ "system.prepared": Number(i.system.prepared) ? 0 : 1 }); },
    show: (b, data) => itemOf(b, data).displayCard()
  }
};

const statesSheet = {
  render() {
    const actor = hero();
    const list = Object.values(CONFIG.statusEffects).filter(s => s.id && s.name && s.hud !== false && s.id !== "concentrating")
      .map(s => ({ ...s, label: game.i18n.localize(s.name) })).sort((a, b) => a.label.localeCompare(b.label));
    return {
      body: `<h2>${L("States")}</h2><section class="am-states">${list.map(s => `<button type="button" data-am="toggle" data-id="${s.id}" class="${actor.statuses.has(s.id) ? "on" : ""}">${img(s.img)}<span>${esc(s.label)}</span></button>`).join("")}</section>`,
      foot: `<div class="am-row"><button type="button" class="am-btn grow" data-am="back"><i class="fa-solid fa-arrow-left"></i> ${L("Back")}</button></div>`
    };
  },
  actions: { back: () => openSheet("hero"), toggle: b => hero().toggleStatusEffect(b.dataset.id) }
};

const switchSheet = {
  render: () => ({
    body: `<h2>${L("Switch")}</h2><ul class="am-list">${heroes().map(a => `<li><button type="button" class="am-item ${a === hero() ? "on" : ""}" data-am="pick" data-id="${a.uuid}">${img(a.img)}<span><b>${esc(a.name)}</b><small>${a === game.user.character ? L("Yours") : ""}</small></span></button></li>`).join("")}</ul>`,
    foot: `<div class="am-row"><button type="button" class="am-btn grow" data-am="back"><i class="fa-solid fa-arrow-left"></i> ${L("Back")}</button></div>`
  }),
  actions: {
    back: () => openSheet("hero"),
    pick: async b => { choose(await fromUuid(b.dataset.id)); Hooks.callAll("afti.core.mobileHero"); openSheet("hero", { top: true }); }
  }
};

/* ------------------------------------------------------------------ */

export function registerHero() {
  watchRolls();
  defineSheet("hero", {
    render() {
      const a = hero();
      if (!a) return nobody();
      if (!is5e(a)) return generic(a);
      return { body: header(a) + (a.system.attributes?.hp ? hpBlock(a) : "") + states(a) + vitals(a) + abilities(a) + skills(a) + rests(), foot: modeHTML() };
    },
    input: t => { if (t.name === "amount") { t.value = t.value.replace(/\D/g, ""); amount = t.value; } },
    enter: t => t.blur(),
    closed: () => { amount = ""; },
    actions: heroActions
  });
  defineSheet("acts", {
    render(data) {
      const a = hero();
      if (data.seg) { seg = data.seg; delete data.seg; }
      if (!a) return nobody();
      if (!is5e(a)) return generic(a);
      return {
        body: RENDER[seg](a),
        foot: `${seg === "fight" ? modeHTML() : ""}<div class="am-seg big">${SEGS.map(([k, icon]) => `<button type="button" data-am="seg" data-v="${k}" class="${k === seg ? "on" : ""}"><i class="${icon}"></i>${L(`Seg.${k}`)}</button>`).join("")}</div>`
      };
    },
    actions: { ...actActions, fullSheet: heroActions.fullSheet }
  });
  defineSheet("item", itemSheet);
  defineSheet("states", statesSheet);
  defineSheet("switch", switchSheet);

  const changed = actor => { if (actor && actor === hero()) refreshSheet("hero", "acts", "item", "states"); };
  Hooks.on("updateActor", changed);
  for (const h of ["createItem", "updateItem", "deleteItem"]) Hooks.on(h, i => changed(i.actor));
  for (const h of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"]) Hooks.on(h, e => changed(e.target instanceof Actor ? e.target : e.parent?.actor ?? e.parent));
  Hooks.on("controlToken", () => refreshSheet("hero", "acts"));
}

/* ------------------------------------------------------------------ */
/*  Barra de arriba                                                    */
/* ------------------------------------------------------------------ */

export function topHTML() {
  const a = hero();
  if (!a) return "";
  const hp = a.system?.attributes?.hp, max = hp?.effectiveMax ?? hp?.max ?? 0, pct = max ? Math.clamp(hp.value / max * 100, 0, 100) : 0;
  const ac = game.combat?.combatants.some(c => c.actor === a) ? a.system?.attributes?.ac?.value : null;       // la CA, solo en combate
  return `<button type="button" class="am-me" data-am="me">${img(a.img)}<span><b>${esc(a.name)}</b>${max ? `<i class="am-mini ${pct <= 25 ? "low" : pct <= 50 ? "mid" : ""}"><i style="width:${pct}%"></i></i>` : ""}</span>
    ${max ? `<em><i class="fa-solid fa-heart"></i>${hp.value}<small>/${max}</small>${hp.temp ? `<sup>+${hp.temp}</sup>` : ""}</em>` : ""}${ac ? `<em class="ac"><i class="fa-solid fa-shield-halved"></i>${ac}</em>` : ""}</button>`;
}
export const meActions = { me: () => { buzz(8); openSheet("hero", { top: true }); } };
