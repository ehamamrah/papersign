"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { documentKeys, documentsApi, useDocument, useDocumentCache } from "@/entities/document";
import { errorMessage } from "@/shared/api";
import { useDocumentTitle } from "@/shared/lib/hooks";
import { usePdf } from "@/shared/pdf/use-pdf";
import { useToast } from "@/shared/ui/toaster";

/** The draft being edited, its PDF, and renaming it. Sent documents redirect to their detail page. */
export function useEditorDocument(docId: number) {
  const router = useRouter();
  const toast = useToast();
  const cache = useDocumentCache();
  const docQ = useDocument(docId);
  const doc = docQ.data;
  const pdf = usePdf(documentKeys.detail(docId), () => documentsApi.file(docId), Boolean(doc));
  useDocumentTitle(doc ? `Edit · ${doc.title}` : null);

  useEffect(() => {
    if (doc && doc.status !== "draft") router.replace(`/documents/${doc.id}`);
  }, [doc, router]);

  async function rename(title: string) {
    try {
      const d = await documentsApi.update(docId, { title });
      cache.patch(docId, (old) => ({ ...old, title: d.title }));
      cache.invalidateLists();
    } catch (e) {
      toast.error("Couldn't rename document", errorMessage(e));
    }
  }

  return { docQ, doc, pdf, rename };
}
