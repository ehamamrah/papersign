"use client";

import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function ErrorBoundary({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Something went wrong</h1>
      <p className="mt-2 max-w-sm text-[15px] text-slate-500">
        An unexpected error occurred. Try again, and if it keeps happening, reload the page.
      </p>
      {error.digest ? <p className="mt-2 font-mono text-xs text-slate-400">Ref {error.digest}</p> : null}
      <Button className="mt-6" onClick={reset}>
        <RotateCcw /> Try again
      </Button>
    </main>
  );
}
