"use client";

import { FIELD_TYPES, FieldIcon, type FieldType, fieldTypeLabel, type RecipientColor } from "@/entities/document";
import { cn } from "@/shared/lib/utils";

const fieldHint: Record<FieldType, string> = {
  signature: "Drawn or typed signature",
  initials: "Signer's initials",
  date: "Pre-filled with the signing date",
  text: "Free text the signer types",
  checkbox: "Tick box",
  name: "Pre-filled with the signer's name",
  email: "Pre-filled with the signer's email",
};

export function FieldPalette({
  color,
  disabled,
  onPointerDownItem,
  onAdd,
  compact,
}: {
  color: RecipientColor;
  disabled?: boolean;
  /** Start a drag from the palette (desktop and touch). */
  onPointerDownItem?: (type: FieldType, e: React.PointerEvent) => void;
  /** Keyboard / tap: add to the current page. */
  onAdd: (type: FieldType) => void;
  compact?: boolean;
}) {
  return (
    <div className={cn("grid gap-1.5", compact ? "grid-cols-2" : "grid-cols-1")}>
      {FIELD_TYPES.map((t) => (
        <button
          key={t}
          type="button"
          disabled={disabled}
          title={fieldHint[t]}
          onPointerDown={onPointerDownItem ? (e) => !disabled && onPointerDownItem(t, e) : undefined}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onAdd(t);
            }
          }}
          onClick={onPointerDownItem ? undefined : () => onAdd(t)}
          className={cn(
            "group flex h-11 items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-2.5 text-left text-sm font-medium text-slate-700 shadow-xs transition-all select-none disabled:cursor-not-allowed disabled:opacity-50",
            onPointerDownItem && "cursor-grab touch-none active:cursor-grabbing",
            "enabled:hover:-translate-y-px enabled:hover:border-slate-300 enabled:hover:shadow-card",
          )}
        >
          <span
            className="flex size-7 shrink-0 items-center justify-center rounded-lg"
            style={{ background: color.soft, color: color.text }}
          >
            <FieldIcon type={t} className="size-4" />
          </span>
          <span className="truncate">{fieldTypeLabel[t]}</span>
        </button>
      ))}
    </div>
  );
}
