"use client";

import { useQuery } from "@tanstack/react-query";
import { documentKeys, documentsApi, useDocument, type Document } from "@/entities/document";
import { usePdf } from "@/shared/pdf/use-pdf";

/** How often to re-fetch: while people are signing, and faster while the signed PDF is generated. */
function pollInterval(d: Pick<Document, "status" | "has_signed_file"> | undefined): number | false {
  if (d?.status === "sent") return 8000;
  if (d?.status === "completed" && !d.has_signed_file) return 2500;
  return false;
}

/** The document (polled while it can still change), its audit trail and its PDF. */
export function useDocumentDetail(id: number) {
  const docQ = useDocument(id, {
    refetchInterval: (q) => pollInterval(q.state.data),
    refetchIntervalInBackground: false,
  });
  const doc = docQ.data;
  const auditQ = useQuery({
    queryKey: documentKeys.audit(id, doc),
    queryFn: () => documentsApi.auditEvents(id),
    enabled: Boolean(doc),
    placeholderData: (prev) => prev,
  });
  const pdf = usePdf(documentKeys.detail(id), () => documentsApi.file(id), Boolean(doc));
  return { docQ, auditQ, pdf };
}
