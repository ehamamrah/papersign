import type { User } from "@/entities/user";
import { audit, pubRecipient, requireDraft } from "./document-model";
import { fail, type MockRequest } from "./http";
import { nextId, S } from "./state";
import type { MockDoc, MockRecipient } from "./types";
import { validEmail } from "./util";

/** `/documents/{id}/recipients…`; `sub` is the part after the document id. */
export function handleRecipients(d: MockDoc, sub: string, { method: m, body }: MockRequest, u: User): unknown {
  if (sub === "/recipients" && m === "POST") {
    requireDraft(d);
    const details: Record<string, string[]> = {};
    if (!String(body.name ?? "").trim()) details.name = ["can't be blank"];
    if (!validEmail(body.email)) details.email = ["is invalid"];
    if (Object.keys(details).length) fail(422, "validation_failed", "Please fix the highlighted fields.", details);
    const rid = nextId();
    const token = `demo-${rid}`;
    S().tokens[token] = d.id;
    const r: MockRecipient = {
      id: rid, name: String(body.name), email: String(body.email), signing_order: Number(body.signing_order ?? 1),
      status: "pending", signing_url: null, sent_at: null, viewed_at: null, signed_at: null, declined_at: null, decline_reason: null, token,
    };
    d.recipients.push(r);
    return { data: pubRecipient(r) };
  }
  const p = sub.match(/^\/recipients\/(\d+)(\/remind)?$/);
  if (p) {
    const r = d.recipients.find((x) => x.id === Number(p[1]));
    if (!r) return fail(404, "not_found", "Recipient not found.");
    if (p[2]) {
      if (d.status !== "sent" || !["sent", "viewed"].includes(r.status)) fail(409, "invalid_state", "This recipient can't be reminded right now.");
      audit(d, "reminder_sent", u, { recipient_email: r.email });
      return { data: pubRecipient(r) };
    }
    requireDraft(d);
    if (m === "DELETE") {
      d.recipients = d.recipients.filter((x) => x !== r);
      d.fields = d.fields.filter((f) => f.recipient_id !== r.id);
      return null;
    }
    const details: Record<string, string[]> = {};
    if (!String(body.name ?? "").trim()) details.name = ["can't be blank"];
    if (!validEmail(body.email)) details.email = ["is invalid"];
    if (Object.keys(details).length) fail(422, "validation_failed", "Please fix the highlighted fields.", details);
    r.name = String(body.name);
    r.email = String(body.email);
    r.signing_order = Number(body.signing_order ?? r.signing_order);
    return { data: pubRecipient(r) };
  }
  return undefined;
}
