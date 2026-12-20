"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CloudUpload, FileText, Lock, MousePointerClick, Send, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toaster";
import { ApiError, errorMessage } from "@/lib/api/client";
import { documentsApi } from "@/lib/api/documents";
import { fileSize } from "@/lib/format";
import { cn } from "@/lib/utils";

const MAX_BYTES = 20 * 1024 * 1024;

function validate(file: File): string | null {
  const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
  if (!isPdf) return "Only PDF files are supported.";
  if (file.size > MAX_BYTES) return `This file is ${fileSize(file.size)}. The maximum is 20 MB.`;
  if (file.size === 0) return "This file is empty.";
  return null;
}

const steps = [
  { icon: <CloudUpload />, title: "Upload", text: "Add the PDF you need signed." },
  { icon: <MousePointerClick />, title: "Place fields", text: "Add recipients and drag fields onto the pages." },
  { icon: <Send />, title: "Send", text: "Everyone gets a secure link to sign on any device." },
];

export function UploadView() {
  const router = useRouter();
  const toast = useToast();
  const qc = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);

  function pick(f: File | undefined | null) {
    if (!f) return;
    const err = validate(f);
    setError(err);
    if (err) {
      setFile(null);
      return;
    }
    setFile(f);
    setTitle(f.name.replace(/\.pdf$/i, "").slice(0, 200));
  }

  async function upload() {
    if (!file) return;
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setProgress(0);
    setError(null);
    try {
      const doc = await documentsApi.upload(file, title.trim() || undefined, setProgress, ctrl.signal);
      void qc.invalidateQueries({ queryKey: ["documents"] });
      qc.setQueryData(["document", doc.id], doc);
      router.push(`/documents/${doc.id}/edit`);
    } catch (e) {
      setProgress(null);
      if (e instanceof DOMException && e.name === "AbortError") return;
      if (e instanceof ApiError && e.details.file) setError(`File ${e.details.file[0]}.`);
      else if (e instanceof ApiError && e.details.title) setError(`Title ${e.details.title[0]}.`);
      else toast.error("Upload failed", errorMessage(e));
    }
  }

  const uploading = progress !== null;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <Link
          href="/"
          className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-900"
        >
          <ArrowLeft className="size-4" /> Documents
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">New document</h1>
        <p className="mt-1 text-sm text-slate-500">Upload a PDF to get started. You&apos;ll add recipients and fields next.</p>
      </div>

      <Card className="p-5 sm:p-6">
        {!file ? (
          <div
            role="button"
            tabIndex={0}
            onClick={() => inputRef.current?.click()}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && inputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              pick(e.dataTransfer.files?.[0]);
            }}
            className={cn(
              "flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-14 text-center transition-colors focus-visible:outline-offset-4",
              dragging ? "border-brand-400 bg-brand-50/70" : "border-slate-200 bg-slate-50/50 hover:border-brand-300 hover:bg-brand-50/30",
            )}
          >
            <div
              className={cn(
                "mb-4 flex size-14 items-center justify-center rounded-2xl bg-white shadow-raised ring-1 ring-slate-200/70 transition-transform",
                dragging && "scale-110",
              )}
            >
              <CloudUpload className="size-6 text-brand-600" />
            </div>
            <p className="text-[15px] font-medium text-slate-900">
              <span className="sm:hidden">Choose a PDF</span>
              <span className="hidden sm:inline">
                Drop your PDF here, or <span className="text-brand-600">browse files</span>
              </span>
            </p>
            <p className="mt-1 text-sm text-slate-500">PDF only · up to 20 MB</p>
          </div>
        ) : (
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
                <Button variant="ghost" size="icon-sm" onClick={() => setFile(null)} aria-label="Remove file">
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
                  onChange={(e) => setTitle(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && void upload()}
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
                <Button variant="outline" onClick={() => abortRef.current?.abort()}>
                  Cancel
                </Button>
              ) : (
                <Button variant="outline" onClick={() => inputRef.current?.click()}>
                  Choose another file
                </Button>
              )}
              <Button onClick={() => void upload()} loading={uploading} disabled={!title.trim()}>
                Continue
              </Button>
            </div>
          </div>
        )}
        {error ? (
          <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">
            {error}
          </p>
        ) : null}
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,.pdf"
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => {
            pick(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </Card>

      <ol className="grid gap-3 sm:grid-cols-3">
        {steps.map((s, i) => (
          <li key={s.title} className="flex gap-3 rounded-xl p-2 sm:flex-col sm:gap-2">
            <span
              className={cn(
                "flex size-9 shrink-0 items-center justify-center rounded-xl [&_svg]:size-4",
                i === 0 ? "bg-brand-600 text-white" : "bg-slate-200/60 text-slate-500",
              )}
            >
              {s.icon}
            </span>
            <span>
              <span className="block text-sm font-medium text-slate-900">
                {i + 1}. {s.title}
              </span>
              <span className="block text-[13px] text-slate-500">{s.text}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className="flex items-center justify-center gap-1.5 text-xs text-slate-400">
        <Lock className="size-3.5" /> Files stay on your PaperSign server.
      </p>
    </div>
  );
}
