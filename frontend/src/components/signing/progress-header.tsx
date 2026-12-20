"use client";

import { ArrowDown, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LogoMark } from "@/components/ui/logo";

export function ProgressHeader({
  title,
  done,
  total,
  onNext,
  complete,
}: {
  title: string;
  done: number;
  total: number;
  onNext: () => void;
  complete: boolean;
}) {
  const pct = total ? (done / total) * 100 : 100;
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-4xl items-center gap-3 px-3 sm:px-5">
        <LogoMark className="hidden size-8 shrink-0 sm:block" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-slate-900">{title}</p>
          <p className="text-xs text-slate-500 tabular-nums" aria-live="polite">
            {total ? (
              complete ? (
                <span className="inline-flex items-center gap-1 text-emerald-600">
                  <Check className="size-3.5" /> All required fields done
                </span>
              ) : (
                <>
                  {done} of {total} required
                </>
              )
            ) : (
              "No required fields"
            )}
          </p>
        </div>
        <Button onClick={onNext} size="lg" className="h-11 min-w-24 px-4" variant={complete ? "primary" : "secondary"}>
          {complete ? (
            "Finish"
          ) : (
            <>
              Next <ArrowDown />
            </>
          )}
        </Button>
      </div>
      <div className="h-1 bg-slate-100" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label="Progress">
        <div className="h-full bg-brand-600 transition-[width] duration-500 ease-out" style={{ width: `${pct}%` }} />
      </div>
    </header>
  );
}
