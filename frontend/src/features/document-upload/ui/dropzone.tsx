"use client";

import { CloudUpload } from "lucide-react";
import { useState } from "react";
import { cn } from "@/shared/lib/utils";

export function Dropzone({ onBrowse, onDrop }: { onBrowse: () => void; onDrop: (f: File | undefined) => void }) {
  const [dragging, setDragging] = useState(false);
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onBrowse}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onBrowse()}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        onDrop(e.dataTransfer.files?.[0]);
      }}
      className={cn(
        "flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-14 text-center transition-colors focus-visible:outline-offset-4",
        dragging ? "border-brand-400 bg-brand-50/70" : "border-slate-200 bg-slate-50/50 hover:border-brand-300 hover:bg-brand-50/30",
      )}
    >
      <div
        className={cn(
          "mb-4 flex size-14 items-center justify-center rounded-2xl bg-white shadow-raised ring-1 ring-slate-200/70 transition-transform",
          dragging && "scale-110",
        )}
      >
        <CloudUpload className="size-6 text-brand-600" />
      </div>
      <p className="text-[15px] font-medium text-slate-900">
        <span className="sm:hidden">Choose a PDF</span>
        <span className="hidden sm:inline">
          Drop your PDF here, or <span className="text-brand-600">browse files</span>
        </span>
      </p>
      <p className="mt-1 text-sm text-slate-500">PDF only · up to 20 MB</p>
    </div>
  );
}
