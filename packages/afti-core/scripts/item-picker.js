/**
 * Elegir objetos sin arrastrar: busca en los objetos del mundo y en los compendios. Va bien en la tablet.
 *   const uuids = await AFTI.core.ui.pickItems({ title, multiple, types })   // [] si se cancela
 */
const { DialogV2 } = foundry.applications.api;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
export const PHYSICAL = ["weapon", "equipment", "consumable", "tool", "loot", "container"];
const MAX = 80;
const plain = s => String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

async function catalogue(types) {
  const out = [];
  const add = (i, from) => { if (!types || types.includes(i.type)) out.push({ uuid: i.uuid, name: AFTI.core.utils.itemName(i), tag: AFTI.core.utils.realNameTag(i), img: i.img, key: plain(`${i.name} ${AFTI.core.utils.realItemName(i)}`), from }); };
  for (const i of game.items) add(i, L("AFTI.CORE.Items.World"));
  const packs = game.packs.filter(p => p.documentName === "Item" && p.visible);
  await Promise.all(packs.map(async p => { for (const i of await p.getIndex()) add(i, p.metadata.label); }));
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

export async function pickItems({ title = L("AFTI.CORE.Items.Title"), multiple = true, types = PHYSICAL } = {}) {
  const all = await catalogue(types);
  const esc = AFTI.core.utils.escape;
  const chosen = new Map();
  const result = await DialogV2.wait({
    window: { title, icon: "fa-solid fa-magnifying-glass" }, classes: ["afti-app", "afti-picker"], rejectClose: false, modal: false,
    position: { width: 520 },
    content: `<input type="search" class="afti-input-big" placeholder="${L("AFTI.CORE.Items.Search")}" autofocus>
      <ul class="afti-list afti-picker-list"></ul><p class="afti-hint afti-picker-more"></p>`,
    buttons: [
      { action: "ok", label: L("AFTI.CORE.Add"), icon: "fa-solid fa-plus", default: true, callback: () => [...chosen.keys()] },
      { action: "cancel", label: L("AFTI.CORE.Cancel") }
    ],
    render: (event, dialog) => {
      const root = dialog.element ?? dialog;
      const input = root.querySelector("input[type=search]"), ul = root.querySelector(".afti-picker-list"), more = root.querySelector(".afti-picker-more");
      const ok = root.querySelector("button[data-action=ok]");
      const draw = () => {
        const words = plain(input.value).split(/\s+/).filter(Boolean);
        const found = all.filter(i => words.every(w => i.key.includes(w)));
        const shown = [...[...chosen.values()].filter(i => !found.slice(0, MAX).includes(i)), ...found.slice(0, MAX)];
        ul.innerHTML = shown.map(i => `<li class="afti-pick ${chosen.has(i.uuid) ? "on" : ""}" data-uuid="${i.uuid}" tabindex="0"><img src="${i.img}" loading="lazy">
          <span class="afti-grow"><strong>${esc(i.name)}</strong>${i.tag}<br><span class="afti-muted">${esc(i.from)}</span></span>
          <i class="fa-solid ${chosen.has(i.uuid) ? "fa-check" : "fa-plus"}"></i></li>`).join("") || `<li class="afti-empty">${L("AFTI.CORE.Items.None")}</li>`;
        more.textContent = found.length > MAX ? L("AFTI.CORE.Items.More", { n: found.length - MAX }) : "";
        ok.disabled = !chosen.size;
        const label = ok.querySelector("span") ?? ok;
        label.textContent = chosen.size ? `${L("AFTI.CORE.Add")} (${chosen.size})` : L("AFTI.CORE.Add");
      };
      const toggle = li => {
        const item = all.find(i => i.uuid === li?.dataset.uuid);
        if (!item) return;
        if (chosen.has(item.uuid)) chosen.delete(item.uuid);
        else { if (!multiple) chosen.clear(); chosen.set(item.uuid, item); }
        const top = ul.scrollTop;
        draw();
        ul.scrollTop = top;
      };
      ul.addEventListener("click", ev => toggle(ev.target.closest("li[data-uuid]")));
      ul.addEventListener("keydown", ev => { if (ev.key === " ") { ev.preventDefault(); toggle(ev.target.closest("li[data-uuid]")); } });
      input.addEventListener("input", foundry.utils.debounce(draw, 120));
      input.addEventListener("keydown", ev => { if (ev.key === "Enter" && !chosen.size) ev.preventDefault(); });
      draw();
    }
  });
  return Array.isArray(result) ? result : [];
}

/** Objetos soltados (un objeto, una carpeta o un compendio entero): sus uuid. */
export async function droppedItems(event) {
  const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
  if (data?.type === "Item" && data.uuid) return [data.uuid];
  if (data?.type === "Folder" && data.uuid) {
    const folder = await fromUuid(data.uuid);
    if (folder?.type !== "Item") return [];
    return [folder, ...(folder.getSubfolders?.(true) ?? [])].flatMap(f => [...(f.contents ?? [])]).map(d => d.uuid);
  }
  if (data?.type === "Compendium") {
    const pack = game.packs.get(data.collection ?? data.id);
    if (pack?.documentName === "Item") return (await pack.getIndex()).map(i => i.uuid);
  }
  return [];
}

/** Convierte un elemento en zona para soltar objetos: fn(uuids). */
export function dropZone(el, fn) {
  let depth = 0;
  const out = () => { depth = 0; el.classList.remove("over"); };
  el.addEventListener("dragenter", () => { depth++; el.classList.add("over"); });
  el.addEventListener("dragleave", () => { if (--depth <= 0) out(); });
  el.addEventListener("dragover", ev => { ev.preventDefault(); ev.stopPropagation(); });
  el.addEventListener("drop", async ev => {
    ev.preventDefault();
    ev.stopPropagation();          // que la ficha no lo meta además en el inventario
    out();
    const uuids = await droppedItems(ev);
    if (!uuids.length) return ui.notifications.warn(L("AFTI.CORE.Items.OnlyItems"));
    fn(uuids);
  });
}
