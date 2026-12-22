"use client";

import { useState } from "react";
import { ApiError, errorMessage } from "@/shared/api";
import { useToast } from "@/shared/ui/toaster";
import { signingApi } from "../api";
import type { SigningSession } from "../types";
import { fieldKey, fromDetails, toPayload, validate } from "./signing-form";
import type { SigningForm } from "./use-signing-form";

export type Outcome = { kind: "signed" | "declined"; session: SigningSession };

/** Finish or decline. `outcome` is set once the server accepted either. */
export function useSigningSubmission({
  token,
  form,
  flash,
  onSigned,
  onNoLongerSignable,
}: {
  token: string;
  form: Pick<SigningForm, "fields" | "required" | "values" | "consent" | "setErrors">;
  /** Bring a field that needs attention into view. */
  flash: (fieldId: number) => void;
  onSigned: (session: SigningSession) => void;
  onNoLongerSignable: () => void;
}) {
  const toast = useToast();
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [declining, setDeclining] = useState(false);

  async function submit() {
    const { fields, required, values, consent, setErrors } = form;
    const local = validate(required, values, consent);
    setErrors(local);
    const firstField = required.find((f) => local[fieldKey(f.id)]);
    if (firstField) {
      flash(firstField.id);
      toast.error("A few fields still need you", "Tap Next to jump to each one.");
      return;
    }
    if (local.consent) return;

    setSubmitting(true);
    try {
      const session = await signingApi.complete(token, { consent: true, fields: toPayload(fields, values) });
      onSigned(session);
      setOutcome({ kind: "signed", session });
      window.scrollTo({ top: 0 });
    } catch (e) {
      if (e instanceof ApiError && Object.keys(e.details).length) {
        const { errors, firstFieldId } = fromDetails(e.details);
        setErrors(errors);
        if (firstFieldId !== null) flash(firstFieldId);
        toast.error(e.message || "Please check the highlighted fields");
      } else if (e instanceof ApiError && e.code === "invalid_state") {
        toast.error("This document can no longer be signed", e.message);
        onNoLongerSignable();
      } else {
        toast.error("Couldn't submit your signature", errorMessage(e));
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function decline(reason: string) {
    setDeclining(true);
    try {
      const session = await signingApi.decline(token, reason.trim() || undefined);
      setOutcome({ kind: "declined", session });
      window.scrollTo({ top: 0 });
    } catch (e) {
      toast.error("Couldn't decline", errorMessage(e));
    } finally {
      setDeclining(false);
    }
  }

  return { outcome, submit, submitting, decline, declining };
}
