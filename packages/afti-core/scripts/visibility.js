/**
 * Visibilidad de tokens por cliente, compartida por los módulos (B.Fog, B.Hide…).
 * Cada regla puede devolver true (verlo), false (no verlo) o undefined (no opina).
 * Gana la primera regla con opinión, por prioridad de mayor a menor.
 * Es visual en cada cliente: no protege contra quien inspeccione los datos.
 */
const rules = new Map();
let sorted = [];
let patched = false;

function resort() {
  sorted = [...rules.values()].sort((a, b) => b.priority - a.priority);
}

export const visibility = {
  register(id, { priority = 0, test } = {}) {
    if (typeof test !== "function") throw new Error("visibility.register: falta test");
    rules.set(id, { id, priority, test });
    resort();
    patch();
    this.refresh();
  },
  unregister(id) {
    rules.delete(id);
    resort();
    this.refresh();
  },
  /** Recalcula la visibilidad de todos los tokens de la escena. */
  refresh() {
    if (!canvas?.ready) return;
    for (const t of canvas.tokens.placeables) t.renderFlags.set({ refreshVisibility: true });
  },
  rules: () => sorted.map(r => r.id)
};

function decide(token, base) {
  if (!sorted.length || token.isPreview) return base;
  for (const r of sorted) {
    let v;
    try { v = r.test(token, base); } catch (err) { console.error(`AFTI | visibilidad ${r.id}`, err); }
    if (v === true || v === false) return v;
  }
  return base;
}

/** Envuelve Token#isVisible una sola vez (con libWrapper si está activo). */
export function patch() {
  if (patched) return;
  patched = true;
  if (globalThis.libWrapper) {
    libWrapper.register("afti-core", "foundry.canvas.placeables.Token.prototype.isVisible", function (wrapped, ...args) {
      return decide(this, wrapped(...args));
    }, "WRAPPER");
    return;
  }
  let proto = foundry.canvas.placeables.Token.prototype;
  const desc = Object.getOwnPropertyDescriptor(proto, "isVisible");
  if (!desc?.get) { console.warn("AFTI | no se encontró Token#isVisible"); return; }
  Object.defineProperty(proto, "isVisible", {
    configurable: true, enumerable: desc.enumerable,
    get() { return decide(this, desc.get.call(this)); }
  });
}
