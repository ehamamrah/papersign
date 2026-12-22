import { Badge, type BadgeTone } from "@/shared/ui/badge";
import { documentStatusLabel, recipientStatusLabel } from "../labels";
import type { DocumentStatus, RecipientStatus } from "../types";

const documentTone: Record<DocumentStatus, BadgeTone> = {
  draft: "neutral",
  sent: "warning",
  completed: "success",
  declined: "danger",
  voided: "muted",
};

const recipientTone: Record<RecipientStatus, BadgeTone> = {
  pending: "muted",
  sent: "info",
  viewed: "brand",
  signed: "success",
  declined: "danger",
};

export function StatusBadge({ status, className }: { status: DocumentStatus; className?: string }) {
  return (
    <Badge tone={documentTone[status]} dot className={className}>
      {documentStatusLabel[status]}
    </Badge>
  );
}

export function RecipientStatusBadge({ status, className }: { status: RecipientStatus; className?: string }) {
  return (
    <Badge tone={recipientTone[status]} className={className}>
      {recipientStatusLabel[status]}
    </Badge>
  );
}
