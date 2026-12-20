"use client";

import { AlertTriangle, Mail, Send } from "lucide-react";
import { useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/input";
import { SwitchRow } from "@/components/ui/switch";
import { ApiError, errorMessage, humanize } from "@/lib/api/client";
import { documentsApi } from "@/lib/api/documents";
import type { Document } from "@/lib/api/types";
import type { RecipientColor } from "@/lib/colors";
import { plural } from "@/lib/format";

export function SendDialog({
  doc,
  open,
  onOpenChange,
  fieldCounts,
  colors,
  beforeSend,
  onSent,
}: {
  doc: Document;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  fieldCounts: Map<number, number>;
  colors: Map<number, RecipientColor>;
  /** Save pending field changes first; resolve false to abort. */
  beforeSend: () => Promise<boolean>;
  onSent: (d: Document) => void;
}) {
  const [message, setMessage] = useState(doc.message ?? "");
  const [sequential, setSequential] = useState(doc.sequential_signing);
  const [problems, setProblems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const missing = doc.recipients.filter((r) => !fieldCounts.get(r.id));
  const localProblems = [
    ...(doc.recipients.length === 0 ? ["Add at least one recipient."] : []),
    ...missing.map((r) => `${r.name} has no fields yet. Every recipient needs at least one field.`),
  ];
  const shown = problems.length ? problems : localProblems;
  const ordered = sequential
    ? [...doc.recipients].sort((a, b) => a.signing_order - b.signing_order || a.id - b.id)
    : doc.recipients;

  async function send() {
    setBusy(true);
    setProblems([]);
    try {
      if (!(await beforeSend())) return;
      const msg = message.trim() || null;
      if (msg !== (doc.message ?? null) || sequential !== doc.sequential_signing) {
        await documentsApi.update(doc.id, { message: msg, sequential_signing: sequential });
      }
      const sent = await documentsApi.send(doc.id);
      onSent(sent);
    } catch (e) {
      if (e instanceof ApiError && (e.code === "not_ready" || e.code === "validation_failed")) {
        const details = Object.entries(e.details).flatMap(([k, msgs]) =>
          msgs.map((m) => (k === "base" || k === "fields" || k === "recipients" ? capitalize(m) : `${humanize(k)} ${m}`)),
        );
        setProblems(details.length ? details : [e.message]);
      } else {
        setProblems([errorMessage(e, "Couldn't send the document.")]);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      variant="sheet"
      size="lg"
      dismissible={!busy}
      title="Send for signature"
      description={`“${doc.title}” will be emailed to ${plural(doc.recipients.length, "recipient")} with a secure signing link.`}
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Keep editing
          </Button>
          <Button onClick={() => void send()} loading={busy} disabled={localProblems.length > 0}>
            <Send /> Send now
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {shown.length ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5" role="alert">
            <p className="flex items-center gap-2 text-sm font-medium text-amber-900">
              <AlertTriangle className="size-4" /> Not ready to send yet
            </p>
            <ul className="mt-1.5 list-disc space-y-0.5 pl-6 text-[13px] text-amber-800">
              {shown.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
        ) : null}

        <div>
          <p className="mb-2 text-xs font-medium tracking-wide text-slate-500 uppercase">Recipients</p>
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {ordered.map((r) => (
              <li key={r.id} className="flex items-center gap-3 px-3 py-2.5">
                {sequential ? (
                  <span
                    className="flex size-6 shrink-0 items-center justify-center rounded-md text-xs font-semibold"
                    style={{ background: colors.get(r.id)?.soft, color: colors.get(r.id)?.text }}
                  >
                    {r.signing_order}
                  </span>
                ) : null}
                <Avatar name={r.name} seed={r.email} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-slate-900">{r.name}</span>
                  <span className="block truncate text-xs text-slate-500">{r.email}</span>
                </span>
                <span className="shrink-0 text-xs text-slate-500">{plural(fieldCounts.get(r.id) ?? 0, "field")}</span>
              </li>
            ))}
          </ul>
        </div>

        {doc.recipients.length > 1 ? (
          <SwitchRow
            label="Sign in order"
            description={
              sequential
                ? "Recipients are emailed one signing-order group at a time."
                : "Everyone is emailed now and can sign in any order."
            }
            checked={sequential}
            onCheckedChange={setSequential}
          />
        ) : null}

        <div className="space-y-1.5">
          <label htmlFor="send-message" className="flex items-center gap-1.5 text-sm font-medium text-slate-700">
            <Mail className="size-4 text-slate-400" /> Message <span className="font-normal text-slate-400">(optional)</span>
          </label>
          <Textarea
            id="send-message"
            value={message}
            maxLength={2000}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Add a note for your recipients…"
            className="text-base sm:text-sm"
          />
        </div>
      </div>
    </Dialog>
  );
}

function capitalize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
