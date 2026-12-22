"use client";

import { useCallback, useState } from "react";
import type { FieldType } from "@/entities/document";
import { clamp } from "@/shared/lib/utils";
import { makeField, type EditorAction } from "./editor-state";
import { defaultSize, pageAspect, toNormalized } from "./geometry";
import type { DropTarget } from "./use-editor-viewport";

/** The field type following the pointer while it is dragged from the palette. */
export interface Ghost {
  type: FieldType;
  x: number;
  y: number;
}

/** Create fields for the active recipient, by tapping a palette item or dragging it onto a page. */
export function useFieldPlacement({
  recipientId,
  pageSizes,
  pageAt,
  visiblePage,
  dispatch,
  onRecipientMissing,
  onTap,
}: {
  recipientId: number | null;
  pageSizes: { width: number; height: number }[];
  pageAt: (clientX: number, clientY: number) => DropTarget | null;
  visiblePage: () => { page: number; cx: number; cy: number } | null;
  dispatch: (a: EditorAction) => void;
  onRecipientMissing: () => void;
  /** A palette item was tapped rather than dragged. */
  onTap: () => void;
}) {
  const [ghost, setGhost] = useState<Ghost | null>(null);

  const addAt = useCallback(
    (type: FieldType, page: number, cx: number, cy: number) => {
      if (recipientId === null) {
        onRecipientMissing();
        return;
      }
      const { width, height } = defaultSize(type, pageAspect(pageSizes[page - 1]));
      dispatch({
        type: "add",
        field: makeField(type, recipientId, page, { x: cx - width / 2, y: cy - height / 2, width, height }),
      });
    },
    [recipientId, pageSizes, dispatch, onRecipientMissing],
  );

  const addToVisible = useCallback(
    (type: FieldType) => {
      const v = visiblePage();
      if (!v) return;
      addAt(type, v.page, clamp(v.cx, 0.2, 0.8), clamp(v.cy, 0.1, 0.9));
    },
    [addAt, visiblePage],
  );

  function startDrag(type: FieldType, e: React.PointerEvent) {
    if (e.button !== 0) return;
    e.preventDefault();
    const sx = e.clientX;
    const sy = e.clientY;
    let dragging = false;
    const onMove = (ev: PointerEvent) => {
      if (!dragging && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return;
      dragging = true;
      setGhost({ type, x: ev.clientX, y: ev.clientY });
    };
    const onUp = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      setGhost(null);
      if (!dragging) {
        addToVisible(type);
        onTap();
        return;
      }
      const hit = pageAt(ev.clientX, ev.clientY);
      if (!hit) return;
      const p = toNormalized(ev.clientX, ev.clientY, hit.rect);
      addAt(type, hit.page, p.x, p.y);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }

  return { ghost, addToVisible, startDrag };
}
