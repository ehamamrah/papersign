"use client";

import { ArrowLeft, Lock } from "lucide-react";
import Link from "next/link";
import { useRef } from "react";
import { Card } from "@/shared/ui/card";
import { useUpload } from "../model/use-upload";
import { Dropzone } from "./dropzone";
import { HowItWorks } from "./how-it-works";
import { SelectedFile } from "./selected-file";

export function UploadView() {
  const u = useUpload();
  const { file, error } = u;
  const inputRef = useRef<HTMLInputElement>(null);
  const browse = () => inputRef.current?.click();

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
          <Dropzone onBrowse={browse} onDrop={u.pick} />
        ) : (
          <SelectedFile
            file={file}
            title={u.title}
            progress={u.progress}
            onTitle={u.setTitle}
            onSubmit={() => void u.upload()}
            onCancel={u.cancel}
            onBrowse={browse}
            onRemove={u.clear}
          />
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
            u.pick(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </Card>

      <HowItWorks />
      <p className="flex items-center justify-center gap-1.5 text-xs text-slate-400">
        <Lock className="size-3.5" /> Files stay on your PaperSign server.
      </p>
    </div>
  );
}
