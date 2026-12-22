import type { DocumentStatus, Recipient } from "./types";

/** Sent and completed documents are kept; the API refuses to delete them. */
export function canDeleteDocument(status: DocumentStatus): boolean {
  return status === "draft" || status === "voided" || status === "declined";
}

/** Recipients as they should be listed: by signing order when it matters, otherwise as added. */
export function orderedRecipients(recipients: Recipient[], sequential: boolean): Recipient[] {
  return sequential ? [...recipients].sort((a, b) => a.signing_order - b.signing_order || a.id - b.id) : recipients;
}

export function signingProgress(recipients: Pick<Recipient, "status">[]) {
  const signed = recipients.filter((r) => r.status === "signed").length;
  return { signed, total: recipients.length };
}
