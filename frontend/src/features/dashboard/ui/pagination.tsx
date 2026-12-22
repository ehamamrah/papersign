"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ListMeta } from "@/entities/document";
import { Button } from "@/shared/ui/button";

/** `page` is the requested page; `meta` describes the one on screen, which may still be the previous. */
export function Pagination({
  meta,
  page,
  onPage,
}: {
  meta: Pick<ListMeta, "page" | "per_page" | "total">;
  page: number;
  onPage: (page: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(meta.total / meta.per_page));
  return (
    <div className="flex items-center justify-between gap-4 text-sm text-slate-500">
      <span className="tabular-nums">
        {(meta.page - 1) * meta.per_page + 1}–{Math.min(meta.page * meta.per_page, meta.total)} of {meta.total}
      </span>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          <ChevronLeft /> Previous
        </Button>
        <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>
          Next <ChevronRight />
        </Button>
      </div>
    </div>
  );
}
