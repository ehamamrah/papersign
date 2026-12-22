import { Check } from "lucide-react";
import { FieldIcon } from "../editor/field-meta";
import type { Field } from "@/entities/document/types";
import type { RecipientColor } from "@/lib/colors";
import { fieldTypeLabel } from "@/lib/format";
import { boxStyle } from "@/lib/geometry";

/** Read-only rendering of a field on a page: the submitted value, or a placeholder if not yet signed. */
export function FieldValue({ field, color, pageHeightPx }: { field: Field; color: RecipientColor; pageHeightPx: number }) {
  const hPx = field.height * pageHeightPx;
  const fontPx = Math.max(8, Math.min(16, hPx * 0.6));
  const v = field.value;

  if (v === null || v === "") {
    return (
      <div
        className="absolute flex items-center gap-1 overflow-hidden rounded-[4px] border border-dashed px-1"
        style={{ ...boxStyle(field), borderColor: color.solid, background: color.fill, color: color.text, fontSize: Math.min(fontPx, 12) }}
        title={`${fieldTypeLabel[field.field_type]} · not signed yet`}
      >
        {field.field_type !== "checkbox" ? (
          <>
            {hPx > 18 ? <FieldIcon type={field.field_type} className="size-[1.1em] shrink-0" /> : null}
            <span className="truncate">{field.label || fieldTypeLabel[field.field_type]}</span>
          </>
        ) : null}
      </div>
    );
  }

  if (field.field_type === "signature" || field.field_type === "initials") {
    return (
      <div className="absolute" style={boxStyle(field)}>
        {/* eslint-disable-next-line @next/next/no-img-element -- data URL from the API */}
        <img src={v} alt={`${fieldTypeLabel[field.field_type]}`} className="size-full object-contain object-left" />
      </div>
    );
  }

  if (field.field_type === "checkbox") {
    return (
      <div
        className="absolute flex items-center justify-center rounded-[3px] border border-slate-700"
        style={boxStyle(field)}
        aria-label={v === "true" ? "Checked" : "Unchecked"}
      >
        {v === "true" ? <Check className="size-[85%] text-slate-900" strokeWidth={3} /> : null}
      </div>
    );
  }

  return (
    <div
      className="absolute flex items-center overflow-hidden leading-none whitespace-nowrap text-slate-900"
      style={{ ...boxStyle(field), fontSize: fontPx, fontFamily: "Helvetica, Arial, sans-serif" }}
    >
      <span className="truncate">{v}</span>
    </div>
  );
}
