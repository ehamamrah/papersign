// DEV-ONLY in-memory mock of the PaperSign API, enabled with NEXT_PUBLIC_MOCK_API=true in `npm run dev`.
// app/providers.tsx installs it behind a `process.env.NODE_ENV !== "production"` check, so it never
// ships in production builds. It follows contracts/openapi.yaml as closely as practical.
import type {
  AuditEvent,
  Document,
  DocumentStatus,
  Field,
  FieldInput,
  Recipient,
  RecipientStatus,
} from "@/entities/document";
import type { User } from "@/entities/user";
import type { SigningSession } from "@/features/signing/types";
import { ApiError, type RequestOptions } from "@/shared/api";

type MockRecipient = Recipient & { token: string };
interface MockDoc extends Omit<Document, "recipients" | "fields"> {
  recipients: MockRecipient[];
  fields: Field[];
  audit: AuditEvent[];
}
interface State {
  users: (User & { password: string })[];
  docs: MockDoc[];
  seq: number;
  tokens: Record<string, number>;
}

const KEY = "papersign.mock.v2";
const now = () => new Date().toISOString();
const ago = (mins: number) => new Date(Date.now() - mins * 60_000).toISOString();
const uploads = new Map<number, ArrayBuffer>();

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
const S = () => (state ??= load());
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(S()));
  } catch {
    /* ignore */
  }
}
const nextId = () => ++S().seq;
const origin = () => (typeof location !== "undefined" ? location.origin : "http://localhost:3000");

function seed(): State {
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

function ev(
  id: number,
  action: AuditEvent["action"],
  actor: { name: string; email: string } | null,
  at: string,
  metadata: Record<string, unknown> = {},
): AuditEvent {
  return {
    id,
    action,
    actor_name: actor?.name ?? null,
    actor_email: actor?.email ?? null,
    ip_address: actor ? "203.0.113.24" : null,
    user_agent: actor ? "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 Safari/605.1.15" : null,
    metadata,
    created_at: at,
  };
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

// ------------------------------------------------------------------- helpers
const fail = (status: number, code: string, message: string, details?: Record<string, string[]>): never => {
  throw new ApiError(status, code, message, details);
};
const delay = (ms = 220) => new Promise((r) => setTimeout(r, ms));

function currentUser(opts: RequestOptions) {
  if (opts.auth === false) return fail(401, "unauthorized", "Unauthorized");
  const t = localStorage.getItem("papersign.token");
  const id = t?.startsWith("mock-") ? Number(t.slice(5)) : NaN;
  const u = S().users.find((x) => x.id === id);
  if (!u) return fail(401, "unauthorized", "Your session has expired. Please sign in again.");
  return u;
}
function pubUser(u: User & { password?: string }): User {
  return { id: u.id, name: u.name, email: u.email, role: u.role, created_at: u.created_at };
}
function pubRecipient(r: MockRecipient): Recipient {
  const { token: _t, ...rest } = r;
  void _t;
  return { ...rest, signing_url: r.status === "pending" ? null : `${origin()}/sign/${r.token}` };
}
function docOut(d: MockDoc): Document {
  const { audit: _a, ...rest } = d;
  void _a;
  return { ...rest, recipients: d.recipients.map(pubRecipient), fields: d.fields.map((f) => ({ ...f })) };
}
function findDoc(id: number, u: User): MockDoc {
  const d = S().docs.find((x) => x.id === id);
  if (!d || (u.role !== "admin" && d.owner.id !== u.id)) return fail(404, "not_found", "Document not found.");
  return d;
}
function audit(d: MockDoc, action: AuditEvent["action"], actor: { name: string; email: string } | null, metadata: Record<string, unknown> = {}) {
  d.audit.push({ ...ev(nextId(), action, actor, now(), metadata), user_agent: actor ? navigator.userAgent : null, ip_address: actor ? "127.0.0.1" : null });
}
const requireDraft = (d: MockDoc) => {
  if (d.status !== "draft") fail(409, "invalid_state", "This document has already been sent and can no longer be edited.");
};

function activateRecipients(d: MockDoc) {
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

function byToken(token: string) {
  const id = S().tokens[token];
  const d = S().docs.find((x) => x.id === id);
  const r = d?.recipients.find((x) => x.token === token);
  if (!d || !r) return fail(404, "not_found", "This signing link is invalid or has expired.");
  return { d, r };
}

function validEmail(v: unknown) {
  return typeof v === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
}

// ------------------------------------------------------------------- router
export async function handleJson(path: string, opts: RequestOptions): Promise<unknown> {
  await delay();
  try {
    if (path.startsWith("/sign/")) return handleSigning(path, opts);
    return route(path, opts);
  } finally {
    save();
  }
}

function route(path: string, opts: RequestOptions): unknown {
  const m = (opts.method ?? "GET").toUpperCase();
  const body = (opts.body ?? {}) as Record<string, unknown>;
  const st = S();
  let p: RegExpMatchArray | null;

  if (path === "/setup" && m === "GET") return { data: { needs_setup: st.users.length === 0 } };
  if (path === "/setup" && m === "POST") {
    if (st.users.length) fail(403, "forbidden", "Setup has already been completed.");
    const u = { id: nextId(), name: String(body.name), email: String(body.email), role: "admin" as const, created_at: now(), password: String(body.password) };
    st.users.push(u);
    return { data: { token: `mock-${u.id}`, user: pubUser(u) } };
  }
  if (path === "/auth/login") {
    const u = st.users.find((x) => x.email.toLowerCase() === String(body.email).toLowerCase() && x.password === body.password);
    if (!u) return fail(401, "unauthorized", "Invalid email or password.");
    return { data: { token: `mock-${u.id}`, user: pubUser(u) } };
  }
  if (path === "/auth/logout") return null;
  const u = currentUser(opts);
  if (path === "/auth/me") return { data: pubUser(u) };
  if (path === "/profile") {
    if ((body.email && body.email !== u.email) || body.password) {
      if (body.current_password !== u.password)
        fail(422, "validation_failed", "Please fix the highlighted fields.", { current_password: ["is incorrect"] });
    }
    if (body.password && String(body.password).length < 8)
      fail(422, "validation_failed", "Please fix the highlighted fields.", { password: ["is too short (minimum is 8 characters)"] });
    for (const k of ["name", "email", "password"] as const) if (body[k]) (u as unknown as Record<string, unknown>)[k] = body[k];
    return { data: pubUser(u) };
  }

  if (path.startsWith("/users")) {
    if (u.role !== "admin") fail(403, "forbidden", "Only admins can manage the team.");
    if (path === "/users" && m === "GET") return { data: st.users.map(pubUser) };
    if (path === "/users" && m === "POST") {
      const details: Record<string, string[]> = {};
      if (!String(body.name ?? "").trim()) details.name = ["can't be blank"];
      if (!validEmail(body.email)) details.email = ["is invalid"];
      else if (st.users.some((x) => x.email.toLowerCase() === String(body.email).toLowerCase())) details.email = ["has already been taken"];
      if (String(body.password ?? "").length < 8) details.password = ["is too short (minimum is 8 characters)"];
      if (Object.keys(details).length) fail(422, "validation_failed", "Please fix the highlighted fields.", details);
      const nu = { id: nextId(), name: String(body.name), email: String(body.email), role: body.role as User["role"], created_at: now(), password: String(body.password) };
      st.users.push(nu);
      return { data: pubUser(nu) };
    }
    if ((p = path.match(/^\/users\/(\d+)$/))) {
      const t = st.users.find((x) => x.id === Number(p![1]));
      if (!t) return fail(404, "not_found", "User not found.");
      if (m === "DELETE") {
        if (t.id === u.id) fail(403, "forbidden", "You can't delete your own account.");
        st.users = st.users.filter((x) => x !== t);
        for (const d of st.docs) if (d.owner.id === t.id) d.owner = { id: u.id, name: u.name, email: u.email };
        return null;
      }
      if (t.id === u.id && body.role && body.role !== u.role) fail(403, "forbidden", "You can't change your own role.");
      for (const k of ["name", "email", "password", "role"] as const) if (body[k]) (t as unknown as Record<string, unknown>)[k] = body[k];
      return { data: pubUser(t) };
    }
  }

  if (path === "/documents" && m === "GET") {
    const q = opts.query ?? {};
    const scoped = st.docs.filter((d) => (q.scope === "all" && u.role === "admin") || d.owner.id === u.id);
    const counts = { draft: 0, sent: 0, completed: 0, declined: 0, voided: 0 };
    scoped.forEach((d) => counts[d.status]++);
    const needle = String(q.q ?? "").toLowerCase();
    const filtered = scoped
      .filter((d) => !q.status || d.status === q.status)
      .filter((d) => !needle || d.title.toLowerCase().includes(needle) || d.recipients.some((r) => `${r.name} ${r.email}`.toLowerCase().includes(needle)))
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    const page = Number(q.page ?? 1);
    const per = Number(q.per_page ?? 20);
    return {
      data: filtered.slice((page - 1) * per, page * per).map((d) => {
        const full = docOut(d);
        return {
          id: full.id, title: full.title, status: full.status, page_count: full.page_count, owner: full.owner,
          recipients: full.recipients, created_at: full.created_at, updated_at: full.updated_at,
          sent_at: full.sent_at, completed_at: full.completed_at, has_signed_file: full.has_signed_file,
        };
      }),
      meta: { page, per_page: per, total: filtered.length, counts },
    };
  }
  if (path === "/documents" && m === "POST") {
    const fd = opts.body as FormData;
    const file = fd.get("file") as File | null;
    if (!file || file.type !== "application/pdf") return fail(422, "validation_failed", "Please upload a PDF.", { file: ["must be a PDF"] });
    const id = nextId();
    const d: MockDoc = {
      id,
      title: String(fd.get("title") || file.name.replace(/\.pdf$/i, "")),
      status: "draft",
      page_count: 2,
      owner: { id: u.id, name: u.name, email: u.email },
      recipients: [],
      fields: [],
      created_at: now(),
      updated_at: now(),
      sent_at: null,
      completed_at: null,
      has_signed_file: false,
      message: null,
      sequential_signing: false,
      file_name: file.name,
      file_size: file.size,
      signed_file_sha256: null,
      audit: [],
    };
    void file.arrayBuffer().then((buf) => {
      uploads.set(id, buf);
      const count = (new TextDecoder("latin1").decode(buf).match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length;
      if (count > 0) {
        d.page_count = count;
        save();
      }
    });
    audit(d, "document_created", u);
    st.docs.push(d);
    return { data: docOut(d) };
  }
  if ((p = path.match(/^\/documents\/(\d+)(\/.*)?$/))) {
    const d = findDoc(Number(p[1]), u);
    const sub = p[2] ?? "";
    if (m !== "GET") d.updated_at = now();
    if (sub === "" && m === "GET") return { data: docOut(d) };
    if (sub === "" && m === "PATCH") {
      requireDraft(d);
      if (body.title !== undefined && !String(body.title).trim()) fail(422, "validation_failed", "Please fix the highlighted fields.", { title: ["can't be blank"] });
      for (const k of ["title", "message", "sequential_signing"] as const) if (k in body) (d as unknown as Record<string, unknown>)[k] = body[k];
      return { data: docOut(d) };
    }
    if (sub === "" && m === "DELETE") {
      if (d.status === "sent" || d.status === "completed") fail(409, "invalid_state", "Sent or completed documents can't be deleted.");
      st.docs = st.docs.filter((x) => x !== d);
      return null;
    }
    if (sub === "/audit_events") return { data: d.audit };
    if (sub === "/send") {
      requireDraft(d);
      const details: Record<string, string[]> = {};
      if (!d.recipients.length) details.recipients = ["add at least one recipient"];
      const without = d.recipients.filter((r) => !d.fields.some((f) => f.recipient_id === r.id));
      if (without.length) details.fields = without.map((r) => `${r.name} has no fields assigned`);
      if (Object.keys(details).length) fail(422, "not_ready", "This document isn't ready to send yet.", details);
      d.status = "sent";
      d.sent_at = now();
      audit(d, "document_sent", u);
      activateRecipients(d);
      return { data: docOut(d) };
    }
    if (sub === "/void") {
      if (d.status !== "sent") fail(409, "invalid_state", "Only documents awaiting signatures can be voided.");
      d.status = "voided";
      audit(d, "document_voided", u, { reason: body.reason ?? null });
      return { data: docOut(d) };
    }
    if (sub === "/fields") {
      requireDraft(d);
      const inputs = (body.fields ?? []) as FieldInput[];
      const details: Record<string, string[]> = {};
      inputs.forEach((f, i) => {
        if (!d.recipients.some((r) => r.id === f.recipient_id)) details[`fields[${i}].recipient_id`] = ["does not belong to this document"];
        if (f.x + f.width > 1.000001) details[`fields[${i}].width`] = ["x + width must be at most 1"];
        if (f.y + f.height > 1.000001) details[`fields[${i}].height`] = ["y + height must be at most 1"];
        if (f.page < 1 || f.page > d.page_count) details[`fields[${i}].page`] = ["is out of range"];
      });
      if (Object.keys(details).length) fail(422, "validation_failed", "Some fields are invalid.", details);
      d.fields = inputs.map((f) => ({
        id: f.id ?? nextId(), recipient_id: f.recipient_id, field_type: f.field_type, page: f.page,
        x: f.x, y: f.y, width: f.width, height: f.height, required: f.required ?? true, label: f.label ?? null, value: null,
      }));
      return { data: d.fields };
    }
    if (sub === "/recipients" && m === "POST") {
      requireDraft(d);
      const details: Record<string, string[]> = {};
      if (!String(body.name ?? "").trim()) details.name = ["can't be blank"];
      if (!validEmail(body.email)) details.email = ["is invalid"];
      if (Object.keys(details).length) fail(422, "validation_failed", "Please fix the highlighted fields.", details);
      const rid = nextId();
      const token = `demo-${rid}`;
      st.tokens[token] = d.id;
      const r: MockRecipient = {
        id: rid, name: String(body.name), email: String(body.email), signing_order: Number(body.signing_order ?? 1),
        status: "pending", signing_url: null, sent_at: null, viewed_at: null, signed_at: null, declined_at: null, decline_reason: null, token,
      };
      d.recipients.push(r);
      return { data: pubRecipient(r) };
    }
    if ((p = sub.match(/^\/recipients\/(\d+)(\/remind)?$/))) {
      const r = d.recipients.find((x) => x.id === Number(p![1]));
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
  }
  return fail(404, "not_found", `Mock: no route for ${m} ${path}`);
}

function handleSigning(path: string, opts: RequestOptions): unknown {
  const m = (opts.method ?? "GET").toUpperCase();
  const body = (opts.body ?? {}) as Record<string, unknown>;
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

export async function handleBinary(path: string): Promise<ArrayBuffer> {
  await delay(150);
  const s = path.match(/^\/sign\/([^/]+)/);
  const d = s ? byToken(decodeURIComponent(s[1])).d : S().docs.find((x) => x.id === Number(path.match(/^\/documents\/(\d+)/)?.[1]));
  if (!d) return fail(404, "not_found", "Not found.");
  if (path.endsWith("/signed_file") && !d.has_signed_file) return fail(404, "not_found", "The signed PDF isn't ready yet.");
  const up = uploads.get(d.id);
  return up ? up.slice(0) : samplePdf(d.title);
}

// ------------------------------------------------------------------- sample PDF
function samplePdf(title: string): ArrayBuffer {
  const esc = (s: string) => s.replace(/[\\()]/g, (c) => `\\${c}`).replace(/[^\x20-\x7e]/g, "-");
  const para =
    "This Agreement is entered into by and between the parties identified below. Each party agrees to the terms and conditions set forth in this document, including confidentiality, payment, and termination provisions. The parties acknowledge that they have read and understood this Agreement.";
  const wrap = (t: string, n = 92) => t.match(new RegExp(`.{1,${n}}(\\s|$)`, "g"))!.map((l) => l.trim());
  const pageContent = (n: number) => {
    const lines: string[] = ["BT", "/F2 20 Tf", "72 712 Td", `(${esc(title)}) Tj`, "/F1 9 Tf", "0 -20 Td", `(Page ${n} of 2) Tj`, "/F1 10.5 Tf"];
    const sections = n === 1 ? ["1. Purpose", "2. Definitions", "3. Obligations", "4. Term"] : ["5. Termination", "6. Governing Law"];
    for (const sec of sections) {
      lines.push("/F2 12 Tf", "0 -30 Td", `(${sec}) Tj`, "/F1 10.5 Tf");
      for (const l of wrap(para)) lines.push("0 -15 Td", `(${esc(l)}) Tj`);
    }
    if (n === 2) lines.push("/F2 12 Tf", "0 -44 Td", "(Signatures) Tj");
    lines.push("ET");
    if (n === 2) lines.push("0.75 G", "72 266 m 252 266 l S", "329 266 m 509 266 l S");
    return lines.join("\n");
  };
  const objs: string[] = [];
  objs[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objs[2] = "<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>";
  objs[3] = "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 7 0 R /F2 8 0 R >> >> /Contents 5 0 R >>";
  objs[4] = "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 7 0 R /F2 8 0 R >> >> /Contents 6 0 R >>";
  const c1 = pageContent(1);
  const c2 = pageContent(2);
  objs[5] = `<< /Length ${c1.length} >>\nstream\n${c1}\nendstream`;
  objs[6] = `<< /Length ${c2.length} >>\nstream\n${c2}\nendstream`;
  objs[7] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
  objs[8] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>";
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (let i = 1; i < objs.length; i++) {
    offsets[i] = out.length;
    out += `${i} 0 obj\n${objs[i]}\nendobj\n`;
  }
  const xref = out.length;
  out += `xref\n0 ${objs.length}\n0000000000 65535 f \n`;
  for (let i = 1; i < objs.length; i++) out += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new TextEncoder().encode(out).buffer as ArrayBuffer;
}
