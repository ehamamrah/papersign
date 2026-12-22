"use client";

import { useQuery, useQueryClient, type UseQueryOptions } from "@tanstack/react-query";
import { useMemo } from "react";
import { documentsApi } from "./api";
import type { Document, DocumentStatus } from "./types";

/** What identifies one page of the documents list. */
export interface DocumentListFilters {
  status: DocumentStatus | undefined;
  q: string;
  scope: "mine" | "all";
  page: number;
}

/** Every TanStack Query key for documents. Nothing else in the app spells these out. */
export const documentKeys = {
  lists: ["documents"] as const,
  list: (filters: DocumentListFilters) => ["documents", filters] as const,
  detail: (id: number) => ["document", id] as const,
  /** Includes what changes when something happens to the document, so new events are fetched. */
  audit: (id: number, doc: Pick<Document, "updated_at" | "status" | "has_signed_file"> | undefined) =>
    ["audit", id, doc?.updated_at, doc?.status, doc?.has_signed_file] as const,
};

type PollingOptions = Pick<
  UseQueryOptions<Document, Error, Document, ReturnType<typeof documentKeys.detail>>,
  "refetchInterval" | "refetchIntervalInBackground"
>;

export function useDocument(id: number, options?: PollingOptions) {
  return useQuery({
    queryKey: documentKeys.detail(id),
    queryFn: () => documentsApi.get(id),
    enabled: id > 0,
    ...options,
  });
}

/** Cache updates after a mutation. The returned object is stable. */
export function useDocumentCache() {
  const qc = useQueryClient();
  return useMemo(
    () => ({
      set: (doc: Document) => qc.setQueryData<Document>(documentKeys.detail(doc.id), doc),
      patch: (id: number, change: (doc: Document) => Document) =>
        qc.setQueryData<Document>(documentKeys.detail(id), (doc) => (doc ? change(doc) : doc)),
      remove: (id: number) => qc.removeQueries({ queryKey: documentKeys.detail(id) }),
      invalidateLists: () => void qc.invalidateQueries({ queryKey: documentKeys.lists }),
    }),
    [qc],
  );
}
