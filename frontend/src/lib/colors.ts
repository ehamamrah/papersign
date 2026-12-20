export interface RecipientColor {
  name: string
  /** solid color for borders/dots */
  solid: string
  /** translucent fill */
  fill: string
  /** text on light background */
  text: string
  /** light chip background */
  soft: string
}

const palette: RecipientColor[] = [
  { name: 'indigo', solid: '#6366f1', fill: 'rgba(99,102,241,0.14)', text: '#4338ca', soft: '#eef2ff' },
  { name: 'emerald', solid: '#10b981', fill: 'rgba(16,185,129,0.15)', text: '#047857', soft: '#ecfdf5' },
  { name: 'amber', solid: '#f59e0b', fill: 'rgba(245,158,11,0.16)', text: '#b45309', soft: '#fffbeb' },
  { name: 'rose', solid: '#f43f5e', fill: 'rgba(244,63,94,0.14)', text: '#be123c', soft: '#fff1f2' },
  { name: 'sky', solid: '#0ea5e9', fill: 'rgba(14,165,233,0.15)', text: '#0369a1', soft: '#f0f9ff' },
  { name: 'violet', solid: '#8b5cf6', fill: 'rgba(139,92,246,0.15)', text: '#6d28d9', soft: '#f5f3ff' },
  { name: 'teal', solid: '#14b8a6', fill: 'rgba(20,184,166,0.15)', text: '#0f766e', soft: '#f0fdfa' },
  { name: 'orange', solid: '#f97316', fill: 'rgba(249,115,22,0.15)', text: '#c2410c', soft: '#fff7ed' },
]

export function recipientColor(index: number): RecipientColor {
  return palette[((index % palette.length) + palette.length) % palette.length]
}

/** Stable color map by recipient id, in list order. */
export function colorMap(recipients: { id: number }[]): Map<number, RecipientColor> {
  return new Map(recipients.map((r, i) => [r.id, recipientColor(i)]))
}

const avatarHues = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#f43f5e', '#8b5cf6', '#14b8a6', '#f97316']
export function avatarColor(seed: string): string {
  let h = 0
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return avatarHues[h % avatarHues.length]
}
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return '?'
  return ((parts[0][0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase()
}
