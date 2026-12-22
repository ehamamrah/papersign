"use client";

import { useState } from "react";
import { isEmail } from "@/shared/lib/validation";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import type { RecipientForm as FormValues } from "../model/use-recipient-mutations";

export function RecipientForm({
  initial,
  sequential,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial: FormValues;
  sequential: boolean;
  submitLabel: string;
  /** Resolves to per-input errors, or null when saved. */
  onSubmit: (f: FormValues) => Promise<Record<string, string> | null>;
  onCancel?: () => void;
}) {
  const [f, setF] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (!f.name.trim()) local.name = "Name is required";
    if (!isEmail(f.email.trim())) local.email = "Enter a valid email";
    if (sequential && !(Number(f.order) >= 1)) local.signing_order = "Order must be 1 or more";
    setErrors(local);
    if (Object.keys(local).length) return;
    setBusy(true);
    const errs = await onSubmit(f);
    setBusy(false);
    if (errs) setErrors(errs);
  }

  return (
    <form onSubmit={submit} className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5" noValidate>
      <Input
        aria-label="Recipient name"
        placeholder="Full name"
        autoFocus
        value={f.name}
        invalid={Boolean(errors.name)}
        onChange={(e) => setF({ ...f, name: e.target.value })}
        maxLength={120}
        className="h-10 text-base sm:h-9 sm:text-sm"
      />
      <Input
        aria-label="Recipient email"
        placeholder="name@company.com"
        type="email"
        inputMode="email"
        value={f.email}
        invalid={Boolean(errors.email)}
        onChange={(e) => setF({ ...f, email: e.target.value })}
        className="h-10 text-base sm:h-9 sm:text-sm"
      />
      {sequential ? (
        <label className="flex items-center justify-between gap-3 text-[13px] text-slate-600">
          Signing order
          <Input
            type="number"
            min={1}
            inputMode="numeric"
            value={f.order}
            invalid={Boolean(errors.signing_order)}
            onChange={(e) => setF({ ...f, order: e.target.value })}
            className="h-9 w-20 text-base sm:text-sm"
          />
        </label>
      ) : null}
      {Object.values(errors).filter(Boolean).length ? (
        <p className="text-xs text-rose-600">{Object.values(errors).filter(Boolean)[0]}</p>
      ) : null}
      <div className="flex justify-end gap-1.5 pt-0.5">
        {onCancel ? (
          <Button variant="ghost" size="sm" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
        <Button type="submit" size="sm" loading={busy}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
