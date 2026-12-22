import { FieldIcon, fieldTypeLabel, type RecipientColor } from "@/entities/document";
import type { Ghost } from "../model/use-field-placement";

/** Follows the pointer while a field is dragged from the palette. */
export function DragGhost({ ghost, color }: { ghost: Ghost; color: RecipientColor }) {
  return (
    <div
      className="pointer-events-none fixed z-[70] flex -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 rounded-md border-[1.5px] px-2.5 py-1.5 text-xs font-medium shadow-overlay"
      style={{ left: ghost.x, top: ghost.y, borderColor: color.solid, background: "white", color: color.text }}
    >
      <FieldIcon type={ghost.type} className="size-3.5" />
      {fieldTypeLabel[ghost.type]}
    </div>
  );
}
