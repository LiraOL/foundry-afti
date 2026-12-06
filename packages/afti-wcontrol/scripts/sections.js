/** Orden, plegado y contenido de las secciones de W.Control (preferencias de este dispositivo). */
export const MODULE_ID = "afti-wcontrol";
const get = key => game.settings.get(MODULE_ID, key);

/** Secciones en el orden elegido. Las nuevas (módulos recién activados) van detrás de su vecina de siempre. */
export function ordered() {
  const list = AFTI.core.ui.list();
  const saved = get("order").filter(id => list.some(s => s.id === id));
  if (!saved.length) return list;
  const out = saved.map(id => list.find(s => s.id === id));
  list.forEach((s, i) => {
    if (saved.includes(s.id)) return;
    const before = i ? out.indexOf(list[i - 1]) : -1;
    out.splice(before + 1, 0, s);
  });
  return out;
}

/** Coloca una sección antes o después de otra. */
export async function move(id, target, after) {
  const ids = ordered().map(s => s.id).filter(x => x !== id);
  const at = ids.indexOf(target);
  if (id === target || at < 0) return;
  ids.splice(at + (after ? 1 : 0), 0, id);
  await game.settings.set(MODULE_ID, "order", ids);
}

export const isCollapsed = id => get("collapsed").includes(id);
export async function setCollapsed(ids, on) {
  const set = new Set(get("collapsed"));
  for (const id of ids) on ? set.add(id) : set.delete(id);
  await game.settings.set(MODULE_ID, "collapsed", [...set]);
}

/** Dibuja el contenido de una sección. */
export async function draw(id, body, context = {}) {
  const section = AFTI.core.ui.get(id);
  if (!body || !section) return;
  try { await section.render(body, context); }
  catch (err) {
    console.error(`AFTI | W.Control | sección ${id}`, err);
    body.innerHTML = `<p class="afti-empty"><i class="fa-solid fa-triangle-exclamation"></i> ${AFTI.core.utils.escape(err.message)}</p>`;
  }
}

/** Avisa cuando algo de la sección cambia, agrupando los avisos seguidos. Devuelve una función para dejar de escuchar. */
export function listen(id, fn) {
  let timer = null;
  const hooks = [...new Set(AFTI.core.ui.get(id)?.refreshOn ?? [])].map(hook => [hook, Hooks.on(hook, () => {
    clearTimeout(timer);
    timer = setTimeout(fn, 120);
  })]);
  return () => {
    clearTimeout(timer);
    for (const [hook, h] of hooks) Hooks.off(hook, h);
  };
}

/**
 * Ordenar arrastrando, con ratón o con el dedo (con el dedo, desde el asa para poder desplazar la lista).
 * @param {HTMLElement} root
 * @param {{item: string, id: (el) => string, handle: string, grip?: string, horizontal?: boolean, scroll?: HTMLElement, drop: (id, target, after) => void}} o
 */
export function sortable(root, { item, id, handle, grip = null, horizontal = false, scroll = null, drop }) {
  root.addEventListener("pointerdown", ev => {
    if (ev.button !== 0) return;
    const from = ev.target.closest(item);
    if (!from || !ev.target.closest(handle) || ev.target.closest("[data-nodrag]")) return;
    if (ev.pointerType !== "mouse" && grip && !ev.target.closest(grip)) return;
    const doc = root.ownerDocument;
    let moving = false, over = null, after = false;
    const clear = () => { over?.classList.remove("drop-before", "drop-after"); over = null; };
    const onMove = e => {
      if (e.pointerId !== ev.pointerId) return;
      if (!moving) {
        if (Math.hypot(e.clientX - ev.clientX, e.clientY - ev.clientY) < 8) return;
        moving = true;
        from.classList.add("dragging");
        doc.body.classList.add("afti-wcontrol-dragging");
      }
      e.preventDefault();
      if (scroll) {
        const r = scroll.getBoundingClientRect();
        if (e.clientY < r.top + 50) scroll.scrollTop -= 14;
        else if (e.clientY > r.bottom - 50) scroll.scrollTop += 14;
      }
      const el = doc.elementFromPoint(e.clientX, e.clientY)?.closest(item);
      clear();
      if (!el || el === from || !root.contains(el)) return;
      const b = el.getBoundingClientRect();
      over = el;
      after = horizontal ? e.clientX > b.left + b.width / 2 : e.clientY > b.top + b.height / 2;
      el.classList.add(after ? "drop-after" : "drop-before");
    };
    const end = e => {
      if (e.pointerId !== ev.pointerId) return;
      doc.removeEventListener("pointermove", onMove);
      doc.removeEventListener("pointerup", end);
      doc.removeEventListener("pointercancel", end);
      if (!moving) return;
      from.classList.remove("dragging");
      doc.body.classList.remove("afti-wcontrol-dragging");
      // El clic que llega al soltar no debe plegar ni ocultar nada.
      const swallow = c => { c.stopPropagation(); c.preventDefault(); };
      doc.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => doc.removeEventListener("click", swallow, { capture: true }), 50);
      const target = over;
      clear();
      if (target && e.type === "pointerup") drop(id(from), id(target), after);
    };
    doc.addEventListener("pointermove", onMove, { passive: false });
    doc.addEventListener("pointerup", end);
    doc.addEventListener("pointercancel", end);
  });
}
