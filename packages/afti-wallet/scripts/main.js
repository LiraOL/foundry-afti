import * as W from "./api.js";
import { WalletApp } from "./apps/wallet-app.js";
import { initHud, preview } from "./hud.js";

const { MODULE_ID } = W;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));

function registerSettings() {
  const reg = (key, data) => game.settings.register(MODULE_ID, key, {
    name: `AFTI.WALLET.Settings.${key}.name`, hint: `AFTI.WALLET.Settings.${key}.hint`, ...data
  });
  reg("aliases", { scope: "world", config: false, type: Object, default: W.DEFAULT_ALIASES });
  reg("chatVisibility", {
    scope: "world", config: true, type: String, default: "public",
    choices: { public: "AFTI.WALLET.Vis.public", gm: "AFTI.WALLET.Vis.gm", self: "AFTI.WALLET.Vis.self" }
  });
  // Decisión del usuario: /earn es exclusivo del GM por defecto (sustituye a earnNeedsApproval).
  reg("earnMode", {
    scope: "world", config: true, type: String, default: "gm",
    choices: { gm: "AFTI.WALLET.EarnMode.gm", approval: "AFTI.WALLET.EarnMode.approval", free: "AFTI.WALLET.EarnMode.free" }
  });
  reg("autoChange", { scope: "world", config: true, type: Boolean, default: true });
  reg("logSize", { scope: "world", config: true, type: Number, default: 50, range: { min: 5, max: 200, step: 5 } });
  // Aviso animado al ganar o gastar dinero (cada jugador decide en su dispositivo).
  reg("hud", {
    scope: "client", player: true, config: true, type: String, default: "mine",
    choices: { mine: "AFTI.WALLET.Hud.mine", all: "AFTI.WALLET.Hud.all", off: "AFTI.WALLET.Hud.off" }
  });
  reg("hudVolume", { scope: "client", player: true, config: true, type: Number, default: 0.4, range: { min: 0, max: 1, step: 0.05 } });
}

/* ------------------------------------------------------------------ */
/*  Destinos                                                           */
/* ------------------------------------------------------------------ */

const PARTY_WORDS = ["grupo", "party", "todos", "all"];

function findActor(name) {
  const n = name.toLowerCase();
  const pool = game.actors.filter(a => a.system?.currency);
  return pool.find(a => a.name.toLowerCase() === n) ?? pool.find(a => a.name.toLowerCase().startsWith(n)) ?? null;
}

/** Destinos de un comando: {actors, party:boolean} */
function resolveTargets(target) {
  if (target) {
    if (PARTY_WORDS.includes(target.toLowerCase())) return { actors: AFTI.core.utils.party(), party: true };
    const party = AFTI.core.parties.find(target);
    if (party) return { actors: AFTI.core.parties.members(party), party: true };
    const a = findActor(target);
    if (!a) throw new Error(L("AFTI.WALLET.TargetNotFound", { name: target }));
    return { actors: [a], party: false };
  }
  if (game.user.isGM) {
    const actors = [...new Set(canvas.tokens?.controlled.map(t => t.actor).filter(a => a?.system?.currency))];
    if (actors.length) return { actors, party: false };
  }
  const a = AFTI.core.utils.targetActor();
  if (!a) throw new Error(L("AFTI.CORE.NoActor"));
  return { actors: [a], party: false };
}

/** "/pay 1g2p @Thorin motivo" -> {amount, target, reason} */
export function parseCommand(rest) {
  const tokens = rest.trim().split(/\s+/).filter(Boolean);
  const amount = [];
  while (tokens.length && /^[-+]?\d/.test(tokens[0])) amount.push(tokens.shift());
  let text = tokens.join(" ");
  let target = null;
  const m = /^@(?:"([^"]+)"|(\S+))\s*(.*)$/.exec(text);
  if (m) { target = m[1] ?? m[2]; text = m[3]; }
  return { amount: amount.join(" "), target, reason: text.trim() };
}

function parseOrWarn(amount) {
  const { money, error } = W.parse(amount, { errors: true });
  if (error) ui.notifications.warn(L(`AFTI.WALLET.Error.${error}`));
  return money;
}

/* ------------------------------------------------------------------ */
/*  Operaciones de alto nivel (comandos y ventana usan la misma vía)   */
/* ------------------------------------------------------------------ */

async function doEarn(money, { target, actors, party, reason } = {}) {
  if (!game.user.isGM) {
    const mode = game.settings.get(MODULE_ID, "earnMode");
    if (mode === "gm") return ui.notifications.warn(L("AFTI.WALLET.EarnGMOnly"));
    const actor = actors?.[0] ?? AFTI.core.utils.targetActor();
    if (!actor) return ui.notifications.warn(L("AFTI.CORE.NoActor"));
    if (mode === "approval") {
      ui.notifications.info(L("AFTI.WALLET.RequestSent"));
      const res = await AFTI.core.askGM("afti-wallet.earnRequest", { actor: actor.uuid, money, reason }, { timeout: 120000 });
      if (!res?.ok) ui.notifications.warn(L("AFTI.WALLET.RequestDenied"));
      return res;
    }
    return W.earn(actor, money, { reason });
  }
  if (!actors) ({ actors, party } = resolveTargets(target));
  if (party) return W.split(actors, money, { reason });
  for (const a of actors) await W.earn(a, money, { reason });
  return { ok: true };
}

async function doPay(money, { target, actors, reason } = {}) {
  if (!game.user.isGM) {
    const from = AFTI.core.utils.targetActor();
    if (!from) return ui.notifications.warn(L("AFTI.CORE.NoActor"));
    if (target) {
      const to = findActor(target);
      if (!to) return ui.notifications.warn(L("AFTI.WALLET.TargetNotFound", { name: target }));
      return W.transfer(from, to, money, { reason });
    }
    return W.pay(from, money, { reason });
  }
  if (!actors) ({ actors } = resolveTargets(target));
  for (const a of actors) await W.pay(a, money, { reason });
  return { ok: true };
}

async function showWallet(target) {
  let actors;
  try {
    if (target) actors = resolveTargets(target).actors;
    else if (game.user.isGM && !canvas.tokens?.controlled.length) actors = AFTI.core.utils.party();
    else actors = resolveTargets(null).actors;
  } catch (err) { return ui.notifications.warn(err.message); }
  actors = actors.filter(a => a.isOwner);
  const SIGN = { earn: "+", pay: "−", undo: "↺" };
  const blocks = actors.map(a => {
    const log = W.log(a).slice(-8).reverse().map(e => {
      const shown = e.kind === "pay" && e.paid ? e.paid : Object.fromEntries(W.COINS.map(k => [k, Math.abs(e.delta[k] || 0)]));
      return `<li class="${e.undone ? "afti-undone" : ""}"><span>${SIGN[e.kind] ?? "·"} ${W.format(shown)}</span> <span class="afti-muted">${AFTI.core.utils.escape(e.reason || "")}</span></li>`;
    }).join("");
    return `<div class="afti-wallet-msg"><strong>${a.name}</strong>: ${W.format(W.balance(a))}
      <span class="afti-muted">(${W.toCopper(W.balance(a)) / 100} ${L("AFTI.WALLET.Coin.gp")})</span>
      ${log ? `<ul class="afti-wallet-log">${log}</ul>` : ""}</div>`;
  }).join("<hr>");
  return ChatMessage.create({ content: blocks || L("AFTI.WALLET.NoTargets"), whisper: [game.user.id], speaker: { alias: "Wallet" } });
}

function handleCommand(message) {
  const m = /^\/(earn|pay|wallet)\b(.*)$/is.exec(message.trim());
  if (!m) return true;
  const cmd = m[1].toLowerCase();
  const { amount, target, reason } = parseCommand(m[2] ?? "");
  const run = async () => {
    if (cmd === "wallet") return showWallet(target);
    if (cmd === "earn" && !game.user.isGM && game.settings.get(MODULE_ID, "earnMode") === "gm") {
      return ui.notifications.warn(L("AFTI.WALLET.EarnGMOnly"));
    }
    if (!amount) return AFTI.wallet.open(cmd, { target });
    const money = parseOrWarn(amount);
    if (!money) return;
    return cmd === "earn" ? doEarn(money, { target, reason }) : doPay(money, { target, reason });
  };
  run().catch(err => { console.error(err); ui.notifications.error(err.message); });
  return false;
}

/* ------------------------------------------------------------------ */
/*  API                                                                */
/* ------------------------------------------------------------------ */

function createApi() {
  return {
    parse: W.parse, format: W.format, toCopper: W.toCopper, fromCopper: W.fromCopper,
    canPay: W.canPay, earn: W.earn, pay: W.pay, transfer: W.transfer, split: W.split, undo: W.undo,
    splitMoney: W.splitMoney, balance: W.balance, log: W.log, computePayment: W.computePayment,
    doEarn, doPay, parseCommand, preview,
    open(mode = "pay", { target, actor } = {}) {
      return new WalletApp({ mode, target, actor }).render({ force: true });
    }
  };
}

Hooks.once("init", () => {
  registerSettings();
  const api = createApi();
  game.modules.get(MODULE_ID).api = api;
  AFTI.core.register({ id: MODULE_ID, key: "wallet", name: "Wallet", category: "economia", api });

  // Petición de /earn con aprobación del GM.
  AFTI.core.registerQuery("afti-wallet.earnRequest", async ({ actor, money, reason }, { user }) => {
    const a = await fromUuid(actor);
    if (!a || !a.testUserPermission(user, "OWNER")) throw new Error(L("AFTI.WALLET.NotOwner", { actor: a?.name ?? actor }));
    if (W.validate(W.normalize(money))) throw new Error(L("AFTI.WALLET.Error.Invalid"));
    const ok = await AFTI.core.utils.confirm(L("AFTI.WALLET.ApproveTitle"),
      L("AFTI.WALLET.ApproveText", { user: user.name, actor: a.name, money: W.format(money), reason: reason || "—" }));
    if (!ok) return { ok: false };
    return AFTI.core.gmQueue(() => W.earn(a, money, { reason }));
  });

  // Transferencia entre actores cuando el jugador no es dueño del destino.
  AFTI.core.registerQuery("afti-wallet.transfer", async ({ from, to, money, reason }, { user }) => {
    const a = await fromUuid(from), b = await fromUuid(to);
    if (!a || !b) throw new Error(L("AFTI.WALLET.NoTargets"));
    if (!a.testUserPermission(user, "OWNER")) throw new Error(L("AFTI.WALLET.NotOwner", { actor: a.name }));
    if (W.validate(W.normalize(money))) throw new Error(L("AFTI.WALLET.Error.Invalid"));
    return AFTI.core.gmQueue(() => W.transfer(a, b, money, { reason }));
  });
});

Hooks.on("chatMessage", (log, message) => handleCommand(message));

Hooks.once("ready", () => {
  initHud();
  registerControlSection();
  Hooks.callAll("afti.wallet.ready", AFTI.wallet);
});

/* ------------------------------------------------------------------ */
/*  Sección de W.Control                                               */
/* ------------------------------------------------------------------ */

function registerControlSection() {
  AFTI.core.ui.register({
    id: "wallet", module: MODULE_ID, label: "AFTI.WALLET.Title", icon: "fa-solid fa-coins", order: 80,
    refreshOn: ["afti.wallet.changed", "afti.core.partiesChanged"],
    render(element) {
      const party = AFTI.core.utils.party();
      const rows = party.map(a => `<li><label class="afti-row afti-grow"><input type="checkbox" name="actor" value="${a.uuid}" checked>
          <img src="${a.img}"><span class="afti-grow afti-wallet-who"><b>${foundry.utils.escapeHTML(a.name)}</b><small class="afti-muted">${W.format(W.balance(a))}</small></span></label></li>`).join("");
      element.innerHTML = `
        <ul class="afti-list">${rows || `<li class="afti-empty">${L("AFTI.WALLET.NoTargets")}</li>`}</ul>
        <div class="afti-row"><input type="text" name="amount" class="afti-grow afti-input-big" placeholder="1g 5p 3c"></div>
        <div class="afti-row"><input type="text" name="reason" class="afti-grow" placeholder="${L("AFTI.WALLET.Reason")}"></div>
        <div class="afti-row">
          ${AFTI.core.utils.button({ action: "earn", icon: "fa-solid fa-plus", label: L("AFTI.WALLET.GiveEach"), cls: "ok afti-grow" })}
          ${AFTI.core.utils.button({ action: "split", icon: "fa-solid fa-scale-balanced", label: L("AFTI.WALLET.Split"), cls: "primary afti-grow" })}
          ${AFTI.core.utils.button({ action: "pay", icon: "fa-solid fa-minus", label: L("AFTI.WALLET.ChargeEach"), cls: "danger afti-grow" })}
        </div>`;
      element.querySelectorAll("[data-afti-action]").forEach(btn => btn.addEventListener("click", async () => {
        const money = parseOrWarn(element.querySelector("[name=amount]").value);
        if (!money) return;
        const reason = element.querySelector("[name=reason]").value;
        const actors = [...element.querySelectorAll("[name=actor]:checked")].map(i => fromUuidSync(i.value)).filter(Boolean);
        if (!actors.length) return ui.notifications.warn(L("AFTI.WALLET.NoTargets"));
        const act = btn.dataset.aftiAction;
        try {
          if (act === "earn") await doEarn(money, { actors, party: false, reason });
          else if (act === "split") await W.split(actors, money, { reason });
          else await doPay(money, { actors, reason });
        } catch (err) { ui.notifications.error(err.message); }
      }));
    }
  });
}
