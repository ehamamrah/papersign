"use client";

import { Copy, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import type { RecipientColor } from "@/lib/colors";
import { fieldTypeLabel } from "@/lib/format";
import { boxStyle, clampBox, MIN_FIELD_PX, toNormalized, type Box } from "@/lib/geometry";
import { cn } from "@/shared/lib/utils";
import type { EditorField } from "./editor-state";
import { FieldIcon } from "./field-meta";

export interface DropTarget {
  page: number;
  rect: DOMRect;
}

interface DragState {
  mode: "move" | "resize";
  pointerId: number;
  startX: number;
  startY: number;
  start: Box;
  rect: DOMRect;
  /** pointer offset inside the box, normalized to the page */
  grab: { x: number; y: number };
  moved: boolean;
}

export function FieldBox({
  field,
  color,
  recipientName,
  selected,
  invalid,
  pageHeightPx,
  pageWidthPx,
  pageAt,
  onSelect,
  onCommit,
  onDuplicate,
  onDelete,
}: {
  field: EditorField;
  color: RecipientColor;
  recipientName?: string;
  selected: boolean;
  invalid?: boolean;
  pageWidthPx: number;
  pageHeightPx: number;
  /** Hit-test the page under a client point (for moving fields across pages). */
  pageAt: (clientX: number, clientY: number) => DropTarget | null;
  onSelect: () => void;
  onCommit: (page: number, box: Box) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<DragState | null>(null);
  const [live, setLiveState] = useState<Box | null>(null);
  // Latest live box, readable synchronously on pointerup (state may lag behind fast pointer moves).
  const liveRef = useRef<Box | null>(null);
  const setLive = (b: Box | null) => {
    liveRef.current = b;
    setLiveState(b);
  };

  const box: Box = live ?? { x: field.x, y: field.y, width: field.width, height: field.height };
  const hPx = box.height * pageHeightPx;
  const wPx = box.width * pageWidthPx;
  const minW = MIN_FIELD_PX / pageWidthPx;
  const minH = MIN_FIELD_PX / pageHeightPx;

  function begin(e: React.PointerEvent, mode: DragState["mode"]) {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    onSelect();
    const rect = ref.current?.parentElement?.getBoundingClientRect();
    if (!rect) return;
    const p = toNormalized(e.clientX, e.clientY, rect);
    drag.current = {
      mode,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      start: { x: field.x, y: field.y, width: field.width, height: field.height },
      rect,
      grab: { x: p.x - field.x, y: p.y - field.y },
      moved: false,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }

  function move(e: React.PointerEvent) {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < 3) return;
    d.moved = true;
    const dx = (e.clientX - d.startX) / d.rect.width;
    const dy = (e.clientY - d.startY) / d.rect.height;
    if (d.mode === "move") {
      setLive(clampBox({ ...d.start, x: d.start.x + dx, y: d.start.y + dy }, minW, minH));
    } else {
      const width = Math.min(Math.max(minW, d.start.width + dx), 1 - d.start.x);
      const height = Math.min(Math.max(minH, d.start.height + dy), 1 - d.start.y);
      setLive(clampBox({ ...d.start, width, height }, minW, minH));
    }
  }

  function end(e: React.PointerEvent) {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    drag.current = null;
    const final = liveRef.current;
    setLive(null);
    if (!d.moved || !final) return;
    if (d.mode === "move") {
      const target = pageAt(e.clientX, e.clientY);
      if (target && target.page !== field.page) {
        const p = toNormalized(e.clientX, e.clientY, target.rect);
        onCommit(target.page, { ...final, x: p.x - d.grab.x, y: p.y - d.grab.y });
        return;
      }
    }
    onCommit(field.page, final);
  }

  const label = field.label?.trim() || fieldTypeLabel[field.field_type];
  const tiny = hPx < 22 || wPx < 44;
  const fontPx = Math.max(9, Math.min(14, hPx * 0.42));

  return (
    <div
      ref={ref}
      role="button"
      tabIndex={0}
      aria-label={`${fieldTypeLabel[field.field_type]} field${recipientName ? ` for ${recipientName}` : ""}, page ${field.page}`}
      aria-pressed={selected}
      data-field={field.localId}
      onPointerDown={(e) => begin(e, "move")}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onFocus={onSelect}
      className={cn(
        "group absolute touch-none rounded-[5px] border-[1.5px] outline-none select-none",
        live ? "cursor-grabbing shadow-raised" : "cursor-grab",
        selected ? "z-20" : "z-10 hover:z-20",
      )}
      style={{
        ...boxStyle(box),
        borderColor: invalid ? "#e11d48" : color.solid,
        background: `linear-gradient(${color.fill}, ${color.fill}), rgba(255,255,255,0.88)`,
        boxShadow: selected ? `0 0 0 3px ${invalid ? "rgba(225,29,72,.25)" : color.fill.replace(/[\d.]+\)$/, "0.35)")}` : undefined,
      }}
    >
      <div
        className="flex size-full items-center gap-1 overflow-hidden px-1.5 font-medium"
        style={{ color: color.text, fontSize: fontPx }}
      >
        {field.field_type === "checkbox" ? (
          <FieldIcon type="checkbox" className="m-auto size-[70%] max-h-5 max-w-5 shrink-0" />
        ) : (
          <>
            {!tiny ? <FieldIcon type={field.field_type} className="size-[1.15em] shrink-0" /> : null}
            <span className="truncate leading-none">{label}</span>
            {field.required && !tiny ? <span className="ml-auto pl-0.5 leading-none opacity-70">*</span> : null}
          </>
        )}
      </div>

      {selected ? (
        <>
          <div
            className={cn("absolute -top-10 right-0 flex items-center gap-0.5 rounded-lg border border-slate-200 bg-white p-0.5 shadow-raised", live && "invisible")}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={onDuplicate}
              className="flex size-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              aria-label="Duplicate field"
              title="Duplicate (⌘D)"
            >
              <Copy className="size-4" />
            </button>
            <button
              type="button"
              onClick={onDelete}
              className="flex size-8 items-center justify-center rounded-md text-slate-500 hover:bg-rose-50 hover:text-rose-600"
              aria-label="Delete field"
              title="Delete (Del)"
            >
              <Trash2 className="size-4" />
            </button>
          </div>
          <span
            role="presentation"
            onPointerDown={(e) => begin(e, "resize")}
            onPointerMove={move}
            onPointerUp={end}
            onPointerCancel={end}
            className="absolute -right-2.5 -bottom-2.5 flex size-5 cursor-nwse-resize touch-none items-center justify-center"
          >
            <span className="size-3 rounded-full border-2 border-white shadow" style={{ background: color.solid }} />
          </span>
        </>
      ) : null}
    </div>
  );
}
