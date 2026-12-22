/** Normalized box: fractions of the displayed page, origin top-left (see contracts README). */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Absolute position of a field inside its page: percentages, so zooming needs no recalculation. */
export function boxStyle(b: Box): React.CSSProperties {
  return { left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.width * 100}%`, height: `${b.height * 100}%` };
}
