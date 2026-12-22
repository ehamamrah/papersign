"use client";

import { MousePointerClick, Users } from "lucide-react";
import type { FieldType, RecipientColor } from "@/entities/document";
import { FieldPalette } from "./field-palette";

/** Desktop left column: recipients (children) above the field palette. */
export function EditorSidebar({
  activeName,
  color,
  onDragStart,
  onAdd,
  children,
}: {
  /** Recipient new fields belong to; undefined while there is none */
  activeName: string | undefined;
  color: RecipientColor;
  onDragStart: (type: FieldType, e: React.PointerEvent) => void;
  onAdd: (type: FieldType) => void;
  children: React.ReactNode;
}) {
  return (
    <aside className="hidden w-64 shrink-0 flex-col overflow-y-auto border-r border-slate-200 bg-slate-50 scrollbar-thin lg:flex xl:w-72">
      <section className="border-b border-slate-200/80 p-4">
        <h2 className="mb-3 flex items-center gap-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">
          <Users className="size-3.5" /> Recipients
        </h2>
        {children}
      </section>
      <section className="p-4">
        <h2 className="mb-1 flex items-center gap-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">
          <MousePointerClick className="size-3.5" /> Fields
        </h2>
        <p className="mb-3 text-xs text-slate-500">
          {activeName ? (
            <>
              Drag onto the page for <span className="font-medium" style={{ color: color.text }}>{activeName}</span>
            </>
          ) : (
            "Add a recipient to start placing fields"
          )}
        </p>
        <FieldPalette color={color} disabled={activeName === undefined} onPointerDownItem={onDragStart} onAdd={onAdd} />
      </section>
    </aside>
  );
}
