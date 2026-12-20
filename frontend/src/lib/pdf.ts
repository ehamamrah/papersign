import * as pdfjs from 'pdfjs-dist'
import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

export type { PDFDocumentProxy, PDFPageProxy }

const tasks = new WeakMap<PDFDocumentProxy, { destroy(): Promise<void> }>()

export async function loadPdf(data: ArrayBuffer): Promise<PDFDocumentProxy> {
  // pdf.js transfers the buffer to the worker; pass a copy so callers can reuse theirs.
  const task = pdfjs.getDocument({ data: new Uint8Array(data.slice(0)) })
  const doc = await task.promise
  tasks.set(doc, task)
  return doc
}

/** Free the worker and memory held by a loaded document. */
export function destroyPdf(doc: PDFDocumentProxy | null | undefined) {
  if (!doc) return
  tasks.get(doc)?.destroy().catch(() => {})
  tasks.delete(doc)
}

/**
 * Page size in PDF points at scale 1. Per contract CR-001 the coordinate box is the page
 * as displayed: pdf.js's default viewport, which applies the page's own /Rotate.
 */
export function pageSize(page: PDFPageProxy): { width: number; height: number } {
  const vp = page.getViewport({ scale: 1 })
  return { width: vp.width, height: vp.height }
}

/**
 * Render a page into a canvas so that it displays at `cssWidth` CSS pixels wide,
 * at the device pixel ratio for crisp text. Returns the render task (cancellable).
 */
export function renderPage(page: PDFPageProxy, canvas: HTMLCanvasElement, cssWidth: number): RenderTask {
  const base = page.getViewport({ scale: 1 })
  const dpr = Math.min(window.devicePixelRatio || 1, 3)
  const scale = (cssWidth / base.width) * dpr
  // Cap the backing store to keep memory sane on huge pages.
  const maxPixels = 16_000_000
  const s = Math.min(scale, Math.sqrt(maxPixels / (base.width * base.height)))
  const viewport = page.getViewport({ scale: s })
  canvas.width = Math.floor(viewport.width)
  canvas.height = Math.floor(viewport.height)
  canvas.style.width = `${cssWidth}px`
  canvas.style.height = `${(cssWidth * base.height) / base.width}px`
  return page.render({ canvas, viewport })
}
