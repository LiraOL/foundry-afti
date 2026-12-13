/**
 * Llaves de puertas y cofres. Una llave es un objeto cualquiera; las que se crean desde aquí van al compendio
 * «Llaves» del mundo, para que el GM las tenga a mano: arrastrarlas a un personaje, a un botín o a una tienda.
 *
 * En una puerta o un cofre: { key: {uuid, name, img}, keyParty, keyUse, keyTell }.
 */
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const esc = s => AFTI.core.utils.escape(s);
export const KEY_IMG = "icons/sundries/misc/key-steel-grey.webp";

export const keysPack = () => AFTI.core.utils.worldPack({ name: "afti-keys", label: L("AFTI.BINTERACT.Key.Pack"), type: "Item" });

/** Crea una llave en el compendio y la devuelve. */
export async function createKey(name) {
  const pack = await keysPack();
  const data = { name, type: "loot", img: KEY_IMG, system: { weight: { value: 0.1, units: "lb" } } };
  if (!pack) return Item.implementation.create(data);
  const [item] = await Item.implementation.createDocuments([data], { pack: pack.collection });
  pack.render?.(false);
  return item;
}

/** La llave que se apunta: si se elige la copia que lleva un personaje, cuenta también el objeto del que salió. */
export async function keyRef(uuid) {
  const item = await fromUuid(uuid);
  if (!item) return null;
  return { uuid: (item.parent ? item._stats?.compendiumSource ?? item._stats?.duplicateSource : null) ?? item.uuid, name: item.name, img: item.img };
}

const plain = s => String(s ?? "").trim().toLowerCase();

/** La llave en el inventario: una copia de ese objeto, o uno que se llame igual. */
export function findKey(actor, key) {
  if (!actor || !key) return null;
  return actor.items.find(i => {
    if (Number(i.system?.quantity ?? 1) <= 0) return false;
    return (key.uuid && [i.uuid, i._stats?.compendiumSource, i._stats?.duplicateSource, i.flags?.core?.sourceId].includes(key.uuid)) || plain(i.name) === plain(key.name);
  }) ?? null;
}

/** La lleva ese personaje (o alguien de su grupo, si vale). Si se gasta, se quita una. Devuelve el objeto, o null. */
export async function useKey(actor, d) {
  if (!d?.key || !actor) return null;
  const holders = d.keyParty ? [actor, ...AFTI.core.utils.party(actor).filter(a => a !== actor)] : [actor];
  for (const holder of holders) {
    const item = findKey(holder, d.key);
    if (!item) continue;
    const found = { name: item.name, img: item.img };
    if (d.keyUse) {
      const n = Number(item.system?.quantity ?? 1);
      if (n > 1) await item.update({ "system.quantity": n - 1 });
      else await item.delete();
    }
    return found;
  }
  return null;
}

/** Lo que se le dice a quien no la tiene. */
export const lockedText = d => (d.key ? L(d.keyTell ? "AFTI.BINTERACT.Key.Needs" : "AFTI.BINTERACT.Key.Locked", { key: d.key.name }) : L("AFTI.BINTERACT.Key.Locked"));

/**
 * El bloque «Llave» de los editores. check(name, label) dibuja una casilla del formulario.
 * extra: casillas que solo tienen algunas (volver a cerrar, en las puertas).
 */
export function keyFieldset(d, check, { hint = "AFTI.BINTERACT.Key.Hint", extra = "" } = {}) {
  const key = d.key ? `<div class="afti-row afti-event-key"><img src="${esc(d.key.img || KEY_IMG)}" alt=""><strong class="afti-grow">${esc(d.key.name)}</strong>
      <button type="button" class="afti-btn small" data-key="none" title="${L("AFTI.BINTERACT.Key.Remove")}"><i class="fa-solid fa-xmark"></i></button></div>
    <div class="afti-row">${check("keyParty", "AFTI.BINTERACT.Key.Party")}${check("keyUse", "AFTI.BINTERACT.Key.Use")}${check("keyTell", "AFTI.BINTERACT.Key.Tell")}${extra}</div>`
    : `<p class="afti-hint">${L(hint)}</p>`;
  return `<fieldset class="afti-fieldset" data-keyzone><legend><i class="fa-solid fa-key"></i> ${L("AFTI.BINTERACT.Key.Title")}</legend>${key}
    <div class="afti-row"><button type="button" class="afti-btn small" data-key="pick"><i class="fa-solid fa-magnifying-glass"></i> ${L("AFTI.BINTERACT.Key.Pick")}</button>
      <button type="button" class="afti-btn small" data-key="new"><i class="fa-solid fa-plus"></i> ${L("AFTI.BINTERACT.Key.New")}</button></div></fieldset>`;
}

/**
 * Botones del bloque. set(key) recibe {uuid,name,img} o null.
 * defaultName: nombre que se propone para una llave nueva.
 */
export function bindKeyFieldset(root, { set, defaultName }) {
  const zone = root.querySelector("[data-keyzone]");
  if (!zone) return;
  const pick = async uuid => { const ref = await keyRef(uuid); if (ref) await set(ref); };
  const doing = {
    pick: async () => { const [uuid] = await AFTI.core.ui.pickItems({ title: L("AFTI.BINTERACT.Key.Pick"), multiple: false }); if (uuid) await pick(uuid); },
    new: async () => {
      const answer = await foundry.applications.api.DialogV2.prompt({
        window: { title: "AFTI.BINTERACT.Key.New", icon: "fa-solid fa-key" }, classes: ["afti-app"], rejectClose: false,
        content: `<p>${L("AFTI.BINTERACT.Key.NewHint")}</p><input type="text" name="name" class="afti-input-big" value="${esc(defaultName())}" autofocus>`,
        ok: { label: L("AFTI.CORE.Add"), icon: "fa-solid fa-key", callback: (ev, button) => ({ name: button.form.elements.name.value.trim() }) }
      });
      if (!answer?.name) return;
      const item = await createKey(answer.name);
      if (item) await pick(item.uuid);
    },
    none: () => set(null)
  };
  zone.querySelectorAll("[data-key]").forEach(b => b.addEventListener("click", async () => {
    try { await doing[b.dataset.key]?.(); } catch (err) { console.error("AFTI | B.Interact", err); ui.notifications.error(err.message); }
  }));
  AFTI.core.ui.dropZone(zone, ([uuid]) => pick(uuid));
}
