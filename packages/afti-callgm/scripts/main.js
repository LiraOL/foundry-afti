import { CallDialog, CallListApp } from "./apps/call-apps.js";

const MODULE_ID = "afti-callgm";
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const get = k => game.settings.get(MODULE_ID, k);

const DEFAULT_REASONS = [
  { id: "question", label: "AFTI.CALLGM.Reason.question", icon: "fa-solid fa-circle-question", urgent: false },
  { id: "private", label: "AFTI.CALLGM.Reason.private", icon: "fa-solid fa-user-secret", urgent: false },
  { id: "rules", label: "AFTI.CALLGM.Reason.rules", icon: "fa-solid fa-book", urgent: false },
  { id: "break", label: "AFTI.CALLGM.Reason.break", icon: "fa-solid fa-mug-hot", urgent: false },
  { id: "urgent", label: "AFTI.CALLGM.Reason.urgent", icon: "fa-solid fa-triangle-exclamation", urgent: true }
];

let lastCall = 0;
let listApp = null;

function registerSettings() {
  const reg = (key, data) => game.settings.register(MODULE_ID, key, {
    name: `AFTI.CALLGM.Settings.${key}.name`, hint: `AFTI.CALLGM.Settings.${key}.hint`, ...data
  });
  reg("notifyUsers", { scope: "world", config: false, type: Array, default: [] });
  reg("reasons", { scope: "world", config: false, type: Array, default: DEFAULT_REASONS });
  reg("allowText", { scope: "world", config: true, type: Boolean, default: true });
  reg("cooldownSeconds", { scope: "world", config: true, type: Number, default: 30, range: { min: 0, max: 600, step: 5 } });
  reg("quickReplies", { scope: "world", config: false, type: Array, default: [] });
  reg("sound", {
    scope: "world", config: true, type: String, default: `modules/${MODULE_ID}/sounds/call.ogg`,
    filePicker: "audio"
  });
  reg("display", {
    scope: "client", config: true, type: String, default: "both",
    choices: { popup: "AFTI.CALLGM.Display.popup", toast: "AFTI.CALLGM.Display.toast", both: "AFTI.CALLGM.Display.both" }
  });
  reg("vibrate", { scope: "client", config: true, type: Boolean, default: true });
  reg("volume", { scope: "client", config: true, type: Number, default: 0.5, range: { min: 0, max: 1, step: 0.05 } });
  game.settings.register(MODULE_ID, "calls", { scope: "world", config: false, type: Array, default: [] });
  game.settings.registerMenu(MODULE_ID, "configMenu", {
    name: "AFTI.CALLGM.Config.title", label: "AFTI.CALLGM.Config.button", icon: "fa-solid fa-bell",
    type: CallConfigMenu, restricted: true
  });
}

/* ------------------------------------------------------------------ */

function reasons() {
  const r = get("reasons");
  return (Array.isArray(r) && r.length ? r : DEFAULT_REASONS).map(x => ({ ...x, label: L(x.label) }));
}
function quickReplies() {
  const q = get("quickReplies");
  return Array.isArray(q) && q.length ? q : [L("AFTI.CALLGM.Quick.seen"), L("AFTI.CALLGM.Quick.coming"), L("AFTI.CALLGM.Quick.moment")];
}
/** ¿Este cliente recibe los avisos? */
function isRecipient(user = game.user) {
  if (!user.isGM) return false;
  const list = get("notifyUsers");
  return !Array.isArray(list) || !list.length || list.includes(user.id);
}
function recipientsOnline() {
  return game.users.filter(u => u.active && isRecipient(u));
}

function sortCalls(list) {
  const rs = Object.fromEntries(reasons().map(r => [r.id, r]));
  return [...list].sort((a, b) => (rs[b.reason]?.urgent ? 1 : 0) - (rs[a.reason]?.urgent ? 1 : 0) || a.time - b.time);
}

async function saveCall(call) {
  const calls = foundry.utils.deepClone(get("calls") ?? []);
  const i = calls.findIndex(c => c.id === call.id);
  if (i >= 0) calls[i] = { ...calls[i], ...call };
  else calls.push(call);
  while (calls.length > 30) calls.shift();
  await game.settings.set(MODULE_ID, "calls", calls);
}

/* ------------------------------------------------------------------ */
/*  API                                                                */
/* ------------------------------------------------------------------ */

async function call(reason, text = "") {
  const cooldown = (get("cooldownSeconds") || 0) * 1000;
  const wait = lastCall + cooldown - Date.now();
  if (wait > 0) {
    ui.notifications.warn(L("AFTI.CALLGM.Cooldown", { s: Math.ceil(wait / 1000) }));
    return null;
  }
  if (!recipientsOnline().length) {
    ui.notifications.warn(L("AFTI.CALLGM.NoGM"));
    return null;
  }
  const actor = AFTI.core.utils.targetActor();
  const entry = {
    id: foundry.utils.randomID(), user: game.user.id, actor: actor?.uuid ?? null,
    reason, text: get("allowText") ? String(text ?? "").slice(0, 200) : "", time: Date.now(),
    status: "open", reply: null
  };
  lastCall = Date.now();
  AFTI.core.broadcast("afti-callgm.call", entry);
  ui.notifications.info(L("AFTI.CALLGM.Sent"));
  return entry;
}

async function reply(callId, text) {
  if (!game.user.isGM) return;
  const c = (get("calls") ?? []).find(x => x.id === callId);
  const data = { id: callId, user: c?.user, text, from: game.user.id };
  AFTI.core.broadcast("afti-callgm.reply", data);
  await saveCall({ id: callId, reply: text, status: c?.status === "done" ? "done" : "seen" });
  Hooks.callAll("afti.callgm.replied", { ...c, reply: text });
}

/**
 * GM: aviso a todos los jugadores o a algunos, sin que nadie haya llamado. Les sale en pantalla, como una respuesta,
 * y queda en el chat (en privado si es para algunos).
 * @param {string} text
 * @param {string[]} [to]   ids de usuario; vacío = todos los jugadores
 */
async function notice(text, to = []) {
  text = String(text ?? "").trim();
  if (!game.user.isGM || !text) return;
  const users = to.length ? to : game.users.filter(u => !u.isGM).map(u => u.id);
  AFTI.core.broadcast("afti-callgm.notice", { to: users, text, from: game.user.id }, { local: false });
  const esc = AFTI.core.utils.escape;
  await ChatMessage.create({
    speaker: { alias: game.user.name },
    content: `<div class="afti-callgm-notice-msg"><strong><i class="fa-solid fa-bullhorn"></i> ${L("AFTI.CALLGM.Notice.title")}</strong><p>${esc(text)}</p></div>`,
    whisper: to.length ? [...new Set([...to, game.user.id])] : []
  });
  ui.notifications.info(L("AFTI.CALLGM.Notice.sent"));
  Hooks.callAll("afti.callgm.notice", { text, to: users });
}

async function setStatus(callId, status) {
  if (!game.user.isGM) return;
  await saveCall({ id: callId, status });
}

function pending() {
  return sortCalls((get("calls") ?? []).filter(c => c.status !== "done"));
}

function openList() {
  listApp ??= new CallListApp();
  return listApp.render({ force: true });
}

/* ------------------------------------------------------------------ */
/*  Recepción                                                          */
/* ------------------------------------------------------------------ */

function alertGM(entry) {
  const user = game.users.get(entry.user);
  const r = reasons().find(x => x.id === entry.reason);
  const display = get("display");
  const msg = L("AFTI.CALLGM.Incoming", { user: user?.name ?? "?", reason: r?.label ?? entry.reason })
    + (entry.text ? `: «${entry.text}»` : "");
  if (display !== "popup") ui.notifications[r?.urgent ? "error" : "info"](msg, { permanent: !!r?.urgent });
  if (display !== "toast") openList();
  const src = get("sound");
  if (src) foundry.audio.AudioHelper.play({ src, volume: get("volume"), loop: false }, false);
  if (get("vibrate") && typeof navigator.vibrate === "function") {
    try { navigator.vibrate(r?.urgent ? [300, 100, 300, 100, 300] : [200, 100, 200]); } catch { /* sin permiso */ }
  }
}

function onCall(entry) {
  if (game.user.isActiveGM) {
    // Registro y control de abuso en el GM activo.
    const last = (get("calls") ?? []).filter(c => c.user === entry.user).at(-1);
    const cd = (get("cooldownSeconds") || 0) * 1000;
    if (!last || entry.time - last.time >= cd - 1000) saveCall(entry);
  }
  if (isRecipient()) {
    alertGM(entry);
    Hooks.callAll("afti.callgm.called", entry);
  }
}

function onReply({ id, user, text, from }) {
  if (game.user.isGM) { listApp?.rendered && listApp.render(); return; }
  if (user !== game.user.id) return;
  const gm = game.users.get(from)?.name ?? "GM";
  ui.notifications.info(L("AFTI.CALLGM.ReplyFrom", { gm, text }), { permanent: false });
  AFTI.core.utils.showHTML(L("AFTI.CALLGM.ReplyTitle"), `<p><strong>${AFTI.core.utils.escape(gm)}:</strong> ${AFTI.core.utils.escape(text)}</p>`);
}

function onNotice({ to, text, from }) {
  if (game.user.isGM || !to?.includes(game.user.id)) return;
  const gm = game.users.get(from)?.name ?? "GM";
  const esc = AFTI.core.utils.escape;
  const src = get("sound");
  if (src) foundry.audio.AudioHelper.play({ src, volume: get("volume"), loop: false }, false);
  ui.notifications.info(L("AFTI.CALLGM.ReplyFrom", { gm, text }));
  AFTI.core.utils.showHTML(L("AFTI.CALLGM.Notice.title"), `<p><strong>${esc(gm)}:</strong> ${esc(text)}</p>`);
}

/* ------------------------------------------------------------------ */
/*  Interfaz                                                           */
/* ------------------------------------------------------------------ */

function addChatButton(controls) {
  if (!controls || controls.querySelector(".afti-callgm-btn")) return;
  if (game.user.isGM) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ui-control icon fa-solid fa-bell afti-callgm-btn gm";
    btn.dataset.tooltip = L("AFTI.CALLGM.ListTitle");
    btn.setAttribute("aria-label", L("AFTI.CALLGM.ListTitle"));
    btn.addEventListener("click", () => openList());
    controls.append(btn);
    updateBadge();
    return;
  }
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "afti-callgm-btn player";
  btn.innerHTML = `<i class="fa-solid fa-hand"></i> <span>${L("AFTI.CALLGM.Button")}</span>`;
  btn.dataset.tooltip = L("AFTI.CALLGM.Button");
  btn.setAttribute("aria-label", L("AFTI.CALLGM.Button"));
  btn.addEventListener("click", () => AFTI.callgm.open());
  controls.append(btn);
}

function updateBadge() {
  const n = pending().length;
  document.querySelectorAll(".afti-callgm-btn.gm").forEach(b => {
    b.dataset.count = n || "";
    b.classList.toggle("has-calls", n > 0);
  });
}

class CallConfigMenu extends foundry.applications.api.HandlebarsApplicationMixin(foundry.applications.api.ApplicationV2) {
  static DEFAULT_OPTIONS = {
    tag: "form", classes: ["afti-app"], window: { title: "AFTI.CALLGM.Config.title" },
    position: { width: 480 }, form: { handler: CallConfigMenu.#save, closeOnSubmit: true }
  };
  static PARTS = { main: { template: `modules/${MODULE_ID}/templates/config.hbs` } };
  async _prepareContext() {
    const sel = get("notifyUsers") ?? [];
    return {
      gms: game.users.filter(u => u.isGM).map(u => ({ id: u.id, name: u.name, checked: !sel.length || sel.includes(u.id) })),
      quick: quickReplies().join("\n"),
      reasons: JSON.stringify(get("reasons")?.length ? get("reasons") : DEFAULT_REASONS, null, 1)
    };
  }
  static async #save(event, form, formData) {
    const d = formData.object;
    const users = [d.users ?? []].flat().filter(Boolean);
    await game.settings.set(MODULE_ID, "notifyUsers", users.length === game.users.filter(u => u.isGM).length ? [] : users);
    await game.settings.set(MODULE_ID, "quickReplies", String(d.quick ?? "").split("\n").map(s => s.trim()).filter(Boolean));
    try { await game.settings.set(MODULE_ID, "reasons", JSON.parse(d.reasons)); }
    catch { ui.notifications.error(L("AFTI.CALLGM.Config.badReasons")); }
  }
}

/* ------------------------------------------------------------------ */

Hooks.once("init", () => {
  registerSettings();
  const api = {
    call, reply, notice, setStatus, pending, openList, reasons, quickReplies,
    open: () => (game.user.isGM ? openList() : new CallDialog().render({ force: true }))
  };
  game.modules.get(MODULE_ID).api = api;
  AFTI.core.register({ id: MODULE_ID, key: "callgm", name: "CallGM", category: "control", api });

  AFTI.core.mobile.tile("callgm", { icon: "fa-solid fa-hand", label: "AFTI.CALLGM.Button", order: 10, cls: "primary", run: () => api.open() });

  game.keybindings.register(MODULE_ID, "call", {
    name: "AFTI.CALLGM.Keybinding", editable: [{ key: "KeyG", modifiers: ["Shift"] }],
    onDown: () => { AFTI.callgm.open(); return true; }
  });
});

Hooks.once("setup", () => {
  AFTI.core.on("afti-callgm.call", onCall);
  AFTI.core.on("afti-callgm.reply", onReply);
  AFTI.core.on("afti-callgm.notice", onNotice);
});

Hooks.on("renderChatInput", (app, elements) => addChatButton(elements?.["#chat-controls"]));
Hooks.on("renderChatLog", (app, html) => addChatButton((html instanceof HTMLElement ? html : html[0])?.querySelector("#chat-controls") ?? document.getElementById("chat-controls")));

// /gm texto
Hooks.on("chatMessage", (log, message) => {
  const m = /^\/gm\b\s*(.*)$/is.exec(message.trim());
  if (!m) return true;
  const text = m[1].trim();
  if (game.user.isGM) openList();
  else if (text) call("question", text);
  else new CallDialog().render({ force: true });
  return false;
});

Hooks.on("updateSetting", setting => {
  if (setting.key !== `${MODULE_ID}.calls`) return;
  updateBadge();
  if (listApp?.rendered) listApp.render();
  Hooks.callAll("afti.callgm.updated");
});

Hooks.once("ready", () => {
  addChatButton(document.getElementById("chat-controls"));
  // Android exige un toque antes de poder vibrar: lo registramos en el primer toque.
  document.addEventListener("pointerdown", () => { if (navigator.vibrate) try { navigator.vibrate(0); } catch {} }, { once: true });
  AFTI.core.ui.register({
    id: "callgm", module: MODULE_ID, label: "AFTI.CALLGM.ListTitle", icon: "fa-solid fa-bell", order: -10, pinned: true,
    refreshOn: ["afti.callgm.updated", "afti.callgm.called"],
    badge: () => pending().length,
    render(element) { CallListApp.renderInto(element); }
  });
  Hooks.callAll("afti.callgm.ready", AFTI.callgm);
});
