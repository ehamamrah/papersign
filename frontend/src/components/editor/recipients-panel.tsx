"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2, UserPlus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { SwitchRow } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toaster";
import { ApiError, errorMessage } from "@/lib/api/client";
import { documentsApi } from "@/lib/api/documents";
import type { Document, Recipient } from "@/lib/api/types";
import type { RecipientColor } from "@/lib/colors";
import { plural } from "@/lib/format";
import { cn } from "@/lib/utils";

interface FormState {
  name: string;
  email: string;
  order: string;
}

function RecipientForm({
  initial,
  sequential,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial: FormState;
  sequential: boolean;
  submitLabel: string;
  onSubmit: (f: FormState) => Promise<Record<string, string> | null>;
  onCancel?: () => void;
}) {
  const [f, setF] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (!f.name.trim()) local.name = "Name is required";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) local.email = "Enter a valid email";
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

export function RecipientsPanel({
  doc,
  activeId,
  onActive,
  colors,
  fieldCounts,
  onRemoved,
}: {
  doc: Document;
  activeId: number | null;
  onActive: (id: number) => void;
  colors: Map<number, RecipientColor>;
  fieldCounts: Map<number, number>;
  onRemoved: (recipientId: number) => void;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [adding, setAdding] = useState(doc.recipients.length === 0);
  const [editing, setEditing] = useState<number | null>(null);
  const [togglingSeq, setTogglingSeq] = useState(false);
  const key = ["document", doc.id];

  const patchDoc = (fn: (d: Document) => Document) => qc.setQueryData<Document>(key, (d) => (d ? fn(d) : d));

  const toErrors = (e: unknown) => {
    if (e instanceof ApiError && Object.keys(e.details).length) return e.fieldErrors();
    toast.error("Couldn't save recipient", errorMessage(e));
    return {};
  };

  async function add(f: FormState) {
    try {
      const nextOrder = doc.sequential_signing ? Number(f.order) : 1;
      const r = await documentsApi.addRecipient(doc.id, { name: f.name.trim(), email: f.email.trim(), signing_order: nextOrder });
      patchDoc((d) => ({ ...d, recipients: [...d.recipients, r] }));
      onActive(r.id);
      setAdding(false);
      return null;
    } catch (e) {
      return toErrors(e);
    }
  }

  async function update(r: Recipient, f: FormState) {
    try {
      const u = await documentsApi.updateRecipient(doc.id, r.id, {
        name: f.name.trim(),
        email: f.email.trim(),
        signing_order: doc.sequential_signing ? Number(f.order) : r.signing_order,
      });
      patchDoc((d) => ({ ...d, recipients: d.recipients.map((x) => (x.id === u.id ? u : x)) }));
      setEditing(null);
      return null;
    } catch (e) {
      return toErrors(e);
    }
  }

  async function remove(r: Recipient) {
    const n = fieldCounts.get(r.id) ?? 0;
    const { confirmed } = await confirm({
      title: `Remove ${r.name}?`,
      description: n ? `Their ${plural(n, "field")} will be removed from the document too.` : "They won't receive this document.",
      confirmLabel: "Remove",
      danger: true,
    });
    if (!confirmed) return;
    try {
      await documentsApi.removeRecipient(doc.id, r.id);
      patchDoc((d) => ({
        ...d,
        recipients: d.recipients.filter((x) => x.id !== r.id),
        fields: d.fields.filter((x) => x.recipient_id !== r.id),
      }));
      onRemoved(r.id);
    } catch (e) {
      toast.error("Couldn't remove recipient", errorMessage(e));
    }
  }

  async function toggleSequential(v: boolean) {
    setTogglingSeq(true);
    try {
      const d = await documentsApi.update(doc.id, { sequential_signing: v });
      patchDoc((old) => ({ ...old, sequential_signing: d.sequential_signing }));
    } catch (e) {
      toast.error("Couldn't update signing order", errorMessage(e));
    } finally {
      setTogglingSeq(false);
    }
  }

  const sorted = doc.sequential_signing
    ? [...doc.recipients].sort((a, b) => a.signing_order - b.signing_order || a.id - b.id)
    : doc.recipients;
  const nextOrder = Math.max(0, ...doc.recipients.map((r) => r.signing_order)) + 1;

  return (
    <div className="space-y-3">
      <ul className="space-y-1.5">
        {sorted.map((r) => {
          const c = colors.get(r.id)!;
          const active = r.id === activeId;
          const count = fieldCounts.get(r.id) ?? 0;
          if (editing === r.id) {
            return (
              <li key={r.id}>
                <RecipientForm
                  initial={{ name: r.name, email: r.email, order: String(r.signing_order) }}
                  sequential={doc.sequential_signing}
                  submitLabel="Save"
                  onSubmit={(f) => update(r, f)}
                  onCancel={() => setEditing(null)}
                />
              </li>
            );
          }
          return (
            <li key={r.id}>
              <div
                role="radio"
                aria-checked={active}
                tabIndex={0}
                onClick={() => onActive(r.id)}
                onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onActive(r.id)}
                className={cn(
                  "group flex cursor-pointer items-center gap-2.5 rounded-xl border p-2 pl-2.5 transition-all",
                  active ? "border-transparent bg-white shadow-card" : "border-transparent hover:bg-white/70",
                )}
                style={active ? { boxShadow: `0 0 0 1.5px ${c.solid}, var(--shadow-card)` } : undefined}
              >
                {doc.sequential_signing ? (
                  <span
                    className="flex size-6 shrink-0 items-center justify-center rounded-md text-xs font-semibold tabular-nums"
                    style={{ background: c.soft, color: c.text }}
                    title="Signing order"
                  >
                    {r.signing_order}
                  </span>
                ) : (
                  <span className="size-3 shrink-0 rounded-full ring-4" style={{ background: c.solid, ["--tw-ring-color" as string]: c.soft }} />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-slate-900">{r.name}</span>
                  <span className="block truncate text-xs text-slate-500">
                    {count ? plural(count, "field") : <span className="text-amber-600">No fields yet</span>} · {r.email}
                  </span>
                </span>
                <span className="flex shrink-0 opacity-100 transition-opacity lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setEditing(r.id);
                    }}
                    className="flex size-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    aria-label={`Edit ${r.name}`}
                  >
                    <Pencil className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void remove(r);
                    }}
                    className="flex size-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    aria-label={`Remove ${r.name}`}
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </span>
              </div>
            </li>
          );
        })}
      </ul>

      {adding ? (
        <RecipientForm
          initial={{ name: "", email: "", order: String(nextOrder) }}
          sequential={doc.sequential_signing}
          submitLabel="Add recipient"
          onSubmit={add}
          onCancel={doc.recipients.length ? () => setAdding(false) : undefined}
        />
      ) : (
        <Button variant="outline" size="sm" className="w-full border-dashed" onClick={() => setAdding(true)}>
          {doc.recipients.length ? <Plus /> : <UserPlus />} Add recipient
        </Button>
      )}

      {doc.recipients.length > 1 ? (
        <SwitchRow
          className="rounded-xl px-1 pt-1"
          label="Set signing order"
          description={doc.sequential_signing ? "Recipients sign one group at a time." : "Everyone can sign at the same time."}
          checked={doc.sequential_signing}
          disabled={togglingSeq}
          onCheckedChange={(v) => void toggleSequential(v)}
        />
      ) : null}
      {doc.recipients.length === 0 ? (
        <p className="flex items-start gap-1.5 px-1 text-xs leading-relaxed text-slate-500">
          <UserPlus className="mt-px size-3.5 shrink-0" /> Add everyone who needs to sign, then place their fields on the
          pages.
        </p>
      ) : null}
    </div>
  );
}
