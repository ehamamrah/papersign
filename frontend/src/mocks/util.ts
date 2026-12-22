export const now = () => new Date().toISOString();
export const ago = (mins: number) => new Date(Date.now() - mins * 60_000).toISOString();
export const origin = () => (typeof location !== "undefined" ? location.origin : "http://localhost:3000");
export const delay = (ms = 220) => new Promise((r) => setTimeout(r, ms));

export function validEmail(v: unknown) {
  return typeof v === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
}
