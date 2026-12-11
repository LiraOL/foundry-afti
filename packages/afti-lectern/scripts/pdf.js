/**
 * Libros en PDF con el PDF.js que ya trae Foundry. Cada página se dibuja una vez por tamaño y se guarda.
 */
let lib = null;
const docs = new Map();      // url -> Promise<PDFDocumentProxy>
const pages = new Map();     // url|n|ancho -> Promise<objectURL>

async function pdfjs() {
  if (lib) return lib;
  lib = await import(foundry.utils.getRoute("scripts/pdfjs/build/pdf.mjs"));
  lib.GlobalWorkerOptions.workerSrc = foundry.utils.getRoute("scripts/pdfjs/build/pdf.worker.mjs");
  return lib;
}

export function openPDF(url) {
  if (!docs.has(url)) {
    const job = pdfjs().then(p => p.getDocument({ url, isEvalSupported: false }).promise);
    job.catch(() => docs.delete(url));
    docs.set(url, job);
  }
  return docs.get(url);
}

/** Número de páginas y proporción (ancho / alto) de la primera. */
export async function infoPDF(url) {
  const doc = await openPDF(url);
  const page = await doc.getPage(1);
  const vp = page.getViewport({ scale: 1 });
  return { count: doc.numPages, ratio: vp.width / vp.height };
}

/** Imagen (objectURL) de una página, de unos `width` píxeles de ancho. */
export function pageImage(url, n, width) {
  const w = Math.min(2000, Math.max(200, Math.ceil(width / 200) * 200));       // pocos tamaños distintos
  const key = `${url}|${n}|${w}`;
  if (!pages.has(key)) {
    const job = (async () => {
      const doc = await openPDF(url);
      const page = await doc.getPage(n);
      const vp1 = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: w / vp1.width });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(vp.width);
      canvas.height = Math.round(vp.height);
      await page.render({ canvasContext: canvas.getContext("2d"), viewport: vp }).promise;
      const blob = await new Promise(r => canvas.toBlob(r, "image/webp", 0.9));
      return URL.createObjectURL(blob);
    })();
    job.catch(() => pages.delete(key));
    pages.set(key, job);
  }
  return pages.get(key);
}
