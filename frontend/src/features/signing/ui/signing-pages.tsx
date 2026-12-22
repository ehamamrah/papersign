"use client";

import type { Field } from "@/entities/document";
import { errorMessage } from "@/shared/api";
import { useElementWidth } from "@/shared/lib/use-element-width";
import { PdfPages } from "@/shared/pdf/pdf-pages";
import { PdfError, PdfSkeleton } from "@/shared/pdf/pdf-states";
import type { PdfState } from "@/shared/pdf/use-pdf";
import { fieldKey } from "../model/signing-form";
import type { SigningForm } from "../model/use-signing-form";
import { SignField } from "./sign-field";

/** Fit-to-width pages with this signer's fields on top. */
export function SigningPages({
  pdf,
  form,
  inline,
  highlighted,
  onActivate,
}: {
  pdf: PdfState;
  form: Pick<SigningForm, "fields" | "values" | "errors" | "setValue">;
  /** Type straight into the page instead of opening a sheet */
  inline: boolean;
  highlighted: number | null;
  onActivate: (f: Field) => void;
}) {
  const [setPagesEl, pagesWidth] = useElementWidth<HTMLDivElement>();
  const pageWidth = Math.min(pagesWidth, 860);
  return (
    <div ref={setPagesEl} className="w-full">
      {pdf.error ? (
        <div className="rounded-2xl bg-white">
          <PdfError message={errorMessage(pdf.error, "The file may be damaged.")} />
        </div>
      ) : !pdf.doc || pageWidth === 0 ? (
        <PdfSkeleton width={Math.max(280, pageWidth)} />
      ) : (
        <PdfPages
          doc={pdf.doc}
          sizes={pdf.sizes}
          width={pageWidth}
          gap="gap-3 sm:gap-5"
          pageClassName="rounded-[3px]"
          renderOverlay={(page, px) =>
            form.fields
              .filter((f) => f.page === page)
              .map((f) => (
                <SignField
                  key={f.id}
                  field={f}
                  value={form.values[f.id]}
                  pageHeightPx={px.height}
                  pageWidthPx={px.width}
                  inline={inline}
                  invalid={Boolean(form.errors[fieldKey(f.id)])}
                  highlighted={highlighted === f.id}
                  onActivate={() => onActivate(f)}
                  onChange={(v) => form.setValue(f.id, v)}
                />
              ))
          }
        />
      )}
    </div>
  );
}
