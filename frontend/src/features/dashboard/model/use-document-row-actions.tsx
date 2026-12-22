"use client";

import { useMutation } from "@tanstack/react-query";
import { documentsApi, useDocumentCache, type DocumentSummary } from "@/entities/document";
import { errorMessage } from "@/shared/api";
import { useConfirm } from "@/shared/ui/confirm-dialog";
import { useToast } from "@/shared/ui/toaster";

type Target = Pick<DocumentSummary, "id" | "title">;

/** Delete (after confirmation) and download, for the row menu. */
export function useDocumentRowActions() {
  const toast = useToast();
  const confirm = useConfirm();
  const cache = useDocumentCache();

  const del = useMutation({
    mutationFn: (d: Target) => documentsApi.remove(d.id),
    onSuccess: (_, d) => {
      toast.success("Document deleted", d.title);
      cache.invalidateLists();
    },
    onError: (e) => toast.error("Couldn't delete document", errorMessage(e)),
  });

  async function remove(d: Target) {
    const { confirmed } = await confirm({
      title: "Delete this document?",
      description: (
        <>
          <span className="font-medium text-slate-700">{d.title}</span> and its audit trail will be permanently
          removed. This can&apos;t be undone.
        </>
      ),
      confirmLabel: "Delete",
      danger: true,
    });
    if (confirmed) del.mutate(d);
  }

  async function download(d: Target) {
    try {
      await documentsApi.downloadSigned(d);
    } catch (e) {
      toast.error("Download failed", errorMessage(e));
    }
  }

  return { remove, download };
}
