"use client";

import { useCallback, useRef, useState } from "react";
import { useElementWidth } from "@/shared/lib/use-element-width";
import { clamp } from "@/shared/lib/utils";

/** A page under the pointer and where it is on screen. */
export interface DropTarget {
  page: number;
  rect: DOMRect;
}

/** Zoom, displayed page width, and hit-testing of the pages currently on screen. */
export function useEditorViewport() {
  const [zoom, setZoom] = useState(1);
  const [observe, containerWidth] = useElementWidth<HTMLDivElement>();
  const scroller = useRef<HTMLDivElement | null>(null);
  const overlays = useRef(new Map<number, HTMLDivElement>());

  const setScroller = useCallback(
    (el: HTMLDivElement | null) => {
      scroller.current = el;
      observe(el);
    },
    [observe],
  );

  const setOverlay = useCallback((page: number, el: HTMLDivElement | null) => {
    if (el) overlays.current.set(page, el);
    else overlays.current.delete(page);
  }, []);

  const pageAt = useCallback((x: number, y: number): DropTarget | null => {
    for (const [page, el] of overlays.current) {
      const rect = el.getBoundingClientRect();
      if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) return { page, rect };
    }
    return null;
  }, []);

  /** Page with the largest visible area, and the center of its visible part (normalized). */
  const visiblePage = useCallback(() => {
    const view = scroller.current?.getBoundingClientRect();
    let best: { page: number; area: number; cx: number; cy: number } | null = null;
    for (const [page, el] of overlays.current) {
      const r = el.getBoundingClientRect();
      if (!view) break;
      const top = Math.max(r.top, view.top);
      const bottom = Math.min(r.bottom, view.bottom);
      const left = Math.max(r.left, view.left);
      const right = Math.min(r.right, view.right);
      const area = Math.max(0, bottom - top) * Math.max(0, right - left);
      if (!best || area > best.area) {
        best = { page, area, cx: ((left + right) / 2 - r.left) / r.width, cy: ((top + bottom) / 2 - r.top) / r.height };
      }
    }
    return best;
  }, []);

  const fitWidth = clamp(containerWidth - (containerWidth < 640 ? 24 : 64), 260, 920);

  return {
    zoom,
    setZoom,
    /** False until the scroll container has been measured */
    measured: containerWidth > 0,
    fitWidth,
    pageWidth: Math.round(fitWidth * zoom),
    setScroller,
    setOverlay,
    pageAt,
    visiblePage,
  };
}
