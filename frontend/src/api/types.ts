// Hand-written mirror of contracts/openapi.yaml (v1.0.0). Keep 1:1 with the contract.

export type ISODateTime = string

// ---------- envelope
export interface DataEnvelope<T> {
  data: T
}
export interface ListEnvelope<T, M> {
  data: T
  meta: M
}
export type ErrorCode =
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'validation_failed'
  | 'invalid_state'
  | 'not_ready'
  | 'rate_limited'
  | 'server_error'

export interface ErrorBody {
  error: {
    code: ErrorCode | string
    message: string
    details?: Record<string, string[]>
  }
}

// ---------- enums
export type UserRole = 'admin' | 'member'
export type DocumentStatus = 'draft' | 'sent' | 'completed' | 'declined' | 'voided'
export type RecipientStatus = 'pending' | 'sent' | 'viewed' | 'signed' | 'declined'
export type FieldType = 'signature' | 'initials' | 'date' | 'text' | 'checkbox' | 'name' | 'email'

export const DOCUMENT_STATUSES: DocumentStatus[] = ['draft', 'sent', 'completed', 'declined', 'voided']
export const FIELD_TYPES: FieldType[] = ['signature', 'initials', 'name', 'email', 'date', 'text', 'checkbox']

// ---------- setup / auth
export interface SetupStatus {
  needs_setup: boolean
}
export interface SetupRequest {
  name: string
  email: string
  password: string
}
export interface LoginRequest {
  email: string
  password: string
}
export interface AuthSuccess {
  token: string
  user: User
}
export interface ProfileUpdate {
  name?: string
  email?: string
  password?: string
  current_password?: string
}

// ---------- users
export interface User {
  id: number
  name: string
  email: string
  role: UserRole
  created_at: ISODateTime
}
export interface UserCreate {
  name: string
  email: string
  password: string
  role: UserRole
  send_welcome_email?: boolean
}
export interface UserUpdate {
  name?: string
  email?: string
  password?: string
  role?: UserRole
}

// ---------- documents
export interface StatusCounts {
  draft: number
  sent: number
  completed: number
  declined: number
  voided: number
}
export interface ListMeta {
  page: number
  per_page: number
  total: number
  counts: StatusCounts
}
export interface OwnerRef {
  id: number
  name: string
  email: string
}
export interface DocumentSummary {
  id: number
  title: string
  status: DocumentStatus
  page_count: number
  owner: OwnerRef
  recipients: Recipient[]
  created_at: ISODateTime
  updated_at: ISODateTime
  sent_at: ISODateTime | null
  completed_at: ISODateTime | null
  has_signed_file: boolean
}
export interface Document extends DocumentSummary {
  message: string | null
  sequential_signing: boolean
  fields: Field[]
  file_name: string
  file_size: number
  signed_file_sha256: string | null
}
export interface DocumentListParams {
  status?: DocumentStatus
  q?: string
  scope?: 'mine' | 'all'
  page?: number
  per_page?: number
}
export interface DocumentUpdate {
  title?: string
  message?: string | null
  sequential_signing?: boolean
}

// ---------- recipients
export interface RecipientInput {
  name: string
  email: string
  signing_order?: number
}
export interface Recipient {
  id: number
  name: string
  email: string
  signing_order: number
  status: RecipientStatus
  signing_url: string | null
  sent_at: ISODateTime | null
  viewed_at: ISODateTime | null
  signed_at: ISODateTime | null
  declined_at: ISODateTime | null
  decline_reason: string | null
}

// ---------- fields
export interface FieldInput {
  id?: number
  recipient_id: number
  field_type: FieldType
  page: number
  x: number
  y: number
  width: number
  height: number
  required?: boolean
  label?: string | null
}
export interface Field {
  id: number
  recipient_id: number
  field_type: FieldType
  page: number
  x: number
  y: number
  width: number
  height: number
  required: boolean
  label: string | null
  value: string | null
}

// ---------- signing
export type CannotSignReason =
  | 'already_signed'
  | 'declined'
  | 'voided'
  | 'not_your_turn'
  | 'document_completed'

export interface SigningSession {
  document: {
    title: string
    message: string | null
    page_count: number
    owner_name: string
    status: DocumentStatus
    has_signed_file: boolean
  }
  recipient: {
    name: string
    email: string
    status: RecipientStatus
  }
  fields: Field[]
  can_sign: boolean
  reason: CannotSignReason | string | null
}
export interface CompleteRequest {
  consent: boolean
  fields: { id: number; value: string }[]
}

// ---------- audit
export type AuditAction =
  | 'document_created'
  | 'document_sent'
  | 'document_voided'
  | 'document_completed'
  | 'email_sent'
  | 'reminder_sent'
  | 'recipient_viewed'
  | 'recipient_signed'
  | 'recipient_declined'
  | 'signed_file_generated'

export interface AuditEvent {
  id: number
  action: AuditAction
  actor_name: string | null
  actor_email: string | null
  ip_address: string | null
  user_agent: string | null
  metadata: Record<string, unknown>
  created_at: ISODateTime
}
