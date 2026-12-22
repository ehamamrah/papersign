"use client";

// pdf.js is loaded lazily in the browser only (it touches DOM APIs at import time).
import type { PDFDocumentLoadingTask, PDFDocumentProxy, PDFPageProxy, RenderTask } from "pdfjs-dist";

export type { PDFDocumentProxy, PDFPageProxy, RenderTask };

let pdfjsPromise: Promise<typeof import("pdfjs-dist")> | null = null;

function pdfjs() {
  pdfjsPromise ??= import("pdfjs-dist").then((m) => {
    m.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
    return m;
  });
  return pdfjsPromise;
}

const tasks = new WeakMap<PDFDocumentProxy, PDFDocumentLoadingTask>();

export async function loadPdf(data: ArrayBuffer): Promise<PDFDocumentProxy> {
  const lib = await pdfjs();
  // pdf.js transfers the buffer to its worker; hand it a copy so cached buffers stay usable.
  const task = lib.getDocument({ data: new Uint8Array(data.slice(0)) });
  const doc = await task.promise;
  tasks.set(doc, task);
  return doc;
}

export function destroyPdf(doc: PDFDocumentProxy | null | undefined) {
  if (!doc) return;
  void tasks.get(doc)?.destroy().catch(() => {});
  tasks.delete(doc);
}

export interface PageSize {
  width: number;
  height: number;
}

/**
 * Page size in PDF points. Per contract (CR-001) field geometry is relative to the page as
 * displayed: pdf.js's default viewport, which applies the page's own /Rotate. Never pass `rotation`.
 */
export function pageSize(page: PDFPageProxy): PageSize {
  const vp = page.getViewport({ scale: 1 });
  return { width: vp.width, height: vp.height };
}

export async function allPageSizes(doc: PDFDocumentProxy): Promise<PageSize[]> {
  const pages = await Promise.all(Array.from({ length: doc.numPages }, (_, i) => doc.getPage(i + 1)));
  return pages.map(pageSize);
}

/** Render a page into a canvas displayed `cssWidth` CSS pixels wide at the device pixel ratio. */
export function renderPage(page: PDFPageProxy, canvas: HTMLCanvasElement, cssWidth: number): RenderTask {
  const base = page.getViewport({ scale: 1 });
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  // Cap the backing store to keep memory sane on huge pages / phones.
  const maxPixels = 12_000_000;
  const wanted = (cssWidth / base.width) * dpr;
  const scale = Math.min(wanted, Math.sqrt(maxPixels / (base.width * base.height)));
  const viewport = page.getViewport({ scale });
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  return page.render({ canvas, viewport });
}
