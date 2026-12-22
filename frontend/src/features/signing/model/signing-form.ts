import type { Field } from "@/entities/document";
import { todayISO } from "@/shared/lib/format";
import type { SigningFieldValue, SigningSession } from "../types";

/** Field id -> value as sent to the API (PNG data URL, text, date, "true"/"false"). */
export type Values = Record<number, string>;
/** Keyed like the API's error details (CR-002): `fields.<id>` and `consent`. */
export type Errors = Record<string, string>;

export const fieldKey = (id: number) => `fields.${id}`;

/** Start with what the server knows: earlier values, the signer's name and email, today's date. */
export function prefill(session: Pick<SigningSession, "fields" | "recipient">): Values {
  const v: Values = {};
  for (const f of session.fields) {
    if (f.value) v[f.id] = f.value;
    else if (f.field_type === "name") v[f.id] = session.recipient.name;
    else if (f.field_type === "email") v[f.id] = session.recipient.email;
    else if (f.field_type === "date") v[f.id] = todayISO();
  }
  return v;
}

/** Reading order: page, then top to bottom, then left to right. */
export const byPosition = (a: Field, b: Field) => a.page - b.page || a.y - b.y || a.x - b.x;

export function isFilled(field: Pick<Field, "field_type">, value: string | undefined) {
  if (!value) return false;
  if (field.field_type === "checkbox") return value === "true";
  return value.trim().length > 0;
}

/** The next empty required field after the one last highlighted, wrapping around. */
export function nextPending(fields: Field[], values: Values, afterId: number | null): Field | undefined {
  const pending = fields.filter((f) => f.required && !isFilled(f, values[f.id]));
  const after = afterId !== null ? fields.findIndex((f) => f.id === afterId) : -1;
  return pending.find((f) => fields.indexOf(f) > after) ?? pending[0];
}

export function validate(required: Field[], values: Values, consent: boolean): Errors {
  const errors: Errors = {};
  for (const f of required) if (!isFilled(f, values[f.id])) errors[fieldKey(f.id)] = "Required";
  if (!consent) errors.consent = "Please agree to sign electronically.";
  return errors;
}

/** Checkboxes are always sent; other fields only when they have a value. */
export function toPayload(fields: Field[], values: Values): SigningFieldValue[] {
  return fields
    .filter((f) => f.field_type === "checkbox" || (values[f.id] ?? "").trim())
    .map((f) => ({
      id: f.id,
      value: f.field_type === "checkbox" ? (values[f.id] === "true" ? "true" : "false") : values[f.id].trim(),
    }));
}

/** Server-side validation details -> one message per key, plus the first field to jump to. */
export function fromDetails(details: Record<string, string[]>): { errors: Errors; firstFieldId: number | null } {
  const errors = Object.fromEntries(Object.entries(details).map(([k, v]) => [k, v[0] ?? "Invalid"]));
  const id = Object.keys(errors)
    .map((k) => k.match(/^fields\.(\d+)$/)?.[1])
    .find(Boolean);
  return { errors, firstFieldId: id ? Number(id) : null };
}

export function without(errors: Errors, key: string): Errors {
  if (!(key in errors)) return errors;
  const next = { ...errors };
  delete next[key];
  return next;
}
