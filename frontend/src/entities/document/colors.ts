export interface RecipientColor {
  /** border / dot */
  solid: string;
  /** translucent fill for field boxes */
  fill: string;
  /** readable text on white */
  text: string;
  /** light chip background */
  soft: string;
}

const palette: RecipientColor[] = [
  { solid: "#6366f1", fill: "rgba(99,102,241,0.12)", text: "#4338ca", soft: "#eef2ff" },
  { solid: "#10b981", fill: "rgba(16,185,129,0.13)", text: "#047857", soft: "#ecfdf5" },
  { solid: "#f59e0b", fill: "rgba(245,158,11,0.15)", text: "#b45309", soft: "#fffbeb" },
  { solid: "#f43f5e", fill: "rgba(244,63,94,0.12)", text: "#be123c", soft: "#fff1f2" },
  { solid: "#0ea5e9", fill: "rgba(14,165,233,0.13)", text: "#0369a1", soft: "#f0f9ff" },
  { solid: "#a855f7", fill: "rgba(168,85,247,0.13)", text: "#7e22ce", soft: "#faf5ff" },
  { solid: "#14b8a6", fill: "rgba(20,184,166,0.13)", text: "#0f766e", soft: "#f0fdfa" },
  { solid: "#f97316", fill: "rgba(249,115,22,0.13)", text: "#c2410c", soft: "#fff7ed" },
];

export const neutralColor: RecipientColor = { solid: "#94a3b8", fill: "rgba(148,163,184,0.14)", text: "#475569", soft: "#f1f5f9" };

export function recipientColor(index: number): RecipientColor {
  if (index < 0) return neutralColor;
  return palette[index % palette.length];
}

/** Stable color per recipient id, in list order. */
export function colorMap(recipients: { id: number }[]): Map<number, RecipientColor> {
  return new Map(recipients.map((r, i) => [r.id, recipientColor(i)]));
}
