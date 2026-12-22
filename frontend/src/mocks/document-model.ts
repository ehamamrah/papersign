import type { AuditEvent, Document, Recipient } from "@/entities/document";
import type { User } from "@/entities/user";
import { ev } from "./audit-event";
import { fail } from "./http";
import { nextId, S } from "./state";
import type { MockDoc, MockRecipient } from "./types";
import { now, origin } from "./util";

export function pubRecipient(r: MockRecipient): Recipient {
  const { token: _t, ...rest } = r;
  void _t;
  return { ...rest, signing_url: r.status === "pending" ? null : `${origin()}/sign/${r.token}` };
}
export function docOut(d: MockDoc): Document {
  const { audit: _a, ...rest } = d;
  void _a;
  return { ...rest, recipients: d.recipients.map(pubRecipient), fields: d.fields.map((f) => ({ ...f })) };
}
export function findDoc(id: number, u: User): MockDoc {
  const d = S().docs.find((x) => x.id === id);
  if (!d || (u.role !== "admin" && d.owner.id !== u.id)) return fail(404, "not_found", "Document not found.");
  return d;
}
export function audit(d: MockDoc, action: AuditEvent["action"], actor: { name: string; email: string } | null, metadata: Record<string, unknown> = {}) {
  d.audit.push({ ...ev(nextId(), action, actor, now(), metadata), user_agent: actor ? navigator.userAgent : null, ip_address: actor ? "127.0.0.1" : null });
}
export const requireDraft = (d: MockDoc) => {
  if (d.status !== "draft") fail(409, "invalid_state", "This document has already been sent and can no longer be edited.");
};

export function activateRecipients(d: MockDoc) {
  const unsigned = d.recipients.filter((r) => r.status !== "signed");
  const minOrder = d.sequential_signing ? Math.min(...unsigned.map((r) => r.signing_order)) : -1;
  for (const r of unsigned) {
    if (r.status === "pending" && (!d.sequential_signing || r.signing_order === minOrder)) {
      r.status = "sent";
      r.sent_at = now();
      audit(d, "email_sent", null, { recipient_email: r.email });
    }
  }
}
