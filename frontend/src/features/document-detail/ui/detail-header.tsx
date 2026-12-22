"use client";

import { Ban, ChevronDown, Download, FileDown, PencilLine, Trash2 } from "lucide-react";
import Link from "next/link";
import { canDeleteDocument, StatusBadge, type Document } from "@/entities/document";
import { fileSize, plural } from "@/shared/lib/format";
import { Button, buttonClasses } from "@/shared/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";
import type { BusyAction } from "../model/use-document-actions";

type HeaderDocument = Pick<
  Document,
  "id" | "title" | "status" | "owner" | "file_name" | "file_size" | "page_count" | "has_signed_file"
>;

/** Title, file facts and the actions the current status allows. */
export function DetailHeader({
  doc,
  busy,
  onDownload,
  onVoid,
  onDelete,
}: {
  doc: HeaderDocument;
  busy: BusyAction;
  onDownload: (kind: "signed" | "original") => void;
  onVoid: () => void;
  onDelete: () => void;
}) {
  return (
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
          <Button onClick={() => onDownload("signed")} loading={busy === "download"}>
            {busy === "download" ? null : <Download />} Download signed PDF
          </Button>
        ) : null}
        <DropdownMenu>
          <DropdownMenuTrigger className={buttonClasses({ variant: "outline" })}>
            More <ChevronDown />
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem onSelect={() => onDownload("original")}>
              <FileDown /> Download original
            </DropdownMenuItem>
            {doc.status === "sent" ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem danger onSelect={onVoid} disabled={busy === "void"}>
                  <Ban /> Void document
                </DropdownMenuItem>
              </>
            ) : null}
            {canDeleteDocument(doc.status) ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem danger onSelect={onDelete} disabled={busy === "delete"}>
                  <Trash2 /> Delete
                </DropdownMenuItem>
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}
