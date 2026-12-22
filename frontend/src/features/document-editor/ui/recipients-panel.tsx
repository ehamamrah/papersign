"use client";

import { Plus, UserPlus } from "lucide-react";
import { useState } from "react";
import { orderedRecipients, type Document, type Recipient, type RecipientColor } from "@/entities/document";
import { Button } from "@/shared/ui/button";
import { SwitchRow } from "@/shared/ui/switch";
import { useRecipientMutations, type RecipientForm as FormValues } from "../model/use-recipient-mutations";
import { RecipientForm } from "./recipient-form";
import { RecipientItem } from "./recipient-item";

export function RecipientsPanel({
  doc,
  activeId,
  onActive,
  colors,
  fieldCounts,
  onRemoved,
}: {
  doc: Pick<Document, "id" | "recipients" | "sequential_signing">;
  activeId: number | null;
  onActive: (id: number) => void;
  colors: Map<number, RecipientColor>;
  fieldCounts: Map<number, number>;
  onRemoved: (recipientId: number) => void;
}) {
  const { add: addRecipient, update, remove, toggleSequential, togglingSequential } = useRecipientMutations(doc);
  const [adding, setAdding] = useState(doc.recipients.length === 0);
  const [editing, setEditing] = useState<number | null>(null);
  const nextOrder = Math.max(0, ...doc.recipients.map((r) => r.signing_order)) + 1;

  async function add(f: FormValues) {
    const res = await addRecipient(f);
    if ("errors" in res) return res.errors;
    onActive(res.recipient.id);
    setAdding(false);
    return null;
  }

  async function saveEdit(r: Recipient, f: FormValues) {
    const res = await update(r, f);
    if ("errors" in res) return res.errors;
    setEditing(null);
    return null;
  }

  return (
    <div className="space-y-3">
      <ul className="space-y-1.5">
        {orderedRecipients(doc.recipients, doc.sequential_signing).map((r) => (
          <li key={r.id}>
            {editing === r.id ? (
              <RecipientForm
                initial={{ name: r.name, email: r.email, order: String(r.signing_order) }}
                sequential={doc.sequential_signing}
                submitLabel="Save"
                onSubmit={(f) => saveEdit(r, f)}
                onCancel={() => setEditing(null)}
              />
            ) : (
              <RecipientItem
                recipient={r}
                color={colors.get(r.id)!}
                active={r.id === activeId}
                fieldCount={fieldCounts.get(r.id) ?? 0}
                showOrder={doc.sequential_signing}
                onSelect={() => onActive(r.id)}
                onEdit={() => setEditing(r.id)}
                onRemove={async () => {
                  if (await remove(r, fieldCounts.get(r.id) ?? 0)) onRemoved(r.id);
                }}
              />
            )}
          </li>
        ))}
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
          disabled={togglingSequential}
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
