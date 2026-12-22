import { downloadFile, request, requestBinary, requestList } from "@/shared/api";
import type {
  AuditEvent,
  Document,
  DocumentListQuery,
  DocumentSummary,
  DocumentUpdate,
  Field,
  FieldInput,
  ListMeta,
  Recipient,
  RecipientInput,
} from "@/entities/document/types";

export const documentsApi = {
  list: (q: DocumentListQuery) =>
    requestList<DocumentSummary[], ListMeta>("/documents", { query: q as Record<string, string | number> }),
  upload: (file: File, title: string | undefined, onUploadProgress?: (f: number) => void, signal?: AbortSignal) => {
    const fd = new FormData();
    fd.append("file", file);
    if (title) fd.append("title", title);
    return request<Document>("/documents", { method: "POST", body: fd, onUploadProgress, signal });
  },
  get: (id: number) => request<Document>(`/documents/${id}`),
  update: (id: number, body: DocumentUpdate) => request<Document>(`/documents/${id}`, { method: "PATCH", body }),
  remove: (id: number) => request<void>(`/documents/${id}`, { method: "DELETE" }),
  file: (id: number, signal?: AbortSignal) => requestBinary(`/documents/${id}/file`, { signal }),
  signedFile: (id: number) => requestBinary(`/documents/${id}/signed_file`),
  downloadOriginal: (doc: { id: number; file_name: string }) => downloadFile(`/documents/${doc.id}/file`, doc.file_name),
  downloadSigned: (doc: { id: number; title: string }) =>
    downloadFile(`/documents/${doc.id}/signed_file`, `${safeName(doc.title)} (signed).pdf`),
  send: (id: number) => request<Document>(`/documents/${id}/send`, { method: "POST" }),
  void: (id: number, reason?: string) =>
    request<Document>(`/documents/${id}/void`, { method: "POST", body: reason ? { reason } : {} }),
  auditEvents: (id: number) => request<AuditEvent[]>(`/documents/${id}/audit_events`),

  addRecipient: (id: number, body: RecipientInput) =>
    request<Recipient>(`/documents/${id}/recipients`, { method: "POST", body }),
  updateRecipient: (id: number, rid: number, body: RecipientInput) =>
    request<Recipient>(`/documents/${id}/recipients/${rid}`, { method: "PATCH", body }),
  removeRecipient: (id: number, rid: number) =>
    request<void>(`/documents/${id}/recipients/${rid}`, { method: "DELETE" }),
  remind: (id: number, rid: number) =>
    request<Recipient>(`/documents/${id}/recipients/${rid}/remind`, { method: "POST" }),

  saveFields: (id: number, fields: FieldInput[]) =>
    request<Field[]>(`/documents/${id}/fields`, { method: "PUT", body: { fields } }),
};

export function safeName(s: string) {
  return s.replace(/[\\/:*?"<>|]+/g, "-").trim() || "document";
}
