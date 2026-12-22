"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { documentsApi, useDocumentCache, type Document } from "@/entities/document";
import { errorMessage } from "@/shared/api";
import { useConfirm } from "@/shared/ui/confirm-dialog";
import { useToast } from "@/shared/ui/toaster";

export type BusyAction = "void" | "delete" | "download" | null;

/** Download, void and delete for one document, with confirmations and toasts. */
export function useDocumentActions(doc: Pick<Document, "id" | "title" | "file_name"> | undefined) {
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  const cache = useDocumentCache();
  const [busy, setBusy] = useState<BusyAction>(null);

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

  async function voidDocument() {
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
      cache.set(await documentsApi.void(doc.id, reason || undefined));
      cache.invalidateLists();
      toast.success("Document voided");
    } catch (e) {
      toast.error("Couldn't void document", errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  async function deleteDocument() {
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
      cache.invalidateLists();
      cache.remove(doc.id);
      toast.success("Document deleted");
      router.replace("/");
    } catch (e) {
      toast.error("Couldn't delete document", errorMessage(e));
      setBusy(null);
    }
  }

  return { busy, download, voidDocument, deleteDocument };
}
