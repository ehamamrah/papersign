"use client";

import { neutralColor, type Field, type RecipientColor } from "@/entities/document";
import { errorMessage } from "@/shared/api";
import { useElementWidth } from "@/shared/lib/use-element-width";
import { clamp } from "@/shared/lib/utils";
import { PdfPages } from "@/shared/pdf/pdf-pages";
import { PdfError, PdfSkeleton } from "@/shared/pdf/pdf-states";
import type { PdfState } from "@/shared/pdf/use-pdf";
import { Card, CardHeader } from "@/shared/ui/card";
import { FieldValue } from "./field-value";

/** Read-only pages with the fields and any submitted values on top. */
export function DocumentPreview({
  pdf,
  fields,
  colors,
  draft,
}: {
  pdf: PdfState;
  fields: Field[];
  colors: Map<number, RecipientColor>;
  draft: boolean;
}) {
  const [setEl, width] = useElementWidth<HTMLDivElement>();
  return (
    <Card className="overflow-hidden">
      <CardHeader
        title="Preview"
        description={draft ? "Fields are shown where signers will fill them in." : "Submitted values appear as recipients sign."}
      />
      <div className="bg-slate-100/70 p-3 sm:p-6">
        <div ref={setEl} className="mx-auto w-full max-w-[760px]">
          {pdf.error ? (
            <PdfError message={errorMessage(pdf.error, "The file may be damaged.")} />
          ) : !pdf.doc || width === 0 ? (
            <PdfSkeleton width={Math.max(200, width)} />
          ) : (
            <PdfPages
              doc={pdf.doc}
              sizes={pdf.sizes}
              width={clamp(width, 200, 760)}
              renderOverlay={(page, px) =>
                fields
                  .filter((f) => f.page === page)
                  .map((f) => (
                    <FieldValue key={f.id} field={f} color={colors.get(f.recipient_id) ?? neutralColor} pageHeightPx={px.height} />
                  ))
              }
            />
          )}
        </div>
      </div>
    </Card>
  );
}
