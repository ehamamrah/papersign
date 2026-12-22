"use client";

import { Check, Signature } from "lucide-react";
import { FieldIcon } from "../editor/field-meta";
import type { Field } from "@/entities/document/types";
import { fieldTypeLabel } from "@/lib/format";
import { boxStyle } from "@/lib/geometry";
import { cn } from "@/shared/lib/utils";

export function isFilled(field: Field, value: string | undefined) {
  if (!value) return false;
  if (field.field_type === "checkbox") return value === "true";
  return value.trim().length > 0;
}


/**
 * A field overlay on the signing page. The visible box keeps the exact geometry; an invisible
 * ::before extends the hit area to at least 44×44px for touch.
 */
export function SignField({
  field,
  value,
  pageHeightPx,
  pageWidthPx,
  inline,
  invalid,
  highlighted,
  onActivate,
  onChange,
}: {
  field: Field;
  value: string | undefined;
  pageHeightPx: number;
  pageWidthPx: number;
  /** Render text-like fields as inline inputs (large screens with a fine pointer). */
  inline: boolean;
  invalid?: boolean;
  highlighted?: boolean;
  onActivate: () => void;
  onChange: (v: string) => void;
}) {
  const filled = isFilled(field, value);
  const hPx = field.height * pageHeightPx;
  const wPx = field.width * pageWidthPx;
  const fontPx = Math.max(8, Math.min(18, hPx * 0.62));
  const label = field.label || fieldTypeLabel[field.field_type];
  const textLike = field.field_type === "text" || field.field_type === "name" || field.field_type === "email" || field.field_type === "date";

  const frame = cn(
    "absolute rounded-[4px] transition-[background-color,border-color,box-shadow] duration-200",
    "before:absolute before:top-1/2 before:left-1/2 before:h-11 before:min-h-full before:w-11 before:min-w-full before:-translate-x-1/2 before:-translate-y-1/2 before:content-['']",
    invalid
      ? "border-2 border-rose-500 bg-rose-50/80"
      : filled
        ? "border border-transparent hover:border-brand-300 hover:bg-brand-50/30"
        : field.required
          ? "border-[1.5px] border-amber-400 bg-amber-100/75 hover:bg-amber-100"
          : "border-[1.5px] border-dashed border-brand-300 bg-brand-50/60 hover:bg-brand-50",
    highlighted && "z-10 animate-pulse-ring",
  );

  if (inline && textLike) {
    return (
      <label className={cn(frame, "flex items-center")} style={boxStyle(field)} data-sign-field={field.id}>
        <span className="sr-only">{label}</span>
        <input
          type={field.field_type === "date" ? "date" : field.field_type === "email" ? "email" : "text"}
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value)}
          onFocus={onActivate}
          maxLength={1000}
          placeholder={field.field_type === "date" ? undefined : label}
          aria-invalid={invalid || undefined}
          className="relative size-full min-w-0 bg-transparent px-1 text-slate-900 placeholder:text-amber-800/60 focus:outline-none"
          style={{ fontSize: fontPx, fontFamily: "Helvetica, Arial, sans-serif" }}
        />
      </label>
    );
  }

  let content: React.ReactNode;
  if (field.field_type === "checkbox") {
    content = (
      <>
        {filled ? <Check className="relative m-auto size-[85%] text-slate-900" strokeWidth={3} /> : null}
        {field.label ? (
          <span className="pointer-events-none absolute top-1/2 left-full ml-1.5 -translate-y-1/2 rounded bg-white/90 px-1 text-[11px] leading-tight font-medium whitespace-nowrap text-slate-700 shadow-xs">
            {field.label}
            {field.required ? <span className="text-amber-600"> *</span> : null}
          </span>
        ) : null}
      </>
    );
  } else if ((field.field_type === "signature" || field.field_type === "initials") && filled) {
    // eslint-disable-next-line @next/next/no-img-element -- data URL produced in the browser
    content = <img src={value} alt="" className="relative size-full object-contain object-left" />;
  } else if (filled) {
    content = (
      <span
        className="relative truncate px-1 leading-none text-slate-900"
        style={{ fontSize: fontPx, fontFamily: "Helvetica, Arial, sans-serif" }}
      >
        {value}
      </span>
    );
  } else {
    const isSig = field.field_type === "signature" || field.field_type === "initials";
    content = (
      <span
        className={cn("relative flex min-w-0 items-center gap-1 px-1 font-semibold", field.required ? "text-amber-900" : "text-brand-700")}
        style={{ fontSize: Math.max(9, Math.min(14, hPx * 0.42)) }}
      >
        {hPx >= 16 && wPx >= 56 ? (
          isSig ? <Signature className="size-[1.2em] shrink-0" /> : <FieldIcon type={field.field_type} className="size-[1.1em] shrink-0" />
        ) : null}
        <span className="truncate">{isSig ? (field.field_type === "signature" ? "Sign" : "Initial") : label}</span>
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={onActivate}
      data-sign-field={field.id}
      aria-label={`${label}${field.required ? ", required" : ""}${filled ? ", completed" : ""}${invalid ? ", needs attention" : ""}`}
      aria-pressed={field.field_type === "checkbox" ? filled : undefined}
      className={cn(frame, "flex items-center overflow-visible")}
      style={boxStyle(field)}
    >
      {content}
    </button>
  );
}
