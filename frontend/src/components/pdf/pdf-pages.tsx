"use client";

import type { PageSize, PDFDocumentProxy } from "@/lib/pdf";
import { cn } from "@/shared/lib/utils";
import { PdfPage } from "./pdf-page";

/** All pages of a document stacked vertically, each with an overlay slot and an optional label. */
export function PdfPages({
  doc,
  sizes,
  width,
  renderOverlay,
  overlayRef,
  showLabels = true,
  gap = "gap-6",
  className,
  pageClassName,
}: {
  doc: PDFDocumentProxy;
  sizes: PageSize[];
  /** Displayed width of each page in CSS px */
  width: number;
  renderOverlay?: (page: number, size: { width: number; height: number }) => React.ReactNode;
  overlayRef?: (page: number, el: HTMLDivElement | null) => void;
  showLabels?: boolean;
  gap?: string;
  className?: string;
  pageClassName?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center", gap, className)}>
      {sizes.map((size, i) => {
        const page = i + 1;
        const displayed = { width, height: Math.round((width * size.height) / size.width) };
        return (
          <div key={page} className="flex flex-col items-center gap-2">
            <PdfPage
              doc={doc}
              pageNumber={page}
              size={size}
              width={width}
              className={pageClassName}
              overlayRef={overlayRef ? (el) => overlayRef(page, el) : undefined}
              label={`Page ${page} of ${sizes.length}`}
            >
              {renderOverlay?.(page, displayed)}
            </PdfPage>
            {showLabels ? (
              <span className="text-xs font-medium text-slate-400 tabular-nums">
                {page} / {sizes.length}
              </span>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
