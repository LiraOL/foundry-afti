/** Acciones para trampas, objetos, botones del GM y otras rutinas: que acudan, que cambien de rutina, empezar un combate o una conversación. */
import * as A from "./api.js";
import { comeTo, switchTo } from "./timers.js";
import { startCombat, talk } from "./alerts.js";

const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const doc = async uuid => (uuid ? await fromUuid(uuid) : null);
const npcs = scene => [...(scene?.tokens ?? [])].filter(t => t.actor && !t.actor.hasPlayerOwner && !AFTI.core.utils.isDead(t.actor));
const sceneOf = async context => await doc(context?.scene) ?? canvas.scene;

/** Dónde ha pasado: el sitio de lo que lo ha activado o, si no, quien lo ha activado. */
async function pointOf(context) {
  if (Number.isFinite(context?.point?.x)) return context.point;
  const t = await doc(context?.token);
  if (!t) throw new Error(L("AFTI.WAUTO.Err.NoPlace"));
  return A.centerOf(t);
}

/** Nombres de rutinas que hay en la escena. */
const names = () => [...new Set((canvas.scene?.tokens ?? []).map(t => A.routineOf(t)).filter(r => r?.list.length > 1).flatMap(r => r.list.map(x => x.name)))].sort((a, b) => a.localeCompare(b));
const stay = { name: "stay", type: "number", label: "AFTI.WAUTO.Action.Stay", min: 0, max: 3600, initial: 30 };

export function registerActions() {
  const reg = AFTI.core.actions.register;
  reg("npcCome", async ({ target, value }, context) => {
    const t = await doc(target);
    if (!t) throw new Error(L("AFTI.CORE.NoTarget"));
    return comeTo(t, await pointOf(context), { stay: value?.stay });
  }, { label: "AFTI.WAUTO.Action.come", icon: "fa-solid fa-person-running", target: { pick: "token" }, value: { fields: [stay] }, summary: a => (a.target ? L("AFTI.WAUTO.Action.comeSum", { name: AFTI.core.ui.describe(a.target) }) : "") });

  reg("npcComeNear", async ({ value }, context) => {
    const scene = await sceneOf(context), point = await pointOf(context), v = { range: 15, who: "hostile", stay: 30, ...value };
    const D = CONST.TOKEN_DISPOSITIONS, list = npcs(scene).filter(t => {
      const c = A.centerOf(t);
      return !t.hidden && t.uuid !== context?.token && Math.hypot(c.x - point.x, c.y - point.y) / scene.grid.size <= Number(v.range) + 0.5
        && (v.who === "all" || (v.who === "routine" ? !!A.routineOf(t)?.enabled : t.disposition === D.HOSTILE));
    });
    for (const t of list) await comeTo(t, point, { stay: v.stay });
    return list.length;
  }, {
    label: "AFTI.WAUTO.Action.comeNear", icon: "fa-solid fa-people-group",
    value: { fields: [
      { name: "who", type: "select", label: "AFTI.WAUTO.Action.Who", initial: "hostile", options: () => ["hostile", "routine", "all"].map(v => ({ value: v, label: L(`AFTI.WAUTO.Action.WhoIs.${v}`) })) },
      { name: "range", type: "number", label: "AFTI.WAUTO.Action.Range", min: 1, max: 200, initial: 15 }, stay
    ] },
    summary: a => L("AFTI.WAUTO.Action.comeNearSum", { n: a.value?.range ?? 15 })
  });

  reg("npcRoutine", async ({ target, value }, context) => {
    const point = await pointOf(context).catch(() => null), v = value?.name ?? "@next";
    const list = value?.who === "one" ? [await doc(target === "trigger" ? context?.token : target)].filter(Boolean) : npcs(await sceneOf(context)).filter(t => {
      const r = A.routineOf(t);
      return r?.enabled && (v.startsWith("@") ? r.list.length > 1 : r.list.some(x => x.name === v));
    });
    if (!list.length) throw new Error(L("AFTI.CORE.NoTarget"));
    for (const t of list) if (!(await switchTo(t, v, { point }))) ui.notifications.warn(L("AFTI.WAUTO.Err.NoRoutine", { name: t.name }));
    return list.length;
  }, {
    label: "AFTI.WAUTO.Action.routine", icon: "fa-solid fa-calendar-day", target: { pick: "token", trigger: true },
    value: { fields: [
      { name: "who", type: "select", label: "AFTI.WAUTO.Action.Who", initial: "one", options: () => ["one", "every"].map(x => ({ value: x, label: L(`AFTI.WAUTO.Action.WhoIs.${x}`) })) },
      { name: "name", type: "select", label: "AFTI.WAUTO.Action.Routine", initial: "@next", options: () => [...["next", "first"].map(x => ({ value: `@${x}`, label: L(`AFTI.WAUTO.Go.${x}`) })), ...names().map(n => ({ value: n, label: n }))] }
    ] },
    summary: a => `${a.value?.who === "every" ? L("AFTI.WAUTO.Action.WhoIs.every") : AFTI.core.ui.describe(a.target)}: ${a.value?.name?.startsWith("@") ? L(`AFTI.WAUTO.Go.${a.value.name.slice(1)}`) : a.value?.name ?? ""}`
  });

  reg("combat", async ({ value }, context) => {
    const scene = await sceneOf(context), t = await doc(context?.token), n = await doc(context?.npc);
    const pcs = t?.actor?.hasPlayerOwner ? [t] : [], foes = [n, t].filter(x => x?.actor && !x.actor.hasPlayerOwner);
    return startCombat(scene, { npcs: foes, pcs, roll: value?.roll ?? "npc", who: value?.who ?? "visible" });
  }, {
    label: "AFTI.WAUTO.Action.combat", icon: "fa-solid fa-swords",
    value: { fields: [
      { name: "who", type: "select", label: "AFTI.WAUTO.Action.Who", initial: "visible", options: () => ["visible", "scene"].map(x => ({ value: x, label: L(`AFTI.WAUTO.Action.WhoIs.${x}`) })) },
      { name: "roll", type: "select", label: "AFTI.WAUTO.Action.Roll", initial: "npc", options: () => ["npc", "all"].map(x => ({ value: x, label: L(`AFTI.WAUTO.Roll.${x}`) })) }
    ] }
  });

  if (game.modules.get("afti-talkto")?.active) reg("talk", async ({ target }, context) => {
    const npc = await doc(target), t = await doc(context?.token);
    if (!npc?.actor) throw new Error(L("AFTI.CORE.NoTarget"));
    return talk(npc, t?.actor?.hasPlayerOwner ? [t] : []);
  }, { label: "AFTI.WAUTO.Action.talk", icon: "fa-solid fa-comments", target: { pick: "token" } });
}
