"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, ChevronDown, ChevronUp, Lock, ShieldCheck } from "lucide-react";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FieldSheet } from "@/components/signing/field-sheet";
import { ProgressHeader } from "@/components/signing/progress-header";
import { isFilled, SignField } from "@/components/signing/sign-field";
import { SignatureSheet } from "@/components/signing/signature-sheet";
import { CannotSign, DeclinedScreen, DoneScreen, InvalidLink, SigningSkeleton } from "@/components/signing/states";
import type { Field } from "@/entities/document";
import { signingApi } from "@/features/signing/api";
import type { SigningSession } from "@/features/signing/types";
import { initialsFromName } from "@/lib/signature";
import { ApiError, errorMessage } from "@/shared/api";
import { todayISO } from "@/shared/lib/format";
import { useDocumentTitle, useMediaQuery } from "@/shared/lib/hooks";
import { useElementWidth } from "@/shared/lib/use-element-width";
import { cn } from "@/shared/lib/utils";
import { PdfPages } from "@/shared/pdf/pdf-pages";
import { PdfError, PdfSkeleton } from "@/shared/pdf/pdf-states";
import { usePdf } from "@/shared/pdf/use-pdf";
import { Avatar } from "@/shared/ui/avatar";
import { Button } from "@/shared/ui/button";
import { Dialog } from "@/shared/ui/dialog";
import { Textarea } from "@/shared/ui/input";
import { useToast } from "@/shared/ui/toaster";

type Outcome = { kind: "signed"; session: SigningSession } | { kind: "declined"; session: SigningSession };

function prefill(session: SigningSession): Record<number, string> {
  const v: Record<number, string> = {};
  for (const f of session.fields) {
    if (f.value) v[f.id] = f.value;
    else if (f.field_type === "name") v[f.id] = session.recipient.name;
    else if (f.field_type === "email") v[f.id] = session.recipient.email;
    else if (f.field_type === "date") v[f.id] = todayISO();
  }
  return v;
}

const byPosition = (a: Field, b: Field) => a.page - b.page || a.y - b.y || a.x - b.x;

export function SignView() {
  const { token } = useParams<{ token: string }>();
  const toast = useToast();
  const qc = useQueryClient();

  const sessionQ = useQuery({
    queryKey: ["sign", token],
    queryFn: () => signingApi.session(token),
    staleTime: Infinity,
    retry: (n, e) => n < 2 && !(e instanceof ApiError && e.status >= 400 && e.status < 500),
  });
  const session = sessionQ.data;
  const canSign = Boolean(session?.can_sign);
  const pdf = usePdf(["sign", token], () => signingApi.file(token), canSign);
  useDocumentTitle(session ? `Sign · ${session.document.title}` : "Sign");

  const [values, setValues] = useState<Record<number, string>>({});
  const [initFor, setInitFor] = useState<SigningSession | null>(null);
  if (session && initFor !== session) {
    setInitFor(session);
    setValues(prefill(session));
  }

  const [adopted, setAdopted] = useState<{ signature?: string; initials?: string }>({});
  const [sigSheet, setSigSheet] = useState<Field | null>(null);
  const [textSheet, setTextSheet] = useState<Field | null>(null);
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [highlight, setHighlight] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [declineOpen, setDeclineOpen] = useState(false);
  const [declineReason, setDeclineReason] = useState("");
  const [declining, setDeclining] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [introOpen, setIntroOpen] = useState(true);
  const finishRef = useRef<HTMLDivElement>(null);
  const highlightTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const inline = useMediaQuery("(min-width: 768px) and (pointer: fine)");
  const [setPagesEl, pagesWidth] = useElementWidth<HTMLDivElement>();
  const pageWidth = Math.min(pagesWidth, 860);

  const fields = useMemo(() => [...(session?.fields ?? [])].sort(byPosition), [session?.fields]);
  const required = fields.filter((f) => f.required);
  const doneCount = required.filter((f) => isFilled(f, values[f.id])).length;
  const complete = doneCount === required.length;

  useEffect(() => () => {
    if (highlightTimer.current) clearTimeout(highlightTimer.current);
  }, []);

  const flash = useCallback((id: number) => {
    const el = document.querySelector(`[data-sign-field="${id}"]`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    setHighlight(id);
    if (highlightTimer.current) clearTimeout(highlightTimer.current);
    highlightTimer.current = setTimeout(() => setHighlight(null), 2800);
  }, []);

  function next() {
    const pending = required.filter((f) => !isFilled(f, values[f.id]));
    if (!pending.length) {
      finishRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    // The next pending field after the one last highlighted, wrapping around.
    const after = highlight !== null ? fields.findIndex((f) => f.id === highlight) : -1;
    const target = pending.find((f) => fields.indexOf(f) > after) ?? pending[0];
    flash(target.id);
  }

  function setValue(id: number, v: string) {
    setValues((s) => ({ ...s, [id]: v }));
    setErrors((e) => {
      if (!e[`fields.${id}`]) return e;
      const n = { ...e };
      delete n[`fields.${id}`];
      return n;
    });
  }

  function activate(f: Field) {
    if (f.field_type === "checkbox") {
      setValue(f.id, values[f.id] === "true" ? "false" : "true");
      return;
    }
    if (f.field_type === "signature" || f.field_type === "initials") {
      const kind = f.field_type;
      if (!values[f.id] && adopted[kind]) {
        setValue(f.id, adopted[kind]!);
        return;
      }
      setSigSheet(f);
      return;
    }
    if (!inline) setTextSheet(f);
  }

  async function submit() {
    if (!session) return;
    const local: Record<string, string> = {};
    for (const f of required) if (!isFilled(f, values[f.id])) local[`fields.${f.id}`] = "Required";
    if (!consent) local.consent = "Please agree to sign electronically.";
    setErrors(local);
    const firstField = required.find((f) => local[`fields.${f.id}`]);
    if (firstField) {
      flash(firstField.id);
      toast.error("A few fields still need you", "Tap Next to jump to each one.");
      return;
    }
    if (local.consent) return;

    setSubmitting(true);
    try {
      const payload = fields
        .filter((f) => f.field_type === "checkbox" || (values[f.id] ?? "").trim())
        .map((f) => ({ id: f.id, value: f.field_type === "checkbox" ? (values[f.id] === "true" ? "true" : "false") : values[f.id].trim() }));
      const res = await signingApi.complete(token, { consent: true, fields: payload });
      qc.setQueryData(["sign", token], res);
      setOutcome({ kind: "signed", session: res });
      window.scrollTo({ top: 0 });
    } catch (e) {
      if (e instanceof ApiError && Object.keys(e.details).length) {
        // CR-002: `fields.<id>` and `consent` keys.
        const mapped = Object.fromEntries(Object.entries(e.details).map(([k, v]) => [k, v[0] ?? "Invalid"]));
        setErrors(mapped);
        const id = Object.keys(mapped).map((k) => k.match(/^fields\.(\d+)$/)?.[1]).find(Boolean);
        if (id) flash(Number(id));
        toast.error(e.message || "Please check the highlighted fields");
      } else if (e instanceof ApiError && e.code === "invalid_state") {
        toast.error("This document can no longer be signed", e.message);
        void sessionQ.refetch();
      } else {
        toast.error("Couldn't submit your signature", errorMessage(e));
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function decline() {
    setDeclining(true);
    try {
      const res = await signingApi.decline(token, declineReason.trim() || undefined);
      setDeclineOpen(false);
      setOutcome({ kind: "declined", session: res });
      window.scrollTo({ top: 0 });
    } catch (e) {
      toast.error("Couldn't decline", errorMessage(e));
    } finally {
      setDeclining(false);
    }
  }

  // ------------------------------------------------------------------ states
  if (sessionQ.isPending) return <SigningSkeleton />;
  if (sessionQ.isError || !session) {
    const e = sessionQ.error;
    if (e instanceof ApiError && e.status === 404) return <InvalidLink />;
    return <InvalidLink error={e} onRetry={() => void sessionQ.refetch()} />;
  }
  if (outcome?.kind === "signed") return <DoneScreen token={token} session={outcome.session} />;
  if (outcome?.kind === "declined") return <DeclinedScreen session={outcome.session} />;
  if (!session.can_sign) return <CannotSign token={token} session={session} />;

  const doc = session.document;
  const firstName = session.recipient.name.split(/\s+/)[0];

  return (
    <div className="min-h-dvh bg-slate-100">
      <ProgressHeader title={doc.title} done={doneCount} total={required.length} onNext={next} complete={complete} />

      <main className="mx-auto max-w-4xl px-2 pt-3 pb-10 sm:px-5 sm:pt-5">
        {/* Intro */}
        <section className="mb-3 overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-card sm:mb-5">
          <button
            type="button"
            onClick={() => setIntroOpen((o) => !o)}
            className="flex w-full items-center gap-3 p-4 text-left"
            aria-expanded={introOpen}
          >
            <Avatar name={doc.owner_name} size="md" />
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-semibold text-slate-900">
                {doc.owner_name} sent you a document to sign
              </span>
              <span className="block text-[13px] text-slate-500">
                Hi {firstName} · {required.length ? `${required.length} required field${required.length === 1 ? "" : "s"}` : "Review and finish"}
              </span>
            </span>
            {introOpen ? <ChevronUp className="size-5 text-slate-400" /> : <ChevronDown className="size-5 text-slate-400" />}
          </button>
          {introOpen ? (
            <div className="space-y-3 border-t border-slate-100 px-4 pt-3 pb-4">
              {doc.message ? (
                <p className="rounded-xl bg-slate-50 p-3 text-[15px] leading-relaxed whitespace-pre-line text-slate-700 sm:text-sm">
                  {doc.message}
                </p>
              ) : null}
              <ol className="space-y-1.5 text-[14px] text-slate-600 sm:text-[13px]">
                <li className="flex gap-2">
                  <span className="mt-0.5 size-4 shrink-0 rounded border-[1.5px] border-amber-400 bg-amber-100" aria-hidden />
                  Tap each highlighted field to fill it in. <span className="hidden sm:inline">Use Next to jump between them.</span>
                </li>
                <li className="flex gap-2">
                  <ShieldCheck className="mt-0.5 size-4 shrink-0 text-emerald-500" />
                  Then agree to sign electronically and tap Finish.
                </li>
              </ol>
              <div className="flex gap-2">
                <Button size="lg" className="flex-1 sm:flex-none" onClick={() => {
                  setIntroOpen(false);
                  next();
                }}>
                  Start
                </Button>
                <Button size="lg" variant="ghost" className="text-slate-500" onClick={() => setDeclineOpen(true)}>
                  Decline
                </Button>
              </div>
            </div>
          ) : null}
        </section>

        {/* Pages */}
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
                fields
                  .filter((f) => f.page === page)
                  .map((f) => (
                    <SignField
                      key={f.id}
                      field={f}
                      value={values[f.id]}
                      pageHeightPx={px.height}
                      pageWidthPx={px.width}
                      inline={inline}
                      invalid={Boolean(errors[`fields.${f.id}`])}
                      highlighted={highlight === f.id}
                      onActivate={() => activate(f)}
                      onChange={(v) => setValue(f.id, v)}
                    />
                  ))
              }
            />
          )}
        </div>

        {/* Finish */}
        <section
          ref={finishRef}
          className="mt-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-card sm:mt-6 sm:p-6"
          aria-labelledby="finish-title"
        >
          <h2 id="finish-title" className="text-base font-semibold text-slate-900">
            Finish signing
          </h2>
          {!complete ? (
            <p className="mt-1 flex items-start gap-2 text-[14px] text-amber-700 sm:text-sm">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              {required.length - doneCount} required field{required.length - doneCount === 1 ? "" : "s"} left.
              <button type="button" className="font-semibold underline underline-offset-2" onClick={next}>
                Go to next
              </button>
            </p>
          ) : null}
          <label
            className={cn(
              "mt-4 flex cursor-pointer gap-3 rounded-xl border p-3.5 transition-colors",
              errors.consent ? "border-rose-300 bg-rose-50" : consent ? "border-brand-200 bg-brand-50/50" : "border-slate-200 hover:bg-slate-50",
            )}
          >
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => {
                setConsent(e.target.checked);
                setErrors((x) => {
                  const n = { ...x };
                  delete n.consent;
                  return n;
                });
              }}
              className="mt-0.5 size-5 shrink-0 accent-brand-600"
            />
            <span className="text-[14px] leading-relaxed text-slate-700 sm:text-sm">
              I agree to use electronic records and signatures, and that my electronic signature is the legal equivalent of
              my handwritten signature on this document.
            </span>
          </label>
          {errors.consent ? <p className="mt-2 text-sm text-rose-600">{errors.consent}</p> : null}
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
            <Button size="lg" className="w-full sm:w-auto sm:min-w-48" onClick={() => void submit()} loading={submitting}>
              Finish
            </Button>
            <Button size="lg" variant="ghost" className="text-slate-500 sm:ml-auto" onClick={() => setDeclineOpen(true)}>
              Decline to sign
            </Button>
          </div>
          <p className="mt-4 flex items-center gap-1.5 text-xs text-slate-400">
            <Lock className="size-3.5" /> Secured by PaperSign · signing as {session.recipient.email}
          </p>
        </section>
      </main>

      {sigSheet ? (
        <SignatureSheet
          key={sigSheet.id}
          open
          onOpenChange={(o) => !o && setSigSheet(null)}
          kind={sigSheet.field_type === "initials" ? "initials" : "signature"}
          defaultText={sigSheet.field_type === "initials" ? initialsFromName(session.recipient.name) : session.recipient.name}
          hasValue={Boolean(values[sigSheet.id])}
          onClear={() => {
            setValue(sigSheet.id, "");
            setSigSheet(null);
          }}
          onAdopt={(url) => {
            const kind = sigSheet.field_type === "initials" ? "initials" : "signature";
            setAdopted((a) => ({ ...a, [kind]: url }));
            setValue(sigSheet.id, url);
            setSigSheet(null);
          }}
        />
      ) : null}

      {textSheet ? (
        <FieldSheet
          key={textSheet.id}
          field={textSheet}
          value={values[textSheet.id] ?? ""}
          onClose={() => setTextSheet(null)}
          onSave={(v) => {
            setValue(textSheet.id, v);
            setTextSheet(null);
          }}
        />
      ) : null}

      <Dialog
        open={declineOpen}
        onOpenChange={setDeclineOpen}
        variant="sheet"
        title="Decline to sign?"
        description={`${doc.owner_name} will be notified and the document will be cancelled for everyone.`}
        dismissible={!declining}
        footer={
          <>
            <Button variant="outline" size="lg" onClick={() => setDeclineOpen(false)} disabled={declining}>
              Go back
            </Button>
            <Button variant="danger" size="lg" onClick={() => void decline()} loading={declining}>
              Decline
            </Button>
          </>
        }
      >
        <label htmlFor="decline-reason" className="mb-1.5 block text-sm font-medium text-slate-700">
          Reason <span className="font-normal text-slate-400">(optional)</span>
        </label>
        <Textarea
          id="decline-reason"
          value={declineReason}
          onChange={(e) => setDeclineReason(e.target.value)}
          maxLength={500}
          placeholder="Let the sender know why"
          className="text-base"
        />
      </Dialog>
    </div>
  );
}
