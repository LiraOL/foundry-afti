/**
 * «Más»: lo que se usa de vez en cuando, en botones grandes. Cada módulo añade los suyos:
 *   AFTI.core.mobile.tile("callgm", { icon, label, order, test, run })
 * Aquí están también el detalle de un token, las macros y las escenas.
 */
import { L, esc, defineSheet, openSheet, closeSheet, openSide, buzz } from "./shell.js";
import { hero, myToken } from "./who.js";
import { planBeside } from "./route.js";
import { nameOf } from "./nearby.js";

const tiles = new Map();
export const addTile = (id, t) => tiles.set(id, { order: 50, ...t });

const loc = k => game.i18n.localize(k);
const visibleTiles = () => [...tiles.entries()].filter(([, t]) => { try { return t.test?.() ?? true; } catch { return false; } }).sort((a, b) => a[1].order - b[1].order);
const macros = () => Array.from({ length: 5 }, (_, p) => game.user.getHotbarMacros(p + 1)).flat().map(s => s.macro).filter(Boolean);
const scenes = () => game.scenes.filter(s => s.active || s.isView || (s.navigation && s.visible));       // las mismas que enseña Foundry
const backFoot = to => `<div class="am-row"><button type="button" class="am-btn grow" data-am="${to}"><i class="fa-solid fa-arrow-left"></i> ${L("Back")}</button></div>`;

const tokenSheet = {
  render({ id }) {
    const t = canvas.tokens.get(id);
    if (!t) return { body: `<p class="am-empty">${L("Gone")}</p>` };
    const mine = myToken(), own = t === mine, d = mine && !own ? AFTI.core.utils.distance(mine, t) : null;
    const actions = AFTI.core.tokenActions.available(t), sheet = t.actor?.testUserPermission(game.user, "LIMITED");
    const enemy = !own && t.document.disposition !== CONST.TOKEN_DISPOSITIONS.FRIENDLY && !!hero()?.system?.abilities;
    const feet = d === null ? "" : `${Math.round(d * canvas.grid.distance * 10) / 10} ${canvas.grid.units ?? ""}`;
    const states = [...(t.actor?.statuses ?? [])].map(s => CONFIG.statusEffects[s] ?? Object.values(CONFIG.statusEffects).find(e => e.id === s)).filter(Boolean);
    return {
      body: `<header class="am-head"><img src="${esc(t.document.texture.src ?? "icons/svg/mystery-man.svg")}" alt=""><div><h2>${esc(nameOf(t))}</h2><small>${[feet, ...states.map(s => loc(s.name))].filter(Boolean).map(esc).join(" · ")}</small></div></header>`,
      foot: `<div class="am-stack">${actions.map(a => `<button type="button" class="am-btn primary" data-am="act" data-id="${a.id}"><i class="${a.icon}"></i> ${esc(loc(a.label))}</button>`).join("")}
        ${enemy ? `<button type="button" class="am-btn bad" data-am="attack"><i class="fa-solid fa-hand-fist"></i> ${L("Attack")}</button>` : ""}
        <div class="am-row">${own ? `<button type="button" class="am-btn grow" data-am="hero"><i class="fa-solid fa-user-shield"></i> ${L("Tab.hero")}</button>` : `
          <button type="button" class="am-btn grow ${t.isTargeted ? "on" : ""}" data-am="target"><i class="fa-solid fa-bullseye"></i> ${L(t.isTargeted ? "Untarget" : "Target")}</button>
          ${mine && d > 1 ? `<button type="button" class="am-btn grow" data-am="near"><i class="fa-solid fa-person-walking"></i> ${L("Approach")}</button>` : ""}`}
          ${sheet && !own ? `<button type="button" class="am-btn" data-am="sheet" aria-label="${L("FullSheet")}"><i class="fa-solid fa-id-card"></i></button>` : ""}</div></div>`
    };
  },
  actions: {
    act: async (b, { id }) => {
      const t = canvas.tokens.get(id), a = AFTI.core.tokenActions.available(t).find(x => x.id === b.dataset.id);
      closeSheet();
      await a?.run(t);
    },
    target: (b, { id }) => { const t = canvas.tokens.get(id); t.setTarget(!t.isTargeted, { releaseOthers: false }); openSheet("token", { id }); },
    // Lo marca como objetivo y abre las armas.
    attack: (b, { id }) => { canvas.tokens.get(id).setTarget(true, { releaseOthers: true }); openSheet("acts", { top: true, seg: "fight" }); },
    near: (b, { id }) => {
      const t = canvas.tokens.get(id);
      closeSheet();
      if (!planBeside(t.bounds)) ui.notifications.info(L("NoPath"));
    },
    sheet: (b, { id }) => canvas.tokens.get(id).actor.sheet.render({ force: true }),
    hero: () => openSheet("hero", { top: true })
  }
};

export function registerMore() {
  defineSheet("more", {
    render: () => ({ body: `<section class="am-tiles">${visibleTiles().map(([id, t]) => `<button type="button" data-am="tile" data-id="${id}" class="${t.cls ?? ""}"><i class="${typeof t.icon === "function" ? t.icon() : t.icon}"></i><span>${esc(typeof t.label === "function" ? t.label() : loc(t.label))}</span></button>`).join("")}</section>` }),
    actions: {
      tile: async b => {
        const t = tiles.get(b.dataset.id);
        if (!t.stay) closeSheet();
        await t.run();
        if (t.stay) openSheet("more");
      }
    }
  });
  defineSheet("token", tokenSheet);
  defineSheet("macros", {
    render: () => ({ body: `<h2>${L("Macros")}</h2><section class="am-tiles">${macros().map(m => `<button type="button" data-am="run" data-id="${m.id}"><img src="${esc(m.img)}" alt=""><span>${esc(m.name)}</span></button>`).join("")}</section>`, foot: backFoot("back") }),
    actions: { back: () => openSheet("more"), run: b => game.macros.get(b.dataset.id)?.execute() }
  });
  defineSheet("scenes", {
    render: () => ({ body: `<h2>${L("Scenes")}</h2><ul class="am-list">${scenes().map(s => `<li><button type="button" class="am-item ${s.isView ? "on" : ""}" data-am="go" data-id="${s.id}">${s.thumb ? `<img src="${esc(s.thumb)}" alt="">` : ""}<span><b>${esc(s.navName || s.name)}</b><small>${s.active ? L("ActiveScene") : ""}</small></span></button></li>`).join("")}</ul>`, foot: backFoot("back") }),
    actions: { back: () => openSheet("more"), go: async b => { closeSheet(); await game.scenes.get(b.dataset.id)?.view(); } }
  });

  Hooks.on("afti.core.mobileToken", token => { buzz(8); openSheet("token", { id: token.id, top: true }); });
  Hooks.on("targetToken", user => { if (user.isSelf) Hooks.callAll("afti.core.mobileTargets"); });

  const side = (id, tab, icon, label, order, test) => addTile(id, { icon, label, order, test, run: () => openSide(tab) });
  side("journal", "journal", "fa-solid fa-book-open", "AFTI.CORE.Mobile.Journal", 40, () => game.journal.some(j => j.visible));
  side("actors", "actors", "fa-solid fa-users", "AFTI.CORE.Mobile.Actors", 45, () => game.actors.some(a => a.visible));
  side("settings", "settings", "fa-solid fa-gear", "AFTI.CORE.Mobile.Settings", 90);
  addTile("macros", { icon: "fa-solid fa-terminal", label: "AFTI.CORE.Mobile.Macros", order: 50, test: () => macros().length > 0, run: () => openSheet("macros", { top: true }) });
  addTile("scenes", { icon: "fa-solid fa-map", label: "AFTI.CORE.Mobile.Scenes", order: 55, test: () => scenes().length > 1, run: () => openSheet("scenes", { top: true }) });
  addTile("sheet", { icon: "fa-solid fa-id-card", label: "AFTI.CORE.Mobile.FullSheet", order: 60, test: () => !!hero(), run: () => hero().sheet.render({ force: true }) });
}
