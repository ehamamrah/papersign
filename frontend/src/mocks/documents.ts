import type { FieldInput } from "@/entities/document";
import type { User } from "@/entities/user";
import type { RequestOptions } from "@/shared/api";
import { activateRecipients, audit, docOut, findDoc, requireDraft } from "./document-model";
import { fail, type MockRequest } from "./http";
import { handleRecipients } from "./recipients";
import { nextId, S, save, uploads } from "./state";
import type { MockDoc } from "./types";
import { now } from "./util";

export function handleDocuments(req: MockRequest, u: User): unknown {
  const { path, method: m } = req;
  if (path === "/documents" && m === "GET") return list(req.opts.query ?? {}, u);
  if (path === "/documents" && m === "POST") return upload(req.opts.body as FormData, u);
  const p = path.match(/^\/documents\/(\d+)(\/.*)?$/);
  if (!p) return undefined;
  const d = findDoc(Number(p[1]), u);
  const sub = p[2] ?? "";
  if (m !== "GET") d.updated_at = now();
  return sub.startsWith("/recipients") ? handleRecipients(d, sub, req, u) : handleDocument(d, sub, req, u);
}

function list(q: NonNullable<RequestOptions["query"]>, u: User) {
  const scoped = S().docs.filter((d) => (q.scope === "all" && u.role === "admin") || d.owner.id === u.id);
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

function upload(fd: FormData, u: User) {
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
  S().docs.push(d);
  return { data: docOut(d) };
}

function handleDocument(d: MockDoc, sub: string, { method: m, body }: MockRequest, u: User): unknown {
  if (sub === "" && m === "GET") return { data: docOut(d) };
  if (sub === "" && m === "PATCH") {
    requireDraft(d);
    if (body.title !== undefined && !String(body.title).trim()) fail(422, "validation_failed", "Please fix the highlighted fields.", { title: ["can't be blank"] });
    for (const k of ["title", "message", "sequential_signing"] as const) if (k in body) (d as unknown as Record<string, unknown>)[k] = body[k];
    return { data: docOut(d) };
  }
  if (sub === "" && m === "DELETE") {
    if (d.status === "sent" || d.status === "completed") fail(409, "invalid_state", "Sent or completed documents can't be deleted.");
    S().docs = S().docs.filter((x) => x !== d);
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
  return undefined;
}
