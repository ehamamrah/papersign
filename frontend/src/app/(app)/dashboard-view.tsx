"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, FileUp, Plus, Search, SearchX, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { DocumentRow } from "@/components/documents/document-row";
import { Button, buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toaster";
import { errorMessage } from "@/lib/api/client";
import { documentsApi } from "@/lib/api/documents";
import { DOCUMENT_STATUSES, type DocumentStatus, type DocumentSummary } from "@/lib/api/types";
import { useAuth } from "@/lib/auth";
import { documentStatusTab } from "@/lib/format";
import { useDebouncedValue } from "@/lib/hooks";
import { cn } from "@/lib/utils";

const PER_PAGE = 20;

export function DashboardView() {
  const { isAdmin, user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const qc = useQueryClient();
  const [status, setStatus] = useState<DocumentStatus | undefined>();
  const [search, setSearch] = useState("");
  const [scope, setScope] = useState<"mine" | "all">("mine");
  const [page, setPage] = useState(1);
  const q = useDebouncedValue(search.trim(), 300);

  const query = useQuery({
    queryKey: ["documents", { status, q, scope, page }],
    queryFn: () => documentsApi.list({ status, q: q || undefined, scope: isAdmin ? scope : undefined, page, per_page: PER_PAGE }),
    placeholderData: keepPreviousData,
  });

  const del = useMutation({
    mutationFn: (d: DocumentSummary) => documentsApi.remove(d.id),
    onSuccess: (_, d) => {
      toast.success("Document deleted", d.title);
      void qc.invalidateQueries({ queryKey: ["documents"] });
    },
    onError: (e) => toast.error("Couldn't delete document", errorMessage(e)),
  });

  async function onDelete(d: DocumentSummary) {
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

  async function onDownload(d: DocumentSummary) {
    try {
      await documentsApi.downloadSigned(d);
    } catch (e) {
      toast.error("Download failed", errorMessage(e));
    }
  }

  const meta = query.data?.meta;
  const docs = query.data?.data ?? [];
  const counts = meta?.counts;
  const total = counts ? Object.values(counts).reduce((a, b) => a + b, 0) : undefined;
  const filtered = Boolean(status || q);
  const pages = meta ? Math.max(1, Math.ceil(meta.total / meta.per_page)) : 1;

  const tabs: { key: DocumentStatus | undefined; label: string; count?: number }[] = [
    { key: undefined, label: "All", count: total },
    ...DOCUMENT_STATUSES.map((s) => ({ key: s, label: documentStatusTab[s], count: counts?.[s] })),
  ];

  const firstName = user?.name.split(/\s+/)[0];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Documents"
        description={firstName ? `Welcome back, ${firstName}. Here's what's happening with your documents.` : undefined}
        actions={
          <Link href="/documents/new" className={buttonClasses({ className: "hidden sm:inline-flex" })}>
            <Plus /> New document
          </Link>
        }
      />

      <div className="space-y-3">
        <div className="-mx-4 overflow-x-auto px-4 no-scrollbar sm:mx-0 sm:px-0">
          <div className="flex w-max gap-1 rounded-xl bg-slate-200/50 p-1" role="tablist" aria-label="Filter by status">
            {tabs.map((t) => {
              const active = status === t.key;
              return (
                <button
                  key={t.label}
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setStatus(t.key);
                    setPage(1);
                  }}
                  className={cn(
                    "flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium whitespace-nowrap transition-all",
                    active ? "bg-white text-slate-900 shadow-card" : "text-slate-600 hover:text-slate-900",
                  )}
                >
                  {t.label}
                  {t.count !== undefined ? (
                    <span
                      className={cn(
                        "min-w-5 rounded-md px-1.5 py-px text-center text-xs tabular-nums",
                        active ? "bg-brand-50 text-brand-700" : "bg-slate-200/70 text-slate-500",
                      )}
                    >
                      {t.count}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search by title, recipient name or email"
              aria-label="Search documents"
              className="h-11 w-full rounded-xl border border-slate-200 bg-white pr-10 pl-10 text-[16px] shadow-xs placeholder:text-slate-400 hover:border-slate-300 focus:border-brand-500 focus:ring-4 focus:ring-brand-500/15 focus:outline-none sm:h-10 sm:text-sm [&::-webkit-search-cancel-button]:hidden"
            />
            {search ? (
              <button
                onClick={() => setSearch("")}
                className="absolute top-1/2 right-1.5 flex size-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Clear search"
              >
                <X className="size-4" />
              </button>
            ) : null}
          </div>
          {isAdmin ? (
            <div className="flex rounded-xl bg-slate-200/50 p-1" role="group" aria-label="Scope">
              {(["mine", "all"] as const).map((s) => (
                <button
                  key={s}
                  onClick={() => {
                    setScope(s);
                    setPage(1);
                  }}
                  aria-pressed={scope === s}
                  className={cn(
                    "h-9 flex-1 rounded-lg px-3 text-sm font-medium whitespace-nowrap transition-all sm:flex-none",
                    scope === s ? "bg-white text-slate-900 shadow-card" : "text-slate-600 hover:text-slate-900",
                  )}
                >
                  {s === "mine" ? "My documents" : "All team"}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      <Card className="overflow-hidden">
        {query.isPending ? (
          <ListSkeleton />
        ) : query.isError ? (
          <EmptyState
            title="Couldn't load documents"
            description={errorMessage(query.error)}
            action={
              <Button variant="outline" onClick={() => void query.refetch()}>
                Try again
              </Button>
            }
          />
        ) : docs.length === 0 ? (
          filtered ? (
            <EmptyState
              icon={<SearchX />}
              title="No matching documents"
              description="Try a different search or status filter."
              action={
                <Button
                  variant="outline"
                  onClick={() => {
                    setSearch("");
                    setStatus(undefined);
                  }}
                >
                  Clear filters
                </Button>
              }
            />
          ) : (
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
          )
        ) : (
          <>
            <div className="hidden items-center gap-4 border-b border-slate-100 bg-slate-50/60 px-5 py-2.5 text-xs font-medium text-slate-500 sm:flex">
              <span className="w-10" />
              <span className="flex-1">Document</span>
              <span className="hidden w-36 md:block">Recipients</span>
              <span className="w-44">Status</span>
              <span className="hidden w-24 text-right lg:block">Updated</span>
              <span className="w-9" />
            </div>
            <ul className={cn("divide-y divide-slate-100 transition-opacity", query.isPlaceholderData && "opacity-60")}>
              {docs.map((d) => (
                <DocumentRow
                  key={d.id}
                  doc={d}
                  showOwner={isAdmin && scope === "all" && d.owner.id !== user?.id}
                  onDelete={onDelete}
                  onDownload={onDownload}
                />
              ))}
            </ul>
          </>
        )}
      </Card>

      {meta && meta.total > meta.per_page ? (
        <div className="flex items-center justify-between gap-4 text-sm text-slate-500">
          <span className="tabular-nums">
            {(meta.page - 1) * meta.per_page + 1}–{Math.min(meta.page * meta.per_page, meta.total)} of {meta.total}
          </span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              <ChevronLeft /> Previous
            </Button>
            <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
              Next <ChevronRight />
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function ListSkeleton() {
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
