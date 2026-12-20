export interface Box {
  x: number
  y: number
  width: number
  height: number
}

export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))
const round = (v: number) => Math.round(v * 1e5) / 1e5

/** Keep a normalized box fully inside the page (0..1) with at least the given min size. */
export function clampBox(b: Box, minW = 0.01, minH = 0.01): Box {
  const width = clamp(b.width, minW, 1)
  const height = clamp(b.height, minH, 1)
  return {
    x: round(clamp(b.x, 0, 1 - width)),
    y: round(clamp(b.y, 0, 1 - height)),
    width: round(width),
    height: round(height),
  }
}

/** Convert a client point to normalized coordinates of a page element. */
export function toNormalized(clientX: number, clientY: number, rect: DOMRect) {
  return { x: (clientX - rect.left) / rect.width, y: (clientY - rect.top) / rect.height }
}

/** CSS positioning for a normalized box inside a relatively positioned page wrapper. */
export function boxStyle(b: Box) {
  return {
    left: `${b.x * 100}%`,
    top: `${b.y * 100}%`,
    width: `${b.width * 100}%`,
    height: `${b.height * 100}%`,
  }
}
