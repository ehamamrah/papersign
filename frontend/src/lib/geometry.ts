import type { FieldType } from "@/entities/document/types";
import { clamp } from "@/shared/lib/utils";

/** Normalized box: fractions of the displayed page, origin top-left (see contracts README). */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const round = (v: number) => Math.round(v * 1e5) / 1e5;

/** Minimum field size in CSS px at the current zoom, converted to normalized units by callers. */
export const MIN_FIELD_PX = 12;

/** Keep a normalized box inside the page (0..1) with at least the given min size. */
export function clampBox(b: Box, minW = 0.01, minH = 0.01): Box {
  const width = clamp(b.width, minW, 1);
  const height = clamp(b.height, minH, 1);
  return {
    x: round(clamp(b.x, 0, 1 - width)),
    y: round(clamp(b.y, 0, 1 - height)),
    width: round(width),
    height: round(height),
  };
}

/** Client point -> normalized coordinates relative to an element's rect (may be outside 0..1). */
export function toNormalized(clientX: number, clientY: number, rect: DOMRect) {
  return { x: (clientX - rect.left) / rect.width, y: (clientY - rect.top) / rect.height };
}

export function boxStyle(b: Box): React.CSSProperties {
  return { left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.width * 100}%`, height: `${b.height * 100}%` };
}

/** Default sizes as fractions of the page WIDTH; height is converted with the page aspect. */
const defaultSizeW: Record<FieldType, { w: number; h: number }> = {
  signature: { w: 0.26, h: 0.075 },
  initials: { w: 0.1, h: 0.055 },
  date: { w: 0.18, h: 0.036 },
  text: { w: 0.26, h: 0.036 },
  name: { w: 0.24, h: 0.036 },
  email: { w: 0.28, h: 0.036 },
  checkbox: { w: 0.032, h: 0.032 },
};

/** Normalized default size on a page with aspect = height / width. */
export function defaultSize(type: FieldType, aspect: number) {
  const s = defaultSizeW[type];
  return { width: s.w, height: Math.min(1, s.h / aspect) };
}
