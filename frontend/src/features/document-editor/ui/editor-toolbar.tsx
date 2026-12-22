"use client";

import { ArrowLeft, Check, Minus, Plus, Save, Send } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/shared/ui/button";
import { Spinner } from "@/shared/ui/spinner";
import { cn } from "@/shared/lib/utils";

export function EditorToolbar({
  title,
  onRename,
  onBack,
  dirty,
  saving,
  onSave,
  onSend,
  zoom,
  onZoom,
}: {
  title: string;
  onRename: (t: string) => Promise<void>;
  onBack: () => void;
  dirty: boolean;
  saving: boolean;
  onSave: () => void;
  onSend: () => void;
  zoom: number;
  onZoom: (z: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  // Escape blurs the input before the cleared draft is rendered, so the blur has to be told to discard it.
  const discard = useRef(false);

  async function commit() {
    if (draft === null) return;
    const t = draft.trim();
    const discarded = discard.current;
    discard.current = false;
    setDraft(null);
    if (discarded) return;
    if (t && t !== title) await onRename(t);
  }

  return (
    <header className="z-30 flex h-14 shrink-0 items-center gap-2 border-b border-slate-200 bg-white px-2 sm:px-3">
      <Button variant="ghost" size="icon" onClick={onBack} aria-label="Back to documents">
        <ArrowLeft className="size-5" />
      </Button>
      <div className="min-w-0 flex-1">
        <input
          value={draft ?? title}
          onFocus={() => setDraft(title)}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => void commit()}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            if (e.key === "Escape") {
              discard.current = true;
              (e.target as HTMLInputElement).blur();
            }
          }}
          maxLength={200}
          aria-label="Document title"
          className="h-9 w-full max-w-md truncate rounded-lg border border-transparent bg-transparent px-2 text-[15px] font-semibold text-slate-900 transition-colors hover:border-slate-200 focus:border-brand-500 focus:ring-4 focus:ring-brand-500/15 focus:outline-none"
        />
        <p className="hidden items-center gap-1.5 px-2 text-xs text-slate-500 sm:flex" aria-live="polite">
          {saving ? (
            <>
              <Spinner className="size-3" /> Saving…
            </>
          ) : dirty ? (
            <>
              <span className="size-1.5 rounded-full bg-amber-500" /> Unsaved changes
            </>
          ) : (
            <>
              <Check className="size-3 text-emerald-500" /> All changes saved
            </>
          )}
        </p>
      </div>

      <div className="hidden items-center rounded-xl border border-slate-200 p-0.5 md:flex" role="group" aria-label="Zoom">
        <button
          type="button"
          onClick={() => onZoom(Math.max(0.5, Math.round((zoom - 0.1) * 10) / 10))}
          className="flex size-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          aria-label="Zoom out"
          disabled={zoom <= 0.5}
        >
          <Minus className="size-4" />
        </button>
        <button
          type="button"
          onClick={() => onZoom(1)}
          className="h-8 w-14 rounded-lg text-xs font-medium text-slate-600 tabular-nums hover:bg-slate-100"
          title="Fit to width"
        >
          {Math.round(zoom * 100)}%
        </button>
        <button
          type="button"
          onClick={() => onZoom(Math.min(2, Math.round((zoom + 0.1) * 10) / 10))}
          className="flex size-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          aria-label="Zoom in"
          disabled={zoom >= 2}
        >
          <Plus className="size-4" />
        </button>
      </div>

      <Button
        variant="outline"
        onClick={onSave}
        disabled={!dirty || saving}
        className={cn("hidden sm:inline-flex", !dirty && "text-slate-400")}
        title="Save (⌘S)"
      >
        <Save /> Save
      </Button>
      <Button variant="outline" size="icon" onClick={onSave} disabled={!dirty || saving} className="sm:hidden" aria-label="Save">
        {saving ? <Spinner /> : <Save />}
      </Button>
      <Button onClick={onSend} aria-label="Send">
        <Send /> <span className="hidden sm:inline">Send</span>
      </Button>
    </header>
  );
}
