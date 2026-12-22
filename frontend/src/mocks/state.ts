import { seed } from "./seed";
import type { State } from "./types";

const KEY = "papersign.mock.v2";

/** Uploaded PDFs by document id; lost on reload. */
export const uploads = new Map<number, ArrayBuffer>();

function load(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as State;
  } catch {
    /* ignore */
  }
  return seed();
}

let state: State | null = null;
/** The current state, loaded from localStorage on first use. */
export const S = () => (state ??= load());

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(S()));
  } catch {
    /* ignore */
  }
}
export const nextId = () => ++S().seq;
