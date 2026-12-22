"use client";

import { Pencil, Trash2 } from "lucide-react";
import type { Recipient, RecipientColor } from "@/entities/document";
import { plural } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

/** One selectable recipient; the active one owns newly placed fields. */
export function RecipientItem({
  recipient,
  color,
  active,
  fieldCount,
  showOrder,
  onSelect,
  onEdit,
  onRemove,
}: {
  recipient: Pick<Recipient, "name" | "email" | "signing_order">;
  color: RecipientColor;
  active: boolean;
  fieldCount: number;
  showOrder: boolean;
  onSelect: () => void;
  onEdit: () => void;
  onRemove: () => void;
}) {
  return (
    <div
      role="radio"
      aria-checked={active}
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onSelect()}
      className={cn(
        "group flex cursor-pointer items-center gap-2.5 rounded-xl border p-2 pl-2.5 transition-all",
        active ? "border-transparent bg-white shadow-card" : "border-transparent hover:bg-white/70",
      )}
      style={active ? { boxShadow: `0 0 0 1.5px ${color.solid}, var(--shadow-card)` } : undefined}
    >
      {showOrder ? (
        <span
          className="flex size-6 shrink-0 items-center justify-center rounded-md text-xs font-semibold tabular-nums"
          style={{ background: color.soft, color: color.text }}
          title="Signing order"
        >
          {recipient.signing_order}
        </span>
      ) : (
        <span className="size-3 shrink-0 rounded-full ring-4" style={{ background: color.solid, ["--tw-ring-color" as string]: color.soft }} />
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-slate-900">{recipient.name}</span>
        <span className="block truncate text-xs text-slate-500">
          {fieldCount ? plural(fieldCount, "field") : <span className="text-amber-600">No fields yet</span>} · {recipient.email}
        </span>
      </span>
      <span className="flex shrink-0 opacity-100 transition-opacity lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onEdit();
          }}
          className="flex size-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          aria-label={`Edit ${recipient.name}`}
        >
          <Pencil className="size-3.5" />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          className="flex size-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
          aria-label={`Remove ${recipient.name}`}
        >
          <Trash2 className="size-3.5" />
        </button>
      </span>
    </div>
  );
}
