"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Ban,
  CheckCircle2,
  ChevronDown,
  Clock,
  Download,
  FileDown,
  FileText,
  Fingerprint,
  Loader2,
  PencilLine,
  Trash2,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { AuditTrail } from "@/components/documents/audit-trail";
import { FieldValue } from "@/components/documents/field-value";
import { RecipientList } from "@/components/documents/recipient-list";
import { StatusBadge } from "@/components/documents/status-badge";
import { PdfPages } from "@/shared/pdf/pdf-pages";
import { PdfError, PdfSkeleton } from "@/shared/pdf/pdf-states";
import { useElementWidth } from "@/shared/lib/use-element-width";
import { usePdf } from "@/shared/pdf/use-pdf";
import { Button, buttonClasses } from "@/shared/ui/button";
import { Card, CardHeader } from "@/shared/ui/card";
import { useConfirm } from "@/shared/ui/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";
import { EmptyState } from "@/shared/ui/empty-state";
import { Skeleton } from "@/shared/ui/skeleton";
import { useToast } from "@/shared/ui/toaster";
import { errorMessage } from "@/shared/api";
import { documentsApi } from "@/lib/api/documents";
import type { Document } from "@/entities/document/types";
import { colorMap, neutralColor } from "@/lib/colors";
import { dateTime, fileSize, plural, relativeTime } from "@/lib/format";
import { useDocumentTitle } from "@/shared/lib/hooks";
import { clamp } from "@/shared/lib/utils";

function needsPolling(d: Document | undefined) {
  return Boolean(d && (d.status === "sent" || (d.status === "completed" && !d.has_signed_file)));
}

export function DetailView() {
  const params = useParams<{ id: string }>();
  const id = Number(params.id);
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [busy, setBusy] = useState<null | "void" | "delete" | "download">(null);

  const docQ = useQuery({
    queryKey: ["document", id],
    queryFn: () => documentsApi.get(id),
    enabled: id > 0,
    refetchInterval: (q) => (needsPolling(q.state.data) ? (q.state.data?.status === "completed" ? 2500 : 8000) : false),
    refetchIntervalInBackground: false,
  });
  const doc = docQ.data;
  const auditQ = useQuery({
    queryKey: ["audit", id, doc?.updated_at, doc?.status, doc?.has_signed_file],
    queryFn: () => documentsApi.auditEvents(id),
    enabled: Boolean(doc),
    placeholderData: (prev) => prev,
  });
  const pdf = usePdf(["document", id], () => documentsApi.file(id), Boolean(doc));
  const [setPreviewEl, previewWidth] = useElementWidth<HTMLDivElement>();
  const colors = useMemo(() => colorMap(doc?.recipients ?? []), [doc?.recipients]);
  useDocumentTitle(doc?.title);

  if (docQ.isPending) return <DetailSkeleton />;
  if (docQ.isError || !doc) {
    return (
      <EmptyState
        icon={<FileText />}
        title="Document not found"
        description={errorMessage(docQ.error, "It may have been deleted, or you don't have access to it.")}
        action={
          <Link href="/" className={buttonClasses({ variant: "outline" })}>
            Back to documents
          </Link>
        }
      />
    );
  }

  const signed = doc.recipients.filter((r) => r.status === "signed").length;
  const canDelete = doc.status === "draft" || doc.status === "voided" || doc.status === "declined";

  async function download(kind: "signed" | "original") {
    if (!doc) return;
    setBusy("download");
    try {
      if (kind === "signed") await documentsApi.downloadSigned(doc);
      else await documentsApi.downloadOriginal(doc);
    } catch (e) {
      toast.error("Download failed", errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  async function voidDoc() {
    if (!doc) return;
    const { confirmed, reason } = await confirm({
      title: "Void this document?",
      description: "Signing links stop working immediately and nobody else can sign. This can't be undone.",
      confirmLabel: "Void document",
      danger: true,
      reason: { label: "Reason (optional)", placeholder: "e.g. Terms changed, sending a new version", maxLength: 500 },
    });
    if (!confirmed) return;
    setBusy("void");
    try {
      const d = await documentsApi.void(doc.id, reason || undefined);
      qc.setQueryData(["document", d.id], d);
      void qc.invalidateQueries({ queryKey: ["documents"] });
      toast.success("Document voided");
    } catch (e) {
      toast.error("Couldn't void document", errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  async function deleteDoc() {
    if (!doc) return;
    const { confirmed } = await confirm({
      title: "Delete this document?",
      description: "The document and its audit trail will be permanently removed. This can't be undone.",
      confirmLabel: "Delete",
      danger: true,
    });
    if (!confirmed) return;
    setBusy("delete");
    try {
      await documentsApi.remove(doc.id);
      void qc.invalidateQueries({ queryKey: ["documents"] });
      qc.removeQueries({ queryKey: ["document", doc.id] });
      toast.success("Document deleted");
      router.replace("/");
    } catch (e) {
      toast.error("Couldn't delete document", errorMessage(e));
      setBusy(null);
    }
  }

  const pageWidth = clamp(previewWidth, 200, 760);

  return (
    <div className="space-y-6">
      <Link href="/" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-900">
        <ArrowLeft className="size-4" /> Documents
      </Link>

      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h1 className="text-2xl font-semibold tracking-tight break-words text-slate-900">{doc.title}</h1>
            <StatusBadge status={doc.status} />
          </div>
          <p className="mt-1.5 text-sm text-slate-500">
            {doc.owner.name} · {doc.file_name} · {plural(doc.page_count, "page")} · {fileSize(doc.file_size)}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          {doc.status === "draft" ? (
            <Link href={`/documents/${doc.id}/edit`} className={buttonClasses()}>
              <PencilLine /> Edit &amp; send
            </Link>
          ) : null}
          {doc.has_signed_file ? (
            <Button onClick={() => void download("signed")} loading={busy === "download"}>
              {busy === "download" ? null : <Download />} Download signed PDF
            </Button>
          ) : null}
          <DropdownMenu>
            <DropdownMenuTrigger className={buttonClasses({ variant: "outline" })}>
              More <ChevronDown />
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem onSelect={() => void download("original")}>
                <FileDown /> Download original
              </DropdownMenuItem>
              {doc.status === "sent" ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem danger onSelect={() => void voidDoc()} disabled={busy === "void"}>
                    <Ban /> Void document
                  </DropdownMenuItem>
                </>
              ) : null}
              {canDelete ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem danger onSelect={() => void deleteDoc()} disabled={busy === "delete"}>
                    <Trash2 /> Delete
                  </DropdownMenuItem>
                </>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <StatusBanner doc={doc} signed={signed} onDownload={() => void download("signed")} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <Card className="overflow-hidden">
          <CardHeader
            title="Preview"
            description={doc.status === "draft" ? "Fields are shown where signers will fill them in." : "Submitted values appear as recipients sign."}
          />
          <div className="bg-slate-100/70 p-3 sm:p-6">
            <div ref={setPreviewEl} className="mx-auto w-full max-w-[760px]">
              {pdf.error ? (
                <PdfError message={errorMessage(pdf.error, "The file may be damaged.")} />
              ) : !pdf.doc || previewWidth === 0 ? (
                <PdfSkeleton width={Math.max(200, previewWidth)} />
              ) : (
                <PdfPages
                  doc={pdf.doc}
                  sizes={pdf.sizes}
                  width={pageWidth}
                  renderOverlay={(page, px) =>
                    doc.fields
                      .filter((f) => f.page === page)
                      .map((f) => (
                        <FieldValue key={f.id} field={f} color={colors.get(f.recipient_id) ?? neutralColor} pageHeightPx={px.height} />
                      ))
                  }
                />
              )}
            </div>
          </div>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader
              title="Recipients"
              description={
                doc.recipients.length
                  ? doc.status === "draft"
                    ? plural(doc.recipients.length, "recipient")
                    : `${signed} of ${doc.recipients.length} signed${doc.sequential_signing ? " · in order" : ""}`
                  : "No recipients yet"
              }
            />
            {doc.recipients.length ? (
              <RecipientList doc={doc} colors={colors} onReminded={() => void auditQ.refetch()} />
            ) : (
              <p className="px-5 py-6 text-sm text-slate-500">Add recipients in the editor before sending.</p>
            )}
          </Card>

          {doc.message ? (
            <Card className="p-5">
              <p className="mb-1.5 text-xs font-medium tracking-wide text-slate-500 uppercase">Message to recipients</p>
              <p className="text-sm leading-relaxed whitespace-pre-line text-slate-700">{doc.message}</p>
            </Card>
          ) : null}

          <Card>
            <CardHeader title="Activity" description="Audit trail, oldest first" />
            {auditQ.data ? (
              auditQ.data.length ? (
                <AuditTrail events={auditQ.data} />
              ) : (
                <p className="px-5 py-6 text-sm text-slate-500">No activity yet.</p>
              )
            ) : (
              <div className="space-y-4 p-5">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="flex gap-3">
                    <Skeleton className="size-7 rounded-full" />
                    <div className="flex-1 space-y-1.5">
                      <Skeleton className="h-3.5 w-1/2" />
                      <Skeleton className="h-3 w-1/3" />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

function StatusBanner({ doc, signed, onDownload }: { doc: Document; signed: number; onDownload: () => void }) {
  const total = doc.recipients.length;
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

function DetailSkeleton() {
  return (
    <div className="space-y-6" aria-label="Loading document">
      <Skeleton className="h-4 w-24" />
      <div className="space-y-2">
        <Skeleton className="h-7 w-72" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <Skeleton className="h-20 w-full rounded-2xl" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <Skeleton className="h-[600px] rounded-2xl" />
        <Skeleton className="h-80 rounded-2xl" />
      </div>
    </div>
  );
}
