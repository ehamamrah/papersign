"use client";

import { AlertCircle, Copy, MousePointerClick, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { SwitchRow } from "@/components/ui/switch";
import { FIELD_TYPES, type FieldType, type Recipient } from "@/lib/api/types";
import type { RecipientColor } from "@/lib/colors";
import { fieldTypeLabel } from "@/lib/format";
import type { EditorField } from "./editor-state";
import { FieldIcon } from "./field-meta";

const labelPlaceholder: Record<FieldType, string> = {
  signature: "e.g. Tenant signature",
  initials: "e.g. Initial here",
  date: "e.g. Start date",
  text: "e.g. Job title",
  checkbox: "e.g. I agree to the terms",
  name: "e.g. Printed name",
  email: "e.g. Contact email",
};

export function FieldProperties({
  field,
  recipients,
  colors,
  errors,
  onChange,
  onDuplicate,
  onDelete,
}: {
  field: EditorField;
  recipients: Recipient[];
  colors: Map<number, RecipientColor>;
  errors?: string[];
  onChange: (patch: Partial<EditorField>) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const c = colors.get(field.recipient_id);
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <span
          className="flex size-10 items-center justify-center rounded-xl"
          style={{ background: c?.soft, color: c?.text }}
        >
          <FieldIcon type={field.field_type} className="size-5" />
        </span>
        <div className="min-w-0">
          <p className="font-semibold text-slate-900">{fieldTypeLabel[field.field_type]}</p>
          <p className="text-xs text-slate-500">
            Page {field.page} · {Math.round(field.x * 100)}%, {Math.round(field.y * 100)}%
          </p>
        </div>
      </div>

      {errors?.length ? (
        <div className="space-y-1 rounded-xl bg-rose-50 p-3 text-[13px] text-rose-700" role="alert">
          {errors.map((m) => (
            <p key={m} className="flex gap-1.5">
              <AlertCircle className="mt-0.5 size-3.5 shrink-0" /> {m}
            </p>
          ))}
        </div>
      ) : null}

      <div className="space-y-1.5">
        <label htmlFor="prop-recipient" className="block text-xs font-medium text-slate-600">
          Assigned to
        </label>
        <Select
          id="prop-recipient"
          value={field.recipient_id}
          onChange={(e) => onChange({ recipient_id: Number(e.target.value) })}
        >
          {recipients.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </Select>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="prop-type" className="block text-xs font-medium text-slate-600">
          Field type
        </label>
        <Select
          id="prop-type"
          value={field.field_type}
          onChange={(e) => onChange({ field_type: e.target.value as FieldType })}
        >
          {FIELD_TYPES.map((t) => (
            <option key={t} value={t}>
              {fieldTypeLabel[t]}
            </option>
          ))}
        </Select>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="prop-label" className="block text-xs font-medium text-slate-600">
          Label <span className="font-normal text-slate-400">(shown to the signer)</span>
        </label>
        <Input
          id="prop-label"
          value={field.label ?? ""}
          maxLength={120}
          placeholder={labelPlaceholder[field.field_type]}
          onChange={(e) => onChange({ label: e.target.value })}
        />
      </div>

      <SwitchRow
        label="Required"
        description={field.required ? "The signer must fill this in." : "The signer may leave this empty."}
        checked={field.required}
        onCheckedChange={(v) => onChange({ required: v })}
      />

      <div className="flex gap-2 border-t border-slate-100 pt-4">
        <Button variant="outline" size="sm" className="flex-1" onClick={onDuplicate}>
          <Copy /> Duplicate
        </Button>
        <Button variant="danger-ghost" size="sm" className="flex-1" onClick={onDelete}>
          <Trash2 /> Delete
        </Button>
      </div>
    </div>
  );
}

export function PropertiesEmpty({
  counts,
  recipients,
  colors,
}: {
  counts: Map<number, number>;
  recipients: Recipient[];
  colors: Map<number, RecipientColor>;
}) {
  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-dashed border-slate-200 p-5 text-center">
        <MousePointerClick className="mx-auto size-6 text-slate-300" />
        <p className="mt-2 text-sm font-medium text-slate-700">No field selected</p>
        <p className="mt-1 text-[13px] leading-relaxed text-slate-500">
          Drag a field onto the page, or click one to edit its settings.
        </p>
      </div>
      {recipients.length ? (
        <div>
          <p className="mb-2 text-xs font-medium tracking-wide text-slate-500 uppercase">Fields per recipient</p>
          <ul className="space-y-2">
            {recipients.map((r) => (
              <li key={r.id} className="flex items-center gap-2.5 text-sm">
                <span className="size-2.5 rounded-full" style={{ background: colors.get(r.id)?.solid }} />
                <span className="min-w-0 flex-1 truncate text-slate-700">{r.name}</span>
                <span className="text-slate-500 tabular-nums">{counts.get(r.id) ?? 0}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div>
        <p className="mb-2 text-xs font-medium tracking-wide text-slate-500 uppercase">Shortcuts</p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-[13px] text-slate-600">
          {[
            ["⌘S", "Save"],
            ["⌘D", "Duplicate field"],
            ["Del", "Delete field"],
            ["← ↑ → ↓", "Nudge (⇧ for more)"],
            ["Esc", "Deselect"],
          ].map(([k, v]) => (
            <div key={k} className="contents">
              <dt>
                <kbd className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 font-sans text-[11px] text-slate-600 shadow-xs">
                  {k}
                </kbd>
              </dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
