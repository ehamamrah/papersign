import type { SigningSession } from "@/features/signing";
import { activateRecipients, audit } from "./document-model";
import { fail, type MockRequest } from "./http";
import { S, save } from "./state";
import type { MockDoc, MockRecipient } from "./types";
import { now } from "./util";

function session(d: MockDoc, r: MockRecipient): SigningSession {
  let reason: string | null = null;
  if (d.status === "voided") reason = "voided";
  else if (r.status === "signed") reason = d.status === "completed" ? "document_completed" : "already_signed";
  else if (r.status === "declined" || d.status === "declined") reason = "declined";
  else if (d.status === "completed") reason = "document_completed";
  else if (r.status === "pending") reason = "not_your_turn";
  return {
    document: {
      title: d.title,
      message: d.message,
      page_count: d.page_count,
      owner_name: d.owner.name,
      status: d.status,
      has_signed_file: d.has_signed_file,
    },
    recipient: { name: r.name, email: r.email, status: r.status },
    fields: d.fields.filter((f) => f.recipient_id === r.id).map((f) => ({ ...f })),
    can_sign: reason === null,
    reason,
  };
}

export function byToken(token: string) {
  const id = S().tokens[token];
  const d = S().docs.find((x) => x.id === id);
  const r = d?.recipients.find((x) => x.token === token);
  if (!d || !r) return fail(404, "not_found", "This signing link is invalid or has expired.");
  return { d, r };
}

export function handleSigning({ path, method: m, body }: MockRequest): unknown {
  const p = path.match(/^\/sign\/([^/]+)(\/.*)?$/)!;
  const { d, r } = byToken(decodeURIComponent(p[1]));
  const sub = p[2] ?? "";
  if (sub === "" && m === "GET") {
    if (r.status === "sent" && d.status === "sent") {
      r.status = "viewed";
      r.viewed_at = now();
      audit(d, "recipient_viewed", r);
    }
    return { data: session(d, r) };
  }
  const s = session(d, r);
  if (sub === "/complete") {
    if (!s.can_sign) fail(409, "invalid_state", "This document can no longer be signed.");
    if (!body.consent) fail(422, "validation_failed", "Please agree to sign electronically.", { consent: ["must be accepted"] });
    const vals = (body.fields ?? []) as { id: number; value: string }[];
    const missing = s.fields.filter((f) => f.required && !vals.find((v) => v.id === f.id && v.value && v.value !== "false"));
    if (missing.length)
      fail(422, "validation_failed", "Please complete all required fields.", Object.fromEntries(missing.map((f) => [`fields.${f.id}`, ["is required"]])));
    for (const v of vals) {
      const f = d.fields.find((x) => x.id === v.id && x.recipient_id === r.id);
      if (!f) fail(422, "validation_failed", "Unknown field.", { [`fields.${v.id}`]: ["does not belong to you"] });
      f!.value = v.value;
    }
    r.status = "signed";
    r.signed_at = now();
    audit(d, "recipient_signed", r);
    if (d.recipients.every((x) => x.status === "signed")) {
      d.status = "completed";
      d.completed_at = now();
      audit(d, "document_completed", null);
      setTimeout(() => {
        d.has_signed_file = true;
        d.signed_file_sha256 = "b1946ac92492d2347c6235b4d2611184b1946ac92492d2347c6235b4d2611184";
        audit(d, "signed_file_generated", null);
        save();
      }, 2500);
    } else {
      activateRecipients(d);
    }
    return { data: session(d, r) };
  }
  if (sub === "/decline") {
    if (!s.can_sign) fail(409, "invalid_state", "This document can no longer be declined.");
    r.status = "declined";
    r.declined_at = now();
    r.decline_reason = (body.reason as string) ?? null;
    d.status = "declined";
    audit(d, "recipient_declined", r, { reason: body.reason ?? null });
    return { data: session(d, r) };
  }
  return fail(404, "not_found", "Not found.");
}
