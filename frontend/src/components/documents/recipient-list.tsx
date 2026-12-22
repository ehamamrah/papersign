"use client";

import { BellRing, Check, Copy, Eye, Mail, X, Clock } from "lucide-react";
import { useState } from "react";
import { Avatar } from "@/shared/ui/avatar";
import { Button } from "@/shared/ui/button";
import { useToast } from "@/shared/ui/toaster";
import { errorMessage } from "@/shared/api";
import { documentsApi } from "@/lib/api/documents";
import type { Document, Recipient } from "@/entities/document/types";
import type { RecipientColor } from "@/lib/colors";
import { dateTime, relativeTime } from "@/lib/format";
import { cn } from "@/shared/lib/utils";
import { RecipientStatusBadge } from "./status-badge";

function Step({ icon, label, at, tone }: { icon: React.ReactNode; label: string; at: string | null; tone: string }) {
  if (!at) return null;
  return (
    <li className="flex items-center gap-2 text-xs text-slate-500">
      <span className={cn("flex size-5 items-center justify-center rounded-full [&_svg]:size-3", tone)}>{icon}</span>
      <span className="text-slate-700">{label}</span>
      <time dateTime={at} title={dateTime(at)} className="ml-auto tabular-nums">
        {relativeTime(at)}
      </time>
    </li>
  );
}

export function RecipientList({
  doc,
  colors,
  onReminded,
}: {
  doc: Document;
  colors: Map<number, RecipientColor>;
  onReminded?: () => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState<number | null>(null);
  const [copied, setCopied] = useState<number | null>(null);
  const list = doc.sequential_signing
    ? [...doc.recipients].sort((a, b) => a.signing_order - b.signing_order || a.id - b.id)
    : doc.recipients;

  async function copy(r: Recipient) {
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

  async function remind(r: Recipient) {
    setBusy(r.id);
    try {
      await documentsApi.remind(doc.id, r.id);
      toast.success("Reminder sent", `We emailed ${r.email} again.`);
      onReminded?.();
    } catch (e) {
      toast.error("Couldn't send reminder", errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <ul className="divide-y divide-slate-100">
      {list.map((r) => {
        const canRemind = doc.status === "sent" && (r.status === "sent" || r.status === "viewed");
        const c = colors.get(r.id);
        return (
          <li key={r.id} className="px-5 py-4">
            <div className="flex items-start gap-3">
              <span className="relative">
                <Avatar name={r.name} seed={r.email} />
                {c ? (
                  <span className="absolute -right-0.5 -bottom-0.5 size-3 rounded-full ring-2 ring-white" style={{ background: c.solid }} />
                ) : null}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <p className="truncate text-sm font-medium text-slate-900">{r.name}</p>
                  <RecipientStatusBadge status={r.status} />
                  {doc.sequential_signing ? (
                    <span className="text-xs text-slate-400">#{r.signing_order}</span>
                  ) : null}
                </div>
                <p className="truncate text-[13px] text-slate-500">{r.email}</p>
              </div>
            </div>

            <ul className="mt-3 space-y-1.5 pl-12">
              <Step icon={<Mail />} label="Email sent" at={r.sent_at} tone="bg-sky-50 text-sky-600" />
              <Step icon={<Eye />} label="Viewed" at={r.viewed_at} tone="bg-brand-50 text-brand-600" />
              <Step icon={<Check />} label="Signed" at={r.signed_at} tone="bg-emerald-50 text-emerald-600" />
              <Step icon={<X />} label="Declined" at={r.declined_at} tone="bg-rose-50 text-rose-600" />
              {r.status === "pending" && doc.status === "sent" ? (
                <li className="flex items-center gap-2 text-xs text-slate-500">
                  <span className="flex size-5 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                    <Clock className="size-3" />
                  </span>
                  Waiting for earlier signers
                </li>
              ) : null}
            </ul>
            {r.decline_reason ? (
              <blockquote className="mt-3 ml-12 rounded-lg border-l-2 border-rose-300 bg-rose-50/60 px-3 py-2 text-[13px] text-rose-800">
                “{r.decline_reason}”
              </blockquote>
            ) : null}

            {(r.signing_url && doc.status === "sent" && r.status !== "signed") || canRemind ? (
              <div className="mt-3 flex flex-wrap gap-2 pl-12">
                {r.signing_url && r.status !== "signed" && r.status !== "declined" ? (
                  <Button variant="outline" size="sm" onClick={() => void copy(r)}>
                    {copied === r.id ? <Check className="text-emerald-600" /> : <Copy />} Copy signing link
                  </Button>
                ) : null}
                {canRemind ? (
                  <Button variant="outline" size="sm" loading={busy === r.id} onClick={() => void remind(r)}>
                    {busy === r.id ? null : <BellRing />} Remind
                  </Button>
                ) : null}
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
