"use client";

import { Download, Loader2 } from "lucide-react";
import { useState } from "react";
import { errorMessage } from "@/shared/api";
import { Button } from "@/shared/ui/button";
import { useToast } from "@/shared/ui/toaster";
import { signingApi } from "../api";
import { useSignedFileStatus } from "../model/use-signing-session";
import type { SigningSession } from "../types";

function DownloadButton({ token, title }: { token: string; title: string }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      size="lg"
      className="w-full sm:w-auto"
      loading={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await signingApi.downloadSigned(token, title);
        } catch (e) {
          toast.error("Download failed", errorMessage(e));
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? null : <Download />} Download signed PDF
    </Button>
  );
}

/** Download button once everyone has signed, or how the signed copy is coming along. */
export function SignedFile({ token, session }: { token: string; session: SigningSession }) {
  const { document: d, gaveUp } = useSignedFileStatus(token, session);
  if (d.status !== "completed") return null;
  if (d.has_signed_file) return <DownloadButton token={token} title={d.title} />;
  if (gaveUp) {
    return <p className="text-sm text-slate-500">The signed copy is taking a little longer. Please check back soon.</p>;
  }
  return (
    <p className="flex items-center gap-2 text-sm text-slate-500">
      <Loader2 className="size-4 animate-spin" /> Preparing your signed copy…
    </p>
  );
}
