import { downloadFile, request, requestBinary, requestList } from './client'
import type {
  AuditEvent,
  Document,
  DocumentListParams,
  DocumentSummary,
  DocumentUpdate,
  Field,
  FieldInput,
  ListMeta,
  Recipient,
  RecipientInput,
} from './types'

export const documentsApi = {
  list: (params: DocumentListParams, signal?: AbortSignal) =>
    requestList<DocumentSummary[], ListMeta>('/documents', { query: { ...params }, signal }),
  get: (id: number) => request<Document>(`/documents/${id}`),
  upload: (file: File, title: string | undefined, onUploadProgress?: (f: number) => void) => {
    const fd = new FormData()
    fd.append('file', file)
    if (title) fd.append('title', title)
    return request<Document>('/documents', { method: 'POST', body: fd, onUploadProgress })
  },
  update: (id: number, body: DocumentUpdate) => request<Document>(`/documents/${id}`, { method: 'PATCH', body }),
  remove: (id: number) => request<void>(`/documents/${id}`, { method: 'DELETE' }),
  file: (id: number) => requestBinary(`/documents/${id}/file`),
  signedFile: (id: number) => requestBinary(`/documents/${id}/signed_file`),
  downloadOriginal: (doc: Pick<Document, 'id' | 'title'>) =>
    downloadFile(`/documents/${doc.id}/file`, `${safeName(doc.title)}.pdf`),
  downloadSigned: (doc: Pick<DocumentSummary, 'id' | 'title'>) =>
    downloadFile(`/documents/${doc.id}/signed_file`, `${safeName(doc.title)} (signed).pdf`),
  send: (id: number) => request<Document>(`/documents/${id}/send`, { method: 'POST' }),
  void: (id: number, reason?: string) =>
    request<Document>(`/documents/${id}/void`, { method: 'POST', body: reason ? { reason } : {} }),
  auditEvents: (id: number) => request<AuditEvent[]>(`/documents/${id}/audit_events`),

  addRecipient: (id: number, body: RecipientInput) =>
    request<Recipient>(`/documents/${id}/recipients`, { method: 'POST', body }),
  updateRecipient: (id: number, rid: number, body: RecipientInput) =>
    request<Recipient>(`/documents/${id}/recipients/${rid}`, { method: 'PATCH', body }),
  removeRecipient: (id: number, rid: number) =>
    request<void>(`/documents/${id}/recipients/${rid}`, { method: 'DELETE' }),
  remind: (id: number, rid: number) =>
    request<Recipient>(`/documents/${id}/recipients/${rid}/remind`, { method: 'POST' }),

  saveFields: (id: number, fields: FieldInput[]) =>
    request<Field[]>(`/documents/${id}/fields`, { method: 'PUT', body: { fields } }),
}

export function safeName(title: string): string {
  return title.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'document'
}
