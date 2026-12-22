import type { Box, Field, FieldInput, FieldType } from "@/entities/document";
import { clampBox } from "./geometry";

/** A field as edited locally: the API input shape plus a stable client id. */
export type EditorField = FieldInput & { localId: string; required: boolean; label: string | null };

export interface EditorState {
  fields: EditorField[];
  selectedId: string | null;
  dirty: boolean;
  /** localId -> messages from the last failed save (CR-002 keys mapped back to fields) */
  errors: Record<string, string[]>;
}

let seq = 0;
export const newLocalId = () => `f${Date.now().toString(36)}${(++seq).toString(36)}`;

export function fromServer(fields: Field[]): EditorField[] {
  return fields.map((f) => ({
    localId: `s${f.id}`,
    id: f.id,
    recipient_id: f.recipient_id,
    field_type: f.field_type,
    page: f.page,
    x: f.x,
    y: f.y,
    width: f.width,
    height: f.height,
    required: f.required,
    label: f.label,
  }));
}

export function toInput(f: EditorField): FieldInput {
  const out: FieldInput = {
    recipient_id: f.recipient_id,
    field_type: f.field_type,
    page: f.page,
    x: f.x,
    y: f.y,
    width: f.width,
    height: f.height,
    required: f.required,
    label: f.label?.trim() ? f.label.trim() : null,
  };
  if (f.id !== undefined) out.id = f.id;
  return out;
}

export type EditorAction =
  | { type: "init"; fields: EditorField[] }
  | { type: "add"; field: Omit<EditorField, "localId">; localId?: string }
  | { type: "update"; localId: string; patch: Partial<Omit<EditorField, "localId">>; track?: boolean }
  | { type: "move"; localId: string; page: number; box: Box }
  | { type: "remove"; localId: string }
  | { type: "duplicate"; localId: string }
  | { type: "select"; localId: string | null }
  | { type: "removeRecipient"; recipientId: number }
  /** `submitted` is the exact `fields` array that was sent, to detect edits made while saving. */
  | { type: "saved"; fields: EditorField[]; submitted: EditorField[] }
  | { type: "errors"; errors: Record<string, string[]> };

export const initialEditorState: EditorState = { fields: [], selectedId: null, dirty: false, errors: {} };

function withoutError(errors: Record<string, string[]>, id: string) {
  if (!(id in errors)) return errors;
  const next = { ...errors };
  delete next[id];
  return next;
}

export function editorReducer(state: EditorState, a: EditorAction): EditorState {
  switch (a.type) {
    case "init":
      return { fields: a.fields, selectedId: null, dirty: false, errors: {} };
    case "add": {
      const localId = a.localId ?? newLocalId();
      return { ...state, fields: [...state.fields, { ...a.field, localId }], selectedId: localId, dirty: true };
    }
    case "update":
      return {
        ...state,
        fields: state.fields.map((f) => (f.localId === a.localId ? { ...f, ...a.patch } : f)),
        dirty: a.track === false ? state.dirty : true,
        errors: withoutError(state.errors, a.localId),
      };
    case "move":
      return {
        ...state,
        fields: state.fields.map((f) => (f.localId === a.localId ? { ...f, page: a.page, ...clampBox(a.box) } : f)),
        dirty: true,
        errors: withoutError(state.errors, a.localId),
      };
    case "remove":
      return {
        ...state,
        fields: state.fields.filter((f) => f.localId !== a.localId),
        selectedId: state.selectedId === a.localId ? null : state.selectedId,
        dirty: true,
        errors: withoutError(state.errors, a.localId),
      };
    case "duplicate": {
      const src = state.fields.find((f) => f.localId === a.localId);
      if (!src) return state;
      const localId = newLocalId();
      const box = clampBox({ x: src.x + 0.02, y: src.y + src.height + 0.012, width: src.width, height: src.height });
      const copy: EditorField = { ...src, ...box, id: undefined, localId };
      return { ...state, fields: [...state.fields, copy], selectedId: localId, dirty: true };
    }
    case "select":
      return state.selectedId === a.localId ? state : { ...state, selectedId: a.localId };
    case "removeRecipient": {
      // The backend deletes a removed recipient's fields; mirror it locally.
      const fields = state.fields.filter((f) => f.recipient_id !== a.recipientId);
      const sel = fields.some((f) => f.localId === state.selectedId) ? state.selectedId : null;
      return { ...state, fields, selectedId: sel };
    }
    case "saved": {
      // The user changed something while the request was in flight: adopting the server's copy
      // would silently drop that edit. Keep the local fields and stay dirty; PUT /fields replaces
      // the whole set, so the next save reconciles ids (unsaved new fields are simply inserted).
      if (state.fields !== a.submitted) return { ...state, dirty: true, errors: {} };
      // Keep the selection on the same field after ids are assigned (match by order).
      const idx = state.fields.findIndex((f) => f.localId === state.selectedId);
      return { fields: a.fields, selectedId: idx >= 0 ? (a.fields[idx]?.localId ?? null) : null, dirty: false, errors: {} };
    }
    case "errors":
      return { ...state, errors: a.errors };
  }
}

export function makeField(
  type: FieldType,
  recipientId: number,
  page: number,
  box: Box,
): Omit<EditorField, "localId"> {
  return { recipient_id: recipientId, field_type: type, page, ...clampBox(box), required: true, label: null };
}

/**
 * Map CR-002 detail keys (`fields[<index>].<attr>`) from PUT /fields back to local field ids.
 * `submitted` is the array in the order it was sent.
 */
export function mapFieldErrors(details: Record<string, string[]>, submitted: EditorField[]) {
  const byField: Record<string, string[]> = {};
  const general: string[] = [];
  for (const [key, msgs] of Object.entries(details)) {
    const m = key.match(/^fields\[(\d+)\](?:\.(\w+))?$/);
    const f = m ? submitted[Number(m[1])] : undefined;
    if (f) {
      const attr = m?.[2] ? m[2].replace(/_/g, " ") : null;
      byField[f.localId] = [...(byField[f.localId] ?? []), ...msgs.map((x) => (attr ? `${attr} ${x}` : x))];
    } else {
      general.push(...msgs.map((x) => (key === "base" || key === "fields" ? x : `${key.replace(/_/g, " ")} ${x}`)));
    }
  }
  return { byField, general };
}

/** Recipient id -> number of fields. Recipients without fields are absent. */
export function fieldCountsByRecipient(fields: EditorField[]): Map<number, number> {
  const counts = new Map<number, number>();
  for (const f of fields) counts.set(f.recipient_id, (counts.get(f.recipient_id) ?? 0) + 1);
  return counts;
}
