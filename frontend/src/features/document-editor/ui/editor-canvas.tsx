"use client";

import { neutralColor, type Recipient, type RecipientColor } from "@/entities/document";
import { errorMessage } from "@/shared/api";
import { cn } from "@/shared/lib/utils";
import { PdfPages } from "@/shared/pdf/pdf-pages";
import { PdfError, PdfSkeleton } from "@/shared/pdf/pdf-states";
import type { PdfState } from "@/shared/pdf/use-pdf";
import type { EditorAction, EditorState } from "../model/editor-state";
import type { useEditorViewport } from "../model/use-editor-viewport";
import { FieldBox } from "./field-box";

type Viewport = Pick<
  ReturnType<typeof useEditorViewport>,
  "measured" | "fitWidth" | "pageWidth" | "setScroller" | "setOverlay" | "pageAt"
>;

/** The scrolling PDF pages with every field on top. */
export function EditorCanvas({
  pdf,
  viewport,
  state,
  dispatch,
  recipients,
  colors,
  dropping,
}: {
  pdf: PdfState;
  viewport: Viewport;
  state: Pick<EditorState, "fields" | "selectedId" | "errors">;
  dispatch: (a: EditorAction) => void;
  recipients: Pick<Recipient, "id" | "name">[];
  colors: Map<number, RecipientColor>;
  /** A field is being dragged from the palette: highlight the pages */
  dropping: boolean;
}) {
  const { measured, fitWidth, pageWidth, setScroller, setOverlay, pageAt } = viewport;
  return (
    <div
      ref={setScroller}
      className="relative min-w-0 flex-1 overflow-auto scrollbar-thin"
      onPointerDown={(e) => {
        if (!(e.target as HTMLElement).closest("[data-field]")) dispatch({ type: "select", localId: null });
      }}
    >
      <div className="mx-auto w-max min-w-full px-3 py-6 pb-28 sm:px-8 sm:py-8 lg:pb-8">
        {pdf.error ? (
          <PdfError message={errorMessage(pdf.error, "The file may be damaged.")} />
        ) : !pdf.doc || !measured ? (
          <PdfSkeleton width={Math.min(fitWidth, 720)} />
        ) : (
          <PdfPages
            doc={pdf.doc}
            sizes={pdf.sizes}
            width={pageWidth}
            overlayRef={setOverlay}
            pageClassName={cn(dropping && "ring-2 ring-brand-300/70")}
            renderOverlay={(page, px) =>
              state.fields
                .filter((f) => f.page === page)
                .map((f) => (
                  <FieldBox
                    key={f.localId}
                    field={f}
                    color={colors.get(f.recipient_id) ?? neutralColor}
                    recipientName={recipients.find((r) => r.id === f.recipient_id)?.name}
                    selected={f.localId === state.selectedId}
                    invalid={Boolean(state.errors[f.localId])}
                    pageWidthPx={px.width}
                    pageHeightPx={px.height}
                    pageAt={pageAt}
                    onSelect={() => dispatch({ type: "select", localId: f.localId })}
                    onCommit={(pg, box) => dispatch({ type: "move", localId: f.localId, page: pg, box })}
                    onDuplicate={() => dispatch({ type: "duplicate", localId: f.localId })}
                    onDelete={() => dispatch({ type: "remove", localId: f.localId })}
                  />
                ))
            }
          />
        )}
      </div>
    </div>
  );
}
