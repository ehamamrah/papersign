"use client";

import { ArrowLeft, FileText } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo } from "react";
import { colorMap } from "@/entities/document";
import { errorMessage, isNotFound } from "@/shared/api";
import { useDocumentTitle } from "@/shared/lib/hooks";
import { buttonClasses } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { EmptyState } from "@/shared/ui/empty-state";
import { useDocumentActions } from "../model/use-document-actions";
import { useDocumentDetail } from "../model/use-document-detail";
import { ActivityCard } from "./activity-card";
import { DetailHeader } from "./detail-header";
import { DetailSkeleton } from "./detail-skeleton";
import { DocumentPreview } from "./document-preview";
import { RecipientsCard } from "./recipients-card";
import { StatusBanner } from "./status-banner";

export function DetailView() {
  const id = Number(useParams<{ id: string }>().id);
  const { docQ, auditQ, pdf } = useDocumentDetail(id);
  const doc = docQ.data;
  const actions = useDocumentActions(doc);
  const colors = useMemo(() => colorMap(doc?.recipients ?? []), [doc?.recipients]);
  useDocumentTitle(doc?.title);

  if (docQ.isPending) return <DetailSkeleton />;
  // A failed background refresh keeps showing what we have, unless the document is really gone.
  if (!doc || isNotFound(docQ.error)) {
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

  return (
    <div className="space-y-6">
      <Link href="/" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-900">
        <ArrowLeft className="size-4" /> Documents
      </Link>

      <DetailHeader
        doc={doc}
        busy={actions.busy}
        onDownload={(kind) => void actions.download(kind)}
        onVoid={() => void actions.voidDocument()}
        onDelete={() => void actions.deleteDocument()}
      />

      <StatusBanner doc={doc} onDownload={() => void actions.download("signed")} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <DocumentPreview pdf={pdf} fields={doc.fields} colors={colors} draft={doc.status === "draft"} />

        <div className="space-y-6">
          <RecipientsCard doc={doc} colors={colors} onReminded={() => void auditQ.refetch()} />

          {doc.message ? (
            <Card className="p-5">
              <p className="mb-1.5 text-xs font-medium tracking-wide text-slate-500 uppercase">Message to recipients</p>
              <p className="text-sm leading-relaxed whitespace-pre-line text-slate-700">{doc.message}</p>
            </Card>
          ) : null}

          <ActivityCard events={auditQ.data} />
        </div>
      </div>
    </div>
  );
}
