import { FileWarning } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { errorMessage } from "@/lib/api/client";

export function PdfSkeleton({ width = 640, pages = 1 }: { width?: number; pages?: number }) {
  return (
    <div className="flex flex-col items-center gap-6">
      {Array.from({ length: pages }).map((_, i) => (
        <Skeleton key={i} className="max-w-full rounded-sm bg-white shadow-page" style={{ width, aspectRatio: "8.5 / 11" }} />
      ))}
    </div>
  );
}

export function PdfError({ error }: { error: unknown }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
      <span className="mb-3 flex size-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-500">
        <FileWarning className="size-6" />
      </span>
      <p className="font-medium text-slate-900">We couldn&apos;t open this PDF</p>
      <p className="mt-1 max-w-sm text-sm text-slate-500">{errorMessage(error, "The file may be damaged.")}</p>
    </div>
  );
}
