/**
 * Grupos de personajes (partys). Puede haber varios en el mismo mundo; uno está «en juego» (el activo) y es el que
 * usa el GM por defecto: monedas, viajes, descansos, reputación… Cada jugador usa siempre el de su personaje.
 * Sin grupos creados todo sigue igual: el grupo principal de dnd5e o, si no hay, los personajes de los jugadores.
 *
 *   AFTI.core.parties.list() · of(actor) · active() · setActive(id) · create({name, members}) · save(party) · remove(id) · find(nombre)
 *   Hooks: afti.core.partiesChanged · afti.core.partyCreated(party, {first}) · afti.core.partyDeleted(party, {last})
 */
const MODULE_ID = "afti-core";
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
export const COLORS = ["#d9a441", "#7fb6d9", "#7bc67b", "#c97fd9", "#e5734b", "#5fd0c0", "#d9d05f", "#b0b0c0"];

const data = () => {
  const d = game.settings.get(MODULE_ID, "parties") ?? {};
  return { active: d.active ?? null, list: Array.isArray(d.list) ? d.list : [] };
};
const store = d => game.settings.set(MODULE_ID, "parties", d);
const actorOf = a => (typeof a === "string" ? game.actors.get(a) ?? fromUuidSync(a) : a?.documentName === "Token" ? a.actor : a) ?? null;

/** Grupo de siempre, cuando no se ha creado ninguno. */
function implicit() {
  const members = game.actors?.party?.system?.members?.map(m => m.actor).filter(Boolean);
  return members?.length ? members : game.actors.filter(a => a.type === "character" && a.hasPlayerOwner);
}

const membersOf = p => p.members.map(id => game.actors.get(id)).filter(Boolean);

export const parties = {
  COLORS,
  list: () => data().list,
  get: id => data().list.find(p => p.id === id) ?? null,
  /** Grupo de un personaje, o null si no está en ninguno. */
  of(actor) {
    const id = actorOf(actor)?.id;
    return id ? data().list.find(p => p.members.includes(id)) ?? null : null;
  },
  /** Grupo en juego, o null si no hay ninguno creado. */
  active() {
    const d = data();
    return d.list.find(p => p.id === d.active) ?? d.list[0] ?? null;
  },
  /** El que cuenta para este usuario: el de su personaje o, si no (el GM), el que está en juego. */
  mine(user = game.user) {
    return (user.isGM ? null : this.of(user.character) ?? data().list.find(p => membersOf(p).some(a => a.testUserPermission(user, "OWNER")))) ?? this.active();
  },
  members(party) {
    const p = typeof party === "string" ? this.get(party) : party;
    return p ? membersOf(p) : implicit();
  },
  /** Todos los personajes, estén en el grupo que estén. */
  everyone() {
    const out = new Set(data().list.length ? data().list.flatMap(membersOf) : implicit());
    for (const a of game.actors) if (a.type === "character" && a.hasPlayerOwner) out.add(a);
    return [...out];
  },
  /** ¿Hay más de uno? (entonces hay que decir de cuál se habla) */
  many: () => data().list.length > 1,
  find(name) {
    const n = String(name ?? "").trim().toLowerCase();
    return n ? data().list.find(p => p.name.toLowerCase() === n || p.id === name) ?? null : null;
  },

  async setActive(id) { await store({ ...data(), active: id }); },

  async create({ name, members = [], color } = {}) {
    const d = foundry.utils.deepClone(data());
    const first = !d.list.length;
    const party = {
      id: foundry.utils.randomID(8), name: name || `${L("AFTI.CORE.Party.One")} ${d.list.length + 1}`,
      color: color ?? COLORS[d.list.length % COLORS.length], members: members.map(a => actorOf(a)?.id).filter(Boolean)
    };
    for (const p of d.list) p.members = p.members.filter(id => !party.members.includes(id));
    d.list.push(party);
    d.active ??= party.id;
    await store(d);
    Hooks.callAll("afti.core.partyCreated", party, { first });
    return party;
  },

  /** Cambia un grupo. Un personaje solo está en uno: al entrar en este, sale del otro. */
  async save(party) {
    const d = foundry.utils.deepClone(data());
    const i = d.list.findIndex(p => p.id === party.id);
    if (i < 0) return;
    d.list[i] = { ...d.list[i], ...party };
    for (const p of d.list) if (p.id !== party.id) p.members = p.members.filter(id => !d.list[i].members.includes(id));
    await store(d);
  },

  async remove(id) {
    const d = foundry.utils.deepClone(data());
    const party = d.list.find(p => p.id === id);
    if (!party) return;
    d.list = d.list.filter(p => p.id !== id);
    if (d.active === id) d.active = d.list[0]?.id ?? null;
    await store(d);
    Hooks.callAll("afti.core.partyDeleted", party, { last: !d.list.length });
  },

  open: () => PartiesApp.open()
};

/**
 * Miembros del grupo.
 * @param {Actor} [actor]  el grupo de ese personaje; sin él, el de este usuario (el GM: el que está en juego)
 */
export function partyOf(actor = null) {
  if (!data().list.length) return implicit();
  const p = actor ? parties.of(actor) : parties.mine();
  if (p) return membersOf(p);
  return actor ? [actorOf(actor)].filter(Boolean) : [];
}

/* ------------------------------------------------------------------ */
/*  Ventana y sección de W.Control                                     */
/* ------------------------------------------------------------------ */

const { ApplicationV2, DialogV2 } = foundry.applications.api;

export class PartiesApp extends ApplicationV2 {
  static #instance = null;
  static open() { PartiesApp.#instance ??= new PartiesApp(); return PartiesApp.#instance.render({ force: true }); }
  static refresh() { if (PartiesApp.#instance?.rendered) PartiesApp.#instance.render(); }

  static DEFAULT_OPTIONS = {
    id: "afti-parties", classes: ["afti-app", "afti-parties"],
    window: { title: "AFTI.CORE.Party.Title", icon: "fa-solid fa-people-group", resizable: true },
    position: { width: 520, height: "auto" }
  };

  async _renderHTML() {
    const div = document.createElement("div");
    div.className = "afti-col";
    renderParties(div, { full: true });
    return div;
  }
  _replaceHTML(result, content) { const top = content.scrollTop; content.replaceChildren(result); content.scrollTop = top; }
}

/** Elegir miembros: todos los personajes, con el grupo en el que están ahora. */
async function pickMembers(party) {
  const esc = AFTI.core.utils.escape;
  const pool = new Set([...membersOf(party), ...parties.everyone(), ...game.actors.filter(a => a.type === "character")]);
  const rows = [...pool].sort((a, b) => a.name.localeCompare(b.name)).map(a => {
    const other = parties.of(a);
    return `<label class="afti-row afti-party-pick"><input type="checkbox" name="m" value="${a.id}" ${party.members.includes(a.id) ? "checked" : ""}>
      <img src="${a.img}" alt=""><span class="afti-grow">${esc(a.name)}</span>${other && other.id !== party.id ? `<span class="afti-muted">${esc(other.name)}</span>` : ""}</label>`;
  }).join("");
  return DialogV2.prompt({
    window: { title: party.name, icon: "fa-solid fa-user-plus" }, classes: ["afti-app"], rejectClose: false,
    content: `<p class="afti-hint">${L("AFTI.CORE.Party.PickHint")}</p><div class="afti-col afti-party-picks">${rows || `<p class="afti-empty">${L("AFTI.CORE.Party.NoCharacters")}</p>`}</div>`,
    ok: { label: L("AFTI.CORE.Save"), callback: (ev, button) => [...button.form.querySelectorAll("[name=m]:checked")].map(i => i.value) }
  });
}

export function renderParties(el, { full = false } = {}) {
  const esc = AFTI.core.utils.escape, b = AFTI.core.utils.button;
  const list = parties.list(), active = parties.active();
  const chips = p => membersOf(p).map(a => `<span class="afti-party-chip" title="${esc(a.name)}"><img src="${a.img}" alt="">${full ? `<span>${esc(a.name)}</span><a data-afti-action="out" data-actor="${a.id}" title="${L("AFTI.CORE.Party.Out")}"><i class="fa-solid fa-xmark"></i></a>` : ""}</span>`).join("");
  el.innerHTML = `
    ${list.map(p => `<div class="afti-card afti-party ${p.id === active?.id ? "active" : ""}" data-party="${p.id}" style="--party: ${esc(p.color)}">
      <div class="afti-row">
        ${full ? `<input type="color" value="${esc(p.color)}" title="${L("AFTI.CORE.Party.Color")}"><input type="text" class="afti-grow" value="${esc(p.name)}" aria-label="${L("AFTI.CORE.Party.Name")}">`
    : `<strong class="afti-grow"><i class="fa-solid fa-people-group"></i> ${esc(p.name)}</strong>`}
        ${b({ action: "active", icon: p.id === active?.id ? "fa-solid fa-flag" : "fa-regular fa-flag", label: L(p.id === active?.id ? "AFTI.CORE.Party.Active" : "AFTI.CORE.Party.Activate"), cls: `small ${p.id === active?.id ? "primary" : ""}`, title: L("AFTI.CORE.Party.ActiveHint") })}
        ${b({ action: "members", icon: "fa-solid fa-user-plus", cls: "small", title: L("AFTI.CORE.Party.Members") })}
        ${full ? b({ action: "delete", icon: "fa-solid fa-trash", cls: "small danger", title: L("AFTI.CORE.Delete") }) : ""}
      </div>
      <div class="afti-row afti-party-members">${chips(p) || `<span class="afti-muted">${L("AFTI.CORE.Party.Empty")}</span>`}</div></div>`).join("")
      || `<p class="afti-empty">${L("AFTI.CORE.Party.None")}</p>`}
    <div class="afti-row">
      ${b({ action: "new", icon: "fa-solid fa-plus", label: L("AFTI.CORE.Party.New"), cls: "afti-grow" })}
      ${full ? "" : b({ action: "open", icon: "fa-solid fa-pen", title: L("AFTI.CORE.Party.Title") })}</div>
    ${full ? `<p class="afti-hint">${L("AFTI.CORE.Party.Hint")}</p>` : ""}`;

  const partyOfEl = x => parties.get(x.closest("[data-party]")?.dataset.party);
  const doing = {
    active: x => parties.setActive(partyOfEl(x).id),
    members: async x => { const p = partyOfEl(x); const members = await pickMembers(p); if (Array.isArray(members)) await parties.save({ id: p.id, members }); },
    out: x => { const p = partyOfEl(x); return parties.save({ id: p.id, members: p.members.filter(id => id !== x.dataset.actor) }); },
    delete: async x => { const p = partyOfEl(x); if (await AFTI.core.utils.confirm(L("AFTI.CORE.Delete"), L("AFTI.CORE.Party.DeleteConfirm", { name: esc(p.name) }))) await parties.remove(p.id); },
    // El primero se crea con los personajes que ya jugaban juntos.
    new: async () => { const first = !parties.list().length; const p = await parties.create({ members: first ? implicit() : [] }); if (!first) await doing.members({ closest: () => ({ dataset: { party: p.id } }) }); },
    open: () => PartiesApp.open()
  };
  el.querySelectorAll("[data-afti-action]").forEach(x => x.addEventListener("click", () => doing[x.dataset.aftiAction]?.(x)));
  el.querySelectorAll("[data-party] input[type=text]").forEach(x => x.addEventListener("change", () => { if (x.value.trim()) parties.save({ id: partyOfEl(x).id, name: x.value.trim() }); }));
  el.querySelectorAll("[data-party] input[type=color]").forEach(x => x.addEventListener("change", () => parties.save({ id: partyOfEl(x).id, color: x.value })));
  // Arrastrar un actor (también un PNJ que los acompañe) a un grupo.
  el.querySelectorAll("[data-party]").forEach(card => {
    card.addEventListener("dragover", ev => ev.preventDefault());
    card.addEventListener("drop", async ev => {
      ev.preventDefault();
      const d = foundry.applications.ux.TextEditor.implementation.getDragEventData(ev);
      const actor = d?.type === "Actor" ? await fromUuid(d.uuid) : null;
      const p = partyOfEl(card);
      if (actor && p && !actor.pack && !p.members.includes(actor.id)) await parties.save({ id: p.id, members: [...p.members, actor.id] });
    });
  });
}

export function initParties() {
  game.settings.register(MODULE_ID, "parties", {
    scope: "world", config: false, type: Object, default: { active: null, list: [] },
    onChange: () => { PartiesApp.refresh(); Hooks.callAll("afti.core.partiesChanged"); }
  });
  Hooks.once("ready", () => AFTI.core.ui.register({
    id: "parties", module: MODULE_ID, label: "AFTI.CORE.Party.Title", icon: "fa-solid fa-people-group", order: 78,
    refreshOn: ["afti.core.partiesChanged", "updateActor"], render: el => renderParties(el)
  }));
  Hooks.on("renderSettings", (app, html) => {
    if (!game.user.isGM) return;
    const section = AFTI.core.utils.settingsSection(html instanceof HTMLElement ? html : html[0]);
    if (section.querySelector(".afti-parties-open")) return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "afti-parties-open";
    btn.innerHTML = `<i class="fa-solid fa-people-group"></i> ${L("AFTI.CORE.Party.Title")}`;
    btn.addEventListener("click", () => PartiesApp.open());
    section.append(btn);
  });
}
