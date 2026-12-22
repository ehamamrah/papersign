// TypeScript mirror of the signing schemas in contracts/openapi.yaml (v1.1.2). Keep 1:1 with them.

import type { DocumentStatus, Field, RecipientStatus } from "@/entities/document";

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
