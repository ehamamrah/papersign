"use client";

import { Eraser, Undo2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type SignaturePadType from "signature_pad";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { trimCanvasToDataUrl } from "../model/signature-image";

/** Freehand drawing surface. signature_pad is loaded when it is first shown. */
export function DrawPad({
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
