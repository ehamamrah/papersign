"use client";

import { Download, Eye, FileText, MoreHorizontal, PencilLine, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";
import type { DocumentSummary } from "@/entities/document/types";
import { plural, relativeTime } from "@/lib/format";
import { cn } from "@/shared/lib/utils";
import { RecipientStack, signingProgress } from "./recipient-stack";
import { StatusBadge } from "./status-badge";

const iconTone: Record<DocumentSummary["status"], string> = {
  draft: "bg-slate-100 text-slate-500",
  sent: "bg-amber-50 text-amber-600",
  completed: "bg-emerald-50 text-emerald-600",
  declined: "bg-rose-50 text-rose-500",
  voided: "bg-slate-100 text-slate-400",
};

export function documentHref(d: Pick<DocumentSummary, "id" | "status">) {
  return d.status === "draft" ? `/documents/${d.id}/edit` : `/documents/${d.id}`;
}

function subtitle(d: DocumentSummary): string {
  const { signed, total } = signingProgress(d.recipients);
  switch (d.status) {
    case "draft":
      return total ? `Draft · ${plural(total, "recipient")}` : "Draft · no recipients yet";
    case "sent":
      return `${signed} of ${total} signed · sent ${relativeTime(d.sent_at)}`;
    case "completed":
      return `Completed ${relativeTime(d.completed_at)}`;
    case "declined": {
      const who = d.recipients.find((r) => r.status === "declined");
      return who ? `Declined by ${who.name}` : "Declined";
    }
    case "voided":
      return `Voided · updated ${relativeTime(d.updated_at)}`;
  }
}

export function DocumentRow({
  doc,
  showOwner,
  onDelete,
  onDownload,
}: {
  doc: DocumentSummary;
  showOwner?: boolean;
  onDelete: (d: DocumentSummary) => void;
  onDownload: (d: DocumentSummary) => void;
}) {
  const router = useRouter();
  const href = documentHref(doc);
  const canDelete = doc.status === "draft" || doc.status === "voided" || doc.status === "declined";
  const { signed, total } = signingProgress(doc.recipients);

  return (
    <li className="group relative flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-slate-50/80 sm:gap-4 sm:px-5">
      <span className={cn("hidden size-10 shrink-0 items-center justify-center rounded-xl sm:flex", iconTone[doc.status])}>
        <FileText className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <Link href={href} className="block truncate text-[15px] font-medium text-slate-900 after:absolute after:inset-0 sm:text-sm">
          {doc.title}
        </Link>
        <p className="mt-0.5 truncate text-[13px] text-slate-500">
          {subtitle(doc)}
          {showOwner ? <span className="text-slate-400"> · {doc.owner.name}</span> : null}
        </p>
        <div className="mt-2 flex items-center gap-2 sm:hidden">
          <StatusBadge status={doc.status} />
        </div>
      </div>
      <div className="hidden w-36 shrink-0 md:block">
        {total ? (
          <div className="flex items-center gap-2.5">
            <RecipientStack recipients={doc.recipients} max={3} />
            {doc.status === "sent" ? (
              <span className="text-xs text-slate-500 tabular-nums">
                {signed}/{total}
              </span>
            ) : null}
          </div>
        ) : (
          <span className="text-xs text-slate-400">—</span>
        )}
      </div>
      <div className="hidden w-44 shrink-0 sm:block">
        <StatusBadge status={doc.status} />
      </div>
      <div className="hidden w-24 shrink-0 text-right text-xs text-slate-500 lg:block">{relativeTime(doc.updated_at)}</div>
      <DropdownMenu>
        <DropdownMenuTrigger
          className="relative z-10 flex size-9 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-200/60 hover:text-slate-700 data-[state=open]:bg-slate-200/60"
          aria-label={`Actions for ${doc.title}`}
        >
          <MoreHorizontal className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          {doc.status === "draft" ? (
            <DropdownMenuItem onSelect={() => router.push(`/documents/${doc.id}/edit`)}>
              <PencilLine /> Edit fields
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem onSelect={() => router.push(`/documents/${doc.id}`)}>
            <Eye /> View details
          </DropdownMenuItem>
          {doc.has_signed_file ? (
            <DropdownMenuItem onSelect={() => onDownload(doc)}>
              <Download /> Download signed PDF
            </DropdownMenuItem>
          ) : null}
          {canDelete ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem danger onSelect={() => onDelete(doc)}>
                <Trash2 /> Delete
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}
