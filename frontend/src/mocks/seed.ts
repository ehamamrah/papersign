import type { AuditEvent, DocumentStatus, Field, RecipientStatus } from "@/entities/document";
import { ev } from "./audit-event";
import type { MockDoc, MockRecipient, State } from "./types";
import { ago, origin } from "./util";

export function seed(): State {
  const s: State = {
    users: [
      { id: 1, name: "Avery Admin", email: "admin@example.com", role: "admin", created_at: ago(60 * 24 * 30), password: "password" },
      { id: 2, name: "Morgan Member", email: "morgan@example.com", role: "member", created_at: ago(60 * 24 * 10), password: "password" },
      { id: 3, name: "Riley Chen", email: "riley@example.com", role: "member", created_at: ago(60 * 24 * 3), password: "password" },
    ],
    docs: [],
    seq: 100,
    tokens: {},
  };
  const owner = { id: 1, name: "Avery Admin", email: "admin@example.com" };
  const mk = (
    title: string,
    status: DocumentStatus,
    minsAgo: number,
    recips: [string, string, RecipientStatus, string?][],
  ): MockDoc => {
    const id = ++s.seq;
    const recipients: MockRecipient[] = recips.map(([name, email, st, fixedToken], i) => {
      const rid = ++s.seq;
      const token = fixedToken ?? `demo-${rid}`;
      s.tokens[token] = id;
      return {
        id: rid,
        name,
        email,
        signing_order: i + 1,
        status: st,
        signing_url: st === "pending" ? null : `${origin()}/sign/${token}`,
        sent_at: st === "pending" ? null : ago(minsAgo),
        viewed_at: st === "viewed" || st === "signed" ? ago(minsAgo - 5) : null,
        signed_at: st === "signed" ? ago(minsAgo - 10) : null,
        declined_at: st === "declined" ? ago(minsAgo - 10) : null,
        decline_reason: st === "declined" ? "The payment terms need another review." : null,
        token,
      };
    });
    const fields: Field[] = recipients.flatMap((r, i) => {
      const signed = r.status === "signed";
      return [
        { id: ++s.seq, recipient_id: r.id, field_type: "signature" as const, page: 2, x: 0.118 + i * 0.42, y: 0.66, width: 0.3, height: 0.065, required: true, label: null, value: signed ? sampleSignature(r.name) : null },
        { id: ++s.seq, recipient_id: r.id, field_type: "name" as const, page: 2, x: 0.118 + i * 0.42, y: 0.75, width: 0.3, height: 0.03, required: true, label: null, value: signed ? r.name : null },
        { id: ++s.seq, recipient_id: r.id, field_type: "date" as const, page: 2, x: 0.118 + i * 0.42, y: 0.795, width: 0.18, height: 0.03, required: true, label: null, value: signed ? "2026-12-18" : null },
        { id: ++s.seq, recipient_id: r.id, field_type: "text" as const, page: 2, x: 0.118 + i * 0.42, y: 0.84, width: 0.3, height: 0.03, required: false, label: "Job title", value: signed ? "Director" : null },
        { id: ++s.seq, recipient_id: r.id, field_type: "checkbox" as const, page: 1, x: 0.118, y: 0.86 + i * 0.04, width: 0.028, height: 0.022, required: true, label: "I agree to the terms", value: signed ? "true" : null },
        { id: ++s.seq, recipient_id: r.id, field_type: "initials" as const, page: 1, x: 0.8 - i * 0.12, y: 0.905, width: 0.09, height: 0.04, required: true, label: null, value: signed ? sampleSignature(initialsFrom(r.name)) : null },
      ];
    });
    const audit: AuditEvent[] = [
      ev(++s.seq, "document_created", owner, ago(minsAgo + 60)),
      ...(status !== "draft" ? [ev(++s.seq, "document_sent", owner, ago(minsAgo))] : []),
      ...recipients
        .filter((r) => r.status !== "pending")
        .map((r) => ev(++s.seq, "email_sent", null, ago(minsAgo), { recipient_email: r.email })),
      ...recipients
        .filter((r) => r.viewed_at)
        .map((r) => ev(++s.seq, "recipient_viewed", r, r.viewed_at!)),
      ...recipients.filter((r) => r.signed_at).map((r) => ev(++s.seq, "recipient_signed", r, r.signed_at!)),
      ...recipients
        .filter((r) => r.declined_at)
        .map((r) => ev(++s.seq, "recipient_declined", r, r.declined_at!, { reason: r.decline_reason })),
      ...(status === "completed"
        ? [ev(++s.seq, "document_completed", null, ago(minsAgo - 11)), ev(++s.seq, "signed_file_generated", null, ago(minsAgo - 11))]
        : []),
      ...(status === "voided" ? [ev(++s.seq, "document_voided", owner, ago(minsAgo - 30), { reason: "Replaced by a new version" })] : []),
    ];
    return {
      id,
      title,
      status,
      page_count: 2,
      owner,
      recipients,
      fields,
      created_at: ago(minsAgo + 60),
      updated_at: ago(minsAgo),
      sent_at: status === "draft" ? null : ago(minsAgo),
      completed_at: status === "completed" ? ago(minsAgo - 11) : null,
      has_signed_file: status === "completed",
      message: status === "draft" ? null : "Hi! Please review and sign at your earliest convenience. Thanks!",
      sequential_signing: false,
      file_name: `${title}.pdf`,
      file_size: 48213,
      signed_file_sha256: status === "completed" ? "a3f1c9e2b7d84f0e9a6c5b4d3e2f1a0b9c8d7e6f5a4b3c2d1e0f9a8b7c6d5e4f" : null,
      audit,
    };
  };
  s.docs.push(
    mk("Mutual NDA — Northwind Traders", "sent", 90, [
      ["Jordan Lee", "jordan@northwind.test", "viewed", "demo"],
      ["Sam Rivera", "sam@northwind.test", "signed"],
    ]),
    mk("Consulting Agreement 2027", "draft", 30, [["Priya Patel", "priya@example.test", "pending"]]),
    mk("Office Lease Renewal", "completed", 60 * 26, [
      ["Chris Morgan", "chris@example.test", "signed", "demo-done"],
    ]),
    mk("Offer Letter — Taylor Kim", "declined", 60 * 50, [["Taylor Kim", "taylor@example.test", "declined"]]),
    mk("Vendor MSA (2025 terms)", "voided", 60 * 24 * 6, [["Alex Chen", "alex@vendor.test", "sent"]]),
    mk("Contractor Agreement — Blue Fern Studio", "sent", 60 * 4, [
      ["Dana Whitfield", "dana@bluefern.test", "sent"],
    ]),
  );
  return s;
}

function initialsFrom(name: string) {
  return name
    .split(/\s+/)
    .map((p) => p[0])
    .join("");
}

/** A tiny SVG-ish signature rendered to a PNG data URL (falls back to a 1px PNG off-DOM). */
function sampleSignature(text: string): string {
  if (typeof document === "undefined") return "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
  const c = document.createElement("canvas");
  c.width = 480;
  c.height = 120;
  const ctx = c.getContext("2d")!;
  ctx.font = "600 72px Caveat, 'Dancing Script', cursive";
  ctx.fillStyle = "#1e293b";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 12, 64);
  return c.toDataURL("image/png");
}
