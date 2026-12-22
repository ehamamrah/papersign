"use client";

import { FileUp, Plus, SearchX } from "lucide-react";
import Link from "next/link";
import type { DocumentSummary } from "@/entities/document";
import { cn } from "@/shared/lib/utils";
import { Button, buttonClasses } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/empty-state";
import { Skeleton } from "@/shared/ui/skeleton";
import { DocumentRow } from "./document-row";

export function DocumentList({
  docs,
  stale,
  showOwner,
  onDelete,
  onDownload,
}: {
  docs: DocumentSummary[];
  /** Showing the previous result while the next one loads */
  stale: boolean;
  showOwner: (d: DocumentSummary) => boolean;
  onDelete: (d: DocumentSummary) => void;
  onDownload: (d: DocumentSummary) => void;
}) {
  return (
    <>
      <div className="hidden items-center gap-4 border-b border-slate-100 bg-slate-50/60 px-5 py-2.5 text-xs font-medium text-slate-500 sm:flex">
        <span className="w-10" />
        <span className="flex-1">Document</span>
        <span className="hidden w-36 md:block">Recipients</span>
        <span className="w-44">Status</span>
        <span className="hidden w-24 text-right lg:block">Updated</span>
        <span className="w-9" />
      </div>
      <ul className={cn("divide-y divide-slate-100 transition-opacity", stale && "opacity-60")}>
        {docs.map((d) => (
          <DocumentRow
            key={d.id}
            doc={d}
            showOwner={showOwner(d)}
            onDelete={onDelete}
            onDownload={onDownload}
          />
        ))}
      </ul>
    </>
  );
}

export function NoMatches({ onClear }: { onClear: () => void }) {
  return (
    <EmptyState
      icon={<SearchX />}
      title="No matching documents"
      description="Try a different search or status filter."
      action={
        <Button
          variant="outline"
          onClick={onClear}
        >
          Clear filters
        </Button>
      }
    />
  );
}

export function NoDocuments() {
  return (
    <EmptyState
      icon={<FileUp />}
      title="Send your first document"
      description="Upload a PDF, drop in signature fields for each recipient and send it off. Signers don't need an account."
      action={
        <Link href="/documents/new" className={buttonClasses()}>
          <Plus /> Upload a PDF
        </Link>
      }
    />
  );
}

export function ListSkeleton() {
  return (
    <ul className="divide-y divide-slate-100" aria-label="Loading documents">
      {Array.from({ length: 5 }).map((_, i) => (
        <li key={i} className="flex items-center gap-4 px-5 py-4">
          <Skeleton className="hidden size-10 rounded-xl sm:block" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-2/5" />
            <Skeleton className="h-3 w-1/4" />
          </div>
          <Skeleton className="hidden h-7 w-24 rounded-full md:block" />
          <Skeleton className="hidden h-5 w-28 rounded-full sm:block" />
        </li>
      ))}
    </ul>
  );
}
