"use client";

import { Eraser, PenLine, Type, Undo2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type SignaturePadType from "signature_pad";
import { Button } from "@/shared/ui/button";
import { Dialog } from "@/shared/ui/dialog";
import { SIGNATURE_FONTS, type SignatureFontId, trimCanvasToDataUrl, typedSignatureToDataUrl } from "../model/signature-image";
import { cn } from "@/shared/lib/utils";

type Mode = "draw" | "type";

function DrawPad({
  onChange,
  initials,
  exportRef,
}: {
  onChange: (empty: boolean) => void;
  initials: boolean;
  /** Filled with a function returning the trimmed drawing as a PNG data URL. */
  exportRef: React.RefObject<(() => string | null) | null>;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const padRef = useRef<SignaturePadType | null>(null);
  const [empty, setEmpty] = useState(true);

  const sync = useCallback(() => {
    const e = padRef.current?.isEmpty() ?? true;
    setEmpty(e);
    onChange(e);
  }, [onChange]);

  useEffect(() => {
    let disposed = false;
    let ro: ResizeObserver | null = null;
    let onUp: (() => void) | null = null;
    void import("signature_pad").then(({ default: SignaturePad }) => {
      const canvas = canvasRef.current;
      if (disposed || !canvas) return;
      const pad = new SignaturePad(canvas, {
        penColor: "#0f172a",
        minWidth: 0.9,
        maxWidth: 2.8,
        velocityFilterWeight: 0.6,
        backgroundColor: "rgba(0,0,0,0)",
      });
      padRef.current = pad;
      pad.addEventListener("endStroke", sync);
      // A stroke may end outside the canvas; re-check emptiness after any pointer release.
      onUp = () => setTimeout(sync, 0);
      window.addEventListener("pointerup", onUp);
      // Size the backing store to the device pixel ratio for crisp strokes; keep strokes on resize.
      const resize = () => {
        const ratio = Math.max(window.devicePixelRatio || 1, 1);
        const data = pad.toData();
        canvas.width = canvas.offsetWidth * ratio;
        canvas.height = canvas.offsetHeight * ratio;
        canvas.getContext("2d")!.scale(ratio, ratio);
        pad.clear();
        if (data.length) pad.fromData(data);
      };
      resize();
      ro = new ResizeObserver(resize);
      ro.observe(canvas);
    });
    exportRef.current = () => (canvasRef.current && !padRef.current?.isEmpty() ? trimCanvasToDataUrl(canvasRef.current, 6) : null);
    return () => {
      disposed = true;
      exportRef.current = null;
      if (onUp) window.removeEventListener("pointerup", onUp);
      ro?.disconnect();
      padRef.current?.off();
      padRef.current = null;
    };
  }, [sync, exportRef]);

  return (
    <div className="space-y-2">
      <div
        className={cn(
          "relative overflow-hidden rounded-2xl border border-slate-200 bg-[linear-gradient(180deg,#fff,#f8fafc)]",
          initials ? "h-40" : "h-48 sm:h-52",
        )}
      >
        <canvas ref={canvasRef} className="absolute inset-0 size-full touch-none" aria-label="Signature drawing area" />
        <div className="pointer-events-none absolute inset-x-6 bottom-12 flex items-end gap-2 text-slate-300" aria-hidden>
          <span className="text-xl leading-none">×</span>
          <span className="mb-1 h-px flex-1 bg-slate-300" />
        </div>
        {empty ? (
          <p className="pointer-events-none absolute inset-x-0 top-5 text-center text-sm text-slate-400">
            {initials ? "Draw your initials" : "Draw your signature"} with your finger or mouse
          </p>
        ) : null}
      </div>
      <div className="flex justify-end gap-1">
        <Button
          variant="ghost"
          size="sm"
          disabled={empty}
          onClick={() => {
            const pad = padRef.current;
            if (!pad) return;
            const data = pad.toData();
            data.pop();
            pad.fromData(data);
            sync();
          }}
        >
          <Undo2 /> Undo
        </Button>
        <Button
          variant="ghost"
          size="sm"
          disabled={empty}
          onClick={() => {
            padRef.current?.clear();
            sync();
          }}
        >
          <Eraser /> Clear
        </Button>
      </div>
    </div>
  );
}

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
