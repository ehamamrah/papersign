/** Trim transparent pixels around a drawing and return a PNG data URL (null when empty). */
export function trimCanvasToDataUrl(source: HTMLCanvasElement, padding = 8): string | null {
  const ctx = source.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  const { width, height } = source;
  if (!width || !height) return null;
  const data = ctx.getImageData(0, 0, width, height).data;
  let top = height;
  let left = width;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > 8) {
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
    }
  }
  if (right < 0) return null;
  left = Math.max(0, left - padding);
  top = Math.max(0, top - padding);
  right = Math.min(width - 1, right + padding);
  bottom = Math.min(height - 1, bottom + padding);
  const out = document.createElement("canvas");
  out.width = right - left + 1;
  out.height = bottom - top + 1;
  out.getContext("2d")!.drawImage(source, left, top, out.width, out.height, 0, 0, out.width, out.height);
  return out.toDataURL("image/png");
}

export const SIGNATURE_FONTS = [
  { id: "caveat", label: "Handwritten", family: "var(--font-caveat)", canvasFamily: "Caveat" },
  { id: "dancing", label: "Elegant", family: "var(--font-dancing)", canvasFamily: "Dancing Script" },
] as const;
export type SignatureFontId = (typeof SIGNATURE_FONTS)[number]["id"];

/** Resolve the actual font-family name next/font assigned to a CSS variable (it may be hashed). */
function resolvedFamily(cssVar: string, fallback: string): string {
  if (typeof document === "undefined") return fallback;
  const name = cssVar.match(/var\((--[\w-]+)\)/)?.[1];
  const v = name ? getComputedStyle(document.documentElement).getPropertyValue(name).trim() : "";
  return v || `'${fallback}'`;
}

/** Render typed text in a script font to a transparent PNG data URL. */
export async function typedSignatureToDataUrl(text: string, fontId: SignatureFontId, color = "#0f172a"): Promise<string | null> {
  const value = text.trim();
  if (!value) return null;
  const f = SIGNATURE_FONTS.find((x) => x.id === fontId) ?? SIGNATURE_FONTS[0];
  const family = resolvedFamily(f.family, f.canvasFamily);
  const px = 120;
  const font = `600 ${px}px ${family}`;
  try {
    await document.fonts.load(font, value);
  } catch {
    /* fall back to whatever is available */
  }
  const measure = document.createElement("canvas").getContext("2d")!;
  measure.font = font;
  const w = Math.ceil(measure.measureText(value).width + px * 0.8);
  const h = Math.ceil(px * 1.7);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textBaseline = "middle";
  ctx.fillText(value, px * 0.4, h / 2);
  return trimCanvasToDataUrl(c, 6);
}

export function initialsFromName(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("")
    .slice(0, 4);
}
