"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { documentsApi, useDocumentCache } from "@/entities/document";
import { ApiError, errorMessage } from "@/shared/api";
import { useToast } from "@/shared/ui/toaster";
import { validatePdf } from "./validate-pdf";

/** The picked file, its title and the (cancellable) upload. Opens the editor when it finishes. */
export function useUpload() {
  const router = useRouter();
  const toast = useToast();
  const cache = useDocumentCache();
  const abortRef = useRef<AbortController | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);

  function pick(f: File | undefined | null) {
    if (!f) return;
    const err = validatePdf(f);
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
      cache.invalidateLists();
      cache.set(doc);
      router.push(`/documents/${doc.id}/edit`);
    } catch (e) {
      setProgress(null);
      if (e instanceof DOMException && e.name === "AbortError") return;
      if (e instanceof ApiError && e.details.file) setError(`File ${e.details.file[0]}.`);
      else if (e instanceof ApiError && e.details.title) setError(`Title ${e.details.title[0]}.`);
      else toast.error("Upload failed", errorMessage(e));
    }
  }

  return {
    file,
    pick,
    clear: () => setFile(null),
    title,
    setTitle,
    error,
    /** 0..1 while uploading, otherwise null */
    progress,
    upload,
    cancel: () => abortRef.current?.abort(),
  };
}
