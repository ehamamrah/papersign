import { Ban, BellRing, CheckCircle2, Eye, FileCheck2, FilePlus2, Mail, PenLine, Send, XCircle } from "lucide-react";
import type { AuditAction, AuditEvent } from "@/entities/document";
import { dateTime, relativeTime } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

const actionLabel: Record<AuditAction, string> = {
  document_created: "Document created",
  document_sent: "Sent for signature",
  document_voided: "Document voided",
  document_completed: "All parties signed",
  email_sent: "Signing email sent",
  reminder_sent: "Reminder sent",
  recipient_viewed: "Document viewed",
  recipient_signed: "Signed",
  recipient_declined: "Declined to sign",
  signed_file_generated: "Signed PDF generated",
};

const meta: Record<AuditAction, { icon: React.ReactNode; tone: string }> = {
  document_created: { icon: <FilePlus2 />, tone: "bg-slate-100 text-slate-500" },
  document_sent: { icon: <Send />, tone: "bg-brand-50 text-brand-600" },
  document_voided: { icon: <Ban />, tone: "bg-slate-100 text-slate-500" },
  document_completed: { icon: <CheckCircle2 />, tone: "bg-emerald-50 text-emerald-600" },
  email_sent: { icon: <Mail />, tone: "bg-sky-50 text-sky-600" },
  reminder_sent: { icon: <BellRing />, tone: "bg-amber-50 text-amber-600" },
  recipient_viewed: { icon: <Eye />, tone: "bg-brand-50 text-brand-600" },
  recipient_signed: { icon: <PenLine />, tone: "bg-emerald-50 text-emerald-600" },
  recipient_declined: { icon: <XCircle />, tone: "bg-rose-50 text-rose-600" },
  signed_file_generated: { icon: <FileCheck2 />, tone: "bg-emerald-50 text-emerald-600" },
};

function detail(e: AuditEvent): string | null {
  const m = e.metadata ?? {};
  const email = typeof m.recipient_email === "string" ? m.recipient_email : null;
  const reason = typeof m.reason === "string" && m.reason ? m.reason : null;
  if (reason) return `“${reason}”`;
  if (email) return `To ${email}`;
  return null;
}

function shortAgent(ua: string | null): string | null {
  if (!ua) return null;
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : null;
  const os = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : null;
  return [browser, os].filter(Boolean).join(" on ") || null;
}

export function AuditTrail({ events }: { events: AuditEvent[] }) {
  return (
    <ol className="relative space-y-5 px-5 py-5">
      {events.map((e, i) => {
        const m = meta[e.action] ?? meta.document_created;
        const d = detail(e);
        const agent = shortAgent(e.user_agent);
        return (
          <li key={e.id} className="relative flex gap-3">
            {i < events.length - 1 ? (
              <span className="absolute top-8 bottom-[-1.25rem] left-[13px] w-px bg-slate-200" aria-hidden />
            ) : null}
            <span className={cn("relative flex size-7 shrink-0 items-center justify-center rounded-full ring-4 ring-white [&_svg]:size-3.5", m.tone)}>
              {m.icon}
            </span>
            <div className="min-w-0 flex-1 pt-0.5">
              <div className="flex items-baseline justify-between gap-3">
                <p className="text-sm font-medium text-slate-900">{actionLabel[e.action] ?? e.action}</p>
                <time dateTime={e.created_at} title={dateTime(e.created_at)} className="shrink-0 text-xs text-slate-400">
                  {relativeTime(e.created_at)}
                </time>
              </div>
              {e.actor_name || e.actor_email ? (
                <p className="truncate text-[13px] text-slate-600">
                  {e.actor_name}
                  {e.actor_email && e.actor_name ? <span className="text-slate-400"> · {e.actor_email}</span> : e.actor_email}
                </p>
              ) : null}
              {d ? <p className="text-[13px] text-slate-500">{d}</p> : null}
              {e.ip_address || agent ? (
                <p className="mt-0.5 text-xs text-slate-400">{[e.ip_address, agent].filter(Boolean).join(" · ")}</p>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
