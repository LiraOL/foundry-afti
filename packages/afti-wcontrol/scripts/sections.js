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

/* ------------------------------------------------------------------ */
/*  Disposición fija: cada sección en su columna                       */
/* ------------------------------------------------------------------ */

/** {fixed, cols, col: {id: columna}, height: {id: píxeles}} */
export function layout() {
  const l = get("layout") ?? {};
  return { fixed: !!l.fixed, cols: Math.clamp(Math.round(Number(l.cols)) || 3, 1, 8), col: { ...l.col }, height: { ...l.height } };
}
export const setLayout = changes => game.settings.set(MODULE_ID, "layout", { ...layout(), ...changes });

/** Reparte las secciones en sus columnas. Las que no tienen, a la que menos lleve. */
export function columns(sections, { cols, col } = layout()) {
  const out = Array.from({ length: cols }, () => []);
  for (const s of sections) if (col[s.id] !== undefined) out[Math.clamp(col[s.id], 0, cols - 1)].push(s);
  for (const s of sections) if (col[s.id] === undefined) out.reduce((a, b) => (b.length < a.length ? b : a)).push(s);
  return out;
}

/** Lo que se guarda en una disposición con nombre. */
const PARTS = ["order", "hiddenSections", "collapsed", "layout", "scale"];
export const layouts = () => (get("layouts") ?? []).filter(l => l?.name && l.data);
export async function saveLayout(name) {
  const data = Object.fromEntries(PARTS.map(k => [k, foundry.utils.deepClone(get(k))]));
  await game.settings.set(MODULE_ID, "layouts", [...layouts().filter(l => l.name !== name), { name, data }]);
}
export async function loadLayout(name) {
  const l = layouts().find(x => x.name === name);
  for (const k of PARTS) if (l?.data[k] !== undefined) await game.settings.set(MODULE_ID, k, foundry.utils.deepClone(l.data[k]));
}
export const dropLayout = name => game.settings.set(MODULE_ID, "layouts", layouts().filter(l => l.name !== name));
export async function resetLayout() {
  for (const [k, v] of [["order", []], ["hiddenSections", []], ["collapsed", []], ["layout", {}]]) await game.settings.set(MODULE_ID, k, v);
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
 * Con zone también se puede soltar en el hueco de una zona (una columna): drop recibe esa zona.
 * @param {{item: string, id: (el) => string, handle: string, grip?: string, horizontal?: boolean, scroll?: HTMLElement, zone?: string, drop: (id, target, after, zone) => void}} o
 */
export function sortable(root, { item, id, handle, grip = null, horizontal = false, scroll = null, zone = null, drop }) {
  root.addEventListener("pointerdown", ev => {
    if (ev.button !== 0) return;
    const from = ev.target.closest(item);
    if (!from || !ev.target.closest(handle) || ev.target.closest("[data-nodrag]")) return;
    if (ev.pointerType !== "mouse" && grip && !ev.target.closest(grip)) return;
    const doc = root.ownerDocument;
    let moving = false, over = null, after = false, into = null;
    const clear = () => { over?.classList.remove("drop-before", "drop-after"); into?.classList.remove("drop-into"); over = into = null; };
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
      const hit = doc.elementFromPoint(e.clientX, e.clientY), el = hit?.closest(item);
      clear();
      if (!el && zone) {
        const z = hit?.closest(zone);
        if (z && root.contains(z)) { into = z; z.classList.add("drop-into"); }
        return;
      }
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
      const target = over, hole = into;
      clear();
      if (e.type !== "pointerup") return;
      if (target) drop(id(from), id(target), after, zone ? target.closest(zone) : null);
      else if (hole) drop(id(from), null, true, hole);
    };
    doc.addEventListener("pointermove", onMove, { passive: false });
    doc.addEventListener("pointerup", end);
    doc.addEventListener("pointercancel", end);
  });
}
