import type { AuditAction, DocumentStatus, FieldType, RecipientStatus } from "@/entities/document/types";

const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });

export function relativeTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const diff = (new Date(iso).getTime() - Date.now()) / 1000;
  const abs = Math.abs(diff);
  if (abs < 45) return "just now";
  if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
  if (abs < 86400 * 7) return rtf.format(Math.round(diff / 86400), "day");
  return shortDate(iso);
}

export function shortDate(iso: string | null | undefined): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export function dateTime(iso: string | null | undefined): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function todayISO(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function plural(n: number, one: string, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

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
