import type { AuditAction, DocumentStatus, FieldType, RecipientStatus } from "./types";

export const documentStatusLabel: Record<DocumentStatus, string> = {
  draft: "Draft",
  sent: "Awaiting signatures",
  completed: "Completed",
  declined: "Declined",
  voided: "Voided",
};

export const documentStatusTab: Record<DocumentStatus, string> = {
  draft: "Drafts",
  sent: "In progress",
  completed: "Completed",
  declined: "Declined",
  voided: "Voided",
};

export const recipientStatusLabel: Record<RecipientStatus, string> = {
  pending: "Waiting",
  sent: "Sent",
  viewed: "Viewed",
  signed: "Signed",
  declined: "Declined",
};

export const fieldTypeLabel: Record<FieldType, string> = {
  signature: "Signature",
  initials: "Initials",
  date: "Date signed",
  text: "Text",
  checkbox: "Checkbox",
  name: "Full name",
  email: "Email",
};

export const auditActionLabel: Record<AuditAction, string> = {
  document_created: "Document created",
  document_sent: "Sent for signature",
  document_voided: "Document voided",
  document_completed: "All parties signed",
  email_sent: "Signing email sent",
  reminder_sent: "Reminder sent",
  recipient_viewed: "Document viewed",
  recipient_signed: "Signed",
  recipient_declined: "Declined to sign",
  signed_file_generated: "Signed PDF generated",
};
