/** Trim transparent pixels around a canvas drawing and return a PNG data URL. */
export function trimCanvasToDataUrl(source: HTMLCanvasElement, padding = 8): string | null {
  const ctx = source.getContext('2d')
  if (!ctx) return null
  const { width, height } = source
  const data = ctx.getImageData(0, 0, width, height).data
  let top = height, left = width, right = -1, bottom = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > 8) {
        if (x < left) left = x
        if (x > right) right = x
        if (y < top) top = y
        if (y > bottom) bottom = y
      }
    }
  }
  if (right < 0) return null
  left = Math.max(0, left - padding)
  top = Math.max(0, top - padding)
  right = Math.min(width - 1, right + padding)
  bottom = Math.min(height - 1, bottom + padding)
  const out = document.createElement('canvas')
  out.width = right - left + 1
  out.height = bottom - top + 1
  out.getContext('2d')!.drawImage(source, left, top, out.width, out.height, 0, 0, out.width, out.height)
  return out.toDataURL('image/png')
}

export const SIGNATURE_FONTS = [
  { id: 'caveat', label: 'Handwritten', css: "600 1em 'Caveat'" },
  { id: 'dancing', label: 'Elegant', css: "600 1em 'Dancing Script'" },
] as const
export type SignatureFontId = (typeof SIGNATURE_FONTS)[number]['id']

/** Render typed text in a cursive font to a transparent PNG data URL. */
export async function typedSignatureToDataUrl(text: string, fontId: SignatureFontId, color = '#0f172a'): Promise<string | null> {
  const value = text.trim()
  if (!value) return null
  const family = fontId === 'dancing' ? 'Dancing Script' : 'Caveat'
  const px = 120
  const font = `600 ${px}px '${family}'`
  try {
    await document.fonts.load(font, value)
  } catch {
    /* fall back to whatever is available */
  }
  const measure = document.createElement('canvas').getContext('2d')!
  measure.font = font
  const m = measure.measureText(value)
  const w = Math.ceil(m.width + px * 0.6)
  const h = Math.ceil(px * 1.6)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')!
  ctx.font = font
  ctx.fillStyle = color
  ctx.textBaseline = 'middle'
  ctx.fillText(value, px * 0.3, h / 2)
  return trimCanvasToDataUrl(c, 6)
}
