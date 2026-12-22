"use client";

import { AlertCircle, Lock } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";

/** Consent and the final actions. */
export function FinishCard({
  ref,
  left,
  consent,
  consentError,
  submitting,
  signerEmail,
  onNext,
  onConsent,
  onFinish,
  onDecline,
}: {
  ref: React.Ref<HTMLDivElement>;
  /** Required fields still empty */
  left: number;
  consent: boolean;
  consentError: string | undefined;
  submitting: boolean;
  signerEmail: string;
  onNext: () => void;
  onConsent: (v: boolean) => void;
  onFinish: () => void;
  onDecline: () => void;
}) {
  return (
    <section
      ref={ref}
      className="mt-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-card sm:mt-6 sm:p-6"
      aria-labelledby="finish-title"
    >
      <h2 id="finish-title" className="text-base font-semibold text-slate-900">
        Finish signing
      </h2>
      {left > 0 ? (
        <p className="mt-1 flex items-start gap-2 text-[14px] text-amber-700 sm:text-sm">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          {left} required field{left === 1 ? "" : "s"} left.
          <button type="button" className="font-semibold underline underline-offset-2" onClick={onNext}>
            Go to next
          </button>
        </p>
      ) : null}
      <label
        className={cn(
          "mt-4 flex cursor-pointer gap-3 rounded-xl border p-3.5 transition-colors",
          consentError ? "border-rose-300 bg-rose-50" : consent ? "border-brand-200 bg-brand-50/50" : "border-slate-200 hover:bg-slate-50",
        )}
      >
        <input
          type="checkbox"
          checked={consent}
          onChange={(e) => onConsent(e.target.checked)}
          className="mt-0.5 size-5 shrink-0 accent-brand-600"
        />
        <span className="text-[14px] leading-relaxed text-slate-700 sm:text-sm">
          I agree to use electronic records and signatures, and that my electronic signature is the legal equivalent of
          my handwritten signature on this document.
        </span>
      </label>
      {consentError ? <p className="mt-2 text-sm text-rose-600">{consentError}</p> : null}
      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
        <Button size="lg" className="w-full sm:w-auto sm:min-w-48" onClick={onFinish} loading={submitting}>
          Finish
        </Button>
        <Button size="lg" variant="ghost" className="text-slate-500 sm:ml-auto" onClick={onDecline}>
          Decline to sign
        </Button>
      </div>
      <p className="mt-4 flex items-center gap-1.5 text-xs text-slate-400">
        <Lock className="size-3.5" /> Secured by PaperSign · signing as {signerEmail}
      </p>
    </section>
  );
}
