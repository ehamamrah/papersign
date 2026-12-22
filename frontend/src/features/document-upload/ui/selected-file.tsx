"use client";

import { FileText, X } from "lucide-react";
import { fileSize } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import { Field, Input } from "@/shared/ui/input";

/** The picked file with its title, upload progress and actions. */
export function SelectedFile({
  file,
  title,
  progress,
  onTitle,
  onSubmit,
  onCancel,
  onBrowse,
  onRemove,
}: {
  file: Pick<File, "name" | "size">;
  title: string;
  /** 0..1 while uploading, otherwise null */
  progress: number | null;
  onTitle: (t: string) => void;
  onSubmit: () => void;
  onCancel: () => void;
  onBrowse: () => void;
  onRemove: () => void;
}) {
  const uploading = progress !== null;
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-rose-500 ring-1 ring-rose-100">
          <FileText className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-slate-900">{file.name}</p>
          <p className="text-xs text-slate-500">{fileSize(file.size)}</p>
        </div>
        {!uploading ? (
          <Button variant="ghost" size="icon-sm" onClick={onRemove} aria-label="Remove file">
            <X />
          </Button>
        ) : null}
      </div>

      <Field label="Document title" hint="Recipients will see this in emails and on the signing page.">
        {(p) => (
          <Input
            {...p}
            value={title}
            maxLength={200}
            disabled={uploading}
            onChange={(e) => onTitle(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && onSubmit()}
          />
        )}
      </Field>

      {uploading ? (
        <div className="space-y-2" aria-live="polite">
          <div className="flex justify-between text-xs font-medium text-slate-600">
            <span>{progress < 1 ? "Uploading…" : "Processing…"}</span>
            <span className="tabular-nums">{Math.round(progress * 100)}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-brand-600 transition-[width] duration-200"
              style={{ width: `${Math.max(4, progress * 100)}%` }}
            />
          </div>
        </div>
      ) : null}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {uploading ? (
          <Button variant="outline" onClick={onCancel}>
            Cancel
          </Button>
        ) : (
          <Button variant="outline" onClick={onBrowse}>
            Choose another file
          </Button>
        )}
        <Button onClick={onSubmit} loading={uploading} disabled={!title.trim()}>
          Continue
        </Button>
      </div>
    </div>
  );
}
