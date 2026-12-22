"use client";

import { PenLine, Type } from "lucide-react";
import { useRef, useState } from "react";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { Dialog } from "@/shared/ui/dialog";
import { SIGNATURE_FONTS, type SignatureFontId, typedSignatureToDataUrl } from "../model/signature-image";
import { DrawPad } from "./draw-pad";

type Mode = "draw" | "type";

export function SignatureSheet({
  open,
  onOpenChange,
  kind,
  defaultText,
  onAdopt,
  onClear,
  hasValue,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  kind: "signature" | "initials";
  defaultText: string;
  onAdopt: (dataUrl: string) => void;
  onClear?: () => void;
  hasValue?: boolean;
}) {
  const [mode, setMode] = useState<Mode>("type");
  const [text, setText] = useState(defaultText);
  const [font, setFont] = useState<SignatureFontId>("caveat");
  const [drawEmpty, setDrawEmpty] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isInitials = kind === "initials";
  const exportRef = useRef<(() => string | null) | null>(null);

  async function adopt() {
    setBusy(true);
    setError(null);
    try {
      const url = mode === "draw" ? (exportRef.current?.() ?? null) : await typedSignatureToDataUrl(text, font);
      if (!url) {
        setError(mode === "draw" ? "Please draw first." : `Please type your ${isInitials ? "initials" : "name"}.`);
        return;
      }
      onAdopt(url);
    } finally {
      setBusy(false);
    }
  }

  const canAdopt = mode === "draw" ? !drawEmpty : Boolean(text.trim());

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      variant="sheet"
      size="lg"
      title={isInitials ? "Add your initials" : "Add your signature"}
      description="It's used for every matching field in this document."
      footer={
        <>
          {hasValue && onClear ? (
            <Button variant="ghost" className="sm:mr-auto" onClick={onClear}>
              Remove from this field
            </Button>
          ) : null}
          <Button size="lg" className="w-full sm:w-auto" onClick={() => void adopt()} loading={busy} disabled={!canAdopt}>
            Adopt and {isInitials ? "initial" : "sign"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1" role="tablist">
          {(
            [
              ["type", <Type key="t" />, "Type"],
              ["draw", <PenLine key="d" />, "Draw"],
            ] as const
          ).map(([m, icon, label]) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => {
                setMode(m);
                setError(null);
              }}
              className={cn(
                "flex h-10 items-center justify-center gap-2 rounded-lg text-sm font-medium transition-all [&_svg]:size-4",
                mode === m ? "bg-white text-slate-900 shadow-card" : "text-slate-600",
              )}
            >
              {icon}
              {label}
            </button>
          ))}
        </div>

        {mode === "type" ? (
          <div className="space-y-3">
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={isInitials ? 6 : 60}
              autoComplete="off"
              aria-label={isInitials ? "Your initials" : "Your full name"}
              placeholder={isInitials ? "Initials" : "Full name"}
              className="h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-base shadow-xs focus:border-brand-500 focus:ring-4 focus:ring-brand-500/15 focus:outline-none"
            />
            <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Signature style">
              {SIGNATURE_FONTS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  role="radio"
                  aria-checked={font === f.id}
                  onClick={() => setFont(f.id)}
                  className={cn(
                    "flex h-20 items-center justify-center overflow-hidden rounded-xl border px-4 transition-all",
                    font === f.id
                      ? "border-brand-500 bg-brand-50/40 ring-4 ring-brand-500/10"
                      : "border-slate-200 bg-white hover:border-slate-300",
                  )}
                >
                  <span
                    className="max-w-full truncate px-3 py-2 text-[34px] leading-none text-slate-900"
                    style={{ fontFamily: f.family, fontWeight: 600 }}
                  >
                    {text.trim() || (isInitials ? "AB" : "Your name")}
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <DrawPad onChange={setDrawEmpty} initials={isInitials} exportRef={exportRef} />
        )}

        {error ? <p className="text-sm text-rose-600">{error}</p> : null}
        <p className="text-xs leading-relaxed text-slate-500">
          By selecting <span className="font-medium text-slate-700">Adopt</span>, you agree that this mark is your legally
          binding electronic {isInitials ? "initials" : "signature"} for this document.
        </p>
      </div>
    </Dialog>
  );
}
