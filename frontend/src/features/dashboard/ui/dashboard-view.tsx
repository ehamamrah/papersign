"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useAuth } from "@/entities/session";
import { errorMessage } from "@/shared/api";
import { Button, buttonClasses } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { EmptyState } from "@/shared/ui/empty-state";
import { PageHeader } from "@/shared/ui/page-header";
import { useDocumentList } from "../model/use-document-list";
import { useDocumentRowActions } from "../model/use-document-row-actions";
import { ScopeToggle, SearchBox, StatusTabs } from "./document-filters";
import { DocumentList, ListSkeleton, NoDocuments, NoMatches } from "./document-list";
import { Pagination } from "./pagination";

export function DashboardView() {
  const { isAdmin, user } = useAuth();
  const list = useDocumentList({ canSeeAll: isAdmin });
  const actions = useDocumentRowActions();
  const { query, docs, meta } = list;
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
        <StatusTabs value={list.status} counts={meta?.counts} onChange={list.changeStatus} />
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <SearchBox value={list.search} onChange={list.changeSearch} onClear={list.clearSearch} />
          {isAdmin ? <ScopeToggle value={list.scope} onChange={list.changeScope} /> : null}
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
          list.filtered ? (
            <NoMatches onClear={list.clearFilters} />
          ) : (
            <NoDocuments />
          )
        ) : (
          <DocumentList
            docs={docs}
            stale={query.isPlaceholderData}
            showOwner={(d) => isAdmin && list.scope === "all" && d.owner.id !== user?.id}
            onDelete={(d) => void actions.remove(d)}
            onDownload={(d) => void actions.download(d)}
          />
        )}
      </Card>

      {meta && meta.total > meta.per_page ? <Pagination meta={meta} page={list.page} onPage={list.setPage} /> : null}
    </div>
  );
}
