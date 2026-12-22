"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { documentKeys, documentsApi, type DocumentListFilters, type DocumentStatus } from "@/entities/document";
import { useDebouncedValue } from "@/shared/lib/hooks";

const PER_PAGE = 20;

export type Scope = DocumentListFilters["scope"];

/** Search, status and scope plus the matching page of documents. Changing any of them goes back to page 1. */
export function useDocumentList({ canSeeAll }: { canSeeAll: boolean }) {
  const [status, setStatus] = useState<DocumentStatus | undefined>();
  const [search, setSearch] = useState("");
  const [scope, setScope] = useState<Scope>("mine");
  const [page, setPage] = useState(1);
  const q = useDebouncedValue(search.trim(), 300);

  const query = useQuery({
    queryKey: documentKeys.list({ status, q, scope, page }),
    queryFn: () =>
      documentsApi.list({ status, q: q || undefined, scope: canSeeAll ? scope : undefined, page, per_page: PER_PAGE }),
    placeholderData: keepPreviousData,
  });

  return {
    query,
    docs: query.data?.data ?? [],
    meta: query.data?.meta,
    page,
    setPage,
    status,
    changeStatus: (s: DocumentStatus | undefined) => {
      setStatus(s);
      setPage(1);
    },
    search,
    changeSearch: (s: string) => {
      setSearch(s);
      setPage(1);
    },
    clearSearch: () => setSearch(""),
    scope,
    changeScope: (s: Scope) => {
      setScope(s);
      setPage(1);
    },
    filtered: Boolean(status || q),
    clearFilters: () => {
      setSearch("");
      setStatus(undefined);
    },
  };
}
