"use client";

import { useMemo, useState } from "react";
import type { SigningSession } from "../types";
import { byPosition, fieldKey, isFilled, prefill, without, type Errors, type Values } from "./signing-form";

/** Everything the signer fills in, and how far along they are. */
export function useSigningForm(session: SigningSession | undefined) {
  const [values, setValues] = useState<Values>({});
  const [initFor, setInitFor] = useState<SigningSession | null>(null);
  if (session && initFor !== session) {
    setInitFor(session);
    setValues(prefill(session));
  }
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Errors>({});

  const fields = useMemo(() => [...(session?.fields ?? [])].sort(byPosition), [session?.fields]);
  const required = fields.filter((f) => f.required);
  const doneCount = required.filter((f) => isFilled(f, values[f.id])).length;

  return {
    fields,
    required,
    doneCount,
    complete: doneCount === required.length,
    values,
    setValue: (id: number, v: string) => {
      setValues((s) => ({ ...s, [id]: v }));
      setErrors((e) => without(e, fieldKey(id)));
    },
    consent,
    changeConsent: (v: boolean) => {
      setConsent(v);
      setErrors((e) => without(e, "consent"));
    },
    errors,
    setErrors,
  };
}

export type SigningForm = ReturnType<typeof useSigningForm>;
