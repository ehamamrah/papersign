"use client";

import { Search, X } from "lucide-react";
import { DOCUMENT_STATUSES, type DocumentStatus, type ListMeta } from "@/entities/document";
import { cn } from "@/shared/lib/utils";
import type { Scope } from "../model/use-document-list";

const statusTab: Record<DocumentStatus, string> = {
  draft: "Drafts",
  sent: "In progress",
  completed: "Completed",
  declined: "Declined",
  voided: "Voided",
};

export function StatusTabs({
  value,
  counts,
  onChange,
}: {
  value: DocumentStatus | undefined;
  counts: ListMeta["counts"] | undefined;
  onChange: (s: DocumentStatus | undefined) => void;
}) {
  const total = counts ? Object.values(counts).reduce((a, b) => a + b, 0) : undefined;
  const tabs: { key: DocumentStatus | undefined; label: string; count?: number }[] = [
    { key: undefined, label: "All", count: total },
    ...DOCUMENT_STATUSES.map((s) => ({ key: s, label: statusTab[s], count: counts?.[s] })),
  ];
  return (
    <div className="-mx-4 overflow-x-auto px-4 no-scrollbar sm:mx-0 sm:px-0">
      <div className="flex w-max gap-1 rounded-xl bg-slate-200/50 p-1" role="tablist" aria-label="Filter by status">
        {tabs.map((t) => {
          const active = value === t.key;
          return (
            <button
              key={t.label}
              role="tab"
              aria-selected={active}
              onClick={() => onChange(t.key)}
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
  );
}

export function SearchBox({
  value,
  onChange,
  onClear,
}: {
  value: string;
  onChange: (v: string) => void;
  onClear: () => void;
}) {
  return (
    <div className="relative flex-1">
      <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-slate-400" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Search by title, recipient name or email"
        aria-label="Search documents"
        className="h-11 w-full rounded-xl border border-slate-200 bg-white pr-10 pl-10 text-[16px] shadow-xs placeholder:text-slate-400 hover:border-slate-300 focus:border-brand-500 focus:ring-4 focus:ring-brand-500/15 focus:outline-none sm:h-10 sm:text-sm [&::-webkit-search-cancel-button]:hidden"
      />
      {value ? (
        <button
          onClick={onClear}
          className="absolute top-1/2 right-1.5 flex size-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          aria-label="Clear search"
        >
          <X className="size-4" />
        </button>
      ) : null}
    </div>
  );
}

export function ScopeToggle({ value, onChange }: { value: Scope; onChange: (s: Scope) => void }) {
  return (
    <div className="flex rounded-xl bg-slate-200/50 p-1" role="group" aria-label="Scope">
      {(["mine", "all"] as const).map((s) => (
        <button
          key={s}
          onClick={() => onChange(s)}
          aria-pressed={value === s}
          className={cn(
            "h-9 flex-1 rounded-lg px-3 text-sm font-medium whitespace-nowrap transition-all sm:flex-none",
            value === s ? "bg-white text-slate-900 shadow-card" : "text-slate-600 hover:text-slate-900",
          )}
        >
          {s === "mine" ? "My documents" : "All team"}
        </button>
      ))}
    </div>
  );
}
