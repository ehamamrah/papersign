"use client";

import { useState } from "react";
import { documentsApi, type Document } from "@/entities/document";
import { ApiError, errorMessage, humanize } from "@/shared/api";

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Readable reasons why the document could not be sent (`not_ready` / `validation_failed` details). */
function problemsFrom(e: unknown): string[] {
  if (e instanceof ApiError && (e.code === "not_ready" || e.code === "validation_failed")) {
    const details = Object.entries(e.details).flatMap(([k, msgs]) =>
      msgs.map((m) => (k === "base" || k === "fields" || k === "recipients" ? capitalize(m) : `${humanize(k)} ${m}`)),
    );
    return details.length ? details : [e.message];
  }
  return [errorMessage(e, "Couldn't send the document.")];
}

/** Save pending changes, store the message and signing order, then send. */
export function useSendDocument({
  doc,
  beforeSend,
  onSent,
}: {
  doc: Pick<Document, "id" | "message" | "sequential_signing">;
  /** Save pending field changes first; resolve false to abort. */
  beforeSend: () => Promise<boolean>;
  onSent: (d: Document) => void;
}) {
  const [problems, setProblems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  async function send(input: { message: string; sequential: boolean }) {
    setBusy(true);
    setProblems([]);
    try {
      if (!(await beforeSend())) return;
      const message = input.message.trim() || null;
      if (message !== (doc.message ?? null) || input.sequential !== doc.sequential_signing) {
        await documentsApi.update(doc.id, { message, sequential_signing: input.sequential });
      }
      onSent(await documentsApi.send(doc.id));
    } catch (e) {
      setProblems(problemsFrom(e));
    } finally {
      setBusy(false);
    }
  }

  return { problems, busy, send };
}
