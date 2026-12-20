// TypeScript mirror of contracts/openapi.yaml (v1.1.2). Keep 1:1 with the schemas.

export type ErrorCode =
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "validation_failed"
  | "invalid_state"
  | "not_ready"
  | "rate_limited"
  | "server_error";

/** `details` keys: attribute names; `fields[<index>].<attr>` for PUT /fields; `fields.<id>` / `consent` for /sign/complete (CR-002). */
export type ErrorDetails = Record<string, string[]>;

export interface ErrorBody {
  error: {
    code: ErrorCode | string;
    message: string;
    details?: ErrorDetails;
  };
}

export interface Envelope<T> {
  data: T;
}

export interface SetupStatus {
  needs_setup: boolean;
}

export interface SetupRequest {
  name: string;
  email: string;
  password: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export type UserRole = "admin" | "member";

export interface User {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  created_at: string;
}

export interface AuthSuccess {
  token: string;
  user: User;
}

export interface ProfileUpdate {
  name?: string;
  email?: string;
  password?: string;
  current_password?: string;
}

export interface UserCreate {
  name: string;
  email: string;
  password: string;
  role: UserRole;
  send_welcome_email?: boolean;
}

export interface UserUpdate {
  name?: string;
  email?: string;
  password?: string;
  role?: UserRole;
}

export type DocumentStatus = "draft" | "sent" | "completed" | "declined" | "voided";
export const DOCUMENT_STATUSES: DocumentStatus[] = ["draft", "sent", "completed", "declined", "voided"];

/** pending = document still a draft or waiting for its turn in sequential signing */
export type RecipientStatus = "pending" | "sent" | "viewed" | "signed" | "declined";

export type FieldType = "signature" | "initials" | "date" | "text" | "checkbox" | "name" | "email";
export const FIELD_TYPES: FieldType[] = ["signature", "initials", "date", "text", "checkbox", "name", "email"];

export type StatusCounts = Record<DocumentStatus, number>;

export interface ListMeta {
  page: number;
  per_page: number;
  /** Total matching the current filters */
  total: number;
  /** Counts per status within the current scope, ignoring status/q filters */
  counts: StatusCounts;
}

export interface DocumentListQuery {
  status?: DocumentStatus;
  q?: string;
  scope?: "mine" | "all";
  page?: number;
  per_page?: number;
}

export interface OwnerRef {
  id: number;
  name: string;
  email: string;
}

export interface Recipient {
  id: number;
  name: string;
  email: string;
  signing_order: number;
  status: RecipientStatus;
  /** Absolute signing link; only for owner/admins and only once status is not pending */
  signing_url: string | null;
  sent_at: string | null;
  viewed_at: string | null;
  signed_at: string | null;
  declined_at: string | null;
  decline_reason: string | null;
}

export interface RecipientInput {
  name: string;
  email: string;
  /** minimum 1, default 1 */
  signing_order?: number;
}

export interface DocumentSummary {
  id: number;
  title: string;
  status: DocumentStatus;
  page_count: number;
  owner: OwnerRef;
  recipients: Recipient[];
  created_at: string;
  updated_at: string;
  sent_at: string | null;
  completed_at: string | null;
  has_signed_file: boolean;
}

export interface Document extends DocumentSummary {
  message: string | null;
  sequential_signing: boolean;
  fields: Field[];
  file_name: string;
  /** bytes */
  file_size: number;
  /** Hex SHA-256 of the final signed PDF */
  signed_file_sha256: string | null;
}

export interface DocumentUpdate {
  title?: string;
  message?: string | null;
  sequential_signing?: boolean;
}

/**
 * Field geometry is normalized to the page as displayed (pdf.js default viewport, CR-001):
 * origin top-left, x/y/width/height in 0..1, x + width <= 1, y + height <= 1, page is 1-based.
 */
export interface FieldInput {
  /** Omit to create a new field */
  id?: number;
  recipient_id: number;
  field_type: FieldType;
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
  /** default true */
  required?: boolean;
  label?: string | null;
}

export interface Field {
  id: number;
  recipient_id: number;
  field_type: FieldType;
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
  required: boolean;
  label: string | null;
  /** Submitted value once the recipient has signed, otherwise null. Signature/initials: PNG data URL. */
  value: string | null;
}

export type SigningReason = "already_signed" | "declined" | "voided" | "not_your_turn" | "document_completed";

export interface SigningSession {
  document: {
    title: string;
    message: string | null;
    page_count: number;
    owner_name: string;
    status: DocumentStatus;
    has_signed_file: boolean;
  };
  recipient: {
    name: string;
    email: string;
    status: RecipientStatus;
  };
  /** Only this recipient's fields */
  fields: Field[];
  can_sign: boolean;
  /** Why can_sign is false; null when can_sign=true */
  reason: SigningReason | string | null;
}

export interface SigningFieldValue {
  id: number;
  value: string;
}

export interface SigningComplete {
  consent: boolean;
  fields: SigningFieldValue[];
}

export type AuditAction =
  | "document_created"
  | "document_sent"
  | "document_voided"
  | "document_completed"
  | "email_sent"
  | "reminder_sent"
  | "recipient_viewed"
  | "recipient_signed"
  | "recipient_declined"
  | "signed_file_generated";

export interface AuditEvent {
  id: number;
  action: AuditAction;
  actor_name: string | null;
  actor_email: string | null;
  ip_address: string | null;
  user_agent: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}
