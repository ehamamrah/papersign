"use client";

import { useEffect, useRef, useState } from "react";
import { renderPage, type PageSize, type PDFDocumentProxy, type RenderTask } from "@/lib/pdf";
import { cn } from "@/shared/lib/utils";

/**
 * One PDF page: reserves its exact displayed size, renders a HiDPI canvas lazily when near the
 * viewport and re-renders (debounced) when `width` changes. Overlay children are positioned inside
 * a `relative` box with the same size as the page, so normalized geometry maps to percentages.
 */
export function PdfPage({
  doc,
  pageNumber,
  size,
  width,
  className,
  children,
  overlayRef,
  label,
}: {
  doc: PDFDocumentProxy;
  pageNumber: number;
  size: PageSize;
  /** Displayed width in CSS px */
  width: number;
  className?: string;
  children?: React.ReactNode;
  overlayRef?: (el: HTMLDivElement | null) => void;
  label?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [rendered, setRendered] = useState(false);
  const height = Math.round((width * size.height) / size.width);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => setVisible(entries.some((e) => e.isIntersecting)), {
      rootMargin: "800px 0px",
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!visible || width <= 0) return;
    let task: RenderTask | null = null;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const page = await doc.getPage(pageNumber);
      if (cancelled || !canvasRef.current) return;
      // Render offscreen first so the old bitmap stays visible until the new one is ready.
      const off = document.createElement("canvas");
      task = renderPage(page, off, width);
      try {
        await task.promise;
      } catch {
        return; // cancelled
      }
      const canvas = canvasRef.current;
      if (cancelled || !canvas) return;
      canvas.width = off.width;
      canvas.height = off.height;
      canvas.getContext("2d")?.drawImage(off, 0, 0);
      setRendered(true);
    }, rendered ? 120 : 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      task?.cancel();
    };
    // `rendered` only tunes the debounce; it must not retrigger rendering.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, pageNumber, width, visible]);

  return (
    <div
      ref={boxRef}
      className={cn("relative bg-white shadow-page", className)}
      style={{ width, height }}
      data-page={pageNumber}
      aria-label={label ?? `Page ${pageNumber}`}
      role="group"
    >
      <canvas
        ref={canvasRef}
        className={cn("absolute inset-0 size-full transition-opacity duration-200", rendered ? "opacity-100" : "opacity-0")}
        aria-hidden
      />
      {!rendered ? <div className="absolute inset-0 animate-pulse bg-slate-100/70" aria-hidden /> : null}
      <div ref={overlayRef} className="absolute inset-0">
        {children}
      </div>
    </div>
  );
}
