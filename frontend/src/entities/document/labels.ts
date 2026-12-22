import type { DocumentStatus, FieldType, RecipientStatus } from "./types";

export const documentStatusLabel: Record<DocumentStatus, string> = {
  draft: "Draft",
  sent: "Awaiting signatures",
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
