"use client";

import { BellRing, Check, Clock, Copy, Eye, Mail, X } from "lucide-react";
import {
  orderedRecipients,
  RecipientStatusBadge,
  signingProgress,
  type Document,
  type RecipientColor,
} from "@/entities/document";
import { dateTime, plural, relativeTime } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { Avatar } from "@/shared/ui/avatar";
import { Button } from "@/shared/ui/button";
import { Card, CardHeader } from "@/shared/ui/card";
import { useRecipientActions } from "../model/use-recipient-actions";

type RecipientsDocument = Pick<Document, "id" | "status" | "recipients" | "sequential_signing">;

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

function RecipientList({
  doc,
  colors,
  onReminded,
}: {
  doc: RecipientsDocument;
  colors: Map<number, RecipientColor>;
  onReminded: () => void;
}) {
  const { copied, reminding, copyLink, remind } = useRecipientActions(doc.id, onReminded);

  return (
    <ul className="divide-y divide-slate-100">
      {orderedRecipients(doc.recipients, doc.sequential_signing).map((r) => {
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
                  <Button variant="outline" size="sm" onClick={() => void copyLink(r)}>
                    {copied === r.id ? <Check className="text-emerald-600" /> : <Copy />} Copy signing link
                  </Button>
                ) : null}
                {canRemind ? (
                  <Button variant="outline" size="sm" loading={reminding === r.id} onClick={() => void remind(r)}>
                    {reminding === r.id ? null : <BellRing />} Remind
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

export function RecipientsCard({
  doc,
  colors,
  onReminded,
}: {
  doc: RecipientsDocument;
  colors: Map<number, RecipientColor>;
  onReminded: () => void;
}) {
  const { signed } = signingProgress(doc.recipients);
  return (
    <Card>
      <CardHeader
        title="Recipients"
        description={
          doc.recipients.length
            ? doc.status === "draft"
              ? plural(doc.recipients.length, "recipient")
              : `${signed} of ${doc.recipients.length} signed${doc.sequential_signing ? " · in order" : ""}`
            : "No recipients yet"
        }
      />
      {doc.recipients.length ? (
        <RecipientList doc={doc} colors={colors} onReminded={onReminded} />
      ) : (
        <p className="px-5 py-6 text-sm text-slate-500">Add recipients in the editor before sending.</p>
      )}
    </Card>
  );
}
