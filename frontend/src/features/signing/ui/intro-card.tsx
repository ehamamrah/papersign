"use client";

import { ChevronDown, ChevronUp, ShieldCheck } from "lucide-react";
import { Avatar } from "@/shared/ui/avatar";
import { Button } from "@/shared/ui/button";

/** Who sent the document and what to do; collapsible. */
export function IntroCard({
  ownerName,
  message,
  firstName,
  requiredCount,
  open,
  onToggle,
  onStart,
  onDecline,
}: {
  ownerName: string;
  message: string | null;
  firstName: string;
  requiredCount: number;
  open: boolean;
  onToggle: () => void;
  onStart: () => void;
  onDecline: () => void;
}) {
  return (
    <section className="mb-3 overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-card sm:mb-5">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center gap-3 p-4 text-left"
        aria-expanded={open}
      >
        <Avatar name={ownerName} size="md" />
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold text-slate-900">
            {ownerName} sent you a document to sign
          </span>
          <span className="block text-[13px] text-slate-500">
            Hi {firstName} · {requiredCount ? `${requiredCount} required field${requiredCount === 1 ? "" : "s"}` : "Review and finish"}
          </span>
        </span>
        {open ? <ChevronUp className="size-5 text-slate-400" /> : <ChevronDown className="size-5 text-slate-400" />}
      </button>
      {open ? (
        <div className="space-y-3 border-t border-slate-100 px-4 pt-3 pb-4">
          {message ? (
            <p className="rounded-xl bg-slate-50 p-3 text-[15px] leading-relaxed whitespace-pre-line text-slate-700 sm:text-sm">
              {message}
            </p>
          ) : null}
          <ol className="space-y-1.5 text-[14px] text-slate-600 sm:text-[13px]">
            <li className="flex gap-2">
              <span className="mt-0.5 size-4 shrink-0 rounded border-[1.5px] border-amber-400 bg-amber-100" aria-hidden />
              Tap each highlighted field to fill it in. <span className="hidden sm:inline">Use Next to jump between them.</span>
            </li>
            <li className="flex gap-2">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-emerald-500" />
              Then agree to sign electronically and tap Finish.
            </li>
          </ol>
          <div className="flex gap-2">
            <Button size="lg" className="flex-1 sm:flex-none" onClick={onStart}>
              Start
            </Button>
            <Button size="lg" variant="ghost" className="text-slate-500" onClick={onDecline}>
              Decline
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
