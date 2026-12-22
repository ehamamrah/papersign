"use client";

import { useParams, useRouter } from "next/navigation";
import { useCallback, useMemo, useReducer, useState } from "react";
import { colorMap, neutralColor, useDocumentCache, type Document } from "@/entities/document";
import { errorMessage, isNotFound } from "@/shared/api";
import { useLatest } from "@/shared/lib/hooks";
import { buttonClasses } from "@/shared/ui/button";
import { Dialog } from "@/shared/ui/dialog";
import { EmptyState } from "@/shared/ui/empty-state";
import { FullPageLoader } from "@/shared/ui/full-page-loader";
import { useToast } from "@/shared/ui/toaster";
import { editorReducer, fieldCountsByRecipient, fromServer, initialEditorState } from "../model/editor-state";
import { useEditorDocument } from "../model/use-editor-document";
import { useEditorShortcuts } from "../model/use-editor-shortcuts";
import { useEditorViewport } from "../model/use-editor-viewport";
import { useFieldPlacement } from "../model/use-field-placement";
import { useSaveFields } from "../model/use-save-fields";
import { useUnsavedGuard } from "../model/use-unsaved-guard";
import { DragGhost } from "./drag-ghost";
import { EditorCanvas } from "./editor-canvas";
import { EditorSidebar } from "./editor-sidebar";
import { EditorToolbar } from "./editor-toolbar";
import { FieldPalette } from "./field-palette";
import { FieldProperties, PropertiesEmpty } from "./field-properties";
import { MobileBar } from "./mobile-bar";
import { RecipientsPanel } from "./recipients-panel";
import { SendDialog } from "./send-dialog";

/** Bottom sheets that replace the side columns below `lg`. */
type Sheet = "recipients" | "fields" | "props" | null;

export function EditorView() {
  const docId = Number(useParams<{ id: string }>().id);
  const router = useRouter();
  const toast = useToast();
  const cache = useDocumentCache();
  const { docQ, doc, pdf, rename } = useEditorDocument(docId);

  const [state, dispatch] = useReducer(editorReducer, initialEditorState);
  const stateRef = useLatest(state);
  const [initFor, setInitFor] = useState<number | null>(null);
  if (doc && initFor !== doc.id) {
    setInitFor(doc.id);
    dispatch({ type: "init", fields: fromServer(doc.fields) });
  }
  const selected = state.fields.find((f) => f.localId === state.selectedId) ?? null;

  const [sheet, setSheet] = useState<Sheet>(null);
  const closeSheet = (open: boolean) => !open && setSheet(null);
  const [sendOpen, setSendOpen] = useState(false);

  // New fields belong to the active recipient: the one picked, or the first.
  const [picked, setPicked] = useState<number | null>(null);
  const recipients = useMemo(() => doc?.recipients ?? [], [doc?.recipients]);
  const colors = useMemo(() => colorMap(recipients), [recipients]);
  const fieldCounts = useMemo(() => fieldCountsByRecipient(state.fields), [state.fields]);
  const active = recipients.find((r) => r.id === picked) ?? recipients[0];
  const activeId = active?.id ?? null;
  const activeColor = (active && colors.get(active.id)) || neutralColor;

  const viewport = useEditorViewport();
  const askForRecipient = useCallback(() => {
    toast.info("Add a recipient first", "Fields belong to the person who fills them in.");
    setSheet((s) => (window.innerWidth < 1024 ? "recipients" : s));
  }, [toast]);
  const { ghost, addToVisible, startDrag } = useFieldPlacement({
    recipientId: activeId,
    pageSizes: pdf.sizes,
    pageAt: viewport.pageAt,
    visiblePage: viewport.visiblePage,
    dispatch,
    onRecipientMissing: askForRecipient,
    onTap: () => setSheet(null),
  });
  const { save, saving } = useSaveFields(docId, stateRef, dispatch);
  useEditorShortcuts({ stateRef, selected, pageWidth: viewport.pageWidth, pageSizes: pdf.sizes, dispatch, save });
  const leave = useUnsavedGuard({
    dirty: state.dirty,
    stateRef,
    onDiscard: () => doc && dispatch({ type: "init", fields: fromServer(doc.fields) }),
  });

  if (docQ.isPending) return <FullPageLoader label="Loading document" />;
  // A failed background refresh keeps showing what we have, unless the document is really gone.
  if (!doc || isNotFound(docQ.error)) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <EmptyState
          title="Document not found"
          description={errorMessage(docQ.error, "It may have been deleted, or you don't have access.")}
          action={
            <button className={buttonClasses({ variant: "outline" })} onClick={() => router.push("/")}>
              Back to documents
            </button>
          }
        />
      </div>
    );
  }
  if (doc.status !== "draft") return <FullPageLoader />;

  const duplicateSelected = () => selected && dispatch({ type: "duplicate", localId: selected.localId });
  const removeSelected = () => selected && dispatch({ type: "remove", localId: selected.localId });

  function onSent(d: Document) {
    cache.set(d);
    cache.invalidateLists();
    toast.success("Document sent", "Recipients will receive an email with their signing link.");
    router.replace(`/documents/${d.id}`);
  }

  // Rendered in the side columns on large screens and in bottom sheets on small ones.
  const recipientsSection = (
    <RecipientsPanel
      doc={doc}
      activeId={activeId}
      onActive={setPicked}
      colors={colors}
      fieldCounts={fieldCounts}
      onRemoved={(recipientId) => dispatch({ type: "removeRecipient", recipientId })}
    />
  );
  const propertiesSection = selected ? (
    <FieldProperties
      field={selected}
      recipients={recipients}
      colors={colors}
      errors={state.errors[selected.localId]}
      onChange={(patch) => dispatch({ type: "update", localId: selected.localId, patch })}
      onDuplicate={duplicateSelected}
      onDelete={removeSelected}
    />
  ) : (
    <PropertiesEmpty counts={fieldCounts} recipients={recipients} colors={colors} />
  );

  return (
    <div className="fixed inset-0 flex flex-col bg-slate-100">
      <EditorToolbar
        title={doc.title}
        onRename={rename}
        onBack={() => void leave("/")}
        dirty={state.dirty}
        saving={saving}
        onSave={() => void save()}
        onSend={() => setSendOpen(true)}
        zoom={viewport.zoom}
        onZoom={viewport.setZoom}
      />

      <div className="flex min-h-0 flex-1">
        <EditorSidebar activeName={active?.name} color={activeColor} onDragStart={startDrag} onAdd={addToVisible}>
          {recipientsSection}
        </EditorSidebar>
        <EditorCanvas
          pdf={pdf}
          viewport={viewport}
          state={state}
          dispatch={dispatch}
          recipients={recipients}
          colors={colors}
          dropping={ghost !== null}
        />
        <aside className="hidden w-72 shrink-0 overflow-y-auto border-l border-slate-200 bg-white p-5 scrollbar-thin lg:block xl:w-80">
          {propertiesSection}
        </aside>
      </div>

      <MobileBar
        selected={selected}
        color={selected ? colors.get(selected.recipient_id) : undefined}
        recipientCount={recipients.length}
        onSettings={() => setSheet("props")}
        onDuplicate={duplicateSelected}
        onDelete={removeSelected}
        onRecipients={() => setSheet("recipients")}
        onAddField={() => setSheet(activeId === null ? "recipients" : "fields")}
      />

      <Dialog variant="sheet" open={sheet === "recipients"} onOpenChange={closeSheet} title="Recipients">
        {recipientsSection}
      </Dialog>
      <Dialog
        variant="sheet"
        open={sheet === "fields"}
        onOpenChange={closeSheet}
        title="Add a field"
        description={active ? `Tap a field to place it for ${active.name}. Drag it into position afterwards.` : undefined}
      >
        <FieldPalette
          compact
          color={activeColor}
          disabled={activeId === null}
          onAdd={(t) => {
            addToVisible(t);
            setSheet(null);
          }}
        />
      </Dialog>
      <Dialog variant="sheet" open={sheet === "props" && Boolean(selected)} onOpenChange={closeSheet} title="Field settings">
        {propertiesSection}
      </Dialog>

      {sendOpen ? (
        <SendDialog
          doc={doc}
          open
          onOpenChange={setSendOpen}
          fieldCounts={fieldCounts}
          colors={colors}
          beforeSend={async () => (stateRef.current.dirty ? save() : true)}
          onSent={onSent}
        />
      ) : null}

      {ghost ? <DragGhost ghost={ghost} color={activeColor} /> : null}
    </div>
  );
}
