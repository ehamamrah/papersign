"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MousePointerClick, Plus, Settings2, Trash2, Users, Copy } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import {
  editorReducer,
  fromServer,
  initialEditorState,
  makeField,
  mapFieldErrors,
  toInput,
  type EditorField,
} from "@/components/editor/editor-state";
import { EditorToolbar } from "@/components/editor/editor-toolbar";
import { FieldBox, type DropTarget } from "@/components/editor/field-box";
import { FieldIcon } from "@/components/editor/field-meta";
import { FieldPalette } from "@/components/editor/field-palette";
import { FieldProperties, PropertiesEmpty } from "@/components/editor/field-properties";
import { RecipientsPanel } from "@/components/editor/recipients-panel";
import { SendDialog } from "@/components/editor/send-dialog";
import { FullPageLoader } from "@/shared/ui/full-page-loader";
import { PdfPages } from "@/shared/pdf/pdf-pages";
import { PdfError, PdfSkeleton } from "@/shared/pdf/pdf-states";
import { useElementWidth } from "@/shared/lib/use-element-width";
import { usePdf } from "@/shared/pdf/use-pdf";
import { Button, buttonClasses } from "@/shared/ui/button";
import { useConfirm } from "@/shared/ui/confirm-dialog";
import { Dialog } from "@/shared/ui/dialog";
import { EmptyState } from "@/shared/ui/empty-state";
import { useToast } from "@/shared/ui/toaster";
import { ApiError, errorMessage } from "@/shared/api";
import { documentsApi } from "@/lib/api/documents";
import type { Document, FieldType } from "@/entities/document/types";
import { colorMap, neutralColor } from "@/lib/colors";
import { fieldTypeLabel } from "@/lib/format";
import { defaultSize, toNormalized } from "@/lib/geometry";
import { useDocumentTitle, useLatest } from "@/shared/lib/hooks";
import { clamp, cn } from "@/shared/lib/utils";

interface Ghost {
  type: FieldType;
  x: number;
  y: number;
  over: boolean;
}

export function EditorView() {
  const params = useParams<{ id: string }>();
  const docId = Number(params.id);
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();

  const docQ = useQuery({ queryKey: ["document", docId], queryFn: () => documentsApi.get(docId), enabled: docId > 0 });
  const doc = docQ.data;
  const pdf = usePdf(["document", docId], () => documentsApi.file(docId), Boolean(doc));
  useDocumentTitle(doc ? `Edit · ${doc.title}` : null);

  const [state, dispatch] = useReducer(editorReducer, initialEditorState);
  const [initFor, setInitFor] = useState<number | null>(null);
  if (doc && initFor !== doc.id) {
    setInitFor(doc.id);
    dispatch({ type: "init", fields: fromServer(doc.fields) });
  }

  const [activeRaw, setActive] = useState<number | null>(null);
  const [zoom, setZoom] = useState(1);
  const [saving, setSaving] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const [sheet, setSheet] = useState<null | "recipients" | "fields" | "props">(null);
  const [ghost, setGhost] = useState<Ghost | null>(null);
  const [setScrollEl, containerWidth] = useElementWidth<HTMLDivElement>();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const overlays = useRef(new Map<number, HTMLDivElement>());

  // Sent documents can't be edited: go to the detail page instead.
  useEffect(() => {
    if (doc && doc.status !== "draft") router.replace(`/documents/${doc.id}`);
  }, [doc, router]);

  const recipients = useMemo(() => doc?.recipients ?? [], [doc?.recipients]);
  const colors = useMemo(() => colorMap(recipients), [recipients]);
  const activeId = recipients.some((r) => r.id === activeRaw) ? activeRaw : (recipients[0]?.id ?? null);
  const activeColor = (activeId !== null && colors.get(activeId)) || neutralColor;
  const fieldCounts = useMemo(() => {
    const m = new Map<number, number>();
    for (const f of state.fields) m.set(f.recipient_id, (m.get(f.recipient_id) ?? 0) + 1);
    return m;
  }, [state.fields]);
  const selected = state.fields.find((f) => f.localId === state.selectedId) ?? null;

  const fitWidth = clamp(containerWidth - (containerWidth < 640 ? 24 : 64), 260, 920);
  const pageWidth = Math.round(fitWidth * zoom);

  // ------------------------------------------------------------ geometry helpers
  const pageAt = useCallback((x: number, y: number): DropTarget | null => {
    for (const [page, el] of overlays.current) {
      const rect = el.getBoundingClientRect();
      if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) return { page, rect };
    }
    return null;
  }, []);

  /** Page with the largest visible area, and the center of its visible part (normalized). */
  const visiblePage = useCallback(() => {
    const view = scrollRef.current?.getBoundingClientRect();
    let best: { page: number; area: number; cx: number; cy: number } | null = null;
    for (const [page, el] of overlays.current) {
      const r = el.getBoundingClientRect();
      if (!view) break;
      const top = Math.max(r.top, view.top);
      const bottom = Math.min(r.bottom, view.bottom);
      const left = Math.max(r.left, view.left);
      const right = Math.min(r.right, view.right);
      const area = Math.max(0, bottom - top) * Math.max(0, right - left);
      if (!best || area > best.area) {
        best = { page, area, cx: ((left + right) / 2 - r.left) / r.width, cy: ((top + bottom) / 2 - r.top) / r.height };
      }
    }
    return best;
  }, []);

  // ------------------------------------------------------------ field creation
  const requireRecipient = useCallback(() => {
    if (activeId !== null) return activeId;
    toast.info("Add a recipient first", "Fields belong to the person who fills them in.");
    setSheet((s) => (window.innerWidth < 1024 ? "recipients" : s));
    return null;
  }, [activeId, toast]);

  const addAt = useCallback(
    (type: FieldType, page: number, cx: number, cy: number) => {
      const rid = requireRecipient();
      if (rid === null) return;
      const size = pdf.sizes[page - 1];
      const { width, height } = defaultSize(type, size ? size.height / size.width : 1.294);
      dispatch({ type: "add", field: makeField(type, rid, page, { x: cx - width / 2, y: cy - height / 2, width, height }) });
    },
    [pdf.sizes, requireRecipient],
  );

  const addToVisible = useCallback(
    (type: FieldType) => {
      const v = visiblePage();
      if (!v) return;
      addAt(type, v.page, clamp(v.cx, 0.2, 0.8), clamp(v.cy, 0.1, 0.9));
    },
    [addAt, visiblePage],
  );

  function startPaletteDrag(type: FieldType, e: React.PointerEvent) {
    if (e.button !== 0) return;
    e.preventDefault();
    const sx = e.clientX;
    const sy = e.clientY;
    let dragging = false;
    const onMove = (ev: PointerEvent) => {
      if (!dragging && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return;
      dragging = true;
      setGhost({ type, x: ev.clientX, y: ev.clientY, over: Boolean(pageAt(ev.clientX, ev.clientY)) });
    };
    const onUp = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      setGhost(null);
      if (!dragging) {
        addToVisible(type);
        setSheet(null);
        return;
      }
      const hit = pageAt(ev.clientX, ev.clientY);
      if (!hit) return;
      const p = toNormalized(ev.clientX, ev.clientY, hit.rect);
      addAt(type, hit.page, p.x, p.y);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }

  // ------------------------------------------------------------ save
  const stateRef = useLatest(state);
  /** `clean`: nothing was edited while the request was in flight. */
  type SaveResult = { ok: boolean; clean: boolean };
  const inFlight = useRef<Promise<SaveResult> | null>(null);
  const saveOnce = useCallback(async (): Promise<SaveResult> => {
    const submitted = stateRef.current.fields;
    setSaving(true);
    try {
      const res = await documentsApi.saveFields(docId, submitted.map(toInput));
      // Edits made during the request were committed long before the response arrives.
      const clean = stateRef.current.fields === submitted;
      dispatch({ type: "saved", fields: fromServer(res), submitted });
      qc.setQueryData<Document>(["document", docId], (d) => (d ? { ...d, fields: res } : d));
      return { ok: true, clean };
    } catch (e) {
      if (e instanceof ApiError && Object.keys(e.details).length) {
        const { byField, general } = mapFieldErrors(e.details, submitted);
        dispatch({ type: "errors", errors: byField });
        const first = Object.keys(byField)[0];
        if (first) {
          dispatch({ type: "select", localId: first });
          document.querySelector(`[data-field="${first}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
        }
        toast.error(e.message || "Some fields need attention", general[0] ?? "Check the highlighted fields.");
      } else {
        toast.error("Couldn't save fields", errorMessage(e));
      }
      return { ok: false, clean: false };
    } finally {
      setSaving(false);
    }
  }, [docId, qc, stateRef, toast]);

  /**
   * One save at a time: a second request (Ctrl+S twice, Save then Send) waits for the running one
   * and then saves again only if there is still something unsaved, so overlapping PUTs never race.
   */
  const save = useCallback(async (): Promise<boolean> => {
    if (inFlight.current) {
      const previous = await inFlight.current;
      if (!previous.ok) return false;
      if (previous.clean) return true;
    }
    while (inFlight.current) await inFlight.current;
    const run = saveOnce();
    inFlight.current = run;
    try {
      return (await run).ok;
    } finally {
      inFlight.current = null;
    }
  }, [saveOnce]);

  // ------------------------------------------------------------ keyboard
  const selectedRef = useLatest(selected);
  const pageWidthRef = useLatest(pageWidth);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (stateRef.current.dirty) void save();
        return;
      }
      const t = e.target as HTMLElement | null;
      if (t && (t.closest("input, textarea, select, [contenteditable=true]") || t.closest("[role=dialog]"))) return;
      const f = selectedRef.current;
      if (!f) return;
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        dispatch({ type: "remove", localId: f.localId });
      } else if (e.key === "Escape") {
        dispatch({ type: "select", localId: null });
      } else if (mod && e.key.toLowerCase() === "d") {
        e.preventDefault();
        dispatch({ type: "duplicate", localId: f.localId });
      } else if (e.key.startsWith("Arrow")) {
        e.preventDefault();
        const step = (e.shiftKey ? 10 : 1) / Math.max(1, pageWidthRef.current);
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        // dy in page-width units -> convert to page-height units via aspect
        const size = pdf.sizes[f.page - 1];
        const aspect = size ? size.height / size.width : 1.294;
        dispatch({
          type: "move",
          localId: f.localId,
          page: f.page,
          box: { x: f.x + dx, y: f.y + dy / aspect, width: f.width, height: f.height },
        });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save, stateRef, selectedRef, pageWidthRef, pdf.sizes]);

  // ------------------------------------------------------------ unsaved-changes guards
  useEffect(() => {
    if (!state.dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    // Intercept in-app link clicks (the App Router has no navigation-blocking API).
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement | null)?.closest("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.origin !== window.location.origin) return;
      e.preventDefault();
      e.stopPropagation();
      void leave(a.pathname + a.search);
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
    // `leave` is stable enough for this listener's lifetime (re-bound when dirty flips)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.dirty]);

  async function leave(href: string) {
    if (stateRef.current.dirty) {
      const { confirmed } = await confirm({
        title: "Leave without saving?",
        description: "You have unsaved field changes. They'll be lost if you leave now.",
        confirmLabel: "Discard changes",
        cancelLabel: "Stay",
        danger: true,
      });
      if (!confirmed) return;
      if (doc) dispatch({ type: "init", fields: fromServer(doc.fields) });
    }
    router.push(href);
  }

  async function rename(title: string) {
    try {
      const d = await documentsApi.update(docId, { title });
      qc.setQueryData<Document>(["document", docId], (old) => (old ? { ...old, title: d.title } : old));
      void qc.invalidateQueries({ queryKey: ["documents"] });
    } catch (e) {
      toast.error("Couldn't rename document", errorMessage(e));
    }
  }

  // ------------------------------------------------------------ render
  if (docQ.isPending) return <FullPageLoader label="Loading document" />;
  if (docQ.isError || !doc) {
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

  const update = (patch: Partial<EditorField>) =>
    selected && dispatch({ type: "update", localId: selected.localId, patch });

  const recipientsSection = (
    <RecipientsPanel
      doc={doc}
      activeId={activeId}
      onActive={setActive}
      colors={colors}
      fieldCounts={fieldCounts}
      onRemoved={(rid) => dispatch({ type: "removeRecipient", recipientId: rid })}
    />
  );

  const propertiesSection = selected ? (
    <FieldProperties
      field={selected}
      recipients={recipients}
      colors={colors}
      errors={state.errors[selected.localId]}
      onChange={update}
      onDuplicate={() => dispatch({ type: "duplicate", localId: selected.localId })}
      onDelete={() => dispatch({ type: "remove", localId: selected.localId })}
    />
  ) : (
    <PropertiesEmpty counts={fieldCounts} recipients={recipients} colors={colors} />
  );

  const activeName = recipients.find((r) => r.id === activeId)?.name;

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
        zoom={zoom}
        onZoom={setZoom}
      />

      <div className="flex min-h-0 flex-1">
        {/* Left: recipients + palette */}
        <aside className="hidden w-64 shrink-0 flex-col overflow-y-auto border-r border-slate-200 bg-slate-50 scrollbar-thin lg:flex xl:w-72">
          <section className="border-b border-slate-200/80 p-4">
            <h2 className="mb-3 flex items-center gap-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">
              <Users className="size-3.5" /> Recipients
            </h2>
            {recipientsSection}
          </section>
          <section className="p-4">
            <h2 className="mb-1 flex items-center gap-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">
              <MousePointerClick className="size-3.5" /> Fields
            </h2>
            <p className="mb-3 text-xs text-slate-500">
              {activeName ? (
                <>
                  Drag onto the page for <span className="font-medium" style={{ color: activeColor.text }}>{activeName}</span>
                </>
              ) : (
                "Add a recipient to start placing fields"
              )}
            </p>
            <FieldPalette color={activeColor} disabled={activeId === null} onPointerDownItem={startPaletteDrag} onAdd={addToVisible} />
          </section>
        </aside>

        {/* Center: pages */}
        <div
          ref={(el) => {
            scrollRef.current = el;
            setScrollEl(el);
          }}
          className="relative min-w-0 flex-1 overflow-auto scrollbar-thin"
          onPointerDown={(e) => {
            if (!(e.target as HTMLElement).closest("[data-field]")) dispatch({ type: "select", localId: null });
          }}
        >
          <div className="mx-auto w-max min-w-full px-3 py-6 pb-28 sm:px-8 sm:py-8 lg:pb-8">
            {pdf.error ? (
              <PdfError message={errorMessage(pdf.error, "The file may be damaged.")} />
            ) : !pdf.doc || containerWidth === 0 ? (
              <PdfSkeleton width={Math.min(fitWidth, 720)} />
            ) : (
              <PdfPages
                doc={pdf.doc}
                sizes={pdf.sizes}
                width={pageWidth}
                overlayRef={(page, el) => {
                  if (el) overlays.current.set(page, el);
                  else overlays.current.delete(page);
                }}
                pageClassName={cn(ghost && "ring-2 ring-brand-300/70")}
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

        {/* Right: properties */}
        <aside className="hidden w-72 shrink-0 overflow-y-auto border-l border-slate-200 bg-white p-5 scrollbar-thin lg:block xl:w-80">
          {propertiesSection}
        </aside>
      </div>

      {/* Mobile bottom bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur lg:hidden">
        {selected ? (
          <div className="flex items-center gap-2">
            <span
              className="flex size-10 shrink-0 items-center justify-center rounded-xl"
              style={{ background: colors.get(selected.recipient_id)?.soft, color: colors.get(selected.recipient_id)?.text }}
            >
              <FieldIcon type={selected.field_type} className="size-5" />
            </span>
            <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-800">
              {selected.label || fieldTypeLabel[selected.field_type]}
            </span>
            <Button variant="outline" size="icon" aria-label="Field settings" onClick={() => setSheet("props")}>
              <Settings2 className="size-5" />
            </Button>
            <Button
              variant="outline"
              size="icon"
              aria-label="Duplicate field"
              onClick={() => dispatch({ type: "duplicate", localId: selected.localId })}
            >
              <Copy className="size-5" />
            </Button>
            <Button
              variant="outline"
              size="icon"
              aria-label="Delete field"
              className="text-rose-600"
              onClick={() => dispatch({ type: "remove", localId: selected.localId })}
            >
              <Trash2 className="size-5" />
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" size="lg" onClick={() => setSheet("recipients")}>
              <Users /> Recipients
              <span className="rounded-md bg-slate-100 px-1.5 text-xs text-slate-600">{recipients.length}</span>
            </Button>
            <Button size="lg" onClick={() => (activeId === null ? setSheet("recipients") : setSheet("fields"))}>
              <Plus /> Add field
            </Button>
          </div>
        )}
      </div>

      <Dialog variant="sheet" open={sheet === "recipients"} onOpenChange={(o) => !o && setSheet(null)} title="Recipients">
        {recipientsSection}
      </Dialog>
      <Dialog
        variant="sheet"
        open={sheet === "fields"}
        onOpenChange={(o) => !o && setSheet(null)}
        title="Add a field"
        description={activeName ? `Tap a field to place it for ${activeName}. Drag it into position afterwards.` : undefined}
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
      <Dialog variant="sheet" open={sheet === "props" && Boolean(selected)} onOpenChange={(o) => !o && setSheet(null)} title="Field settings">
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
          onSent={(d) => {
            qc.setQueryData(["document", d.id], d);
            void qc.invalidateQueries({ queryKey: ["documents"] });
            toast.success("Document sent", "Recipients will receive an email with their signing link.");
            router.replace(`/documents/${d.id}`);
          }}
        />
      ) : null}

      {ghost ? (
        <div
          className="pointer-events-none fixed z-[70] flex -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 rounded-md border-[1.5px] px-2.5 py-1.5 text-xs font-medium shadow-overlay"
          style={{ left: ghost.x, top: ghost.y, borderColor: activeColor.solid, background: "white", color: activeColor.text }}
        >
          <FieldIcon type={ghost.type} className="size-3.5" />
          {fieldTypeLabel[ghost.type]}
        </div>
      ) : null}
    </div>
  );
}
