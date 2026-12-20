"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { allPageSizes, destroyPdf, loadPdf, type PageSize, type PDFDocumentProxy } from "@/lib/pdf";

interface PdfState {
  doc: PDFDocumentProxy | null;
  sizes: PageSize[];
  error: unknown;
  loading: boolean;
}

/**
 * Fetch PDF bytes (cached by TanStack Query under `key`) and open them with pdf.js.
 * Also resolves every page's displayed size up front so layouts can reserve space.
 */
export function usePdf(key: readonly unknown[], fetcher: () => Promise<ArrayBuffer>, enabled = true): PdfState {
  const bytes = useQuery({
    queryKey: ["pdf", ...key],
    queryFn: fetcher,
    enabled,
    staleTime: Infinity,
    gcTime: 5 * 60_000,
  });
  const [state, setState] = useState<{ doc: PDFDocumentProxy | null; sizes: PageSize[]; error: unknown; for: ArrayBuffer | null }>({
    doc: null,
    sizes: [],
    error: null,
    for: null,
  });

  useEffect(() => {
    const data = bytes.data;
    if (!data) return;
    let cancelled = false;
    let opened: PDFDocumentProxy | null = null;
    loadPdf(data)
      .then(async (doc) => {
        opened = doc;
        const sizes = await allPageSizes(doc);
        if (cancelled) return destroyPdf(doc);
        setState({ doc, sizes, error: null, for: data });
      })
      .catch((error: unknown) => {
        if (!cancelled) setState({ doc: null, sizes: [], error, for: data });
      });
    return () => {
      cancelled = true;
      destroyPdf(opened);
    };
  }, [bytes.data]);

  const ready = state.for !== null && state.for === bytes.data;
  return {
    doc: ready ? state.doc : null,
    sizes: ready ? state.sizes : [],
    error: bytes.error ?? (ready ? state.error : null),
    loading: !bytes.error && !(ready && (state.doc || state.error)),
  };
}

/** Observe an element's content width. */
export function useElementWidth<T extends HTMLElement>() {
  const [el, setEl] = useState<T | null>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!el) return;
    let frame = 0;
    const ro = new ResizeObserver((entries) => {
      const w = Math.floor(entries[0].contentRect.width);
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setWidth(w));
    });
    ro.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
    };
  }, [el]);
  return [setEl, width] as const;
}
