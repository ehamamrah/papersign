"use client";

import { Ban, CheckCircle2, Clock, Download, Fingerprint, Loader2, XCircle } from "lucide-react";
import { signingProgress, type Document } from "@/entities/document";
import { dateTime, relativeTime } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";

type BannerDocument = Pick<
  Document,
  "status" | "recipients" | "sent_at" | "completed_at" | "has_signed_file" | "signed_file_sha256"
>;

/** One-card summary of where the document stands. Drafts have none. */
export function StatusBanner({ doc, onDownload }: { doc: BannerDocument; onDownload: () => void }) {
  const { signed, total } = signingProgress(doc.recipients);
  if (doc.status === "sent") {
    const pct = total ? Math.round((signed / total) * 100) : 0;
    return (
      <Card className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
          <Clock className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-medium text-slate-900">
            Waiting for signatures · {signed} of {total} signed
          </p>
          <p className="text-sm text-slate-500">Sent {relativeTime(doc.sent_at)} · this page updates automatically.</p>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 sm:w-48" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full bg-amber-500 transition-[width] duration-500" style={{ width: `${pct}%` }} />
        </div>
      </Card>
    );
  }
  if (doc.status === "completed") {
    return (
      <Card className="border-emerald-200 bg-gradient-to-br from-emerald-50 to-white p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-600">
            <CheckCircle2 className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-medium text-emerald-950">Completed {relativeTime(doc.completed_at)}</p>
            <p className="text-sm text-emerald-800/80">
              {doc.has_signed_file
                ? "Everyone has signed. The signed PDF includes an audit certificate page."
                : "Everyone has signed. We're generating the signed PDF…"}
            </p>
          </div>
          {doc.has_signed_file ? (
            <Button variant="outline" onClick={onDownload} className="border-emerald-200">
              <Download /> Download
            </Button>
          ) : (
            <Loader2 className="size-5 animate-spin text-emerald-600" />
          )}
        </div>
        {doc.signed_file_sha256 ? (
          <p className="mt-4 flex items-start gap-2 border-t border-emerald-100 pt-3 text-xs text-emerald-900/70">
            <Fingerprint className="mt-px size-3.5 shrink-0" />
            <span className="min-w-0 break-all">
              <span className="font-medium">SHA-256</span> <span className="font-mono">{doc.signed_file_sha256}</span>
            </span>
          </p>
        ) : null}
      </Card>
    );
  }
  if (doc.status === "declined") {
    const who = doc.recipients.find((r) => r.status === "declined");
    return (
      <Card className="flex gap-4 border-rose-200 bg-rose-50/60 p-5">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-600">
          <XCircle className="size-5" />
        </span>
        <div className="min-w-0">
          <p className="font-medium text-rose-950">
            {who ? `${who.name} declined to sign` : "Declined"}
            {who?.declined_at ? <span className="font-normal text-rose-800/70"> · {dateTime(who.declined_at)}</span> : null}
          </p>
          <p className="text-sm text-rose-800/80">
            {who?.decline_reason ? `“${who.decline_reason}”` : "No reason was given."} Signing has stopped for everyone.
          </p>
        </div>
      </Card>
    );
  }
  if (doc.status === "voided") {
    return (
      <Card className="flex gap-4 bg-slate-50 p-5">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-slate-200/70 text-slate-500">
          <Ban className="size-5" />
        </span>
        <div>
          <p className="font-medium text-slate-900">This document was voided</p>
          <p className="text-sm text-slate-500">Signing links no longer work. You can delete it or keep it for your records.</p>
        </div>
      </Card>
    );
  }
  return null;
}
