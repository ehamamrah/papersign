import { Check, X } from "lucide-react";
import { Avatar } from "@/shared/ui/avatar";
import type { Recipient } from "@/entities/document/types";
import { recipientStatusLabel } from "@/lib/format";
import { cn } from "@/shared/lib/utils";

/** Overlapping avatars with a small status mark per recipient. */
export function RecipientStack({ recipients, max = 4 }: { recipients: Recipient[]; max?: number }) {
  const shown = recipients.slice(0, max);
  const extra = recipients.length - shown.length;
  return (
    <div className="flex items-center -space-x-1.5">
      {shown.map((r) => (
        <span key={r.id} className="relative" title={`${r.name} · ${recipientStatusLabel[r.status]}`}>
          <Avatar name={r.name} seed={r.email} size="sm" className="ring-2 ring-white" />
          {r.status === "signed" || r.status === "declined" ? (
            <span
              className={cn(
                "absolute -right-0.5 -bottom-0.5 flex size-3.5 items-center justify-center rounded-full ring-2 ring-white",
                r.status === "signed" ? "bg-emerald-500" : "bg-rose-500",
              )}
            >
              {r.status === "signed" ? (
                <Check className="size-2.5 text-white" strokeWidth={3.5} />
              ) : (
                <X className="size-2.5 text-white" strokeWidth={3.5} />
              )}
            </span>
          ) : null}
        </span>
      ))}
      {extra > 0 ? (
        <span className="relative flex size-7 items-center justify-center rounded-full bg-slate-100 text-[11px] font-semibold text-slate-600 ring-2 ring-white">
          +{extra}
        </span>
      ) : null}
    </div>
  );
}

export function signingProgress(recipients: Recipient[]) {
  const signed = recipients.filter((r) => r.status === "signed").length;
  return { signed, total: recipients.length };
}
