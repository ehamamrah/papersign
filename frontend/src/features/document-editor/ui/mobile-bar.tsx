"use client";

import { Copy, Plus, Settings2, Trash2, Users } from "lucide-react";
import { FieldIcon, fieldTypeLabel, type RecipientColor } from "@/entities/document";
import { Button } from "@/shared/ui/button";
import type { EditorField } from "../model/editor-state";

/** Bottom bar below `lg`: actions for the selected field, or entry points to the sheets. */
export function MobileBar({
  selected,
  color,
  recipientCount,
  onSettings,
  onDuplicate,
  onDelete,
  onRecipients,
  onAddField,
}: {
  selected: Pick<EditorField, "field_type" | "label"> | null;
  /** Color of the selected field's recipient */
  color: RecipientColor | undefined;
  recipientCount: number;
  onSettings: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onRecipients: () => void;
  onAddField: () => void;
}) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur lg:hidden">
      {selected ? (
        <div className="flex items-center gap-2">
          <span
            className="flex size-10 shrink-0 items-center justify-center rounded-xl"
            style={{ background: color?.soft, color: color?.text }}
          >
            <FieldIcon type={selected.field_type} className="size-5" />
          </span>
          <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-800">
            {selected.label || fieldTypeLabel[selected.field_type]}
          </span>
          <Button variant="outline" size="icon" aria-label="Field settings" onClick={onSettings}>
            <Settings2 className="size-5" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label="Duplicate field"
            onClick={onDuplicate}
          >
            <Copy className="size-5" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label="Delete field"
            className="text-rose-600"
            onClick={onDelete}
          >
            <Trash2 className="size-5" />
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" size="lg" onClick={onRecipients}>
            <Users /> Recipients
            <span className="rounded-md bg-slate-100 px-1.5 text-xs text-slate-600">{recipientCount}</span>
          </Button>
          <Button size="lg" onClick={onAddField}>
            <Plus /> Add field
          </Button>
        </div>
      )}
    </div>
  );
}
