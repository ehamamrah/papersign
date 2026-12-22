"use client";

import { useEffect } from "react";
import { useLatest } from "@/shared/lib/hooks";
import type { EditorAction, EditorField, EditorState } from "./editor-state";
import { pageAspect } from "./geometry";

/** Ctrl/Cmd+S saves; with a field selected: Delete, Escape, Ctrl/Cmd+D and arrow-key nudging. */
export function useEditorShortcuts({
  stateRef,
  selected,
  pageWidth,
  pageSizes,
  dispatch,
  save,
}: {
  stateRef: React.RefObject<EditorState>;
  selected: EditorField | null;
  pageWidth: number;
  pageSizes: { width: number; height: number }[];
  dispatch: (a: EditorAction) => void;
  save: () => Promise<boolean>;
}) {
  const selectedRef = useLatest(selected);
  const pageWidthRef = useLatest(pageWidth);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (stateRef.current.dirty) void save();
        return;
      }
      const t = e.target as HTMLElement | null;
      if (t && (t.closest("input, textarea, select, [contenteditable=true]") || t.closest("[role=dialog]"))) return;
      const f = selectedRef.current;
      if (!f) return;
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        dispatch({ type: "remove", localId: f.localId });
      } else if (e.key === "Escape") {
        dispatch({ type: "select", localId: null });
      } else if (mod && e.key.toLowerCase() === "d") {
        e.preventDefault();
        dispatch({ type: "duplicate", localId: f.localId });
      } else if (e.key.startsWith("Arrow")) {
        e.preventDefault();
        const step = (e.shiftKey ? 10 : 1) / Math.max(1, pageWidthRef.current);
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        // dy is in page-width units: convert it to page-height units via the aspect.
        const aspect = pageAspect(pageSizes[f.page - 1]);
        dispatch({
          type: "move",
          localId: f.localId,
          page: f.page,
          box: { x: f.x + dx, y: f.y + dy / aspect, width: f.width, height: f.height },
        });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save, dispatch, stateRef, selectedRef, pageWidthRef, pageSizes]);
}
