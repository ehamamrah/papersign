"use client";

import { useParams } from "next/navigation";
import { useRef, useState } from "react";
import type { Field } from "@/entities/document";
import { ApiError } from "@/shared/api";
import { useDocumentTitle, useMediaQuery } from "@/shared/lib/hooks";
import { initialsFromName } from "../model/signature-image";
import { nextPending } from "../model/signing-form";
import { useFieldHighlight } from "../model/use-field-highlight";
import { useSigningForm } from "../model/use-signing-form";
import { useSigningSession } from "../model/use-signing-session";
import { useSigningSubmission } from "../model/use-signing-submission";
import { DeclineDialog } from "./decline-dialog";
import { FieldSheet } from "./field-sheet";
import { FinishCard } from "./finish-card";
import { IntroCard } from "./intro-card";
import { CannotSign, DeclinedScreen, DoneScreen, InvalidLink } from "./outcome-screens";
import { ProgressHeader } from "./progress-header";
import { SignatureSheet } from "./signature-sheet";
import { SigningPages } from "./signing-pages";
import { SigningSkeleton } from "./signing-skeleton";

type MarkKind = "signature" | "initials";

export function SignView() {
  const { token } = useParams<{ token: string }>();
  const { sessionQ, pdf, setSession } = useSigningSession(token);
  const session = sessionQ.data;
  useDocumentTitle(session ? `Sign · ${session.document.title}` : "Sign");

  const form = useSigningForm(session);
  const { fields, required, values, setValue, complete } = form;
  const { highlighted, flash } = useFieldHighlight();
  const submission = useSigningSubmission({
    token,
    form,
    flash,
    onSigned: setSession,
    onNoLongerSignable: () => void sessionQ.refetch(),
  });

  /** The mark drawn or typed once per kind, reused for the other fields of that kind. */
  const [adopted, setAdopted] = useState<Partial<Record<MarkKind, string>>>({});
  const [markField, setMarkField] = useState<Field | null>(null);
  const [textField, setTextField] = useState<Field | null>(null);
  const [introOpen, setIntroOpen] = useState(true);
  const [declineOpen, setDeclineOpen] = useState(false);
  const finishRef = useRef<HTMLDivElement>(null);
  // Large screens with a mouse type straight into the page; phones get a sheet.
  const inline = useMediaQuery("(min-width: 768px) and (pointer: fine)");

  function next() {
    const target = nextPending(fields, values, highlighted);
    if (target) flash(target.id);
    else finishRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function activate(f: Field) {
    if (f.field_type === "checkbox") {
      setValue(f.id, values[f.id] === "true" ? "false" : "true");
    } else if (f.field_type === "signature" || f.field_type === "initials") {
      const mark = adopted[f.field_type];
      if (!values[f.id] && mark) setValue(f.id, mark);
      else setMarkField(f);
    } else if (!inline) {
      setTextField(f);
    }
  }

  if (sessionQ.isPending) return <SigningSkeleton />;
  if (sessionQ.isError || !session) {
    const e = sessionQ.error;
    if (e instanceof ApiError && e.status === 404) return <InvalidLink />;
    return <InvalidLink error={e} onRetry={() => void sessionQ.refetch()} />;
  }
  const { outcome } = submission;
  if (outcome?.kind === "signed") return <DoneScreen token={token} session={outcome.session} />;
  if (outcome?.kind === "declined") return <DeclinedScreen session={outcome.session} />;
  if (!session.can_sign) return <CannotSign token={token} session={session} />;

  const { document: doc, recipient } = session;
  const markKind: MarkKind = markField?.field_type === "initials" ? "initials" : "signature";

  return (
    <div className="min-h-dvh bg-slate-100">
      <ProgressHeader title={doc.title} done={form.doneCount} total={required.length} onNext={next} complete={complete} />

      <main className="mx-auto max-w-4xl px-2 pt-3 pb-10 sm:px-5 sm:pt-5">
        <IntroCard
          ownerName={doc.owner_name}
          message={doc.message}
          firstName={recipient.name.split(/\s+/)[0]}
          requiredCount={required.length}
          open={introOpen}
          onToggle={() => setIntroOpen((o) => !o)}
          onStart={() => {
            setIntroOpen(false);
            next();
          }}
          onDecline={() => setDeclineOpen(true)}
        />
        <SigningPages pdf={pdf} form={form} inline={inline} highlighted={highlighted} onActivate={activate} />
        <FinishCard
          ref={finishRef}
          left={required.length - form.doneCount}
          consent={form.consent}
          consentError={form.errors.consent}
          submitting={submission.submitting}
          signerEmail={recipient.email}
          onNext={next}
          onConsent={form.changeConsent}
          onFinish={() => void submission.submit()}
          onDecline={() => setDeclineOpen(true)}
        />
      </main>

      {markField ? (
        <SignatureSheet
          key={markField.id}
          open
          onOpenChange={(o) => !o && setMarkField(null)}
          kind={markKind}
          defaultText={markKind === "initials" ? initialsFromName(recipient.name) : recipient.name}
          hasValue={Boolean(values[markField.id])}
          onClear={() => {
            setValue(markField.id, "");
            setMarkField(null);
          }}
          onAdopt={(url) => {
            setAdopted((a) => ({ ...a, [markKind]: url }));
            setValue(markField.id, url);
            setMarkField(null);
          }}
        />
      ) : null}

      {textField ? (
        <FieldSheet
          key={textField.id}
          field={textField}
          value={values[textField.id] ?? ""}
          onClose={() => setTextField(null)}
          onSave={(v) => {
            setValue(textField.id, v);
            setTextField(null);
          }}
        />
      ) : null}

      <DeclineDialog
        open={declineOpen}
        onOpenChange={setDeclineOpen}
        ownerName={doc.owner_name}
        busy={submission.declining}
        onDecline={(reason) => void submission.decline(reason)}
      />
    </div>
  );
}
