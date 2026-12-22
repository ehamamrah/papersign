"use client";

import { useState } from "react";
import { documentsApi, type Recipient } from "@/entities/document";
import { errorMessage } from "@/shared/api";
import { useToast } from "@/shared/ui/toaster";

/** Copy a signing link and send reminders. `copied` and `reminding` hold the affected recipient id. */
export function useRecipientActions(documentId: number, onReminded: () => void) {
  const toast = useToast();
  const [reminding, setReminding] = useState<number | null>(null);
  const [copied, setCopied] = useState<number | null>(null);

  async function copyLink(r: Pick<Recipient, "id" | "name" | "signing_url">) {
    if (!r.signing_url) return;
    try {
      await navigator.clipboard.writeText(r.signing_url);
      setCopied(r.id);
      setTimeout(() => setCopied((c) => (c === r.id ? null : c)), 2000);
      toast.success("Signing link copied", `Share it with ${r.name} if email isn't set up.`);
    } catch {
      window.prompt("Copy this signing link", r.signing_url);
    }
  }

  async function remind(r: Pick<Recipient, "id" | "email">) {
    setReminding(r.id);
    try {
      await documentsApi.remind(documentId, r.id);
      toast.success("Reminder sent", `We emailed ${r.email} again.`);
      onReminded();
    } catch (e) {
      toast.error("Couldn't send reminder", errorMessage(e));
    } finally {
      setReminding(null);
    }
  }

  return { copied, reminding, copyLink, remind };
}
