"use client";

import { useState } from "react";
import { Button } from "@/shared/ui/button";
import { Dialog } from "@/shared/ui/dialog";
import type { Field } from "@/entities/document/types";
import { fieldTypeLabel } from "@/lib/format";

/** Phone-friendly editor for text/name/email/date fields: 16px+ input avoids iOS zoom. */
export function FieldSheet({
  field,
  value,
  onSave,
  onClose,
}: {
  field: Field;
  value: string;
  onSave: (v: string) => void;
  onClose: () => void;
}) {
  const [v, setV] = useState(value);
  const type = field.field_type === "date" ? "date" : field.field_type === "email" ? "email" : "text";
  const title = field.label || fieldTypeLabel[field.field_type];

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      variant="sheet"
      title={title}
      description={field.required ? "Required" : "Optional"}
      footer={
        <Button size="lg" className="w-full sm:w-auto" onClick={() => onSave(v.trim())}>
          Done
        </Button>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSave(v.trim());
        }}
      >
        <input
          autoFocus
          type={type}
          value={v}
          onChange={(e) => setV(e.target.value)}
          maxLength={1000}
          inputMode={type === "email" ? "email" : undefined}
          autoComplete={field.field_type === "name" ? "name" : field.field_type === "email" ? "email" : "off"}
          enterKeyHint="done"
          aria-label={title}
          className="h-13 w-full rounded-xl border border-slate-200 bg-white px-4 text-[17px] text-slate-900 shadow-xs focus:border-brand-500 focus:ring-4 focus:ring-brand-500/15 focus:outline-none"
        />
      </form>
    </Dialog>
  );
}
